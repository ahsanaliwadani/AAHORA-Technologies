import type { AdminPermission, AdminTabId } from '../../types/toolnova';

export interface AdminNavItem {
  id: AdminTabId;
  label: string;
  description: string;
  permission?: AdminPermission;
  iconKey:
    | 'overview'
    | 'analytics'
    | 'users'
    | 'tools'
    | 'billing'
    | 'payments'
    | 'plans'
    | 'coupons'
    | 'seo'
    | 'announcements'
    | 'tickets'
    | 'system'
    | 'security'
    | 'audit'
    | 'settings'
    | 'backups'
    | 'developer'
    | 'humanizer';
  badgeKey?: 'pendingPayments' | 'openTickets' | 'disabledTools' | 'unreadNotifications';
}

export const ALL_NAV_ITEMS: AdminNavItem[] = [
  {
    id: 'overview',
    label: 'Dashboard',
    description: 'KPIs, rolling charts, live widgets & server telemetry',
    permission: 'analytics.read',
    iconKey: 'overview',
  },
  {
    id: 'analytics',
    label: 'Analytics',
    description: 'Period comparisons, conversion funnel & tool error telemetry',
    permission: 'analytics.read',
    iconKey: 'analytics',
  },
  {
    id: 'users',
    label: 'Users',
    description: 'Paginated directory, drawers, bulk actions & RBAC overrides',
    permission: 'users.manage',
    iconKey: 'users',
  },
  {
    id: 'tools',
    label: 'Tools',
    description: 'Enable/pause, hide, maintenance mode, tier & upload quotas',
    permission: 'tools.manage',
    iconKey: 'tools',
    badgeKey: 'disabledTools',
  },
  {
    id: 'humanizer',
    label: 'Humanizer Studio',
    description: 'AI provider status, limits, usage metrics & temp PDF cleanup',
    permission: 'tools.manage',
    iconKey: 'humanizer',
  },
  {
    id: 'payments',
    label: 'Payments',
    description: 'QR checkout verification, refunds, Apps Script & Gmail feed',
    permission: 'billing.manage',
    iconKey: 'payments',
    badgeKey: 'pendingPayments',
  },
  {
    id: 'plans',
    label: 'Plans',
    description: 'Pricing tiers, daily operations, batch & upload limits',
    permission: 'billing.manage',
    iconKey: 'plans',
  },
  {
    id: 'coupons',
    label: 'Coupons',
    description: 'Percentage/fixed discounts, expiration & usage caps',
    permission: 'coupons.manage',
    iconKey: 'coupons',
  },
  {
    id: 'announcements',
    label: 'Announcements',
    description: 'Banners, popups, images, CTA buttons, delays & schedules',
    permission: 'marketing.manage',
    iconKey: 'announcements',
  },
  {
    id: 'tickets',
    label: 'Support',
    description: 'Prioritized queue, threaded replies, email sync & internal notes',
    permission: 'support.manage',
    iconKey: 'tickets',
    badgeKey: 'openTickets',
  },
  {
    id: 'system',
    label: 'System Health',
    description: 'Live OS CPU/RAM/disk, request error rates, jobs & cleanup',
    permission: 'system.manage',
    iconKey: 'system',
  },
  {
    id: 'security',
    label: 'Security & RBAC',
    description: 'Active session kill-switch, login log, IP allow/block & roles',
    permission: 'security.manage',
    iconKey: 'security',
  },
  {
    id: 'audit',
    label: 'Audit Logs',
    description: 'Searchable security trail of admin & authentication events',
    permission: 'analytics.read',
    iconKey: 'audit',
  },
  {
    id: 'settings',
    label: 'Website Settings',
    description: 'Maintenance mode, welcome popup, top bar, branding & email',
    permission: 'settings.manage',
    iconKey: 'settings',
  },
  {
    id: 'backups',
    label: 'Backups',
    description: 'SHA-256 verified snapshots, JSON exports & gated restore',
    permission: 'backup.manage',
    iconKey: 'backups',
  },
  {
    id: 'developer',
    label: 'API & Webhooks',
    description: 'Hashed /api/v1/* bearer keys, signed webhooks & delivery logs',
    permission: 'webhooks.manage',
    iconKey: 'developer',
  },
];

export function normalizeAdminTab(tab?: AdminTabId): AdminTabId {
  if (!tab) return 'overview';
  if (tab === 'billing') return 'payments';
  if (tab === 'marketing') return 'announcements';
  if (tab === 'integrations') return 'developer';
  if (tab === 'seo') return 'settings';
  return tab;
}
