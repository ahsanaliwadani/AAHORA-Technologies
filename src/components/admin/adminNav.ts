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
    | 'developer';
  badgeKey?: 'pendingPayments' | 'openTickets' | 'disabledTools' | 'unreadNotifications';
}

export interface AdminNavGroup {
  number: string;
  title: string;
  items: AdminNavItem[];
}

export const ADMIN_NAV_GROUPS: AdminNavGroup[] = [
  {
    number: '01',
    title: 'Overview',
    items: [
      {
        id: 'overview',
        label: 'Executive Dashboard',
        description: 'KPIs, rolling charts, live widgets & server telemetry',
        permission: 'analytics.read',
        iconKey: 'overview',
      },
    ],
  },
  {
    number: '02',
    title: 'Analytics & Reports',
    items: [
      {
        id: 'analytics',
        label: 'Growth & Tool Insights',
        description: 'Period comparisons, conversion funnel & tool error telemetry',
        permission: 'analytics.read',
        iconKey: 'analytics',
      },
    ],
  },
  {
    number: '03',
    title: 'User Management',
    items: [
      {
        id: 'users',
        label: 'Users, Roles & Notes',
        description: 'Paginated directory, drawers, bulk actions & RBAC overrides',
        permission: 'users.manage',
        iconKey: 'users',
      },
    ],
  },
  {
    number: '04',
    title: 'Tools & Products',
    items: [
      {
        id: 'tools',
        label: 'Tool Catalog & Overrides',
        description: 'Enable/pause, hide, maintenance mode, tier & upload quotas',
        permission: 'tools.manage',
        iconKey: 'tools',
        badgeKey: 'disabledTools',
      },
    ],
  },
  {
    number: '05',
    title: 'Billing & Revenue',
    items: [
      {
        id: 'payments',
        label: 'Orders & NayaPay Gateway',
        description: 'QR checkout verification, refunds, Apps Script & Gmail feed',
        permission: 'billing.manage',
        iconKey: 'payments',
        badgeKey: 'pendingPayments',
      },
      {
        id: 'plans',
        label: 'Subscription Plans',
        description: 'Pricing tiers, daily operations, batch & upload limits',
        permission: 'billing.manage',
        iconKey: 'plans',
      },
      {
        id: 'coupons',
        label: 'Promo Coupons',
        description: 'Percentage/fixed discounts, expiration & usage caps',
        permission: 'coupons.manage',
        iconKey: 'coupons',
      },
    ],
  },
  {
    number: '06',
    title: 'Content & SEO Center',
    items: [
      {
        id: 'seo',
        label: 'SEO, Sitemap & Redirects',
        description: 'Meta titles, SERP preview, robots.txt, sitemap & 301/302 rules',
        permission: 'seo.manage',
        iconKey: 'seo',
      },
    ],
  },
  {
    number: '07',
    title: 'Marketing & Growth',
    items: [
      {
        id: 'announcements',
        label: 'Announcements & Campaigns',
        description: 'Platform banners, release notices & maintenance alerts',
        permission: 'marketing.manage',
        iconKey: 'announcements',
      },
    ],
  },
  {
    number: '08',
    title: 'Customer Support',
    items: [
      {
        id: 'tickets',
        label: 'Support Helpdesk',
        description: 'Prioritized queue, threaded replies, email sync & internal notes',
        permission: 'support.manage',
        iconKey: 'tickets',
        badgeKey: 'openTickets',
      },
    ],
  },
  {
    number: '09',
    title: 'System & Health',
    items: [
      {
        id: 'system',
        label: 'Server Health & Maintenance',
        description: 'Live OS CPU/RAM/disk, request error rates, jobs & cleanup',
        permission: 'system.manage',
        iconKey: 'system',
      },
    ],
  },
  {
    number: '10',
    title: 'Security Center',
    items: [
      {
        id: 'security',
        label: 'Sessions, IP Rules & RBAC',
        description: 'Active session kill-switch, login log, IP allow/block & roles',
        permission: 'security.manage',
        iconKey: 'security',
      },
      {
        id: 'audit',
        label: 'Audit Log Explorer',
        description: 'Searchable security trail of admin & authentication events',
        permission: 'analytics.read',
        iconKey: 'audit',
      },
    ],
  },
  {
    number: '11',
    title: 'Settings & Backups',
    items: [
      {
        id: 'settings',
        label: 'Platform & Email Settings',
        description: 'Registration policy, upload rules, legal copy & Resend test',
        permission: 'settings.manage',
        iconKey: 'settings',
      },
      {
        id: 'backups',
        label: 'Backup & Restore Center',
        description: 'SHA-256 verified snapshots, JSON exports & gated restore',
        permission: 'backup.manage',
        iconKey: 'backups',
      },
    ],
  },
  {
    number: '12',
    title: 'Developer Center',
    items: [
      {
        id: 'developer',
        label: 'API Keys & Webhooks',
        description: 'Hashed /api/v1/* bearer keys, signed webhooks & delivery logs',
        permission: 'webhooks.manage',
        iconKey: 'developer',
      },
    ],
  },
];

export const ALL_NAV_ITEMS: AdminNavItem[] = ADMIN_NAV_GROUPS.flatMap((g) => g.items);

export function normalizeAdminTab(tab?: AdminTabId): AdminTabId {
  if (!tab) return 'overview';
  if (tab === 'billing') return 'payments';
  if (tab === 'marketing') return 'announcements';
  if (tab === 'integrations') return 'developer';
  return tab;
}
