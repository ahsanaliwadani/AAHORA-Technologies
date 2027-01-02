import type {
  ActiveSessionView,
  AdminNotification,
  AdminPermission,
  AdminRoleId,
  AdminUserNote,
  AdminUserSummary,
  AnnouncementItem,
  AuditLogEntry,
  BackupSummary,
  CouponCode,
  DeveloperApiKey,
  GmailPaymentEvent,
  IpAccessRule,
  JobRecord,
  LoginHistoryEntry,
  PaymentOrder,
  PaymentSettings,
  PlanDefinition,
  PlanTier,
  PublicConfig,
  SavedProject,
  SeoRedirectRule,
  SeoSettings,
  SiteSettingsConfig,
  SupportTicket,
  TicketReply,
  ToolCategoryId,
  ToolOverrideConfig,
  UsageLogEntry,
  UserProfile,
  WaitlistBroadcastRecord,
  WaitlistSubscriber,
  WebhookDelivery,
  WebhookEndpoint,
} from '../types/toolnova';
import type {
  HumanizerAdminSettings,
  HumanizerControls,
  HumanizerIntegrityReport,
  HumanizerJobSummary,
  HumanizerPdfValidationReport,
  HumanizerProviderStatus,
  HumanizerUsageStats,
} from '../types/humanizer';

// Hold Bearer session token strictly in memory (never in localStorage/sessionStorage)
let authToken: string | null = null;

export function setAuthToken(token: string | null) {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((init.headers as Record<string, string>) || {}),
  };
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }
  const res = await fetch(path, { credentials: 'include', ...init, headers });
  const rawText = await res.text();
  let data: Record<string, unknown> = {};
  let parsedJson = false;
  if (rawText) {
    try {
      data = JSON.parse(rawText) as Record<string, unknown>;
      parsedJson = true;
    } catch {
      parsedJson = false;
    }
  }
  if (!res.ok) {
    const errMsg =
      (parsedJson && typeof data.error === 'string' && data.error) ||
      (res.status === 413
        ? 'Uploaded file is too large for the server limit.'
        : `Request failed with status ${res.status}`);
    const err = new Error(errMsg) as Error & { status?: number; code?: string };
    err.status = res.status;
    if (parsedJson && typeof data.code === 'string') err.code = data.code;
    throw err;
  }
  if (!parsedJson && rawText.trim().length > 0) {
    throw new Error('Server returned an unexpected non-JSON response. Please refresh and try again.');
  }
  return data as T;
}

export interface AdminOverviewResponse {
  range: string;
  stats: {
    totalUsers: number;
    bannedUsersCount: number;
    proUsers: number;
    businessUsers: number;
    paidUsersCount: number;
    freeUsersCount: number;
    totalProjects: number;
    totalOperations: number;
    periodOperations: number;
    periodErrors: number;
    periodSignups: number;
    periodRevenuePkr: number;
    periodRevenueUsd: number;
    openTickets: number;
    disabledToolsCount: number;
    activeToolsCount: number;
    totalToolsCount: number;
    activeJobs: number;
    queuedJobs: number;
    activeSessionsCount: number;
    pendingOtpCount: number;
    pendingPayments: number;
    verifiedPayments: number;
    verifiedRevenuePkr: number;
    waitlistCount?: number;
    deltas: {
      signupsPct: number | null;
      operationsPct: number | null;
      revenuePct: number | null;
      errorsPct: number | null;
    };
  };
  topTools: Array<{
    toolId: string;
    name: string;
    category: string;
    count: number;
    errors: number;
    avgMs: number;
  }>;
  dailyActivity: Array<{
    date: string;
    label: string;
    runs: number;
    errors: number;
    signups: number;
    activeUsers: number;
    verifiedOrders: number;
    revenuePkr: number;
  }>;
  users: AdminUserSummary[];
  plans: PlanDefinition[];
  disabledTools: string[];
  toolOverrides: Record<string, ToolOverrideConfig>;
  coupons: CouponCode[];
  announcements: AnnouncementItem[];
  tickets: SupportTicket[];
  auditLogs: AuditLogEntry[];
  jobs: JobRecord[];
  siteSettings: SiteSettingsConfig;
  seoSettings: SeoSettings;
  paymentOrders: PaymentOrder[];
  gmailEvents: GmailPaymentEvent[];
  paymentSettings: PaymentSettings;
  notifications: AdminNotification[];
  unreadNotificationsCount: number;
  securityEvents: LoginHistoryEntry[];
  integrations: {
    resendConfigured: boolean;
    resendFrom: string;
    appUrl: string;
    webhookSecretConfigured: boolean;
    apiKeysCount: number;
    webhooksCount: number;
  };
  system: {
    environment: 'production' | 'development';
    arch: string;
    platform: string;
    nodeVersion: string;
    uptimeSec: number;
    memoryRssMb: number;
    heapUsedMb: number;
    heapTotalMb: number;
    osTotalMemMb: number;
    osFreeMemMb: number;
    cpuCount: number;
    loadAvg: number[];
    disk: { totalGb: number; usedGb: number; freeGb: number; usedPct: number } | null;
    maxConcurrentJobs: number;
    activeJobs: number;
    queuedJobs: number;
    totalRequests: number;
    errorResponses: number;
    errorRatePct: number;
    avgResponseMs: number;
  };
}

