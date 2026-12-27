import type { AdminPermission, AdminRoleId } from '../types/toolnova.ts';

export const ALL_ADMIN_PERMISSIONS: AdminPermission[] = [
  'analytics.read',
  'users.manage',
  'users.delete',
  'tools.manage',
  'billing.manage',
  'coupons.manage',
  'seo.manage',
  'marketing.manage',
  'support.manage',
  'system.manage',
  'security.manage',
  'webhooks.manage',
  'settings.manage',
  'backup.manage',
];

export const ADMIN_ROLE_DEFINITIONS: Record<
  AdminRoleId,
  { label: string; description: string; permissions: AdminPermission[] }
> = {
  super_owner: {
    label: 'Super Owner',
    description: 'Unrestricted authority across all modules, RBAC, security, billing, and backups.',
    permissions: [...ALL_ADMIN_PERMISSIONS],
  },
  administrator: {
    label: 'Administrator',
    description: 'Full operational access excluding permanent user deletion and backup restoration.',
    permissions: [
      'analytics.read',
      'users.manage',
      'tools.manage',
      'billing.manage',
      'coupons.manage',
      'seo.manage',
      'marketing.manage',
      'support.manage',
      'system.manage',
      'security.manage',
      'webhooks.manage',
      'settings.manage',
    ],
  },
  finance_manager: {
    label: 'Finance Manager',
    description: 'Manages payment verification, NayaPay gateway, refunds, plans, and promotional coupons.',
    permissions: ['analytics.read', 'billing.manage', 'coupons.manage'],
  },
  support_agent: {
    label: 'Support Agent',
    description: 'Handles support tickets, replies, user session revocations, and account troubleshooting.',
    permissions: ['analytics.read', 'users.manage', 'support.manage'],
  },
  content_manager: {
    label: 'Content Manager',
    description: 'Manages SEO metadata, sitemap/robots, redirects, and promotional announcements.',
    permissions: ['analytics.read', 'seo.manage', 'marketing.manage'],
  },
  technical_operator: {
    label: 'Technical Operator',
    description: 'Controls tool availability, system monitoring, API keys, webhooks, and maintenance.',
    permissions: ['analytics.read', 'tools.manage', 'system.manage', 'webhooks.manage'],
  },
  readonly_analyst: {
    label: 'Read-only Analyst',
    description: 'Inspects dashboards, telemetry, and reports without mutating live platform state.',
    permissions: ['analytics.read'],
  },
};

export function resolveEffectivePermissions(
  role: 'user' | 'admin',
  adminRole?: AdminRoleId,
  explicitPermissions?: AdminPermission[]
): AdminPermission[] {
  if (role !== 'admin') return [];
  const effectiveRole: AdminRoleId = adminRole || 'super_owner';
  if (effectiveRole === 'super_owner') return ALL_ADMIN_PERMISSIONS;
  if (Array.isArray(explicitPermissions) && explicitPermissions.length > 0) {
    return explicitPermissions;
  }
  return ADMIN_ROLE_DEFINITIONS[effectiveRole]?.permissions || [];
}

export function hasAdminPermission(
  user: { role: 'user' | 'admin'; adminRole?: AdminRoleId; permissions?: AdminPermission[] } | null | undefined,
  permission: AdminPermission
): boolean {
  if (!user || user.role !== 'admin') return false;
  return resolveEffectivePermissions(user.role, user.adminRole, user.permissions).includes(permission);
}
