export type ToolCategoryId =
  | 'developer'
  | 'pdf'
  | 'image'
  | 'text'
  | 'converter'
  | 'seo'
  | 'network'
  | 'data'
  | 'qr'
  | 'productivity';

export type ProcessingMode = 'browser' | 'server' | 'hybrid';
export type PlanTier = 'free' | 'pro' | 'business';

export interface ToolCategoryMeta {
  id: ToolCategoryId;
  name: string;
  shortName: string;
  description: string;
  icon: string;
}

export interface ToolDefinition {
  id: string;
  name: string;
  category: ToolCategoryId;
  subcategory: string;
  description: string;
  keywords: string[];
  icon: string;
  route: string;
  processing: ProcessingMode;
  tier: PlanTier;
  popular?: boolean;
  isNew?: boolean;
  dailyLimitFree: number;
  seoTitle: string;
  seoDescription: string;
  howTo: string[];
}

export interface PlanDefinition {
  id: PlanTier;
  name: string;
  audience: string;
  priceMonthly: number;
  priceAnnual: number;
  dailyOperations: number;
  maxUploadMb: number;
  storageMb?: number;
  batchLimit: number;
  features: string[];
}

export type AdminRoleId =
  | 'super_owner'
  | 'administrator'
  | 'support_agent'
  | 'finance_manager'
  | 'content_manager'
  | 'technical_operator'
  | 'readonly_analyst';

export type AdminPermission =
  | 'analytics.read'
  | 'users.manage'
  | 'users.delete'
  | 'tools.manage'
  | 'billing.manage'
  | 'coupons.manage'
  | 'seo.manage'
  | 'marketing.manage'
  | 'support.manage'
  | 'system.manage'
  | 'security.manage'
  | 'webhooks.manage'
  | 'settings.manage'
  | 'backup.manage';

export interface AdminUserNote {
  id: string;
  author: string;
  note: string;
  createdAt: string;
}

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  avatarUrl?: string;
  authProviders?: Array<'password' | 'google'>;
  googleLinked?: boolean;
  hasPassword?: boolean;
  role: 'user' | 'admin';
  adminRole?: AdminRoleId;
  permissions?: AdminPermission[];
  plan: PlanTier;
  billingCycle: 'monthly' | 'annual';
  planExpiresAt?: string | null;
  emailVerified?: boolean;
  banned?: boolean;
  banReason?: string;
  bannedAt?: string;
  lastLoginAt?: string;
  adminNotes?: AdminUserNote[];
  twoFactorEnabled?: boolean;
  createdAt: string;
  favorites: string[];
  storageUsedBytes: number;
}

export type PaymentOrderStatus = 'awaiting_payment' | 'submitted' | 'verified' | 'rejected' | 'expired' | 'refunded';
export type PaymentMethodId = 'nayapay' | 'raast' | 'jazzcash' | 'easypaisa' | 'bank';

export interface PaymentOrder {
  id: string;
  referenceCode: string;
  userId: string;
  userEmail: string;
  userName: string;
  plan: 'pro' | 'business';
  billingCycle: 'monthly' | 'annual';
  paymentMethod?: PaymentMethodId;
  amountUsd: number;
  amountPkr: number;
  couponCode?: string;
  discountUsd?: number;
  tid: string;
  tidLast11?: string;
  senderAccount: string;
  paymentNote: string;
  status: PaymentOrderStatus;
  matchedGmailEventId?: string;
  verifiedBy?: 'gmail_apps_script' | 'gateway' | 'admin' | 'coupon';
  verifiedAt?: string;
  rejectionReason?: string;
  refundReason?: string;
  refundedAt?: string;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
}

export interface GmailPaymentEvent {
  id: string;
  gmailMessageId: string;
  from: string;
  subject: string;
  receivedAt: string;
  extractedAmountPkr: number | null;
  extractedTid: string;
  extractedTidLast11?: string;
  extractedReference: string;
  extractedSender: string;
  snippet: string;
  matchStatus: 'matched' | 'unmatched' | 'duplicate' | 'ping';
  matchedOrderId?: string;
  matchedUserEmail?: string;
  createdAt: string;
}

export interface PaymentSettings {
  accountName: string;
  accountNumber: string;
  nayapayId: string;
  iban?: string;
  pkrPerUsd: number;
  qrUrl: string;
  lastWebhookPingAt?: string | null;
  lastWebhookStatus?: string | null;
}

export interface SavedProject {
  id: string;
  userId: string;
  toolId: string;
  title: string;
  category: ToolCategoryId;
  payloadSummary: string;
  data: string;
  sizeBytes: number;
  updatedAt: string;
}

export interface UsageLogEntry {
  id: string;
  userId: string | null;
  toolId: string;
  toolName: string;
  processing: ProcessingMode;
  durationMs: number;
  status: 'ok' | 'error';
  createdAt: string;
}

