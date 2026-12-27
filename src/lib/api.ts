import type {
  AnnouncementItem,
  JobRecord,
  PlanDefinition,
  PlanTier,
  PublicConfig,
  SavedProject,
  SupportTicket,
  ToolCategoryId,
  UsageLogEntry,
  UserProfile,
} from '../types/toolnova';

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
  const res = await fetch(path, { ...init, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed with status ${res.status}`);
  }
  return data as T;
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

  register: (payload: { name: string; email: string; password: string }) =>
    request<{ token: string; user: UserProfile }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  login: (payload: { email: string; password: string }) =>
    request<{ token: string; user: UserProfile }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  logout: () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),
  me: () => request<{ user: UserProfile }>('/api/auth/me'),
  updateProfile: (name: string) =>
    request<{ user: UserProfile }>('/api/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify({ name }),
    }),
  changePassword: (currentPassword: string, newPassword: string) =>
    request<{ ok: boolean }>('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    }),

  adminStatus: () => request<{ available: boolean }>('/api/admin/status'),
  adminClaim: (passcode: string, email: string) =>
    request<{ token: string; user: UserProfile }>('/api/admin/claim', {
      method: 'POST',
      body: JSON.stringify({ passcode, email }),
    }),
  adminOverview: () =>
    request<{
      stats: {
        totalUsers: number;
        proUsers: number;
        businessUsers: number;
        totalProjects: number;
        totalOperations: number;
        openTickets: number;
        disabledToolsCount: number;
        activeJobs: number;
      };
      topTools: Array<{ toolId: string; count: number }>;
      users: UserProfile[];
      plans: PlanDefinition[];
      disabledTools: string[];
      announcements: AnnouncementItem[];
      tickets: SupportTicket[];
      auditLogs: Array<{ id: string; actor: string; action: string; target: string; createdAt: string }>;
      jobs: JobRecord[];
      siteSettings: { siteTitle: string; maintenanceMode: boolean };
      system: {
        arch: string;
        platform: string;
        nodeVersion: string;
        uptimeSec: number;
        memoryRssMb: number;
        maxConcurrentJobs: number;
      };
    }>('/api/admin/overview'),
  adminToggleTool: (toolId: string, enabled: boolean) =>
    request<{ disabledTools: string[] }>(`/api/admin/tools/${encodeURIComponent(toolId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ enabled }),
    }),
  adminUpdatePlan: (
    planId: PlanTier,
    payload: Partial<Pick<PlanDefinition, 'priceMonthly' | 'priceAnnual' | 'dailyOperations' | 'maxUploadMb' | 'storageMb'>>
  ) =>
    request<{ plans: PlanDefinition[] }>(`/api/admin/plans/${planId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  adminCreateAnnouncement: (payload: { title: string; body: string; severity: 'info' | 'update' | 'maintenance' }) =>
    request<{ announcement: AnnouncementItem }>('/api/admin/announcements', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  adminDeleteAnnouncement: (id: string) =>
    request<{ ok: boolean }>(`/api/admin/announcements/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  adminUpdateTicket: (id: string, status: SupportTicket['status']) =>
    request<{ ticket: SupportTicket }>(`/api/admin/tickets/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  adminUpdateSettings: (payload: { siteTitle?: string; maintenanceMode?: boolean }) =>
    request<{ siteSettings: { siteTitle: string; maintenanceMode: boolean } }>('/api/admin/settings', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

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

  changeSubscription: (plan: PlanTier, billingCycle: 'monthly' | 'annual') =>
    request<{ user: UserProfile; note: string }>('/api/subscription/change', {
      method: 'POST',
      body: JSON.stringify({ plan, billingCycle }),
    }),

  submitSupport: (payload: { name: string; email: string; subject: string; message: string }) =>
    request<{ ticketId: string; status: string }>('/api/support', {
      method: 'POST',
      body: JSON.stringify(payload),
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
};