export const api = {
  getPublicConfig: () => request<PublicConfig>('/api/config/public'),
  health: () =>
    request<{
      ok: boolean;
      arch: string;
      platform: string;
      uptimeSec: number;
      memoryRssMb: number;
      activeJobs: number;
      queuedJobs: number;
    }>('/api/health'),

  requestOtp: (payload: { name: string; email: string; password: string }) =>
    request<{
      challengeId: string;
      email: string;
      expiresInSec: number;
      resendCooldownSec: number;
      message: string;
    }>('/api/auth/request-otp', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  resendOtp: (challengeId: string) =>
    request<{
      challengeId: string;
      email: string;
      expiresInSec: number;
      resendCooldownSec: number;
      message: string;
    }>('/api/auth/resend-otp', {
      method: 'POST',
      body: JSON.stringify({ challengeId }),
    }),
  verifyOtp: (payload: { challengeId: string; otp: string }) =>
    request<{ token: string; user: UserProfile }>('/api/auth/verify-otp', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  register: (payload: { challengeId: string; otp: string }) =>
    request<{ token: string; user: UserProfile }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  login: (payload: { email: string; password: string }) =>
    request<{ token: string; user: UserProfile }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getGoogleAuthStatus: () =>
    request<{
      configured: boolean;
      authenticated: boolean;
      isAdminSession?: boolean;
      user: UserProfile | null;
    }>('/auth/google/status'),
  startGoogleAuthPopupUrl: (params: { mode?: 'login' | 'register'; redirect?: string }) => {
    const qs = new URLSearchParams({ format: 'json' });
    if (params.mode) qs.set('mode', params.mode);
    if (params.redirect) qs.set('redirect', params.redirect);
    return request<{ url: string }>(`/auth/google?${qs.toString()}`);
  },
  logout: () => request<{ ok: boolean }>('/auth/logout', { method: 'POST' }),
  me: () => request<{ user: UserProfile }>('/api/auth/me'),
  updateProfile: (name: string) =>
    request<{ user: UserProfile }>('/api/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify({ name }),
    }),
  changePassword: (currentPassword: string | undefined, newPassword: string) =>
    request<{ ok: boolean; user?: UserProfile }>('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({
        ...(currentPassword ? { currentPassword } : {}),
        newPassword,
      }),
    }),

  adminGateCheck: (slug: string) =>
    request<{ allowed: boolean; secretPathConfigured?: boolean }>('/api/admin/gate-check', {
      method: 'POST',
      body: JSON.stringify({ slug }),
    }),
  adminStatus: (gateKey?: string) =>
    request<{ available: boolean; secretPathConfigured?: boolean }>('/api/admin/status', {
      headers: gateKey ? { 'X-Admin-Gate': gateKey } : {},
    }),
  adminClaim: (passcode: string, email: string, gateKey?: string) =>
    request<{ token: string; isAdminSession?: boolean; user: UserProfile }>('/api/admin/claim', {
      method: 'POST',
      headers: gateKey ? { 'X-Admin-Gate': gateKey } : {},
      body: JSON.stringify({ passcode, email, gateKey }),
    }),
  adminOverview: (range: '24h' | '7d' | '30d' | '90d' | '365d' | 'all' = '7d') =>
    request<AdminOverviewResponse>(`/api/admin/overview?range=${encodeURIComponent(range)}`),
  adminGlobalSearch: (q: string) =>
    request<{
      users: Array<{ id: string; name: string; email: string; plan: PlanTier; role: 'user' | 'admin'; banned: boolean }>;
      tools: Array<{ id: string; name: string; category: string; enabled: boolean }>;
      orders: Array<{ id: string; referenceCode: string; userEmail: string; amountPkr: number; status: string }>;
      tickets: Array<{ id: string; subject: string; email: string; status: string }>;
      coupons: Array<{ id: string; code: string; type: string; value: number; active: boolean }>;
      apiKeys: Array<{ id: string; name: string; prefix: string; status: string }>;
    }>(`/api/admin/search?q=${encodeURIComponent(q)}`),

  adminListUsers: (params: {
    q?: string;
    plan?: string;
    role?: string;
    status?: string;
    sort?: string;
    page?: number;
    limit?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params.q) qs.set('q', params.q);
    if (params.plan) qs.set('plan', params.plan);
    if (params.role) qs.set('role', params.role);
    if (params.status) qs.set('status', params.status);
    if (params.sort) qs.set('sort', params.sort);
    if (params.page) qs.set('page', String(params.page));
    if (params.limit) qs.set('limit', String(params.limit));
    return request<{ users: AdminUserSummary[]; total: number; page: number; limit: number; totalPages: number }>(
      `/api/admin/users?${qs.toString()}`
    );
  },
  adminGetUserDetail: (userId: string) =>
    request<{
      user: AdminUserSummary;
      usageLogs: UsageLogEntry[];
      projects: SavedProject[];
      paymentOrders: PaymentOrder[];
      activeSessions: ActiveSessionView[];
      loginHistory: LoginHistoryEntry[];
    }>(`/api/admin/users/${encodeURIComponent(userId)}`),
  adminAddUserNote: (userId: string, note: string) =>
    request<{ note: AdminUserNote; adminNotes: AdminUserNote[] }>(`/api/admin/users/${encodeURIComponent(userId)}/notes`, {
      method: 'POST',
      body: JSON.stringify({ note }),
    }),
  adminBulkUsers: (payload: {
    userIds: string[];
    action: 'ban' | 'unban' | 'set_plan' | 'revoke_sessions' | 'delete';
    plan?: PlanTier;
    banReason?: string;
  }) =>
    request<{ ok: boolean; affected: number }>('/api/admin/users/bulk', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  adminUpdateUser: (
    userId: string,
    payload: {
      action?: 'ban' | 'unban' | 'revoke_sessions' | 'update';
      banReason?: string;
      name?: string;
      plan?: PlanTier;
      billingCycle?: 'monthly' | 'annual';
      planExpiresAt?: string | null;
      role?: 'user' | 'admin';
      adminRole?: AdminRoleId;
      permissions?: AdminPermission[];
      emailVerified?: boolean;
      twoFactorEnabled?: boolean;
    }
  ) =>
    request<{ user: AdminUserSummary }>(`/api/admin/users/${encodeURIComponent(userId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  adminDeleteUser: (userId: string) =>
    request<{ ok: boolean; deletedEmail: string }>(`/api/admin/users/${encodeURIComponent(userId)}`, {
      method: 'DELETE',
    }),

  adminVerifyPayment: (
    orderId: string,
    payload: { action: 'approve' | 'reject'; reason?: string; gmailEventId?: string }
  ) =>
    request<{ order: PaymentOrder }>(`/api/admin/payments/${encodeURIComponent(orderId)}/verify`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  adminRefundPayment: (orderId: string, reason?: string) =>
    request<{ order: PaymentOrder }>(`/api/admin/payments/${encodeURIComponent(orderId)}/refund`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),
  adminDeletePaymentOrder: (orderId: string) =>
    request<{ ok: boolean; deletedRef: string }>(`/api/admin/payments/${encodeURIComponent(orderId)}`, {
      method: 'DELETE',
    }),
  adminMatchPaymentEvent: (eventId: string, orderId: string) =>
    request<{ ok: boolean; event: AdminOverviewResponse['gmailEvents'][number]; order: PaymentOrder }>(
      `/api/admin/payment-events/${encodeURIComponent(eventId)}/match`,
      {
        method: 'POST',
        body: JSON.stringify({ orderId }),
      }
    ),
  adminDeletePaymentEvent: (eventId: string) =>
    request<{ ok: boolean }>(`/api/admin/payment-events/${encodeURIComponent(eventId)}`, {
      method: 'DELETE',
    }),
  adminClearPingEvents: () =>
    request<{ ok: boolean; removed: number }>('/api/admin/payment-events/clear-pings', {
      method: 'POST',
    }),
  adminRescanPaymentEvents: () =>
    request<{ ok: boolean; rescanned: number; upgradedTids: number; autoMatched: number }>(
      '/api/admin/payment-events/rescan',
      {
        method: 'POST',
      }
    ),
  adminUpdatePaymentSettings: (payload: {
    accountName?: string;
    accountNumber?: string;
    nayapayId?: string;
    pkrPerUsd?: number;
  }) =>
    request<{ paymentSettings: PaymentSettings }>('/api/admin/payment-settings', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  adminListCoupons: () => request<{ coupons: CouponCode[] }>('/api/admin/coupons'),
  adminCreateCoupon: (payload: {
    code: string;
    type: 'percentage' | 'fixed_usd';
    value: number;
    maxUses: number;
    perUserLimit: number;
    planRestriction: 'all' | 'pro' | 'business';
    trialDurationDays?: number | null;
    expiresAt: string | null;
    active: boolean;
  }) =>
    request<{ coupon: CouponCode }>('/api/admin/coupons', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  adminUpdateCoupon: (
    id: string,
    payload: Partial<Pick<CouponCode, 'active' | 'maxUses' | 'expiresAt' | 'trialDurationDays'>>
  ) =>
    request<{ coupon: CouponCode }>(`/api/admin/coupons/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  adminDeleteCoupon: (id: string) =>
    request<{ ok: boolean }>(`/api/admin/coupons/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  adminRunExpiryCheck: () =>
    request<{ downgraded: number; reminded: number; emailsSent: number; expiringSoonCount: number }>(
      '/api/admin/billing/run-expiry-check',
      { method: 'POST' }
    ),

  adminTestResend: (toEmail?: string) =>
    request<{ ok: boolean; id?: string; message: string }>('/api/admin/resend-test', {
      method: 'POST',
      body: JSON.stringify(toEmail ? { toEmail } : {}),
    }),

  adminUpdateTool: (toolId: string, payload: ToolOverrideConfig) =>
    request<{ disabledTools: string[]; toolOverrides: Record<string, ToolOverrideConfig> }>(
      `/api/admin/tools/${encodeURIComponent(toolId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    ),
  adminToggleTool: (toolId: string, enabled: boolean) =>
    request<{ disabledTools: string[]; toolOverrides: Record<string, ToolOverrideConfig> }>(
      `/api/admin/tools/${encodeURIComponent(toolId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ enabled }),
      }
    ),
  adminBulkTools: (
    toolIds: string[],
    enabledOrAction: boolean | 'enable' | 'disable' | 'hide' | 'unhide' | 'maintenance_on' | 'maintenance_off' | 'set_tier',
    tier?: PlanTier
  ) =>
    request<{ disabledTools: string[]; toolOverrides: Record<string, ToolOverrideConfig> }>('/api/admin/tools/bulk', {
      method: 'POST',
      body: JSON.stringify(
        typeof enabledOrAction === 'boolean'
          ? { toolIds, enabled: enabledOrAction }
          : { toolIds, action: enabledOrAction, ...(tier ? { tier } : {}) }
      ),
    }),
  adminToolAnalytics: () =>
    request<{
      metrics: Array<{ toolId: string; name: string; category: string; runs: number; errors: number; avgMs: number }>;
    }>('/api/admin/tools/analytics'),

  adminUpdatePlan: (
    planId: PlanTier,
    payload: Partial<
      Pick<PlanDefinition, 'priceMonthly' | 'priceAnnual' | 'dailyOperations' | 'maxUploadMb' | 'batchLimit' | 'storageMb' | 'audience' | 'features'>
    >
  ) =>
    request<{ plans: PlanDefinition[] }>(`/api/admin/plans/${planId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  adminUpdateSeo: (payload: Partial<SeoSettings>) =>
    request<{ seoSettings: SeoSettings }>('/api/admin/seo', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  adminCreateRedirect: (payload: { fromPath: string; toPath: string; statusCode: 301 | 302; enabled?: boolean }) =>
    request<{ redirect: SeoRedirectRule; seoSettings: SeoSettings }>('/api/admin/seo/redirects', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  adminDeleteRedirect: (id: string) =>
    request<{ ok: boolean; seoSettings: SeoSettings }>(`/api/admin/seo/redirects/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  adminCreateAnnouncement: (payload: Omit<AnnouncementItem, 'id' | 'createdAt' | 'updatedAt'>) =>
    request<{ announcement: AnnouncementItem }>('/api/admin/announcements', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  adminUpdateAnnouncement: (
    id: string,
    payload: Partial<Omit<AnnouncementItem, 'id' | 'createdAt' | 'updatedAt'>>
  ) =>
    request<{ announcement: AnnouncementItem }>(`/api/admin/announcements/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  adminDeleteAnnouncement: (id: string) =>
    request<{ ok: boolean }>(`/api/admin/announcements/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  adminUpdateTicket: (
    id: string,
    payload:
      | SupportTicket['status']
      | {
          status?: SupportTicket['status'];
          priority?: SupportTicket['priority'];
          assignedTo?: string;
          category?: SupportTicket['category'];
        }
  ) =>
    request<{ ticket: SupportTicket }>(`/api/admin/tickets/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(typeof payload === 'string' ? { status: payload } : payload),
    }),
  adminReplyTicket: (id: string, payload: { body: string; internal?: boolean; sendEmail?: boolean }) =>
    request<{ ticket: SupportTicket; reply: TicketReply; emailed: boolean }>(
      `/api/admin/tickets/${encodeURIComponent(id)}/reply`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),
  adminDeleteTicket: (id: string) =>
    request<{ ok: boolean }>(`/api/admin/tickets/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  adminGetNotifications: () =>
    request<{ notifications: AdminNotification[]; unreadCount: number }>('/api/admin/notifications'),
  adminMarkNotificationsRead: (payload: { id?: string; all?: boolean }) =>
    request<{ ok: boolean; unreadCount: number }>('/api/admin/notifications/read', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  adminGetSecurity: () =>
    request<{
      sessions: ActiveSessionView[];
      loginHistory: LoginHistoryEntry[];
      ipRules: IpAccessRule[];
      roles: Array<{ id: AdminRoleId; label: string; description: string; permissions: AdminPermission[] }>;
    }>('/api/admin/security'),
  adminKillSession: (sessionId: string) =>
    request<{ ok: boolean }>(`/api/admin/security/sessions/${encodeURIComponent(sessionId)}`, {
      method: 'DELETE',
    }),
  adminCreateIpRule: (payload: { ip: string; mode: 'allow' | 'block'; note?: string }) =>
    request<{ rule: IpAccessRule; ipRules: IpAccessRule[] }>('/api/admin/security/ip-rules', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  adminDeleteIpRule: (id: string) =>
    request<{ ok: boolean; ipRules: IpAccessRule[] }>(`/api/admin/security/ip-rules/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  adminGetAudit: (params: { q?: string; page?: number; limit?: number } = {}) => {
    const qs = new URLSearchParams();
    if (params.q) qs.set('q', params.q);
    if (params.page) qs.set('page', String(params.page));
    if (params.limit) qs.set('limit', String(params.limit));
    return request<{ auditLogs: AuditLogEntry[]; total: number; page: number; totalPages: number }>(
      `/api/admin/audit?${qs.toString()}`
    );
  },

  adminListApiKeys: () => request<{ apiKeys: DeveloperApiKey[] }>('/api/admin/api-keys'),
  adminCreateApiKey: (payload: { name: string; scopes: string[]; rateLimitPerMin: number }) =>
    request<{ apiKey: DeveloperApiKey; plaintextKey: string }>('/api/admin/api-keys', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  adminUpdateApiKey: (id: string, status: 'active' | 'revoked') =>
    request<{ apiKey: DeveloperApiKey }>(`/api/admin/api-keys/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  adminDeleteApiKey: (id: string) =>
    request<{ ok: boolean }>(`/api/admin/api-keys/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  adminListWebhooks: () =>
    request<{ webhooks: WebhookEndpoint[]; deliveries: WebhookDelivery[] }>('/api/admin/webhooks'),
  adminCreateWebhook: (payload: { name: string; url: string; events: string[]; enabled?: boolean }) =>
    request<{ webhook: WebhookEndpoint; signingSecret: string }>('/api/admin/webhooks', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  adminToggleWebhook: (id: string, enabled: boolean) =>
    request<{ webhook: WebhookEndpoint }>(`/api/admin/webhooks/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ enabled }),
    }),
  adminDeleteWebhook: (id: string) =>
    request<{ ok: boolean }>(`/api/admin/webhooks/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  adminTestWebhook: (id: string) =>
    request<{ delivery: WebhookDelivery }>(`/api/admin/webhooks/${encodeURIComponent(id)}/test`, {
      method: 'POST',
    }),
  adminRetryWebhookDelivery: (deliveryId: string) =>
    request<{ delivery: WebhookDelivery }>(`/api/admin/webhooks/deliveries/${encodeURIComponent(deliveryId)}/retry`, {
      method: 'POST',
    }),

  adminUpdateSettings: (payload: Partial<SiteSettingsConfig>) =>
    request<{ siteSettings: SiteSettingsConfig }>('/api/admin/settings', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  adminListWaitlist: () =>
    request<{ subscribers: WaitlistSubscriber[]; total: number }>('/api/admin/waitlist'),
  adminDeleteWaitlist: (id: string) =>
    request<{ ok: boolean; deletedEmail: string }>(`/api/admin/waitlist/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  adminListWaitlistBroadcasts: () =>
    request<{
      broadcasts: WaitlistBroadcastRecord[];
      resendConfigured: boolean;
      subscriberCount: number;
    }>('/api/admin/waitlist/broadcasts'),
  adminPreviewWaitlistBroadcast: (payload: {
    subject: string;
    heading: string;
    body: string;
    ctaLabel?: string;
    ctaUrl?: string;
    couponCode?: string | null;
  }) =>
    request<{ html: string; couponCode: string | null }>('/api/admin/waitlist/broadcast/preview', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  adminTestWaitlistBroadcast: (payload: {
    subject: string;
    heading: string;
    body: string;
    ctaLabel?: string;
    ctaUrl?: string;
    couponCode?: string | null;
    toEmail?: string;
  }) =>
    request<{ ok: boolean; toEmail: string }>('/api/admin/waitlist/broadcast/test', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  adminSendWaitlistBroadcast: (payload: {
    subject: string;
    heading: string;
    body: string;
    ctaLabel?: string;
    ctaUrl?: string;
    couponCode?: string | null;
  }) =>
    request<{ broadcast: WaitlistBroadcastRecord }>('/api/admin/waitlist/broadcast/send', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  adminPruneMaintenance: (trimUsageOlderThanDays?: number) =>
    request<{ prunedSessions: number; prunedOtps: number; prunedUsage: number }>('/api/admin/maintenance/prune', {
      method: 'POST',
      body: JSON.stringify(trimUsageOlderThanDays ? { trimUsageOlderThanDays } : {}),
    }),

  adminListBackups: () => request<{ backups: BackupSummary[] }>('/api/admin/backups'),
  adminCreateBackup: () => request<{ backup: BackupSummary }>('/api/admin/backups', { method: 'POST' }),
  adminRestoreBackup: (id: string, passcode: string, confirm: 'RESTORE') =>
    request<{ ok: boolean; restoredFrom: string }>(`/api/admin/backups/${encodeURIComponent(id)}/restore`, {
      method: 'POST',
      body: JSON.stringify({ passcode, confirm }),
    }),
  adminDeleteBackup: (id: string) =>
    request<{ ok: boolean }>(`/api/admin/backups/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  adminDownloadBackup: async (backupId?: string) => {
    const headers: Record<string, string> = {};
    if (authToken) headers.Authorization = `Bearer ${authToken}`;
    const path = backupId ? `/api/admin/backups/${encodeURIComponent(backupId)}/download` : '/api/admin/backup';
    const res = await fetch(path, { headers, credentials: 'include' });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || `Backup failed with status ${res.status}`);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aahora-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  getProjects: () => request<{ projects: SavedProject[] }>('/api/projects'),
  saveProject: (payload: {
    toolId: string;
    title: string;
    category: ToolCategoryId;
    payloadSummary: string;
    data: string;
  }) =>
    request<{ project: SavedProject }>('/api/projects', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteProject: (id: string) =>
    request<{ ok: boolean }>(`/api/projects/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  toggleFavorite: (toolId: string) =>
    request<{ favorites: string[] }>('/api/favorites/toggle', {
      method: 'POST',
      body: JSON.stringify({ toolId }),
    }),

  getUsage: () => request<{ usage: UsageLogEntry[] }>('/api/usage'),
  logUsage: (payload: {
    toolId: string;
    toolName: string;
    processing: 'browser' | 'server' | 'hybrid';
    durationMs?: number;
    status?: 'ok' | 'error';
  }) =>
    request<{ ok: boolean }>('/api/usage', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getPaymentConfig: () => request<PaymentSettings>('/api/payments/config'),
  getMyPayments: () => request<{ orders: PaymentOrder[] }>('/api/payments/my'),
  checkCoupon: (plan: 'pro' | 'business', billingCycle: 'monthly' | 'annual', couponCode: string) =>
    request<{
      valid: boolean;
      code: string;
      type: 'percentage' | 'fixed_usd';
      value: number;
      planRestriction: 'all' | 'pro' | 'business';
      isFree: boolean;
      originalUsd: number;
      discountUsd: number;
      finalUsd: number;
      finalPkr: number;
    }>('/api/payments/check-coupon', {
      method: 'POST',
      body: JSON.stringify({ plan, billingCycle, couponCode }),
    }),
  createPaymentIntent: (
    plan: 'pro' | 'business',
    billingCycle: 'monthly' | 'annual',
    couponCode?: string,
    paymentMethod?: PaymentOrder['paymentMethod']
  ) =>
    request<{
      order: PaymentOrder;
      paymentAccount: PaymentSettings;
      activated?: boolean;
      user?: UserProfile;
    }>('/api/payments/create-intent', {
      method: 'POST',
      body: JSON.stringify({
        plan,
        billingCycle,
        ...(couponCode ? { couponCode } : {}),
        ...(paymentMethod ? { paymentMethod } : {}),
      }),
    }),
  submitPaymentProof: (payload: {
    orderId: string;
    tid: string;
    senderAccount?: string;
    note?: string;
    paymentMethod?: PaymentOrder['paymentMethod'];
  }) =>
    request<{ order: PaymentOrder; autoVerified: boolean; user: UserProfile }>('/api/payments/submit-proof', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getPaymentStatus: (orderId: string) =>
    request<{ order: PaymentOrder; user: UserProfile }>(`/api/payments/${encodeURIComponent(orderId)}/status`),

  changeSubscription: (plan: PlanTier, billingCycle: 'monthly' | 'annual') =>
    request<{ user: UserProfile; note: string }>('/api/subscription/change', {
      method: 'POST',
      body: JSON.stringify({ plan, billingCycle }),
    }),

  submitSupport: (payload: {
    name: string;
    email: string;
    subject: string;
    message: string;
    category?: 'general' | 'billing' | 'bug' | 'feature' | 'account';
    priority?: 'low' | 'medium' | 'high' | 'urgent';
  }) =>
    request<{ ticketId: string; status: string }>('/api/support', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  subscribeWaitlist: (email: string, source = 'coming_soon') =>
    request<{ ok: boolean; alreadySubscribed: boolean; message: string }>('/api/waitlist', {
      method: 'POST',
      body: JSON.stringify({ email, source }),
    }),

  dnsLookup: (domain: string, type: 'A' | 'AAAA' | 'MX' | 'TXT' | 'CNAME' | 'NS') =>
    request<{ domain: string; type: string; durationMs: number; records: unknown }>('/api/network/dns', {
      method: 'POST',
      body: JSON.stringify({ domain, type }),
    }),

  httpInspect: (url: string) =>
    request<{
      finalUrl: string;
      status: number;
      statusText: string;
      durationMs: number;
      byteLength: number;
      truncated: boolean;
      headers: Record<string, string>;
      redirects: Array<{ url: string; status: number }>;
      seo: {
        title: string;
        description: string;
        canonical: string;
        ogTitle: string;
        ogDescription: string;
        ogImage: string;
        twitterCard: string;
        robotsMeta: string;
        h1Count: number;
        wordCount: number;
      };
      bodyPreview: string;
    }>('/api/network/http-inspect', {
      method: 'POST',
      body: JSON.stringify({ url }),
    }),

  apiProxy: (payload: {
    url: string;
    method: string;
    headers?: Record<string, string>;
    body?: string;
  }) =>
    request<{
      finalUrl: string;
      status: number;
      statusText: string;
      durationMs: number;
      headers: Record<string, string>;
      bodyText: string;
      byteLength: number;
      truncated: boolean;
      redirects: Array<{ url: string; status: number }>;
    }>('/api/network/api-proxy', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // --- AAHORA Humanizer Studio ---
  getHumanizerStatus: () => request<HumanizerProviderStatus>('/api/humanizer/status'),

  humanizeText: (payload: { text: string; controls?: Partial<HumanizerControls> }, signal?: AbortSignal) =>
    request<{
      transformedText: string;
      chunksProcessed: number;
      provider: string;
      model: string;
      durationMs: number;
      integrity: HumanizerIntegrityReport;
    }>('/api/humanizer/text', {
      method: 'POST',
      body: JSON.stringify(payload),
      signal,
    }),

  humanizeTextStream: async (
    payload: { text: string; controls?: Partial<HumanizerControls> },
    handlers: {
      onStart?: (data: { provider?: string; model?: string }) => void;
      onProgress?: (data: { chunkIndex: number; totalChunks: number; percent: number; partialText: string }) => void;
      signal?: AbortSignal;
    }
  ): Promise<{
    transformedText: string;
    chunksProcessed: number;
    provider: string;
    model: string;
    durationMs: number;
    integrity: HumanizerIntegrityReport;
  }> => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (authToken) headers.Authorization = `Bearer ${authToken}`;
    const res = await fetch('/api/humanizer/text', {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify({ ...payload, stream: true }),
      signal: handlers.signal,
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      const err = new Error(data.error || `Request failed with status ${res.status}`) as Error & {
        status?: number;
        code?: string;
      };
      err.status = res.status;
      err.code = data.code;
      throw err;
    }
    if (!res.body) {
      throw new Error('Streaming response body unavailable.');
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let finalResult: {
      transformedText: string;
      chunksProcessed: number;
      provider: string;
      model: string;
      durationMs: number;
      integrity: HumanizerIntegrityReport;
    } | null = null;

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let sepIdx = buffer.indexOf('\n\n');
      while (sepIdx !== -1) {
        const frame = buffer.slice(0, sepIdx);
        buffer = buffer.slice(sepIdx + 2);
        let eventName = 'message';
        let dataLine = '';
        for (const line of frame.split('\n')) {
          if (line.startsWith('event:')) eventName = line.slice(6).trim();
          else if (line.startsWith('data:')) dataLine += line.slice(5).trim();
        }
        if (dataLine) {
          const parsed = JSON.parse(dataLine);
          if (eventName === 'start') handlers.onStart?.(parsed);
          else if (eventName === 'progress') handlers.onProgress?.(parsed);
          else if (eventName === 'done') finalResult = parsed;
          else if (eventName === 'error') {
            const err = new Error(parsed.error || 'Transformation failed.') as Error & {
              status?: number;
              code?: string;
            };
            err.status = parsed.status || 500;
            err.code = parsed.code;
            throw err;
          }
        }
        sepIdx = buffer.indexOf('\n\n');
      }
    }
    if (!finalResult) {
      throw new Error('Transformation stream ended before completion.');
    }
    return finalResult;
  },

  uploadHumanizerPdf: (payload: {
    fileName: string;
    bytes: Uint8Array;
    mode?: HumanizerControls['mode'];
    onProgress?: (percent: number) => void;
    timeoutMs?: number;
  }): Promise<{ job: HumanizerJobSummary }> =>
    new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/humanizer/jobs', true);
      xhr.withCredentials = true;
      xhr.timeout = payload.timeoutMs ?? 60_000;
      xhr.setRequestHeader('Content-Type', 'application/pdf');
      xhr.setRequestHeader('X-File-Name', encodeURIComponent(payload.fileName || 'document.pdf'));
      if (payload.mode) xhr.setRequestHeader('X-Humanizer-Mode', payload.mode);
      if (authToken) xhr.setRequestHeader('Authorization', `Bearer ${authToken}`);

      xhr.upload.onprogress = (ev) => {
        if (ev.lengthComputable && ev.total > 0) {
          payload.onProgress?.(Math.min(100, Math.round((ev.loaded / ev.total) * 100)));
        }
      };

      xhr.ontimeout = () => {
        const err = new Error('Upload timed out. Check your internet connection or try a smaller PDF.') as Error & {
          status?: number;
          code?: string;
        };
        err.status = 408;
        err.code = 'UPLOAD_TIMEOUT';
        reject(err);
      };

      xhr.onerror = () => {
        const err = new Error('Network error while uploading PDF. Please try again.') as Error & {
          code?: string;
        };
        err.code = 'UPLOAD_NETWORK_ERROR';
        reject(err);
      };

      xhr.onload = () => {
        const rawText = xhr.responseText || '';
        let data: { job?: HumanizerJobSummary; error?: string; code?: string } = {};
        let parsedJson = false;
        if (rawText) {
          try {
            data = JSON.parse(rawText);
            parsedJson = true;
          } catch {
            parsedJson = false;
          }
        }
        if (xhr.status < 200 || xhr.status >= 300) {
          const errMsg =
            (parsedJson && data.error) ||
            (xhr.status === 413
              ? 'PDF exceeds the server upload limit. Try a smaller file.'
              : `Upload failed with status ${xhr.status}.`);
          const err = new Error(errMsg) as Error & { status?: number; code?: string };
          err.status = xhr.status;
          if (parsedJson && data.code) err.code = data.code;
          reject(err);
          return;
        }
        if (!parsedJson || !data.job || !data.job.id) {
          reject(new Error('Server did not return a valid PDF job record. Please refresh and try again.'));
          return;
        }
        resolve({ job: data.job });
      };

      xhr.send(new Blob([payload.bytes.slice()], { type: 'application/pdf' }));
    }),

  listHumanizerJobs: () => request<{ jobs: HumanizerJobSummary[] }>('/api/humanizer/jobs'),

  getHumanizerJob: (jobId: string, accessToken?: string) =>
    request<{ job: HumanizerJobSummary; report?: HumanizerPdfValidationReport }>(
      `/api/humanizer/jobs/${encodeURIComponent(jobId)}`,
      { headers: accessToken ? { 'X-Humanizer-Token': accessToken } : {} }
    ),

  transformHumanizerPdfBlocksStream: async (
    jobId: string,
    payload: {
      blocks: Array<{ id: string; text: string; kind: string }>;
      controls?: Partial<HumanizerControls>;
    },
    options: {
      accessToken?: string;
      signal?: AbortSignal;
      onProgress?: (data: { doneCount: number; total: number; blockId: string; percent: number }) => void;
    } = {}
  ): Promise<{
    results: Array<{ id: string; transformedText: string; error?: string }>;
    provider: string;
    model: string;
    durationMs: number;
  }> => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (authToken) headers.Authorization = `Bearer ${authToken}`;
    if (options.accessToken) headers['X-Humanizer-Token'] = options.accessToken;

    // Protect against stalled proxy/SSE streams with a rolling 90s idle timeout
    const internalAbort = new AbortController();
    let timedOut = false;
    let idleTimer: ReturnType<typeof setTimeout> | null = null;
    const resetIdleTimer = () => {
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(() => {
        timedOut = true;
        internalAbort.abort();
      }, 90_000);
    };
    const onExternalAbort = () => internalAbort.abort();
    options.signal?.addEventListener('abort', onExternalAbort, { once: true });
    resetIdleTimer();

    try {
      const res = await fetch(`/api/humanizer/jobs/${encodeURIComponent(jobId)}/transform-blocks`, {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({ ...payload, stream: true }),
        signal: internalAbort.signal,
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        const err = new Error(data.error || `Request failed with status ${res.status}`) as Error & {
          status?: number;
          code?: string;
        };
        err.status = res.status;
        err.code = data.code;
        throw err;
      }
      if (!res.body) {
        throw new Error('Streaming response body unavailable.');
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let finalResult: {
        results: Array<{ id: string; transformedText: string; error?: string }>;
        provider: string;
        model: string;
        durationMs: number;
      } | null = null;

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        resetIdleTimer();
        buffer += decoder.decode(value, { stream: true });
        let sepIdx = buffer.indexOf('\n\n');
        while (sepIdx !== -1) {
          const frame = buffer.slice(0, sepIdx);
          buffer = buffer.slice(sepIdx + 2);
          let eventName = 'message';
          let dataLine = '';
          for (const line of frame.split('\n')) {
            if (line.startsWith('event:')) eventName = line.slice(6).trim();
            else if (line.startsWith('data:')) dataLine += line.slice(5).trim();
          }
          if (dataLine) {
            const parsed = JSON.parse(dataLine);
            if (eventName === 'progress') options.onProgress?.(parsed);
            else if (eventName === 'done') finalResult = parsed;
            else if (eventName === 'error') {
              const err = new Error(parsed.error || 'PDF transformation failed.') as Error & {
                status?: number;
                code?: string;
              };
              err.status = parsed.status || 500;
              err.code = parsed.code;
              throw err;
            }
          }
          sepIdx = buffer.indexOf('\n\n');
        }
      }
      if (!finalResult) {
        throw new Error('PDF transformation stream ended before completion.');
      }
      return finalResult;
    } catch (err) {
      if (timedOut) {
        const timeoutErr = new Error('Server transformation timed out after 90 seconds. Please retry with fewer pages.') as Error & {
          code?: string;
        };
        timeoutErr.code = 'STREAM_TIMEOUT';
        throw timeoutErr;
      }
      throw err;
    } finally {
      if (idleTimer) clearTimeout(idleTimer);
      options.signal?.removeEventListener('abort', onExternalAbort);
    }
  },

  saveProcessedHumanizerPdf: async (
    jobId: string,
    payload: {
      bytes?: Uint8Array;
      pdfBase64?: string;
      report?: HumanizerPdfValidationReport;
      pagesProcessed?: number;
      warningsCount?: number;
    },
    accessToken?: string
  ): Promise<{ job: HumanizerJobSummary }> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 60_000);
    try {
      if (payload.bytes) {
        const headers: Record<string, string> = { 'Content-Type': 'application/pdf' };
        if (authToken) headers.Authorization = `Bearer ${authToken}`;
        if (accessToken) headers['X-Humanizer-Token'] = accessToken;
        if (typeof payload.pagesProcessed === 'number') {
          headers['X-Pages-Processed'] = String(payload.pagesProcessed);
        }
        if (typeof payload.warningsCount === 'number') {
          headers['X-Warnings-Count'] = String(payload.warningsCount);
        }
        const res = await fetch(`/api/humanizer/jobs/${encodeURIComponent(jobId)}/processed`, {
          method: 'PUT',
          credentials: 'include',
          headers,
          body: new Blob([payload.bytes.slice()], { type: 'application/pdf' }),
          signal: controller.signal,
        });
        const raw = await res.text();
        let parsed: { job?: HumanizerJobSummary; error?: string } = {};
        try {
          parsed = raw ? JSON.parse(raw) : {};
        } catch {
          parsed = {};
        }
        if (!res.ok || !parsed.job) {
          throw new Error(parsed.error || `Failed to save processed PDF (HTTP ${res.status}).`);
        }
        if (payload.report) {
          void fetch(`/api/humanizer/jobs/${encodeURIComponent(jobId)}/report`, {
            method: 'PUT',
            credentials: 'include',
            headers: {
              'Content-Type': 'application/json',
              ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
              ...(accessToken ? { 'X-Humanizer-Token': accessToken } : {}),
            },
            body: JSON.stringify({ report: payload.report }),
          }).catch(() => {});
        }
        return { job: parsed.job };
      }

      return await request<{ job: HumanizerJobSummary }>(`/api/humanizer/jobs/${encodeURIComponent(jobId)}/processed`, {
        method: 'PUT',
        headers: accessToken ? { 'X-Humanizer-Token': accessToken } : {},
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  },

  cancelHumanizerJob: (jobId: string, accessToken?: string) =>
    request<{ ok: boolean; job: HumanizerJobSummary }>(`/api/humanizer/jobs/${encodeURIComponent(jobId)}/cancel`, {
      method: 'POST',
      headers: accessToken ? { 'X-Humanizer-Token': accessToken } : {},
    }),

  deleteHumanizerJob: (jobId: string, accessToken?: string) =>
    request<{ ok: boolean }>(`/api/humanizer/jobs/${encodeURIComponent(jobId)}`, {
      method: 'DELETE',
      headers: accessToken ? { 'X-Humanizer-Token': accessToken } : {},
    }),

  adminGetHumanizer: () =>
    request<{
      settings: HumanizerAdminSettings;
      stats: HumanizerUsageStats;
      provider: {
        configured: boolean;
        activeProvider: 'builtin_free' | 'gemini' | 'openai' | 'none';
        providerLabel: string;
        model: string | null;
        ocrSupport: 'detection_only';
        disclosure: string;
      };
      activeTempJobs: number;
      recentJobs: HumanizerJobSummary[];
    }>('/api/admin/humanizer'),

  adminUpdateHumanizer: (patch: Partial<HumanizerAdminSettings>) =>
    request<{ settings: HumanizerAdminSettings }>('/api/admin/humanizer', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  adminCleanupHumanizer: (forceAll = false) =>
    request<{ ok: boolean; removedJobs: number; removedFiles: number }>('/api/admin/humanizer/cleanup', {
      method: 'POST',
      body: JSON.stringify({ forceAll }),
    }),
};