export type AnnouncementSeverity = 'info' | 'update' | 'promo' | 'maintenance';
export type AnnouncementDisplayType = 'banner' | 'card' | 'popup' | 'both';
export type DisplayFrequency = 'always' | 'once_session' | 'once_day' | 'once_ever';

export interface AnnouncementItem {
  id: string;
  title: string;
  body: string;
  severity: AnnouncementSeverity;
  displayType?: AnnouncementDisplayType;
  badgeLabel?: string;
  imageUrl?: string;
  ctaLabel?: string;
  ctaUrl?: string;
  secondaryCtaLabel?: string;
  secondaryCtaUrl?: string;
  delaySeconds?: number;
  frequency?: DisplayFrequency;
  dismissible?: boolean;
  active?: boolean;
  startsAt?: string | null;
  expiresAt?: string | null;
  createdAt: string;
  updatedAt?: string;
}

export interface TicketReply {
  id: string;
  author: string;
  role: 'user' | 'admin';
  body: string;
  internal?: boolean;
  createdAt: string;
}

export interface SupportTicket {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  category?: 'general' | 'billing' | 'bug' | 'feature' | 'account';
  priority?: 'low' | 'medium' | 'high' | 'urgent';
  status: 'open' | 'in_progress' | 'waiting_user' | 'resolved' | 'closed';
  assignedTo?: string;
  updatedAt?: string;
  replies?: TicketReply[];
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  actor: string;
  action: string;
  target: string;
  result?: 'ok' | 'error';
  createdAt: string;
}

export interface JobRecord {
  id: string;
  userId: string | null;
  toolId: string;
  status: 'queued' | 'running' | 'completed' | 'failed';
  progress: number;
  summary: string;
  createdAt: string;
  completedAt?: string;
}

export interface ToolOverrideConfig {
  enabled?: boolean;
  hidden?: boolean;
  maintenance?: boolean;
  tier?: PlanTier;
  category?: ToolCategoryId;
  description?: string;
  dailyLimitFree?: number;
  maxUploadMb?: number;
}

export interface CouponCode {
  id: string;
  code: string;
  type: 'percentage' | 'fixed_usd';
  value: number;
  maxUses: number;
  usedCount: number;
  perUserLimit: number;
  planRestriction: 'all' | 'pro' | 'business';
  trialDurationDays?: number | null;
  expiresAt: string | null;
  active: boolean;
  createdAt: string;
}

export interface SeoPageMeta {
  path: string;
  title: string;
  description: string;
  canonical?: string;
  noindex?: boolean;
}

export interface SeoRedirectRule {
  id: string;
  fromPath: string;
  toPath: string;
  statusCode: 301 | 302;
  enabled: boolean;
  createdAt: string;
}

export interface SeoSettings {
  globalTitleSuffix: string;
  defaultOgImage: string;
  homeTitle: string;
  homeDescription: string;
  robotsExtraRules: string;
  customPages: SeoPageMeta[];
  redirects: SeoRedirectRule[];
}

export interface AdminNotification {
  id: string;
  category: 'registration' | 'payment' | 'failed_payment' | 'ticket' | 'security' | 'system' | 'subscription';
  title: string;
  body: string;
  read: boolean;
  targetSection?: AdminTabId;
  createdAt: string;
}

export interface DeveloperApiKey {
  id: string;
  name: string;
  prefix: string;
  scopes: string[];
  rateLimitPerMin: number;
  status: 'active' | 'revoked';
  lastUsedAt?: string | null;
  usageCount: number;
  createdBy: string;
  createdAt: string;
}

export interface WebhookEndpoint {
  id: string;
  name: string;
  url: string;
  events: string[];
  enabled: boolean;
  secretPreview: string;
  createdAt: string;
}

export interface WebhookDelivery {
  id: string;
  webhookId: string;
  webhookName: string;
  event: string;
  url: string;
  statusCode: number | null;
  success: boolean;
  durationMs: number;
  responseSnippet: string;
  payload: string;
  createdAt: string;
}

export interface IpAccessRule {
  id: string;
  ip: string;
  mode: 'allow' | 'block';
  note: string;
  createdAt: string;
}

export interface LoginHistoryEntry {
  id: string;
  email: string;
  kind: 'user' | 'admin';
  success: boolean;
  ip: string;
  reason?: string;
  createdAt: string;
}

export interface ActiveSessionView {
  id: string;
  userId: string;
  userEmail: string;
  userName: string;
  isAdminSession: boolean;
  ip: string;
  userAgent: string;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  isCurrent: boolean;
}

