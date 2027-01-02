import type { Request } from 'express';
import type {
  AdminNotification,
  AdminPermission,
  AdminRoleId,
  AdminUserNote,
  CouponCode,
  IpAccessRule,
  LoginHistoryEntry,
  SeoSettings,
  SiteSettingsConfig,
  TicketReply,
  ToolOverrideConfig,
  WaitlistBroadcastRecord,
  WaitlistSubscriber,
  WebhookDelivery,
} from '../src/types/toolnova.ts';
import type {
  HumanizerAdminSettings,
  HumanizerJobSummary,
  HumanizerUsageStats,
} from '../src/types/humanizer.ts';

export interface StoredUser {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
  googleId?: string;
  authProviders?: Array<'password' | 'google'>;
  avatarUrl?: string;
  googleLinkedAt?: string;
  deletedAt?: string;
  role: 'user' | 'admin';
  adminRole?: AdminRoleId;
  permissions?: AdminPermission[];
  plan: 'free' | 'pro' | 'business';
  billingCycle: 'monthly' | 'annual';
  planExpiresAt?: string | null;
  planExpiryReminderSentFor?: string | null;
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

export interface StoredSession {
  id?: string;
  token: string;
  userId: string;
  ip?: string;
  userAgent?: string;
  createdAt: string;
  lastSeenAt?: string;
  expiresAt: string;
  isAdminSession?: boolean;
  authMethod?: 'password' | 'google' | 'admin';
}

export interface StoredPlan {
  id: 'free' | 'pro' | 'business';
  name: string;
  audience: string;
  priceMonthly: number;
  priceAnnual: number;
  dailyOperations: number;
  maxUploadMb: number;
  storageMb: number;
  batchLimit: number;
  features: string[];
}

export interface StoredProject {
  id: string;
  userId: string;
  toolId: string;
  title: string;
  category: string;
  payloadSummary: string;
  data: string;
  sizeBytes: number;
  updatedAt: string;
}

export interface StoredUsage {
  id: string;
  userId: string | null;
  toolId: string;
  toolName: string;
  processing: 'browser' | 'server' | 'hybrid';
  durationMs: number;
  status: 'ok' | 'error';
  createdAt: string;
}

export interface StoredAnnouncement {
  id: string;
  title: string;
  body: string;
  severity: 'info' | 'update' | 'promo' | 'maintenance';
  displayType?: 'banner' | 'card' | 'popup' | 'both';
  badgeLabel?: string;
  imageUrl?: string;
  ctaLabel?: string;
  ctaUrl?: string;
  secondaryCtaLabel?: string;
  secondaryCtaUrl?: string;
  delaySeconds?: number;
  frequency?: 'always' | 'once_session' | 'once_day' | 'once_ever';
  dismissible?: boolean;
  active?: boolean;
  startsAt?: string | null;
  expiresAt?: string | null;
  createdAt: string;
  updatedAt?: string;
}

export interface StoredTicket {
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

export interface StoredAudit {
  id: string;
  actor: string;
  action: string;
  target: string;
  result?: 'ok' | 'error';
  createdAt: string;
}

export interface StoredJob {
  id: string;
  userId: string | null;
  toolId: string;
  status: 'queued' | 'running' | 'completed' | 'failed';
  progress: number;
  summary: string;
  createdAt: string;
  completedAt?: string;
}

export interface PendingRegistration {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  otpHash: string;
  attempts: number;
  lastSentAt: string;
  expiresAt: string;
  createdAt: string;
}

export interface StoredPaymentOrder {
  id: string;
  referenceCode: string;
  userId: string;
  userEmail: string;
  userName: string;
  plan: 'pro' | 'business';
  billingCycle: 'monthly' | 'annual';
  paymentMethod?: 'nayapay' | 'raast' | 'jazzcash' | 'easypaisa' | 'bank';
  amountUsd: number;
  amountPkr: number;
  couponCode?: string;
  discountUsd?: number;
  tid: string;
  tidLast11?: string;
  senderAccount: string;
  paymentNote: string;
  status: 'awaiting_payment' | 'submitted' | 'verified' | 'rejected' | 'expired' | 'refunded';
  matchedGmailEventId?: string;
  verifiedBy?: 'gmail_apps_script' | 'admin' | 'coupon';
  verifiedAt?: string;
  rejectionReason?: string;
  refundReason?: string;
  refundedAt?: string;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
}

export interface StoredGmailEvent {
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

export interface StoredPaymentSettings {
  accountName: string;
  accountNumber: string;
  nayapayId: string;
  iban?: string;
  pkrPerUsd: number;
  qrUrl: string;
  lastWebhookPingAt?: string | null;
  lastWebhookStatus?: string | null;
}

export interface StoredApiKey {
  id: string;
  name: string;
  prefix: string;
  keyHash: string;
  scopes: string[];
  rateLimitPerMin: number;
  status: 'active' | 'revoked';
  lastUsedAt?: string | null;
  usageCount: number;
  createdBy: string;
  createdAt: string;
}

export interface StoredWebhook {
  id: string;
  name: string;
  url: string;
  events: string[];
  enabled: boolean;
  secret: string;
  secretPreview: string;
  createdAt: string;
}

export interface StoredBackupRecord {
  id: string;
  filename: string;
  sizeBytes: number;
  checksumSha256: string;
  createdBy: string;
  createdAt: string;
  userCount: number;
  orderCount: number;
  snapshotJson: string;
}

export interface DataStore {
  users: StoredUser[];
  sessions: StoredSession[];
  pendingRegistrations: PendingRegistration[];
  paymentOrders: StoredPaymentOrder[];
  gmailEvents: StoredGmailEvent[];
  seenGmailMessageIds?: string[];
  usedPaymentTids?: string[];
  paymentSettings: StoredPaymentSettings;
  plans: StoredPlan[];
  disabledTools: string[];
  toolOverrides: Record<string, ToolOverrideConfig>;
  coupons: CouponCode[];
  seoSettings: SeoSettings;
  notifications: AdminNotification[];
  apiKeys: StoredApiKey[];
  webhooks: StoredWebhook[];
  webhookDeliveries: WebhookDelivery[];
  ipRules: IpAccessRule[];
  loginHistory: LoginHistoryEntry[];
  backups: StoredBackupRecord[];
  projects: StoredProject[];
  usage: StoredUsage[];
  announcements: StoredAnnouncement[];
  tickets: StoredTicket[];
  waitlist?: WaitlistSubscriber[];
  waitlistBroadcasts?: WaitlistBroadcastRecord[];
  auditLogs: StoredAudit[];
  jobs: StoredJob[];
  adminClaimedHash: string | null;
  siteSettings: SiteSettingsConfig;
  humanizerSettings?: HumanizerAdminSettings;
  humanizerStats?: HumanizerUsageStats;
  humanizerJobs?: HumanizerJobSummary[];
}

export interface AuthedRequest extends Request {
  user?: StoredUser;
  sessionToken?: string;
  isAdminSession?: boolean;
  authSource?: 'bearer' | 'cookie';
}