export interface BackupSummary {
  id: string;
  filename: string;
  sizeBytes: number;
  checksumSha256: string;
  createdBy: string;
  createdAt: string;
  userCount: number;
  orderCount: number;
}

export interface WaitlistSubscriber {
  id: string;
  email: string;
  source?: string;
  createdAt: string;
}

export interface WaitlistBroadcastRecord {
  id: string;
  subject: string;
  heading: string;
  body: string;
  ctaLabel?: string;
  ctaUrl?: string;
  couponCode?: string;
  totalRecipients: number;
  sentCount: number;
  failedCount: number;
  skippedCount: number;
  status: 'completed' | 'partial' | 'failed';
  sentBy: string;
  errorSummary?: string;
  createdAt: string;
}

export interface SiteSettingsConfig {
  siteTitle: string;
  tagline?: string;
  maintenanceMode: boolean;
  maintenanceStartAt?: string | null;
  maintenanceEndAt?: string | null;
  maintenanceScheduledActive?: boolean;
  maintenanceTitle?: string;
  maintenanceMessage?: string;
  maintenanceEta?: string | null;
  maintenanceImageUrl?: string;
  maintenanceCtaLabel?: string;
  maintenanceCtaUrl?: string;
  maintenanceShowCountdown?: boolean;
  maintenanceAllowAdmins?: boolean;
  comingSoonMode?: boolean;
  comingSoonBadge?: string;
  comingSoonTitle?: string;
  comingSoonMessage?: string;
  comingSoonLaunchAt?: string | null;
  comingSoonAutoLaunchedAt?: string | null;
  comingSoonImageUrl?: string;
  comingSoonShowCountdown?: boolean;
  comingSoonShowWaitlist?: boolean;
  comingSoonWaitlistButtonLabel?: string;
  comingSoonWaitlistSuccessMessage?: string;
  comingSoonAllowAdmins?: boolean;
  comingSoonAllowPreview?: boolean;
  comingSoonCtaLabel?: string;
  comingSoonCtaUrl?: string;
  comingSoonHighlights?: string[];
  registrationOpen?: boolean;
  requireEmailVerification?: boolean;
  allowGuestTools?: boolean;
  showPricingNav?: boolean;
  cookieNoticeEnabled?: boolean;
  cookieNoticeText?: string;
  footerCopyright?: string;
  contactEmail?: string;
  supportPhone?: string;
  defaultLanguage?: string;
  defaultTimezone?: string;
  currencyDisplay?: string;
  maxUploadMbGlobal?: number;
  allowedFileTypes?: string;
  retentionDays?: number;
  privacySummary?: string;
  termsSummary?: string;
  cookiePolicySummary?: string;
  accentColor?: string;
  topBarEnabled?: boolean;
  topBarMessage?: string;
  topBarTone?: AnnouncementSeverity;
  topBarCtaLabel?: string;
  topBarCtaUrl?: string;
  topBarDismissible?: boolean;
  welcomePopupEnabled?: boolean;
  welcomePopupBadge?: string;
  welcomePopupTitle?: string;
  welcomePopupMessage?: string;
  welcomePopupImageUrl?: string;
  welcomePopupCtaLabel?: string;
  welcomePopupCtaUrl?: string;
  welcomePopupSecondaryLabel?: string;
  welcomePopupSecondaryUrl?: string;
  welcomePopupDelaySeconds?: number;
  welcomePopupFrequency?: DisplayFrequency;
  welcomePopupDismissible?: boolean;
  socialTwitter?: string;
  socialGithub?: string;
  socialLinkedin?: string;
  socialYoutube?: string;
}

export interface PublicConfig {
  plans: PlanDefinition[];
  disabledTools: string[];
  toolOverrides?: Record<string, ToolOverrideConfig>;
  announcements: AnnouncementItem[];
  siteTitle: string;
  maintenanceMode: boolean;
  comingSoonMode?: boolean;
  autoLaunchedAt?: string | null;
  serverNow?: string;
  siteSettings?: Partial<SiteSettingsConfig>;
  seoSettings?: Partial<SeoSettings>;
  analytics?: {
    gaMeasurementId?: string;
    gscVerification?: string;
    bingVerification?: string;
  };
}

export interface AdminUserSummary extends UserProfile {
  projectsCount: number;
  usageCount: number;
  activeSessions: number;
  ordersCount: number;
  totalSpentPkr: number;
}

export type AdminTabId =
  | 'overview'
  | 'analytics'
  | 'users'
  | 'tools'
  | 'billing'
  | 'payments'
  | 'plans'
  | 'coupons'
  | 'seo'
  | 'marketing'
  | 'announcements'
  | 'tickets'
  | 'system'
  | 'security'
  | 'audit'
  | 'integrations'
  | 'settings'
  | 'backups'
  | 'developer'
  | 'humanizer';

export type AppRoute =
  | { page: 'home' }
  | { page: 'tools'; category?: ToolCategoryId | 'all'; query?: string }
  | { page: 'tool'; toolId: string }
  | { page: 'pdf-studio' }
  | { page: 'humanizer-studio' }
  | { page: 'pricing' }
  | { page: 'auth'; mode: 'login' | 'register' | 'forgot' }
  | { page: 'dashboard'; tab?: 'overview' | 'projects' | 'history' | 'favorites' | 'billing' | 'settings' }
  | { page: 'admin'; tab?: AdminTabId }
  | { page: 'help' }
  | { page: 'contact' }
  | { page: 'privacy' }
  | { page: 'terms' }
  | { page: 'cookies' }
  | { page: 'deploy' }
  | { page: 'not-found'; path?: string };

// PDF Studio Types
export type StudioToolMode =
  | 'select'
  | 'edit-text'
  | 'text'
  | 'highlight'
  | 'underline'
  | 'strikethrough'
  | 'pen'
  | 'marker'
  | 'rect'
  | 'circle'
  | 'line'
  | 'arrow'
  | 'note'
  | 'callout'
  | 'stamp'
  | 'signature'
  | 'image'
  | 'form-text'
  | 'form-checkbox'
  | 'form-radio'
  | 'form-dropdown'
  | 'form-date';

export type StudioObjectType =
  | 'text'
  | 'highlight'
  | 'underline'
  | 'strikethrough'
  | 'pen'
  | 'rect'
  | 'circle'
  | 'line'
  | 'arrow'
  | 'note'
  | 'callout'
  | 'stamp'
  | 'image'
  | 'signature'
  | 'form-text'
  | 'form-checkbox'
  | 'form-radio'
  | 'form-dropdown'
  | 'form-date';

export interface StudioPoint {
  x: number;
  y: number;
}

export interface StudioObject {
  id: string;
  pageId: string;
  type: StudioObjectType;
  x: number; // PDF pt coordinates (origin top-left for UI convenience)
  y: number;
  width: number;
  height: number;
  rotation: number;
  opacity: number;
  text?: string;
  fontFamily?: 'Helvetica' | 'Times' | 'Courier';
  fontSize?: number;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  align?: 'left' | 'center' | 'right';
  lineHeight?: number;
  color: string;
  fillColor?: string;
  strokeWidth?: number;
  points?: StudioPoint[]; // freehand pen / marker / line
  imageDataUrl?: string;
  stampLabel?: string;
  // Form fields
  fieldName?: string;
  fieldValue?: string;
  checked?: boolean;
  options?: string[];
  required?: boolean;
}

export interface StudioPage {
  id: string;
  sourceDocId: string; // references original PDF bytes stored in docSources
  sourcePageIndex: number; // 0-based index in source PDF, or -1 for blank page
  width: number; // base PDF points
  height: number;
  rotation: number; // additional degrees: 0, 90, 180, 270
  isBlank?: boolean;
}

export interface StudioDocMetadata {
  title: string;
  author: string;
  subject: string;
  keywords: string;
}

export interface StudioTextEdit {
  id: string;
  pageId: string;
  origText: string;
  text: string;
  x: number;
  y: number;
  origX?: number;
  origY?: number;
  width: number;
  height: number;
  baselineOffset: number;
  fontFamily: 'Helvetica' | 'Times' | 'Courier';
  fontSize: number;
  bold: boolean;
  italic: boolean;
  color: string;
  bgColor: string;
  bgPatchDataUrl?: string;
  bgMode?: 'auto' | 'solid' | 'transparent';
  origWidth: number;
  origHeight: number;
}

export interface StudioDocument {
  id: string;
  name: string;
  sources: Record<string, string>; // sourceDocId -> base64 PDF bytes
  pages: StudioPage[];
  objects: StudioObject[];
  textEdits?: StudioTextEdit[];
  metadata: StudioDocMetadata;
  pageNumbers: {
    enabled: boolean;
    position: 'bottom-center' | 'bottom-right' | 'top-right';
    prefix: string;
    fontSize: number;
  };
  watermark: {
    enabled: boolean;
    mode?: 'text' | 'image';
    text: string;
    opacity: number;
    color: string;
    fontSize: number;
    fontFamily?: 'Helvetica' | 'Times' | 'Courier';
    angle?: number;
    position?: 'center' | 'tiled' | 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
    imageDataUrl?: string | null;
    imageScale?: number;
    pageScope?: 'all' | 'odd' | 'even' | 'first' | 'custom';
    pageRange?: string;
    tileDensity?: number;
  };
  flattenFormsOnExport: boolean;
  updatedAt: string;
}

export interface SavedSignature {
  id: string;
  label: string;
  dataUrl: string;
  createdAt: string;
}
