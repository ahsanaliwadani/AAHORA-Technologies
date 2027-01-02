import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import { Router, type NextFunction, type Response } from 'express';
import { z } from 'zod';
import { TOOL_BY_ID, TOOL_REGISTRY } from '../src/data/toolRegistry.ts';
import { ADMIN_ROLE_DEFINITIONS, hasAdminPermission } from '../src/lib/rbac.ts';
import type {
  AdminNotification,
  AdminPermission,
  AdminRoleId,
  AdminTabId,
  CouponCode,
  IpAccessRule,
  ToolCategoryId,
  WaitlistBroadcastRecord,
  WebhookDelivery,
} from '../src/types/toolnova.ts';
import {
  buildSupportReplyEmailHtml,
  buildWaitlistBroadcastEmailHtml,
} from './emailTemplates.ts';
import {
  isSafeRedirectTarget,
  isValidIpOrCidr,
  stripDangerousKeys,
  validateSafeExternalUrl,
} from './security.ts';
import { getHumanizerProviderInfo } from './humanizerEngine.ts';
import { cleanupExpiredHumanizerFiles, ensureHumanizerStoreDefaults } from './humanizerRouter.ts';
import type {
  AuthedRequest,
  DataStore,
  StoredAnnouncement,
  StoredApiKey,
  StoredBackupRecord,
  StoredPaymentOrder,
  StoredUser,
  StoredWebhook,
} from './storeTypes.ts';

export interface AdminRouterContext {
  store: DataStore;
  saveStore: (data: DataStore) => void;
  addAudit: (actor: string, action: string, target: string, result?: 'ok' | 'error') => void;
  addNotification: (
    category: AdminNotification['category'],
    title: string,
    body: string,
    targetSection?: AdminTabId
  ) => void;
  sanitizeUser: (u: StoredUser) => Omit<StoredUser, 'passwordHash'>;
  activatePaidOrder: (
    order: StoredPaymentOrder,
    verifiedBy: 'gmail_apps_script' | 'admin' | 'coupon',
    gmailEventId?: string
  ) => StoredUser | undefined;
  sendResendEmail: (payload: {
    to: string;
    subject: string;
    html: string;
    text: string;
  }) => Promise<{ ok: true; id?: string } | { ok: false; error: string; status: number }>;
  getResendConfig: () => { apiKey: string; from: string; appUrl: string; configured: boolean };
  buildOtpEmailHtml: (name: string, otp: string, appUrl: string) => string;
  buildSystemTestEmailHtml: (name: string, fromEmail: string, appUrl: string) => string;
  getEnvAdminPasscode: () => string;
  safeSecretEqual: (input: string, expected: string) => boolean;
  pruneExpiredSessions: () => void;
  pruneExpiredPendingRegistrations: () => void;
  getQueueState: () => { activeJobCount: number; queuedJobs: number; maxConcurrentJobs: number };
  getMetricsState: () => { totalRequests: number; errorResponses: number; avgResponseMs: number };
  hashApiKey: (rawKey: string) => string;
  dispatchOutboundWebhooks: (event: string, payload: Record<string, unknown>) => Promise<void>;
  deliverWebhookSingle: (webhook: StoredWebhook, event: string, payload: Record<string, unknown>) => Promise<WebhookDelivery>;
  reprocessUnmatchedGmailEvents: () => { rescanned: number; upgradedTids: number; autoMatched: number };
  rebuildPaymentIndices: () => void;
  runPlanExpiryCheck: () => Promise<{ downgraded: number; reminded: number; emailsSent: number }>;
  dataDir: string;
}

const VALID_ROLES: AdminRoleId[] = [
  'super_owner',
  'administrator',
  'support_agent',
  'finance_manager',
  'content_manager',
  'technical_operator',
  'readonly_analyst',
];

const ALL_PERMS_ENUM = [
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
] as const;

const CATEGORIES_ENUM = [
  'developer',
  'pdf',
  'image',
  'text',
  'converter',
  'seo',
  'network',
  'data',
  'qr',
  'productivity',
] as const;

function pctDelta(current: number, previous: number): number | null {
  if (previous === 0) {
    return current === 0 ? 0 : 100;
  }
  return Math.round(((current - previous) / previous) * 100);
}

function getDiskStats(): { totalGb: number; usedGb: number; freeGb: number; usedPct: number } | null {
  try {
    const stats = fs.statfsSync(process.cwd());
    const total = Number(stats.blocks) * Number(stats.bsize);
    const free = Number(stats.bavail) * Number(stats.bsize);
    if (!Number.isFinite(total) || total <= 0) return null;
    const used = Math.max(0, total - free);
    return {
      totalGb: Number((total / 1024 ** 3).toFixed(1)),
      usedGb: Number((used / 1024 ** 3).toFixed(1)),
      freeGb: Number((free / 1024 ** 3).toFixed(1)),
      usedPct: Math.round((used / total) * 100),
    };
  } catch {
    return null;
  }
}

export function createAdminRouter(ctx: AdminRouterContext) {
  const router = Router();
  const {
    store,
    saveStore,
    addAudit,
    addNotification,
    sanitizeUser,
    activatePaidOrder,
    sendResendEmail,
    getResendConfig,
    buildOtpEmailHtml,
    buildSystemTestEmailHtml,
    getEnvAdminPasscode,
    safeSecretEqual,
    pruneExpiredSessions,
    pruneExpiredPendingRegistrations,
    getQueueState,
    getMetricsState,
    hashApiKey,
    dispatchOutboundWebhooks,
    deliverWebhookSingle,
    reprocessUnmatchedGmailEvents,
    rebuildPaymentIndices,
  } = ctx;

  function requirePermission(...perms: AdminPermission[]) {
    return (req: AuthedRequest, res: Response, next: NextFunction) => {
      res.setHeader('Cache-Control', 'no-store');
      if (!req.user || req.user.role !== 'admin' || !req.isAdminSession) {
        res.status(403).json({ error: 'Admin session required.' });
        return;
      }
      const allowed = perms.some((p) => hasAdminPermission(req.user, p));
      if (!allowed) {
        addAudit(
          req.user.email,
          'rbac.denied',
          `${req.method} ${req.path} (needs ${perms.join(' | ')})`,
          'error'
        );
        saveStore(store);
        res.status(403).json({
          error: `Permission denied: your role (${req.user.adminRole || 'admin'}) lacks ${perms.join(' or ')}.`,
        });
        return;
      }
      next();
    };
  }

  function buildUserAggregates() {
    const usageCount: Record<string, number> = {};
    const projectCount: Record<string, number> = {};
    const sessionCount: Record<string, number> = {};
    const ordersCount: Record<string, number> = {};
    const totalSpentPkr: Record<string, number> = {};

    for (const u of store.usage) {
      if (u.userId) usageCount[u.userId] = (usageCount[u.userId] || 0) + 1;
    }
    for (const p of store.projects) {
      projectCount[p.userId] = (projectCount[p.userId] || 0) + 1;
    }
    for (const s of store.sessions) {
      sessionCount[s.userId] = (sessionCount[s.userId] || 0) + 1;
    }
    for (const o of store.paymentOrders) {
      ordersCount[o.userId] = (ordersCount[o.userId] || 0) + 1;
      if (o.status === 'verified') {
        totalSpentPkr[o.userId] = (totalSpentPkr[o.userId] || 0) + o.amountPkr;
      }
    }
    return { usageCount, projectCount, sessionCount, ordersCount, totalSpentPkr };
  }

  function enrichUserSummary(u: StoredUser, agg = buildUserAggregates()) {
    return {
      ...sanitizeUser(u),
      projectsCount: agg.projectCount[u.id] || 0,
      usageCount: agg.usageCount[u.id] || 0,
      activeSessions: agg.sessionCount[u.id] || 0,
      ordersCount: agg.ordersCount[u.id] || 0,
      totalSpentPkr: agg.totalSpentPkr[u.id] || 0,
    };
  }

  // === EXECUTIVE OVERVIEW & ANALYTICS ===
  router.get('/overview', requirePermission('analytics.read'), (req: AuthedRequest, res) => {
    pruneExpiredSessions();
    pruneExpiredPendingRegistrations();

    const rawRange = String(req.query.range || '7d').toLowerCase();
    const daysMap: Record<string, number> = {
      '24h': 1,
      '7d': 7,
      '30d': 30,
      '90d': 90,
      '365d': 365,
      all: 3650,
    };
    const days = daysMap[rawRange] || 7;
    const nowMs = Date.now();
    const windowMs = days * 86_400_000;
    const startMs = rawRange === 'all' ? 0 : nowMs - windowMs;
    const prevStartMs = rawRange === 'all' ? 0 : startMs - windowMs;

    const inCurrent = (iso?: string) => {
      if (!iso) return false;
      const t = new Date(iso).getTime();
      return t >= startMs && t <= nowMs;
    };
    const inPrev = (iso?: string) => {
      if (!iso || rawRange === 'all') return false;
      const t = new Date(iso).getTime();
      return t >= prevStartMs && t < startMs;
    };

    const signupsCur = store.users.filter((u) => inCurrent(u.createdAt)).length;
    const signupsPrev = store.users.filter((u) => inPrev(u.createdAt)).length;
    const runsCur = store.usage.filter((u) => inCurrent(u.createdAt));
    const runsPrev = store.usage.filter((u) => inPrev(u.createdAt));
    const verifiedCur = store.paymentOrders.filter(
      (o) => o.status === 'verified' && inCurrent(o.verifiedAt || o.createdAt)
    );
    const verifiedPrev = store.paymentOrders.filter(
      (o) => o.status === 'verified' && inPrev(o.verifiedAt || o.createdAt)
    );
    const revenueCur = verifiedCur.reduce((s, o) => s + o.amountPkr, 0);
    const revenuePrev = verifiedPrev.reduce((s, o) => s + o.amountPkr, 0);
    const revenueUsdCur = verifiedCur.reduce((s, o) => s + o.amountUsd, 0);
    const errorsCur = runsCur.filter((r) => r.status === 'error').length;
    const errorsPrev = runsPrev.filter((r) => r.status === 'error').length;

    const toolUsageMap: Record<string, { runs: number; errors: number; totalMs: number }> = {};
    for (const u of runsCur) {
      if (!toolUsageMap[u.toolId]) toolUsageMap[u.toolId] = { runs: 0, errors: 0, totalMs: 0 };
      toolUsageMap[u.toolId].runs += 1;
      if (u.status === 'error') toolUsageMap[u.toolId].errors += 1;
      toolUsageMap[u.toolId].totalMs += u.durationMs || 0;
    }

    const topTools = Object.entries(toolUsageMap)
      .sort((a, b) => b[1].runs - a[1].runs)
      .slice(0, 12)
      .map(([toolId, d]) => ({
        toolId,
        name: TOOL_BY_ID[toolId]?.name || toolId,
        category: TOOL_BY_ID[toolId]?.category || 'other',
        count: d.runs,
        errors: d.errors,
        avgMs: d.runs ? Math.round(d.totalMs / d.runs) : 0,
      }));

    // Time-series buckets
    type Bucket = {
      date: string;
      label: string;
      runs: number;
      errors: number;
      signups: number;
      activeUsers: number;
      verifiedOrders: number;
      revenuePkr: number;
      _userSet: Set<string>;
    };
    const buckets: Record<string, Bucket> = {};
    if (rawRange === '24h') {
      for (let h = 23; h >= 0; h -= 1) {
        const d = new Date(nowMs - h * 3600_000);
        const key = d.toISOString().slice(0, 13);
        buckets[key] = {
          date: key,
          label: `${String(d.getHours()).padStart(2, '0')}:00`,
          runs: 0,
          errors: 0,
          signups: 0,
          activeUsers: 0,
          verifiedOrders: 0,
          revenuePkr: 0,
          _userSet: new Set(),
        };
      }
    } else {
      const spanDays = rawRange === 'all' ? 30 : Math.min(days, 90);
      for (let i = spanDays - 1; i >= 0; i -= 1) {
        const d = new Date(nowMs - i * 86_400_000);
        const key = d.toISOString().slice(0, 10);
        buckets[key] = {
          date: key,
          label: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
          runs: 0,
          errors: 0,
          signups: 0,
          activeUsers: 0,
          verifiedOrders: 0,
          revenuePkr: 0,
          _userSet: new Set(),
        };
      }
    }

    const keyLen = rawRange === '24h' ? 13 : 10;
    for (const u of store.usage) {
      const k = u.createdAt.slice(0, keyLen);
      if (buckets[k]) {
        buckets[k].runs += 1;
        if (u.status === 'error') buckets[k].errors += 1;
        if (u.userId) buckets[k]._userSet.add(u.userId);
      }
    }
    for (const usr of store.users) {
      const k = usr.createdAt.slice(0, keyLen);
      if (buckets[k]) buckets[k].signups += 1;
    }
    for (const ord of store.paymentOrders) {
      if (ord.status === 'verified' && ord.verifiedAt) {
        const k = ord.verifiedAt.slice(0, keyLen);
        if (buckets[k]) {
          buckets[k].verifiedOrders += 1;
          buckets[k].revenuePkr += ord.amountPkr;
        }
      }
    }
    const dailyActivity = Object.values(buckets).map(({ _userSet, ...rest }) => ({
      ...rest,
      activeUsers: _userSet.size,
    }));

    const agg = buildUserAggregates();
    const queue = getQueueState();
    const metrics = getMetricsState();
    const resendCfg = getResendConfig();
    const webhookSecret = (process.env.PAYMENT_WEBHOOK_SECRET || '').trim();
    const totalMemMb = Math.round(os.totalmem() / (1024 * 1024));
    const freeMemMb = Math.round(os.freemem() / (1024 * 1024));
    const memUsage = process.memoryUsage();
    const disk = getDiskStats();

    const paidUsersCount = store.users.filter(
      (u) => (u.plan === 'pro' || u.plan === 'business') && !u.banned
    ).length;

    const overviewUsers = hasAdminPermission(req.user, 'users.manage')
      ? store.users.slice(0, 100).map((u) => enrichUserSummary(u, agg))
      : [];

    res.json({
      range: rawRange,
      stats: {
        totalUsers: store.users.length,
        bannedUsersCount: store.users.filter((u) => Boolean(u.banned)).length,
        proUsers: store.users.filter((u) => u.plan === 'pro' && !u.banned).length,
        businessUsers: store.users.filter((u) => u.plan === 'business' && !u.banned).length,
        paidUsersCount,
        freeUsersCount: store.users.filter((u) => u.plan === 'free' && !u.banned).length,
        totalProjects: store.projects.length,
        totalOperations: store.usage.length,
        periodOperations: runsCur.length,
        periodErrors: errorsCur,
        periodSignups: signupsCur,
        periodRevenuePkr: revenueCur,
        periodRevenueUsd: Number(revenueUsdCur.toFixed(2)),
        openTickets: store.tickets.filter((t) => t.status !== 'resolved' && t.status !== 'closed').length,
        disabledToolsCount: store.disabledTools.length,
        activeToolsCount: TOOL_REGISTRY.length - store.disabledTools.length,
        totalToolsCount: TOOL_REGISTRY.length,
        activeJobs: queue.activeJobCount,
        queuedJobs: queue.queuedJobs,
        activeSessionsCount: store.sessions.length,
        pendingOtpCount: store.pendingRegistrations.length,
        pendingPayments: store.paymentOrders.filter(
          (o) => o.status === 'submitted' || o.status === 'awaiting_payment'
        ).length,
        verifiedPayments: store.paymentOrders.filter((o) => o.status === 'verified').length,
        verifiedRevenuePkr: store.paymentOrders
          .filter((o) => o.status === 'verified')
          .reduce((sum, o) => sum + o.amountPkr, 0),
        waitlistCount: Array.isArray(store.waitlist) ? store.waitlist.length : 0,
        deltas: {
          signupsPct: pctDelta(signupsCur, signupsPrev),
          operationsPct: pctDelta(runsCur.length, runsPrev.length),
          revenuePct: pctDelta(revenueCur, revenuePrev),
          errorsPct: pctDelta(errorsCur, errorsPrev),
        },
      },
      topTools,
      dailyActivity,
      users: overviewUsers,
      plans: store.plans,
      disabledTools: store.disabledTools,
      toolOverrides: store.toolOverrides,
      coupons: hasAdminPermission(req.user, 'coupons.manage') || hasAdminPermission(req.user, 'billing.manage')
        ? store.coupons
        : [],
      announcements: store.announcements,
      tickets: hasAdminPermission(req.user, 'support.manage') ? store.tickets : [],
      auditLogs: store.auditLogs.slice(0, 150),
      jobs: store.jobs.slice(0, 50),
      siteSettings: store.siteSettings,
      seoSettings: store.seoSettings,
      paymentOrders: hasAdminPermission(req.user, 'billing.manage') ? store.paymentOrders.slice(0, 150) : [],
      gmailEvents: hasAdminPermission(req.user, 'billing.manage') ? store.gmailEvents.slice(0, 100) : [],
      paymentSettings: store.paymentSettings,
      notifications: store.notifications.slice(0, 50),
      unreadNotificationsCount: store.notifications.filter((n) => !n.read).length,
      securityEvents: store.loginHistory.slice(0, 20),
      integrations: {
        resendConfigured: resendCfg.configured,
        resendFrom: resendCfg.from,
        appUrl: resendCfg.appUrl,
        webhookSecretConfigured: Boolean(webhookSecret && webhookSecret.length >= 12),
        apiKeysCount: store.apiKeys.filter((k) => k.status === 'active').length,
        webhooksCount: store.webhooks.filter((w) => w.enabled).length,
      },
      system: {
        environment: process.env.NODE_ENV === 'production' ? 'production' : 'development',
        arch: process.arch,
        platform: process.platform,
        nodeVersion: process.version,
        uptimeSec: Math.round(process.uptime()),
        memoryRssMb: Math.round(memUsage.rss / (1024 * 1024)),
        heapUsedMb: Math.round(memUsage.heapUsed / (1024 * 1024)),
        heapTotalMb: Math.round(memUsage.heapTotal / (1024 * 1024)),
        osTotalMemMb: totalMemMb,
        osFreeMemMb: freeMemMb,
        cpuCount: os.cpus().length,
        loadAvg: os.loadavg().map((v) => Number(v.toFixed(2))),
        disk,
        maxConcurrentJobs: queue.maxConcurrentJobs,
        activeJobs: queue.activeJobCount,
        queuedJobs: queue.queuedJobs,
        totalRequests: metrics.totalRequests,
        errorResponses: metrics.errorResponses,
        errorRatePct: metrics.totalRequests
          ? Number(((metrics.errorResponses / metrics.totalRequests) * 100).toFixed(2))
          : 0,
        avgResponseMs: metrics.avgResponseMs,
      },
    });
  });

  // === GLOBAL COMMAND PALETTE SEARCH ===
  router.get('/search', requirePermission('analytics.read'), (req: AuthedRequest, res) => {
    const q = String(req.query.q || '').trim().toLowerCase();
    if (!q) {
      res.json({ users: [], tools: [], orders: [], tickets: [], coupons: [], apiKeys: [] });
      return;
    }

    const users = hasAdminPermission(req.user, 'users.manage')
      ? store.users
          .filter((u) => u.email.toLowerCase().includes(q) || u.name.toLowerCase().includes(q) || u.id.toLowerCase().includes(q))
          .slice(0, 6)
          .map((u) => ({ id: u.id, name: u.name, email: u.email, plan: u.plan, role: u.role, banned: Boolean(u.banned) }))
      : [];

    const tools = TOOL_REGISTRY.filter(
      (t) => t.name.toLowerCase().includes(q) || t.id.toLowerCase().includes(q) || t.category.toLowerCase().includes(q)
    )
      .slice(0, 8)
      .map((t) => ({ id: t.id, name: t.name, category: t.category, enabled: !store.disabledTools.includes(t.id) }));

    const orders = hasAdminPermission(req.user, 'billing.manage')
      ? store.paymentOrders
          .filter(
            (o) =>
              o.referenceCode.toLowerCase().includes(q) ||
              o.tid.toLowerCase().includes(q) ||
              o.userEmail.toLowerCase().includes(q) ||
              o.userName.toLowerCase().includes(q)
          )
          .slice(0, 6)
          .map((o) => ({
            id: o.id,
            referenceCode: o.referenceCode,
            userEmail: o.userEmail,
            amountPkr: o.amountPkr,
            status: o.status,
          }))
      : [];

    const tickets = hasAdminPermission(req.user, 'support.manage')
      ? store.tickets
          .filter(
            (t) =>
              t.subject.toLowerCase().includes(q) ||
              t.email.toLowerCase().includes(q) ||
              t.name.toLowerCase().includes(q) ||
              t.id.toLowerCase().includes(q)
          )
          .slice(0, 6)
          .map((t) => ({ id: t.id, subject: t.subject, email: t.email, status: t.status }))
      : [];

    const coupons = hasAdminPermission(req.user, 'coupons.manage')
      ? store.coupons
          .filter((c) => c.code.toLowerCase().includes(q))
          .slice(0, 5)
          .map((c) => ({ id: c.id, code: c.code, type: c.type, value: c.value, active: c.active }))
      : [];

    const apiKeys = hasAdminPermission(req.user, 'webhooks.manage')
      ? store.apiKeys
          .filter((k) => k.name.toLowerCase().includes(q) || k.prefix.toLowerCase().includes(q))
          .slice(0, 5)
          .map((k) => ({ id: k.id, name: k.name, prefix: k.prefix, status: k.status }))
      : [];

    res.json({ users, tools, orders, tickets, coupons, apiKeys });
  });

  // === USERS: PAGINATED LIST, DETAIL DRAWER, NOTES, EDIT, BAN, BULK, DELETE ===
  router.get('/users', requirePermission('users.manage'), (req, res) => {
    pruneExpiredSessions();
    const q = String(req.query.q || '').trim().toLowerCase();
    const plan = String(req.query.plan || 'all');
    const role = String(req.query.role || 'all');
    const status = String(req.query.status || 'all');
    const sort = String(req.query.sort || 'newest');
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Math.max(5, Number(req.query.limit || 20)));

    const agg = buildUserAggregates();
    let list = store.users.map((u) => enrichUserSummary(u, agg));

    if (q) {
      list = list.filter(
        (u) =>
          u.email.toLowerCase().includes(q) ||
          u.name.toLowerCase().includes(q) ||
          u.id.toLowerCase().includes(q)
      );
    }
    if (plan !== 'all') list = list.filter((u) => u.plan === plan);
    if (role !== 'all') list = list.filter((u) => u.role === role);
    if (status === 'active') list = list.filter((u) => !u.banned && u.emailVerified !== false);
    if (status === 'banned') list = list.filter((u) => Boolean(u.banned));
    if (status === 'unverified') list = list.filter((u) => u.emailVerified === false);

    list.sort((a, b) => {
      if (sort === 'oldest') return a.createdAt.localeCompare(b.createdAt);
      if (sort === 'name') return a.name.localeCompare(b.name);
      if (sort === 'usage') return b.usageCount - a.usageCount;
      if (sort === 'spent') return b.totalSpentPkr - a.totalSpentPkr;
      return b.createdAt.localeCompare(a.createdAt);
    });

    const total = list.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, totalPages);
    const items = list.slice((safePage - 1) * limit, safePage * limit);

    res.json({ users: items, total, page: safePage, limit, totalPages });
  });

  router.get('/users/:id', requirePermission('users.manage'), (req: AuthedRequest, res) => {
    const id = String(req.params.id);
    const target = store.users.find((u) => u.id === id);
    if (!target) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const agg = buildUserAggregates();
    const userSummary = enrichUserSummary(target, agg);
    const usageLogs = store.usage.filter((u) => u.userId === id).slice(0, 40);
    const projects = store.projects.filter((p) => p.userId === id).slice(0, 40);
    const paymentOrders = store.paymentOrders.filter((o) => o.userId === id).slice(0, 40);
    const activeSessions = store.sessions
      .filter((s) => s.userId === id)
      .map((s) => ({
        id: s.id || crypto.createHash('sha256').update(s.token).digest('hex').slice(0, 12),
        userId: s.userId,
        userEmail: target.email,
        userName: target.name,
        isAdminSession: Boolean(s.isAdminSession),
        ip: s.ip || 'unknown',
        userAgent: s.userAgent || 'Browser',
        createdAt: s.createdAt,
        lastSeenAt: s.lastSeenAt || s.createdAt,
        expiresAt: s.expiresAt,
        isCurrent: s.token === req.sessionToken,
      }));
    const loginHistory = store.loginHistory
      .filter((l) => l.email.toLowerCase() === target.email.toLowerCase())
      .slice(0, 20);

    res.json({
      user: userSummary,
      usageLogs,
      projects,
      paymentOrders,
      activeSessions,
      loginHistory,
    });
  });

  router.patch('/users/:id', requirePermission('users.manage'), (req: AuthedRequest, res) => {
    const id = String(req.params.id);
    const target = store.users.find((u) => u.id === id);
    if (!target) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    const parsed = z
      .object({
        action: z.enum(['ban', 'unban', 'revoke_sessions', 'update']).default('update'),
        banReason: z.string().trim().max(240).optional(),
        name: z.string().trim().min(2).max(80).optional(),
        plan: z.enum(['free', 'pro', 'business']).optional(),
        billingCycle: z.enum(['monthly', 'annual']).optional(),
        planExpiresAt: z.string().trim().max(40).nullable().optional(),
        role: z.enum(['user', 'admin']).optional(),
        adminRole: z.enum(VALID_ROLES as [AdminRoleId, ...AdminRoleId[]]).optional(),
        permissions: z.array(z.enum(ALL_PERMS_ENUM)).optional(),
        emailVerified: z.boolean().optional(),
        twoFactorEnabled: z.boolean().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid user update payload.' });
      return;
    }

    const data = parsed.data;
    if (target.id === req.user!.id) {
      if (data.action === 'ban') {
        res.status(400).json({ error: 'You cannot ban your own active admin account.' });
        return;
      }
      if (data.role && data.role !== 'admin') {
        res.status(400).json({ error: 'You cannot demote your own active admin account.' });
        return;
      }
    }

    // Privilege/role updates require security.manage
    if (
      (data.role !== undefined && data.role !== target.role) ||
      data.adminRole !== undefined ||
      data.permissions !== undefined
    ) {
      if (!hasAdminPermission(req.user, 'security.manage')) {
        res.status(403).json({ error: 'Permission denied: changing roles or permissions requires security.manage.' });
        return;
      }
    }

    if (data.action === 'ban') {
      target.banned = true;
      target.banReason = data.banReason || 'Suspended by administrator.';
      target.bannedAt = new Date().toISOString();
      store.sessions = store.sessions.filter((s) => s.userId !== target.id);
      addAudit(req.user!.email, 'user.ban', `${target.email} (${target.banReason})`);
      addNotification('security', 'User Suspended', `${target.email} suspended by ${req.user!.email}`, 'users');
    } else if (data.action === 'unban') {
      target.banned = false;
      delete target.banReason;
      delete target.bannedAt;
      addAudit(req.user!.email, 'user.unban', target.email);
    } else if (data.action === 'revoke_sessions') {
      const before = store.sessions.length;
      store.sessions = store.sessions.filter(
        (s) => s.userId !== target.id || (target.id === req.user!.id && s.token === req.sessionToken)
      );
      const revoked = before - store.sessions.length;
      addAudit(req.user!.email, 'user.sessions_revoked', `${target.email} (${revoked})`);
    } else {
      if (data.name !== undefined) target.name = data.name;
      if (data.plan !== undefined) target.plan = data.plan;
      if (data.billingCycle !== undefined) target.billingCycle = data.billingCycle;
      if (data.planExpiresAt !== undefined) {
        if (data.planExpiresAt === null || data.planExpiresAt === '') {
          target.planExpiresAt = null;
          target.planExpiryReminderSentFor = null;
        } else {
          const parsedExp = new Date(data.planExpiresAt).getTime();
          if (!Number.isFinite(parsedExp)) {
            res.status(400).json({ error: 'Invalid plan expiration date.' });
            return;
          }
          const isoExp = new Date(parsedExp).toISOString();
          if (target.planExpiresAt !== isoExp) {
            target.planExpiresAt = isoExp;
            target.planExpiryReminderSentFor = null;
          }
        }
      }
      if (data.role !== undefined) {
        target.role = data.role;
        if (data.role === 'admin' && !target.adminRole) target.adminRole = 'administrator';
      }
      if (data.adminRole !== undefined) target.adminRole = data.adminRole;
      if (data.permissions !== undefined) target.permissions = data.permissions;
      if (data.emailVerified !== undefined) target.emailVerified = data.emailVerified;
      if (data.twoFactorEnabled !== undefined) target.twoFactorEnabled = data.twoFactorEnabled;
      addAudit(
        req.user!.email,
        'user.update',
        `${target.email}:${target.plan}/${target.role}${target.adminRole ? `(${target.adminRole})` : ''}`
      );
    }

    saveStore(store);
    res.json({ user: enrichUserSummary(target) });
  });

  router.post('/users/:id/notes', requirePermission('users.manage'), (req: AuthedRequest, res) => {
    const id = String(req.params.id);
    const target = store.users.find((u) => u.id === id);
    if (!target) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const parsed = z.object({ note: z.string().trim().min(2).max(600) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Note must be between 2 and 600 characters.' });
      return;
    }
    if (!Array.isArray(target.adminNotes)) target.adminNotes = [];
    const entry = {
      id: crypto.randomUUID(),
      author: req.user!.email,
      note: parsed.data.note,
      createdAt: new Date().toISOString(),
    };
    target.adminNotes.unshift(entry);
    if (target.adminNotes.length > 50) target.adminNotes.length = 50;
    addAudit(req.user!.email, 'user.note_added', target.email);
    saveStore(store);
    res.status(201).json({ note: entry, adminNotes: target.adminNotes });
  });

  router.post('/users/bulk', requirePermission('users.manage'), (req: AuthedRequest, res) => {
    const parsed = z
      .object({
        userIds: z.array(z.string().min(1)).min(1).max(200),
        action: z.enum(['ban', 'unban', 'set_plan', 'revoke_sessions', 'delete']),
        plan: z.enum(['free', 'pro', 'business']).optional(),
        banReason: z.string().trim().max(240).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid bulk user action payload.' });
      return;
    }

    if (parsed.data.action === 'delete' && !hasAdminPermission(req.user, 'users.delete')) {
      res.status(403).json({ error: 'Permission denied: bulk deletion requires users.delete.' });
      return;
    }
    if (parsed.data.action === 'set_plan' && !parsed.data.plan) {
      res.status(400).json({ error: 'Select a target plan.' });
      return;
    }

    const targets = parsed.data.userIds.filter((uid) => uid !== req.user!.id);
    let affected = 0;

    if (parsed.data.action === 'delete') {
      const targetSet = new Set(targets);
      const before = store.users.length;
      store.users = store.users.filter((u) => !targetSet.has(u.id));
      store.sessions = store.sessions.filter((s) => !targetSet.has(s.userId));
      store.projects = store.projects.filter((p) => !targetSet.has(p.userId));
      affected = before - store.users.length;
    } else {
      for (const uid of targets) {
        const u = store.users.find((usr) => usr.id === uid);
        if (!u) continue;
        if (parsed.data.action === 'ban') {
          u.banned = true;
          u.banReason = parsed.data.banReason || 'Bulk suspended by administrator.';
          u.bannedAt = new Date().toISOString();
          store.sessions = store.sessions.filter((s) => s.userId !== uid);
          affected += 1;
        } else if (parsed.data.action === 'unban') {
          u.banned = false;
          delete u.banReason;
          delete u.bannedAt;
          affected += 1;
        } else if (parsed.data.action === 'revoke_sessions') {
          store.sessions = store.sessions.filter((s) => s.userId !== uid);
          affected += 1;
        } else if (parsed.data.action === 'set_plan' && parsed.data.plan) {
          u.plan = parsed.data.plan;
          affected += 1;
        }
      }
    }

    addAudit(req.user!.email, `user.bulk_${parsed.data.action}`, `${affected} users`);
    saveStore(store);
    res.json({ ok: true, affected });
  });

  router.delete('/users/:id', requirePermission('users.delete'), (req: AuthedRequest, res) => {
    const id = String(req.params.id);
    if (id === req.user!.id) {
      res.status(400).json({ error: 'You cannot delete your own active admin account.' });
      return;
    }
    const idx = store.users.findIndex((u) => u.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const [removed] = store.users.splice(idx, 1);
    store.sessions = store.sessions.filter((s) => s.userId !== id);
    store.projects = store.projects.filter((p) => p.userId !== id);
    for (const order of store.paymentOrders) {
      if (order.userId === id && (order.status === 'awaiting_payment' || order.status === 'submitted')) {
        order.status = 'expired';
        order.updatedAt = new Date().toISOString();
      }
    }
    addAudit(req.user!.email, 'user.delete', `${removed.email}:${id}`);
    saveStore(store);
    res.json({ ok: true, deletedEmail: removed.email });
  });

  // === TOOLS & OVERRIDES MANAGEMENT ===
  router.get('/tools/analytics', requirePermission('analytics.read'), (_req, res) => {
    const byTool: Record<string, { runs: number; errors: number; totalMs: number }> = {};
    for (const u of store.usage) {
      if (!byTool[u.toolId]) byTool[u.toolId] = { runs: 0, errors: 0, totalMs: 0 };
      byTool[u.toolId].runs += 1;
      if (u.status === 'error') byTool[u.toolId].errors += 1;
      byTool[u.toolId].totalMs += u.durationMs || 0;
    }
    const metrics = TOOL_REGISTRY.map((t) => {
      const m = byTool[t.id] || { runs: 0, errors: 0, totalMs: 0 };
      return {
        toolId: t.id,
        name: t.name,
        category: t.category,
        runs: m.runs,
        errors: m.errors,
        avgMs: m.runs ? Math.round(m.totalMs / m.runs) : 0,
      };
    }).sort((a, b) => b.runs - a.runs);
    res.json({ metrics });
  });

  router.patch('/tools/:toolId', requirePermission('tools.manage'), (req: AuthedRequest, res) => {
    const toolId = String(req.params.toolId);
    if (!TOOL_BY_ID[toolId]) {
      res.status(404).json({ error: 'Tool not found in registry.' });
      return;
    }
    const parsed = z
      .object({
        enabled: z.boolean().optional(),
        hidden: z.boolean().optional(),
        maintenance: z.boolean().optional(),
        tier: z.enum(['free', 'pro', 'business']).optional(),
        category: z.enum(CATEGORIES_ENUM).optional(),
        description: z.string().trim().max(300).optional(),
        dailyLimitFree: z.number().int().min(1).max(10000).optional(),
        maxUploadMb: z.number().int().min(1).max(2048).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid tool update payload.' });
      return;
    }

    const d = parsed.data;
    if (d.enabled !== undefined) {
      const set = new Set(store.disabledTools);
      if (d.enabled) set.delete(toolId);
      else set.add(toolId);
      store.disabledTools = Array.from(set);
    }

    const current = store.toolOverrides[toolId] || {};
    const updated = {
      ...current,
      ...(d.enabled !== undefined ? { enabled: d.enabled } : {}),
      ...(d.hidden !== undefined ? { hidden: d.hidden } : {}),
      ...(d.maintenance !== undefined ? { maintenance: d.maintenance } : {}),
      ...(d.tier !== undefined ? { tier: d.tier } : {}),
      ...(d.category !== undefined ? { category: d.category as ToolCategoryId } : {}),
      ...(d.description !== undefined ? { description: d.description || undefined } : {}),
      ...(d.dailyLimitFree !== undefined ? { dailyLimitFree: d.dailyLimitFree } : {}),
      ...(d.maxUploadMb !== undefined ? { maxUploadMb: d.maxUploadMb } : {}),
    };
    store.toolOverrides[toolId] = updated;
    addAudit(req.user!.email, 'tool.config_update', `${toolId}`);
    saveStore(store);
    res.json({ disabledTools: store.disabledTools, toolOverrides: store.toolOverrides });
  });

  router.post('/tools/bulk', requirePermission('tools.manage'), (req: AuthedRequest, res) => {
    const parsed = z
      .object({
        toolIds: z.array(z.string().min(1).max(80)).min(1).max(250),
        enabled: z.boolean().optional(),
        action: z
          .enum(['enable', 'disable', 'hide', 'unhide', 'maintenance_on', 'maintenance_off', 'set_tier'])
          .optional(),
        tier: z.enum(['free', 'pro', 'business']).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid bulk tool payload.' });
      return;
    }

    const action = parsed.data.action || (parsed.data.enabled ? 'enable' : 'disable');
    const set = new Set(store.disabledTools);

    for (const tid of parsed.data.toolIds) {
      const cur = store.toolOverrides[tid] || {};
      if (action === 'enable') {
        set.delete(tid);
        store.toolOverrides[tid] = { ...cur, enabled: true };
      } else if (action === 'disable') {
        set.add(tid);
        store.toolOverrides[tid] = { ...cur, enabled: false };
      } else if (action === 'hide') {
        store.toolOverrides[tid] = { ...cur, hidden: true };
      } else if (action === 'unhide') {
        store.toolOverrides[tid] = { ...cur, hidden: false };
      } else if (action === 'maintenance_on') {
        store.toolOverrides[tid] = { ...cur, maintenance: true };
      } else if (action === 'maintenance_off') {
        store.toolOverrides[tid] = { ...cur, maintenance: false };
      } else if (action === 'set_tier' && parsed.data.tier) {
        store.toolOverrides[tid] = { ...cur, tier: parsed.data.tier };
      }
    }

    store.disabledTools = Array.from(set);
    addAudit(req.user!.email, `tool.bulk_${action}`, `${parsed.data.toolIds.length} tools`);
    saveStore(store);
    res.json({ disabledTools: store.disabledTools, toolOverrides: store.toolOverrides });
  });

  // === BILLING, PAYMENTS, REFUNDS, PLANS & COUPONS ===
  router.post('/payments/:id/verify', requirePermission('billing.manage'), (req: AuthedRequest, res) => {
    const id = String(req.params.id);
    const order = store.paymentOrders.find((o) => o.id === id);
    if (!order) {
      res.status(404).json({ error: 'Payment order not found.' });
      return;
    }
    const parsed = z
      .object({
        action: z.enum(['approve', 'reject']),
        reason: z.string().trim().max(240).optional(),
        gmailEventId: z.string().max(80).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid verification action.' });
      return;
    }

    if (parsed.data.action === 'approve') {
      if (order.status === 'verified') {
        res.json({ order });
        return;
      }
      if (parsed.data.gmailEventId) {
        const evt = store.gmailEvents.find((g) => g.id === parsed.data.gmailEventId);
        if (evt) {
          evt.matchStatus = 'matched';
          evt.matchedOrderId = order.id;
          evt.matchedUserEmail = order.userEmail;
          if (!order.tid && evt.extractedTid) order.tid = evt.extractedTid;
        }
      }
      activatePaidOrder(order, 'admin', parsed.data.gmailEventId);
      addAudit(req.user!.email, 'payment.admin_approve', `${order.referenceCode}:${order.userEmail}`);
      addNotification(
        'payment',
        'Payment Approved',
        `${order.referenceCode} (${order.plan.toUpperCase()} · Rs. ${order.amountPkr.toLocaleString()}) verified by ${req.user!.email}`,
        'payments'
      );
      void dispatchOutboundWebhooks('payment.verified', {
        orderId: order.id,
        referenceCode: order.referenceCode,
        userEmail: order.userEmail,
        plan: order.plan,
        amountPkr: order.amountPkr,
      });
    } else {
      order.status = 'rejected';
      order.rejectionReason = parsed.data.reason || 'Payment proof could not be verified.';
      order.updatedAt = new Date().toISOString();
      addAudit(req.user!.email, 'payment.admin_reject', `${order.referenceCode}:${order.userEmail}`);
      addNotification(
        'failed_payment',
        'Payment Rejected',
        `${order.referenceCode} rejected: ${order.rejectionReason}`,
        'payments'
      );
      void dispatchOutboundWebhooks('payment.rejected', {
        orderId: order.id,
        referenceCode: order.referenceCode,
        reason: order.rejectionReason,
      });
    }
    saveStore(store);
    res.json({ order });
  });

  router.post('/payments/:id/refund', requirePermission('billing.manage'), (req: AuthedRequest, res) => {
    const id = String(req.params.id);
    const order = store.paymentOrders.find((o) => o.id === id);
    if (!order) {
      res.status(404).json({ error: 'Payment order not found.' });
      return;
    }
    if (order.status !== 'verified') {
      res.status(400).json({ error: 'Only verified orders can be marked refunded.' });
      return;
    }
    const parsed = z.object({ reason: z.string().trim().min(3).max(240).optional() }).safeParse(req.body || {});
    const nowIso = new Date().toISOString();
    order.status = 'refunded';
    order.refundReason = parsed.success && parsed.data.reason ? parsed.data.reason : 'Refunded by administrator.';
    order.refundedAt = nowIso;
    order.updatedAt = nowIso;

    // Downgrade user to free unless another verified non-refunded order exists
    const user = store.users.find((u) => u.id === order.userId);
    if (user) {
      const otherActiveOrder = store.paymentOrders.find(
        (o) => o.id !== order.id && o.userId === user.id && o.status === 'verified'
      );
      if (otherActiveOrder) {
        user.plan = otherActiveOrder.plan;
        user.billingCycle = otherActiveOrder.billingCycle;
      } else {
        user.plan = 'free';
        user.billingCycle = 'monthly';
      }
    }

    addAudit(req.user!.email, 'payment.refund', `${order.referenceCode}:${order.userEmail}`);
    addNotification('payment', 'Order Refunded', `${order.referenceCode} refunded (${order.refundReason})`, 'payments');
    void dispatchOutboundWebhooks('payment.refunded', {
      orderId: order.id,
      referenceCode: order.referenceCode,
      userEmail: order.userEmail,
      reason: order.refundReason,
    });
    saveStore(store);
    res.json({ order });
  });

  router.delete('/payments/:id', requirePermission('billing.manage'), (req: AuthedRequest, res) => {
    const id = String(req.params.id);
    const idx = store.paymentOrders.findIndex((o) => o.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'Payment order not found.' });
      return;
    }
    const [removed] = store.paymentOrders.splice(idx, 1);
    for (const evt of store.gmailEvents) {
      if (evt.matchedOrderId === removed.id) {
        evt.matchStatus = 'unmatched';
        delete evt.matchedOrderId;
        delete evt.matchedUserEmail;
      }
    }
    addAudit(req.user!.email, 'payment.delete', `${removed.referenceCode}:${removed.userEmail}`);
    saveStore(store);
    res.json({ ok: true, deletedRef: removed.referenceCode });
  });

  router.post('/payment-events/:id/match', requirePermission('billing.manage'), (req: AuthedRequest, res) => {
    const id = String(req.params.id);
    const evt = store.gmailEvents.find((g) => g.id === id);
    if (!evt) {
      res.status(404).json({ error: 'Payment notification event not found.' });
      return;
    }
    if (evt.matchStatus === 'ping') {
      res.status(400).json({ error: 'Ping events cannot be matched to a payment order.' });
      return;
    }
    const parsed = z.object({ orderId: z.string().min(1).max(100) }).safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Please select a valid payment order to match.' });
      return;
    }
    const order = store.paymentOrders.find((o) => o.id === parsed.data.orderId);
    if (!order) {
      res.status(404).json({ error: 'Selected payment order not found.' });
      return;
    }
    if (order.status === 'refunded') {
      res.status(400).json({ error: 'Refunded orders cannot be matched.' });
      return;
    }

    evt.matchStatus = 'matched';
    evt.matchedOrderId = order.id;
    evt.matchedUserEmail = order.userEmail;
    if (!order.tid && evt.extractedTid) order.tid = evt.extractedTid;
    if (!order.tidLast11 && evt.extractedTidLast11) order.tidLast11 = evt.extractedTidLast11;
    if (!order.senderAccount && evt.extractedSender) order.senderAccount = evt.extractedSender;

    if (order.status !== 'verified') {
      activatePaidOrder(order, 'admin', evt.id);
      addNotification(
        'payment',
        'Payment Manually Matched',
        `${order.referenceCode} (${order.plan.toUpperCase()} · Rs. ${order.amountPkr.toLocaleString()}) matched by ${req.user!.email}`,
        'payments'
      );
      void dispatchOutboundWebhooks('payment.verified', {
        orderId: order.id,
        referenceCode: order.referenceCode,
        userEmail: order.userEmail,
        plan: order.plan,
        amountPkr: order.amountPkr,
      });
    } else {
      order.matchedGmailEventId = evt.id;
      order.updatedAt = new Date().toISOString();
    }

    addAudit(req.user!.email, 'payment.manual_match', `${order.referenceCode} <- ${evt.extractedTid || evt.id}`);
    saveStore(store);
    res.json({ ok: true, event: evt, order });
  });

  router.post('/payment-events/clear-pings', requirePermission('billing.manage'), (req: AuthedRequest, res) => {
    const before = store.gmailEvents.length;
    store.gmailEvents = store.gmailEvents.filter((g) => g.matchStatus !== 'ping');
    const removed = before - store.gmailEvents.length;
    addAudit(req.user!.email, 'payment.clear_pings', `${removed} ping logs removed`);
    saveStore(store);
    res.json({ ok: true, removed });
  });

  router.post('/payment-events/rescan', requirePermission('billing.manage'), (req: AuthedRequest, res) => {
    const result = reprocessUnmatchedGmailEvents();
    addAudit(
      req.user!.email,
      'payment.events_rescan',
      `rescanned=${result.rescanned},upgraded=${result.upgradedTids},matched=${result.autoMatched}`
    );
    saveStore(store);
    res.json({ ok: true, ...result });
  });

  router.delete('/payment-events/:id', requirePermission('billing.manage'), (req: AuthedRequest, res) => {
    const id = String(req.params.id);
    const idx = store.gmailEvents.findIndex((g) => g.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'Payment notification event not found.' });
      return;
    }
    const [removed] = store.gmailEvents.splice(idx, 1);
    addAudit(req.user!.email, 'payment.event_delete', `${removed.subject.slice(0, 60)}`);
    saveStore(store);
    res.json({ ok: true });
  });

  router.patch('/payment-settings', requirePermission('billing.manage'), (req: AuthedRequest, res) => {
    const parsed = z
      .object({
        accountName: z.string().trim().min(2).max(80).optional(),
        accountNumber: z.string().trim().min(5).max(40).optional(),
        nayapayId: z.string().trim().min(3).max(120).optional(),
        pkrPerUsd: z.number().min(100).max(2000).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid payment account settings.' });
      return;
    }
    Object.assign(store.paymentSettings, parsed.data);
    addAudit(req.user!.email, 'payment.settings_update', store.paymentSettings.accountNumber);
    saveStore(store);
    res.json({ paymentSettings: store.paymentSettings });
  });

  router.patch('/plans/:planId', requirePermission('billing.manage'), (req: AuthedRequest, res) => {
    const planId = String(req.params.planId);
    const plan = store.plans.find((p) => p.id === planId);
    if (!plan) {
      res.status(404).json({ error: 'Plan not found.' });
      return;
    }
    const parsed = z
      .object({
        priceMonthly: z.number().min(0).max(999).optional(),
        priceAnnual: z.number().min(0).max(9999).optional(),
        dailyOperations: z.number().int().min(1).max(100000).optional(),
        maxUploadMb: z.number().int().min(1).max(2048).optional(),
        batchLimit: z.number().int().min(1).max(1000).optional(),
        storageMb: z.number().int().min(0).max(1000000).optional(),
        audience: z.string().trim().min(3).max(120).optional(),
        features: z.array(z.string().trim().min(3).max(160)).max(12).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid plan configuration.' });
      return;
    }
    Object.assign(plan, parsed.data);
    addAudit(req.user!.email, 'plan.update', planId);
    saveStore(store);
    res.json({ plans: store.plans });
  });

  // === COUPONS ===
  router.get('/coupons', requirePermission('coupons.manage', 'billing.manage'), (_req, res) => {
    res.json({ coupons: store.coupons });
  });

  router.post('/coupons', requirePermission('coupons.manage'), (req: AuthedRequest, res) => {
    const parsed = z
      .object({
        code: z.string().trim().min(3).max(32).regex(/^[A-Za-z0-9_-]+$/, 'Code can only use letters, numbers, - and _'),
        type: z.enum(['percentage', 'fixed_usd']),
        value: z.number().positive(),
        maxUses: z.number().int().min(1).max(100000).default(100),
        perUserLimit: z.number().int().min(1).max(50).default(1),
        planRestriction: z.enum(['all', 'pro', 'business']).default('all'),
        trialDurationDays: z.number().int().min(1).max(3650).nullable().optional(),
        expiresAt: z.string().nullable().optional(),
        active: z.boolean().default(true),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid coupon configuration.' });
      return;
    }
    if (parsed.data.type === 'percentage' && parsed.data.value > 100) {
      res.status(400).json({ error: 'Percentage discount cannot exceed 100%.' });
      return;
    }
    if (parsed.data.type === 'fixed_usd' && parsed.data.value > 10000) {
      res.status(400).json({ error: 'Fixed USD discount cannot exceed $10,000.' });
      return;
    }
    if (parsed.data.expiresAt) {
      const expMs = new Date(parsed.data.expiresAt).getTime();
      if (!Number.isFinite(expMs)) {
        res.status(400).json({ error: 'Invalid expiration date.' });
        return;
      }
    }
    const normalizedCode = parsed.data.code.toUpperCase();
    if (store.coupons.some((c) => c.code === normalizedCode)) {
      res.status(409).json({ error: `Coupon code ${normalizedCode} already exists.` });
      return;
    }

    const coupon: CouponCode = {
      id: crypto.randomUUID(),
      code: normalizedCode,
      type: parsed.data.type,
      value: parsed.data.value,
      maxUses: parsed.data.maxUses,
      usedCount: 0,
      perUserLimit: parsed.data.perUserLimit,
      planRestriction: parsed.data.planRestriction,
      trialDurationDays: parsed.data.trialDurationDays !== undefined ? parsed.data.trialDurationDays : undefined,
      expiresAt: parsed.data.expiresAt || null,
      active: parsed.data.active,
      createdAt: new Date().toISOString(),
    };
    store.coupons.unshift(coupon);
    addAudit(req.user!.email, 'coupon.create', coupon.code);
    saveStore(store);
    res.status(201).json({ coupon });
  });

  router.patch('/coupons/:id', requirePermission('coupons.manage'), (req: AuthedRequest, res) => {
    const id = String(req.params.id);
    const coupon = store.coupons.find((c) => c.id === id);
    if (!coupon) {
      res.status(404).json({ error: 'Coupon not found.' });
      return;
    }
    const parsed = z
      .object({
        active: z.boolean().optional(),
        maxUses: z.number().int().min(1).max(100000).optional(),
        trialDurationDays: z.number().int().min(1).max(3650).nullable().optional(),
        expiresAt: z.string().nullable().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid coupon update.' });
      return;
    }
    Object.assign(coupon, parsed.data);
    addAudit(req.user!.email, 'coupon.update', coupon.code);
    saveStore(store);
    res.json({ coupon });
  });

  router.delete('/coupons/:id', requirePermission('coupons.manage'), (req: AuthedRequest, res) => {
    const id = String(req.params.id);
    const idx = store.coupons.findIndex((c) => c.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'Coupon not found.' });
      return;
    }
    const [removed] = store.coupons.splice(idx, 1);
    addAudit(req.user!.email, 'coupon.delete', removed.code);
    saveStore(store);
    res.json({ ok: true });
  });

  // === PLAN EXPIRY CHECK & REMINDERS ===
  router.post('/billing/run-expiry-check', requirePermission('billing.manage', 'settings.manage'), async (req: AuthedRequest, res) => {
    const result = await ctx.runPlanExpiryCheck();
    const nowMs = Date.now();
    const threeDaysMs = 72 * 3_600_000;
    const expiringSoonCount = store.users.filter((u) => {
      if (u.plan === 'free' || !u.planExpiresAt) return false;
      const ms = new Date(u.planExpiresAt).getTime();
      return Number.isFinite(ms) && ms > nowMs && ms - nowMs <= threeDaysMs;
    }).length;
    addAudit(
      req.user!.email,
      'billing.expiry_check',
      `downgraded=${result.downgraded},reminded=${result.reminded},emails=${result.emailsSent}`
    );
    res.json({ ...result, expiringSoonCount });
  });

  // === SEO CENTER & ANNOUNCEMENTS ===
  router.get('/seo', requirePermission('seo.manage', 'analytics.read'), (_req, res) => {
    res.json({ seoSettings: store.seoSettings });
  });

  router.patch('/seo', requirePermission('seo.manage'), (req: AuthedRequest, res) => {
    const parsed = z
      .object({
        globalTitleSuffix: z.string().trim().max(40).optional(),
        defaultOgImage: z.string().trim().max(300).optional(),
        homeTitle: z.string().trim().min(5).max(140).optional(),
        homeDescription: z.string().trim().min(10).max(320).optional(),
        robotsExtraRules: z.string().max(4000).optional(),
        customPages: z
          .array(
            z.object({
              path: z.string().trim().min(1).max(160),
              title: z.string().trim().min(2).max(140),
              description: z.string().trim().min(5).max(320),
              canonical: z.string().trim().max(260).optional(),
              noindex: z.boolean().optional(),
            })
          )
          .max(50)
          .optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid SEO settings.' });
      return;
    }
    Object.assign(store.seoSettings, parsed.data);
    addAudit(req.user!.email, 'seo.settings_update', 'seoSettings');
    saveStore(store);
    res.json({ seoSettings: store.seoSettings });
  });

  router.post('/seo/redirects', requirePermission('seo.manage'), (req: AuthedRequest, res) => {
    const parsed = z
      .object({
        fromPath: z.string().trim().min(2).max(200),
        toPath: z.string().trim().min(1).max(300),
        statusCode: z.union([z.literal(301), z.literal(302)]).default(301),
        enabled: z.boolean().default(true),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid redirect rule.' });
      return;
    }
    const fromPath = parsed.data.fromPath.startsWith('/') ? parsed.data.fromPath : `/${parsed.data.fromPath}`;
    if (fromPath === parsed.data.toPath) {
      res.status(400).json({ error: 'Source and destination path cannot match.' });
      return;
    }
    if (fromPath.startsWith('/api') || fromPath.startsWith('/admin')) {
      res.status(400).json({ error: 'Cannot add redirects on /api or /admin routes.' });
      return;
    }
    if (!isSafeRedirectTarget(parsed.data.toPath)) {
      res.status(400).json({ error: 'Destination must be a relative /path or an https:// / http:// URL.' });
      return;
    }
    const rule = {
      id: crypto.randomUUID(),
      fromPath,
      toPath: parsed.data.toPath,
      statusCode: parsed.data.statusCode,
      enabled: parsed.data.enabled,
      createdAt: new Date().toISOString(),
    };
    store.seoSettings.redirects.unshift(rule);
    addAudit(req.user!.email, 'seo.redirect_create', `${rule.fromPath} -> ${rule.toPath}`);
    saveStore(store);
    res.status(201).json({ redirect: rule, seoSettings: store.seoSettings });
  });

  router.delete('/seo/redirects/:id', requirePermission('seo.manage'), (req: AuthedRequest, res) => {
    const id = String(req.params.id);
    store.seoSettings.redirects = store.seoSettings.redirects.filter((r) => r.id !== id);
    addAudit(req.user!.email, 'seo.redirect_delete', id);
    saveStore(store);
    res.json({ ok: true, seoSettings: store.seoSettings });
  });

  const safeHrefSchema = z
    .string()
    .trim()
    .max(500)
    .refine(
      (val) =>
        val === '' ||
        val.startsWith('#/') ||
        val.startsWith('/') ||
        /^https?:\/\//i.test(val) ||
        /^mailto:/i.test(val),
      'URL must start with https://, http://, mailto:, /, or #/'
    );

  const safeImageSchema = z
    .string()
    .trim()
    .max(950_000)
    .refine(
      (val) =>
        val === '' ||
        val.startsWith('/') ||
        /^https?:\/\//i.test(val) ||
        /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(val),
      'Image must be an https:// URL, local path, or PNG/JPG/WebP/GIF upload'
    );

  const announcementPayloadSchema = z.object({
    title: z.string().trim().min(2).max(140),
    body: z.string().trim().min(2).max(900),
    severity: z.enum(['info', 'update', 'promo', 'maintenance']).default('info'),
    displayType: z.enum(['banner', 'card', 'popup', 'both']).default('banner'),
    badgeLabel: z.string().trim().max(40).optional(),
    imageUrl: safeImageSchema.optional(),
    ctaLabel: z.string().trim().max(60).optional(),
    ctaUrl: safeHrefSchema.optional(),
    secondaryCtaLabel: z.string().trim().max(60).optional(),
    secondaryCtaUrl: safeHrefSchema.optional(),
    delaySeconds: z.number().int().min(0).max(60).default(2),
    frequency: z.enum(['always', 'once_session', 'once_day', 'once_ever']).default('once_session'),
    dismissible: z.boolean().default(true),
    active: z.boolean().default(true),
    startsAt: z.string().trim().max(40).nullable().optional(),
    expiresAt: z.string().trim().max(40).nullable().optional(),
  });

  router.post('/announcements', requirePermission('marketing.manage'), (req: AuthedRequest, res) => {
    const parsed = announcementPayloadSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Please complete title and message.' });
      return;
    }
    const nowIso = new Date().toISOString();
    const item: StoredAnnouncement = {
      id: crypto.randomUUID(),
      ...parsed.data,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    store.announcements.unshift(item);
    addAudit(req.user!.email, 'announcement.create', item.title);
    saveStore(store);
    res.status(201).json({ announcement: item });
  });

  router.patch('/announcements/:id', requirePermission('marketing.manage'), (req: AuthedRequest, res) => {
    const id = String(req.params.id);
    const existing = store.announcements.find((a) => a.id === id);
    if (!existing) {
      res.status(404).json({ error: 'Announcement not found.' });
      return;
    }
    const parsed = announcementPayloadSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid announcement update.' });
      return;
    }
    Object.assign(existing, parsed.data, { updatedAt: new Date().toISOString() });
    addAudit(req.user!.email, 'announcement.update', existing.title);
    saveStore(store);
    res.json({ announcement: existing });
  });

  router.delete('/announcements/:id', requirePermission('marketing.manage'), (req: AuthedRequest, res) => {
    const id = String(req.params.id);
    store.announcements = store.announcements.filter((a) => a.id !== id);
    addAudit(req.user!.email, 'announcement.delete', id);
    saveStore(store);
    res.json({ ok: true });
  });

  // === CUSTOMER SUPPORT TICKETS ===
  router.get('/tickets', requirePermission('support.manage'), (req, res) => {
    const status = String(req.query.status || 'all');
    const priority = String(req.query.priority || 'all');
    const q = String(req.query.q || '').trim().toLowerCase();
    let list = store.tickets;
    if (status !== 'all') list = list.filter((t) => t.status === status);
    if (priority !== 'all') list = list.filter((t) => (t.priority || 'medium') === priority);
    if (q) {
      list = list.filter(
        (t) =>
          t.subject.toLowerCase().includes(q) ||
          t.email.toLowerCase().includes(q) ||
          t.name.toLowerCase().includes(q) ||
          t.message.toLowerCase().includes(q)
      );
    }
    res.json({ tickets: list });
  });

  router.patch('/tickets/:id', requirePermission('support.manage'), (req: AuthedRequest, res) => {
    const id = String(req.params.id);
    const ticket = store.tickets.find((t) => t.id === id);
    if (!ticket) {
      res.status(404).json({ error: 'Ticket not found.' });
      return;
    }
    const parsed = z
      .object({
        status: z.enum(['open', 'in_progress', 'waiting_user', 'resolved', 'closed']).optional(),
        priority: z.enum(['low', 'medium', 'high', 'urgent']).optional(),
        assignedTo: z.string().trim().max(120).optional(),
        category: z.enum(['general', 'billing', 'bug', 'feature', 'account']).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid ticket update payload.' });
      return;
    }
    Object.assign(ticket, parsed.data);
    ticket.updatedAt = new Date().toISOString();
    addAudit(req.user!.email, 'ticket.update', `${id}:${ticket.status}/${ticket.priority || 'medium'}`);
    saveStore(store);
    res.json({ ticket });
  });

  router.post('/tickets/:id/reply', requirePermission('support.manage'), async (req: AuthedRequest, res) => {
    const id = String(req.params.id);
    const ticket = store.tickets.find((t) => t.id === id);
    if (!ticket) {
      res.status(404).json({ error: 'Ticket not found.' });
      return;
    }
    const parsed = z
      .object({
        body: z.string().trim().min(2).max(2000),
        internal: z.boolean().default(false),
        sendEmail: z.boolean().default(false),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Reply message is required.' });
      return;
    }

    if (!Array.isArray(ticket.replies)) ticket.replies = [];
    const reply = {
      id: crypto.randomUUID(),
      author: req.user!.email,
      role: 'admin' as const,
      body: parsed.data.body,
      internal: parsed.data.internal,
      createdAt: new Date().toISOString(),
    };
    ticket.replies.push(reply);
    if (!parsed.data.internal && ticket.status === 'open') {
      ticket.status = 'waiting_user';
    }
    ticket.updatedAt = reply.createdAt;

    let emailed = false;
    if (!parsed.data.internal && parsed.data.sendEmail) {
      const cfg = getResendConfig();
      if (cfg.configured) {
        const resEmail = await sendResendEmail({
          to: ticket.email,
          subject: `Re: [AAHORA Support] ${ticket.subject}`,
          html: buildSupportReplyEmailHtml({
            recipientName: ticket.name,
            ticketSubject: ticket.subject,
            ticketId: ticket.id,
            replyBody: parsed.data.body,
            appUrl: cfg.appUrl,
          }),
          text: `Hi ${ticket.name},\n\n${parsed.data.body}\n\n— AAHORA Support (${cfg.appUrl})`,
        });
        emailed = resEmail.ok;
      }
    }

    addAudit(
      req.user!.email,
      parsed.data.internal ? 'ticket.internal_note' : 'ticket.reply',
      `${ticket.id}:${ticket.email}`
    );
    saveStore(store);
    res.status(201).json({ ticket, reply, emailed });
  });

  router.delete('/tickets/:id', requirePermission('support.manage'), (req: AuthedRequest, res) => {
    const id = String(req.params.id);
    const before = store.tickets.length;
    store.tickets = store.tickets.filter((t) => t.id !== id);
    if (store.tickets.length === before) {
      res.status(404).json({ error: 'Ticket not found.' });
      return;
    }
    addAudit(req.user!.email, 'ticket.delete', id);
    saveStore(store);
    res.json({ ok: true });
  });

  // === NOTIFICATIONS ===
  router.get('/notifications', requirePermission('analytics.read'), (_req, res) => {
    res.json({
      notifications: store.notifications.slice(0, 60),
      unreadCount: store.notifications.filter((n) => !n.read).length,
    });
  });

  router.post('/notifications/read', requirePermission('analytics.read'), (req, res) => {
    const parsed = z
      .object({ id: z.string().optional(), all: z.boolean().optional() })
      .safeParse(req.body || {});
    if (parsed.success && parsed.data.all) {
      for (const n of store.notifications) n.read = true;
    } else if (parsed.success && parsed.data.id) {
      const n = store.notifications.find((item) => item.id === parsed.data.id);
      if (n) n.read = true;
    }
    saveStore(store);
    res.json({
      ok: true,
      unreadCount: store.notifications.filter((n) => !n.read).length,
    });
  });

  // === SECURITY CENTER & AUDIT LOG ===
  router.get('/security', requirePermission('security.manage'), (req: AuthedRequest, res) => {
    pruneExpiredSessions();
    const userMap = new Map(store.users.map((u) => [u.id, u]));
    const sessions = store.sessions.map((s) => {
      const u = userMap.get(s.userId);
      const sid = s.id || crypto.createHash('sha256').update(s.token).digest('hex').slice(0, 16);
      return {
        id: sid,
        userId: s.userId,
        userEmail: u?.email || 'unknown',
        userName: u?.name || 'Unknown User',
        isAdminSession: Boolean(s.isAdminSession),
        ip: s.ip || 'unknown',
        userAgent: s.userAgent || 'Browser',
        createdAt: s.createdAt,
        lastSeenAt: s.lastSeenAt || s.createdAt,
        expiresAt: s.expiresAt,
        isCurrent: s.token === req.sessionToken,
      };
    });

    res.json({
      sessions,
      loginHistory: store.loginHistory.slice(0, 100),
      ipRules: store.ipRules,
      roles: Object.entries(ADMIN_ROLE_DEFINITIONS).map(([id, def]) => ({ id, ...def })),
    });
  });

  router.delete('/security/sessions/:sessionId', requirePermission('security.manage'), (req: AuthedRequest, res) => {
    const sid = String(req.params.sessionId);
    const idx = store.sessions.findIndex(
      (s) => (s.id || crypto.createHash('sha256').update(s.token).digest('hex').slice(0, 16)) === sid
    );
    if (idx === -1) {
      res.status(404).json({ error: 'Session not found.' });
      return;
    }
    if (store.sessions[idx].token === req.sessionToken) {
      res.status(400).json({ error: 'Cannot terminate your own active session from here.' });
      return;
    }
    const [removed] = store.sessions.splice(idx, 1);
    addAudit(req.user!.email, 'security.session_killed', removed.userId);
    saveStore(store);
    res.json({ ok: true });
  });

  router.post('/security/ip-rules', requirePermission('security.manage'), (req: AuthedRequest, res) => {
    const parsed = z
      .object({
        ip: z.string().trim().min(3).max(64),
        mode: z.enum(['allow', 'block']),
        note: z.string().trim().max(160).default(''),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a valid IP address.' });
      return;
    }
    const callerIp = (req.ip || req.socket.remoteAddress || '').replace(/^::ffff:/, '');
    const targetIp = parsed.data.ip.replace(/^::ffff:/, '').trim();
    if (!isValidIpOrCidr(targetIp)) {
      res.status(400).json({ error: 'Enter a valid IPv4, IPv6, or CIDR address (e.g. 203.0.113.5 or 198.51.100.0/24).' });
      return;
    }
    if (parsed.data.mode === 'block' && callerIp && targetIp === callerIp) {
      res.status(400).json({ error: 'Cannot block your own current IP address.' });
      return;
    }
    const rule: IpAccessRule = {
      id: crypto.randomUUID(),
      ip: targetIp,
      mode: parsed.data.mode,
      note: parsed.data.note,
      createdAt: new Date().toISOString(),
    };
    store.ipRules.unshift(rule);
    addAudit(req.user!.email, `security.ip_${rule.mode}`, rule.ip);
    saveStore(store);
    res.status(201).json({ rule, ipRules: store.ipRules });
  });

  router.delete('/security/ip-rules/:id', requirePermission('security.manage'), (req: AuthedRequest, res) => {
    const id = String(req.params.id);
    store.ipRules = store.ipRules.filter((r) => r.id !== id);
    addAudit(req.user!.email, 'security.ip_rule_delete', id);
    saveStore(store);
    res.json({ ok: true, ipRules: store.ipRules });
  });

  router.get('/audit', requirePermission('analytics.read'), (req, res) => {
    const q = String(req.query.q || '').trim().toLowerCase();
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Math.max(10, Number(req.query.limit || 40)));
    let list = store.auditLogs;
    if (q) {
      list = list.filter(
        (l) =>
          l.actor.toLowerCase().includes(q) ||
          l.action.toLowerCase().includes(q) ||
          l.target.toLowerCase().includes(q)
      );
    }
    const total = list.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, totalPages);
    res.json({
      auditLogs: list.slice((safePage - 1) * limit, safePage * limit),
      total,
      page: safePage,
      totalPages,
    });
  });

  // === DEVELOPER CENTER: API KEYS & OUTBOUND WEBHOOKS ===
  router.get('/api-keys', requirePermission('webhooks.manage'), (_req, res) => {
    const safe = store.apiKeys.map(({ keyHash: _omit, ...rest }) => rest);
    res.json({ apiKeys: safe });
  });

  router.post('/api-keys', requirePermission('webhooks.manage'), (req: AuthedRequest, res) => {
    const parsed = z
      .object({
        name: z.string().trim().min(2).max(60),
        scopes: z.array(z.enum(['tools:read', 'status:read', 'usage:write'])).min(1).default(['tools:read', 'status:read']),
        rateLimitPerMin: z.number().int().min(5).max(5000).default(120),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid API key settings.' });
      return;
    }

    const randomPart = crypto.randomBytes(20).toString('hex');
    const plaintextKey = `aahora_live_${randomPart}`;
    const prefix = `${plaintextKey.slice(0, 18)}...`;
    const record: StoredApiKey = {
      id: crypto.randomUUID(),
      name: parsed.data.name,
      prefix,
      keyHash: hashApiKey(plaintextKey),
      scopes: parsed.data.scopes,
      rateLimitPerMin: parsed.data.rateLimitPerMin,
      status: 'active',
      lastUsedAt: null,
      usageCount: 0,
      createdBy: req.user!.email,
      createdAt: new Date().toISOString(),
    };
    store.apiKeys.unshift(record);
    addAudit(req.user!.email, 'apikey.create', `${record.name} (${record.prefix})`);
    saveStore(store);

    const { keyHash: _omit, ...safeKey } = record;
    res.status(201).json({ apiKey: safeKey, plaintextKey });
  });

  router.patch('/api-keys/:id', requirePermission('webhooks.manage'), (req: AuthedRequest, res) => {
    const id = String(req.params.id);
    const key = store.apiKeys.find((k) => k.id === id);
    if (!key) {
      res.status(404).json({ error: 'API key not found.' });
      return;
    }
    const parsed = z.object({ status: z.enum(['active', 'revoked']) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid status.' });
      return;
    }
    key.status = parsed.data.status;
    addAudit(req.user!.email, `apikey.${key.status}`, key.name);
    saveStore(store);
    const { keyHash: _omit, ...safeKey } = key;
    res.json({ apiKey: safeKey });
  });

  router.delete('/api-keys/:id', requirePermission('webhooks.manage'), (req: AuthedRequest, res) => {
    const id = String(req.params.id);
    const idx = store.apiKeys.findIndex((k) => k.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'API key not found.' });
      return;
    }
    const [removed] = store.apiKeys.splice(idx, 1);
    addAudit(req.user!.email, 'apikey.delete', removed.name);
    saveStore(store);
    res.json({ ok: true });
  });

  router.get('/webhooks', requirePermission('webhooks.manage'), (_req, res) => {
    const webhooks = store.webhooks.map(({ secret: _omit, ...safe }) => safe);
    res.json({
      webhooks,
      deliveries: store.webhookDeliveries.slice(0, 60),
    });
  });

  router.post('/webhooks', requirePermission('webhooks.manage'), async (req: AuthedRequest, res) => {
    const parsed = z
      .object({
        name: z.string().trim().min(2).max(60),
        url: z.string().trim().url().max(400),
        events: z.array(z.string().min(2).max(60)).min(1).max(12),
        enabled: z.boolean().default(true),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a valid webhook name, HTTPS/HTTP URL, and at least one event.' });
      return;
    }
    const urlCheck = await validateSafeExternalUrl(parsed.data.url);
    if (!urlCheck.ok) {
      res.status(400).json({ error: urlCheck.reason || 'Webhook URL blocked by SSRF security policy.' });
      return;
    }

    const secret = `whsec_${crypto.randomBytes(20).toString('hex')}`;
    const webhook: StoredWebhook = {
      id: crypto.randomUUID(),
      name: parsed.data.name,
      url: parsed.data.url,
      events: parsed.data.events,
      enabled: parsed.data.enabled,
      secret,
      secretPreview: `${secret.slice(0, 11)}...`,
      createdAt: new Date().toISOString(),
    };
    store.webhooks.unshift(webhook);
    addAudit(req.user!.email, 'webhook.create', `${webhook.name} -> ${webhook.url}`);
    saveStore(store);
    const { secret: _omit, ...safe } = webhook;
    res.status(201).json({ webhook: safe, signingSecret: secret });
  });

  router.patch('/webhooks/:id', requirePermission('webhooks.manage'), (req: AuthedRequest, res) => {
    const id = String(req.params.id);
    const w = store.webhooks.find((item) => item.id === id);
    if (!w) {
      res.status(404).json({ error: 'Webhook not found.' });
      return;
    }
    const parsed = z.object({ enabled: z.boolean() }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid toggle payload.' });
      return;
    }
    w.enabled = parsed.data.enabled;
    addAudit(req.user!.email, `webhook.${w.enabled ? 'enable' : 'disable'}`, w.name);
    saveStore(store);
    const { secret: _omit, ...safe } = w;
    res.json({ webhook: safe });
  });

  router.delete('/webhooks/:id', requirePermission('webhooks.manage'), (req: AuthedRequest, res) => {
    const id = String(req.params.id);
    const idx = store.webhooks.findIndex((item) => item.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'Webhook not found.' });
      return;
    }
    const [removed] = store.webhooks.splice(idx, 1);
    addAudit(req.user!.email, 'webhook.delete', removed.name);
    saveStore(store);
    res.json({ ok: true });
  });

  router.post('/webhooks/:id/test', requirePermission('webhooks.manage'), async (req: AuthedRequest, res) => {
    const id = String(req.params.id);
    const w = store.webhooks.find((item) => item.id === id);
    if (!w) {
      res.status(404).json({ error: 'Webhook not found.' });
      return;
    }
    const delivery = await deliverWebhookSingle(w, 'webhook.test', {
      triggeredBy: req.user!.email,
      message: 'AAHORA Control Center outbound webhook test event.',
    });
    addAudit(req.user!.email, 'webhook.test', `${w.name}:${delivery.success ? 'ok' : 'fail'}`);
    saveStore(store);
    res.json({ delivery });
  });

  router.post('/webhooks/deliveries/:deliveryId/retry', requirePermission('webhooks.manage'), async (req: AuthedRequest, res) => {
    const deliveryId = String(req.params.deliveryId);
    const prev = store.webhookDeliveries.find((d) => d.id === deliveryId);
    if (!prev) {
      res.status(404).json({ error: 'Delivery record not found.' });
      return;
    }
    const w = store.webhooks.find((item) => item.id === prev.webhookId);
    if (!w) {
      res.status(404).json({ error: 'Parent webhook endpoint no longer exists.' });
      return;
    }
    let parsedPayload: Record<string, unknown> = {};
    try {
      parsedPayload = JSON.parse(prev.payload);
    } catch {
      parsedPayload = {};
    }
    const delivery = await deliverWebhookSingle(w, prev.event, parsedPayload);
    addAudit(req.user!.email, 'webhook.retry', `${w.name}:${prev.event}`);
    saveStore(store);
    res.json({ delivery });
  });

  // === SETTINGS & RESEND TEST ===
  router.patch('/settings', requirePermission('settings.manage'), (req: AuthedRequest, res) => {
    const parsed = z
      .object({
        siteTitle: z.string().trim().min(2).max(40).optional(),
        tagline: z.string().trim().max(120).optional(),
        maintenanceMode: z.boolean().optional(),
        maintenanceStartAt: z.string().trim().max(40).nullable().optional(),
        maintenanceEndAt: z.string().trim().max(40).nullable().optional(),
        maintenanceTitle: z.string().trim().max(140).optional(),
        maintenanceMessage: z.string().trim().max(700).optional(),
        maintenanceEta: z.string().trim().max(40).nullable().optional(),
        maintenanceImageUrl: safeImageSchema.optional(),
        maintenanceCtaLabel: z.string().trim().max(60).optional(),
        maintenanceCtaUrl: safeHrefSchema.optional(),
        maintenanceShowCountdown: z.boolean().optional(),
        maintenanceAllowAdmins: z.boolean().optional(),
        comingSoonMode: z.boolean().optional(),
        comingSoonBadge: z.string().trim().max(60).optional(),
        comingSoonTitle: z.string().trim().max(160).optional(),
        comingSoonMessage: z.string().trim().max(700).optional(),
        comingSoonLaunchAt: z.string().trim().max(40).nullable().optional(),
        comingSoonImageUrl: safeImageSchema.optional(),
        comingSoonShowCountdown: z.boolean().optional(),
        comingSoonShowWaitlist: z.boolean().optional(),
        comingSoonWaitlistButtonLabel: z.string().trim().max(50).optional(),
        comingSoonWaitlistSuccessMessage: z.string().trim().max(260).optional(),
        comingSoonAllowAdmins: z.boolean().optional(),
        comingSoonAllowPreview: z.boolean().optional(),
        comingSoonCtaLabel: z.string().trim().max(60).optional(),
        comingSoonCtaUrl: safeHrefSchema.optional(),
        comingSoonHighlights: z.array(z.string().trim().min(1).max(160)).max(6).optional(),
        registrationOpen: z.boolean().optional(),
        requireEmailVerification: z.boolean().optional(),
        allowGuestTools: z.boolean().optional(),
        showPricingNav: z.boolean().optional(),
        cookieNoticeEnabled: z.boolean().optional(),
        cookieNoticeText: z.string().trim().max(320).optional(),
        footerCopyright: z.string().trim().max(140).optional(),
        contactEmail: z.string().trim().email().or(z.literal('')).optional(),
        supportPhone: z.string().trim().max(40).optional(),
        defaultLanguage: z.string().trim().max(20).optional(),
        defaultTimezone: z.string().trim().max(50).optional(),
        currencyDisplay: z.string().trim().max(16).optional(),
        maxUploadMbGlobal: z.number().int().min(1).max(2048).optional(),
        allowedFileTypes: z.string().trim().max(240).optional(),
        retentionDays: z.number().int().min(1).max(3650).optional(),
        privacySummary: z.string().trim().max(600).optional(),
        termsSummary: z.string().trim().max(600).optional(),
        cookiePolicySummary: z.string().trim().max(600).optional(),
        accentColor: z.string().trim().max(24).optional(),
        topBarEnabled: z.boolean().optional(),
        topBarMessage: z.string().trim().max(260).optional(),
        topBarTone: z.enum(['info', 'update', 'promo', 'maintenance']).optional(),
        topBarCtaLabel: z.string().trim().max(50).optional(),
        topBarCtaUrl: safeHrefSchema.optional(),
        topBarDismissible: z.boolean().optional(),
        welcomePopupEnabled: z.boolean().optional(),
        welcomePopupBadge: z.string().trim().max(40).optional(),
        welcomePopupTitle: z.string().trim().max(140).optional(),
        welcomePopupMessage: z.string().trim().max(800).optional(),
        welcomePopupImageUrl: safeImageSchema.optional(),
        welcomePopupCtaLabel: z.string().trim().max(60).optional(),
        welcomePopupCtaUrl: safeHrefSchema.optional(),
        welcomePopupSecondaryLabel: z.string().trim().max(60).optional(),
        welcomePopupSecondaryUrl: safeHrefSchema.optional(),
        welcomePopupDelaySeconds: z.number().int().min(0).max(60).optional(),
        welcomePopupFrequency: z.enum(['always', 'once_session', 'once_day', 'once_ever']).optional(),
        welcomePopupDismissible: z.boolean().optional(),
        socialTwitter: safeHrefSchema.optional(),
        socialGithub: safeHrefSchema.optional(),
        socialLinkedin: safeHrefSchema.optional(),
        socialYoutube: safeHrefSchema.optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid settings.' });
      return;
    }
    if (parsed.data.maintenanceStartAt) {
      const sMs = new Date(parsed.data.maintenanceStartAt).getTime();
      if (!Number.isFinite(sMs)) {
        res.status(400).json({ error: 'Invalid maintenance start time.' });
        return;
      }
    }
    if (parsed.data.maintenanceEndAt) {
      const eMs = new Date(parsed.data.maintenanceEndAt).getTime();
      if (!Number.isFinite(eMs)) {
        res.status(400).json({ error: 'Invalid maintenance end time.' });
        return;
      }
    }
    const nextStart =
      parsed.data.maintenanceStartAt !== undefined
        ? parsed.data.maintenanceStartAt
        : store.siteSettings.maintenanceStartAt;
    const nextEnd =
      parsed.data.maintenanceEndAt !== undefined
        ? parsed.data.maintenanceEndAt
        : store.siteSettings.maintenanceEndAt;
    if (nextStart && nextEnd && new Date(nextEnd).getTime() <= new Date(nextStart).getTime()) {
      res.status(400).json({ error: 'Maintenance end time must be after the start time.' });
      return;
    }

    const wasComingSoon = Boolean(store.siteSettings.comingSoonMode);
    Object.assign(store.siteSettings, parsed.data);
    if (parsed.data.comingSoonMode === true && !wasComingSoon) {
      store.siteSettings.comingSoonAutoLaunchedAt = null;
    }
    addAudit(
      req.user!.email,
      'settings.update',
      `maintenance=${store.siteSettings.maintenanceMode},comingSoon=${Boolean(store.siteSettings.comingSoonMode)},reg=${store.siteSettings.registrationOpen ?? true}`
    );
    saveStore(store);
    res.json({ siteSettings: store.siteSettings });
  });

  // === COMING SOON WAITLIST ===
  router.get('/waitlist', requirePermission('settings.manage'), (_req: AuthedRequest, res) => {
    const subscribers = Array.isArray(store.waitlist) ? store.waitlist : [];
    res.json({ subscribers, total: subscribers.length });
  });

  router.delete('/waitlist/:id', requirePermission('settings.manage'), (req: AuthedRequest, res) => {
    const id = String(req.params.id);
    if (!Array.isArray(store.waitlist)) store.waitlist = [];
    const idx = store.waitlist.findIndex((w) => w.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'Subscriber not found.' });
      return;
    }
    const [removed] = store.waitlist.splice(idx, 1);
    addAudit(req.user!.email, 'waitlist.delete', removed.email);
    saveStore(store);
    res.json({ ok: true, deletedEmail: removed.email });
  });

  const broadcastSchema = z.object({
    subject: z.string().trim().min(3).max(160),
    heading: z.string().trim().min(3).max(140),
    body: z.string().trim().min(10).max(4000),
    ctaLabel: z.string().trim().min(1).max(60).optional(),
    ctaUrl: z.string().trim().max(300).optional(),
    couponCode: z.string().trim().max(40).nullable().optional(),
  });

  function resolveBroadcastEmail(input: z.infer<typeof broadcastSchema>) {
    const cfg = getResendConfig();
    const baseUrl = (cfg.appUrl || 'https://aahora.ahsanali.bond').replace(/\/+$/, '');
    let safeCtaUrl = `${baseUrl}/#/pricing`;
    if (input.ctaUrl && input.ctaUrl.trim()) {
      const trimmed = input.ctaUrl.trim();
      if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
        safeCtaUrl = `${baseUrl}${trimmed}`;
      } else if (/^https?:\/\//i.test(trimmed)) {
        safeCtaUrl = trimmed;
      }
    }
    let couponLabel: string | undefined;
    let normalizedCoupon = input.couponCode ? input.couponCode.trim().toUpperCase() : '';
    if (normalizedCoupon) {
      const found = store.coupons.find((c) => c.code === normalizedCoupon);
      if (found) {
        if (found.type === 'percentage' && found.value >= 100) {
          const dLabel = found.trialDurationDays ? `${found.trialDurationDays}-Day` : 'Free';
          couponLabel = `100% Free ${dLabel} Launch Trial`;
        } else if (found.type === 'percentage') {
          couponLabel = `${found.value}% Off Launch Coupon`;
        } else {
          couponLabel = `$${found.value} Off Launch Coupon`;
        }
      } else {
        normalizedCoupon = '';
      }
    }
    const html = buildWaitlistBroadcastEmailHtml({
      subject: input.subject,
      heading: input.heading,
      body: input.body,
      ctaLabel: input.ctaLabel || 'Explore AAHORA',
      ctaUrl: safeCtaUrl,
      couponCode: normalizedCoupon || undefined,
      couponLabel,
      appUrl: baseUrl,
    });
    const text = [
      input.heading,
      '',
      input.body,
      ...(normalizedCoupon ? ['', `Promo Code: ${normalizedCoupon}${couponLabel ? ` (${couponLabel})` : ''}`] : []),
      '',
      `${input.ctaLabel || 'Explore AAHORA'}: ${safeCtaUrl}`,
    ].join('\n');
    return { html, text, normalizedCoupon: normalizedCoupon || null, safeCtaUrl };
  }

  router.get('/waitlist/broadcasts', requirePermission('settings.manage'), (_req: AuthedRequest, res) => {
    const broadcasts = Array.isArray(store.waitlistBroadcasts) ? store.waitlistBroadcasts : [];
    const seen = new Set<string>();
    for (const sub of store.waitlist || []) {
      const em = String(sub.email || '').trim().toLowerCase();
      if (em) seen.add(em);
    }
    res.json({
      broadcasts,
      resendConfigured: getResendConfig().configured,
      subscriberCount: seen.size,
    });
  });

  router.post('/waitlist/broadcast/preview', requirePermission('settings.manage'), (req: AuthedRequest, res) => {
    const parsed = broadcastSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid broadcast content.' });
      return;
    }
    const { html, normalizedCoupon } = resolveBroadcastEmail(parsed.data);
    res.json({ html, couponCode: normalizedCoupon });
  });

  router.post('/waitlist/broadcast/test', requirePermission('settings.manage'), async (req: AuthedRequest, res) => {
    const parsed = broadcastSchema
      .extend({ toEmail: z.string().trim().email().max(180).optional() })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid test email payload.' });
      return;
    }
    const cfg = getResendConfig();
    if (!cfg.configured) {
      res.status(400).json({ error: 'Resend email is not configured on the server (set RESEND_API_KEY and RESEND_FROM_EMAIL).' });
      return;
    }
    const targetEmail = parsed.data.toEmail || req.user!.email;
    const { html, text } = resolveBroadcastEmail(parsed.data);
    const sent = await sendResendEmail({
      to: targetEmail,
      subject: `[TEST] ${parsed.data.subject}`,
      html,
      text,
    });
    if (!sent.ok) {
      res.status(502).json({ error: sent.error || 'Failed to send test email.' });
      return;
    }
    addAudit(req.user!.email, 'waitlist.broadcast_test', targetEmail);
    res.json({ ok: true, toEmail: targetEmail });
  });

  router.post('/waitlist/broadcast/send', requirePermission('settings.manage'), async (req: AuthedRequest, res) => {
    const parsed = broadcastSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid broadcast content.' });
      return;
    }
    const cfg = getResendConfig();
    if (!cfg.configured) {
      res.status(400).json({ error: 'Resend email is not configured on the server. Add RESEND_API_KEY and RESEND_FROM_EMAIL before broadcasting.' });
      return;
    }
    const uniqueEmails: string[] = [];
    const seen = new Set<string>();
    let skippedCount = 0;
    for (const sub of store.waitlist || []) {
      const em = String(sub.email || '').trim().toLowerCase();
      if (!em || !em.includes('@') || seen.has(em) || uniqueEmails.length >= 500) {
        skippedCount += 1;
        continue;
      }
      seen.add(em);
      uniqueEmails.push(em);
    }
    if (!uniqueEmails.length) {
      res.status(400).json({ error: 'No waitlist subscribers found to email.' });
      return;
    }

    const { html, text, normalizedCoupon } = resolveBroadcastEmail(parsed.data);
    let sentCount = 0;
    let failedCount = 0;
    for (let i = 0; i < uniqueEmails.length; i += 1) {
      const em = uniqueEmails[i];
      const result = await sendResendEmail({
        to: em,
        subject: parsed.data.subject,
        html,
        text,
      });
      if (result.ok) sentCount += 1;
      else failedCount += 1;
      if (i + 1 < uniqueEmails.length) {
        await new Promise((r) => setTimeout(r, 120));
      }
    }

    const status: WaitlistBroadcastRecord['status'] =
      sentCount > 0 && failedCount === 0
        ? 'completed'
        : sentCount > 0 && failedCount > 0
          ? 'partial'
          : 'failed';

    const record: WaitlistBroadcastRecord = {
      id: crypto.randomUUID(),
      subject: parsed.data.subject,
      heading: parsed.data.heading,
      body: parsed.data.body,
      couponCode: normalizedCoupon || undefined,
      totalRecipients: uniqueEmails.length,
      sentCount,
      failedCount,
      skippedCount,
      status,
      sentBy: req.user!.email,
      createdAt: new Date().toISOString(),
    };
    if (!Array.isArray(store.waitlistBroadcasts)) store.waitlistBroadcasts = [];
    store.waitlistBroadcasts.unshift(record);
    if (store.waitlistBroadcasts.length > 50) store.waitlistBroadcasts.length = 50;

    addAudit(
      req.user!.email,
      'waitlist.broadcast_send',
      `sent=${sentCount},failed=${failedCount},total=${uniqueEmails.length}${normalizedCoupon ? `,coupon=${normalizedCoupon}` : ''}`
    );
    addNotification(
      'system',
      'Waitlist Broadcast Completed',
      `Sent "${record.subject}" to ${sentCount}/${uniqueEmails.length} waitlist subscribers.`,
      'settings'
    );
    saveStore(store);
    res.json({ broadcast: record });
  });

  router.post('/resend-test', requirePermission('settings.manage'), async (req: AuthedRequest, res) => {
    const parsed = z.object({ toEmail: z.string().trim().email().optional() }).safeParse(req.body || {});
    const targetEmail = parsed.success && parsed.data.toEmail ? parsed.data.toEmail : req.user!.email;
    const cfg = getResendConfig();
    const sent = await sendResendEmail({
      to: targetEmail,
      subject: 'AAHORA Email System Connected (Resend Test)',
      html: buildSystemTestEmailHtml(req.user!.name || 'Admin', cfg.from, cfg.appUrl),
      text: `AAHORA Resend test email from ${cfg.from} (${cfg.appUrl}). Your email delivery is working!`,
    });
    if (!sent.ok) {
      res.status(sent.status).json({ error: sent.error });
      return;
    }
    addAudit(req.user!.email, 'email.resend_test', targetEmail);
    saveStore(store);
    res.json({ ok: true, id: sent.id, message: `Test email sent successfully to ${targetEmail}.` });
  });

  router.post('/maintenance/prune', requirePermission('system.manage'), (req: AuthedRequest, res) => {
    const parsed = z
      .object({
        trimUsageOlderThanDays: z.number().int().min(1).max(365).optional(),
      })
      .safeParse(req.body || {});
    const sessBefore = store.sessions.length;
    const otpBefore = store.pendingRegistrations.length;
    const usageBefore = store.usage.length;

    pruneExpiredSessions();
    pruneExpiredPendingRegistrations();

    if (parsed.success && parsed.data.trimUsageOlderThanDays) {
      const cutoff = Date.now() - parsed.data.trimUsageOlderThanDays * 86_400_000;
      store.usage = store.usage.filter((u) => new Date(u.createdAt).getTime() >= cutoff);
    }

    const prunedSessions = sessBefore - store.sessions.length;
    const prunedOtps = otpBefore - store.pendingRegistrations.length;
    const prunedUsage = usageBefore - store.usage.length;
    addAudit(req.user!.email, 'system.prune', `sessions=${prunedSessions},otps=${prunedOtps},usage=${prunedUsage}`);
    saveStore(store);
    res.json({ prunedSessions, prunedOtps, prunedUsage });
  });

  // === BACKUP & VERIFIED RESTORE CENTER ===
  function createSanitizedBackupPayload(exportedBy: string) {
    return {
      formatVersion: 2,
      exportedAt: new Date().toISOString(),
      exportedBy,
      siteSettings: store.siteSettings,
      seoSettings: store.seoSettings,
      paymentSettings: store.paymentSettings,
      plans: store.plans,
      disabledTools: store.disabledTools,
      toolOverrides: store.toolOverrides,
      coupons: store.coupons,
      announcements: store.announcements,
      tickets: store.tickets,
      paymentOrders: store.paymentOrders,
      gmailEvents: store.gmailEvents,
      auditLogs: store.auditLogs,
      users: store.users.map(sanitizeUser),
    };
  }

  router.get('/backup', requirePermission('backup.manage'), (req: AuthedRequest, res) => {
    const payload = createSanitizedBackupPayload(req.user!.email);
    const filename = `aahora-backup-${payload.exportedAt.slice(0, 10)}.json`;
    addAudit(req.user!.email, 'system.backup_download', filename);
    saveStore(store);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(JSON.stringify(payload, null, 2));
  });

  router.get('/backups', requirePermission('backup.manage'), (_req, res) => {
    const summaries = store.backups.map(({ snapshotJson: _omit, ...rest }) => rest);
    res.json({ backups: summaries });
  });

  router.post('/backups', requirePermission('backup.manage'), (req: AuthedRequest, res) => {
    const payload = createSanitizedBackupPayload(req.user!.email);
    const snapshotJson = JSON.stringify(payload);
    const checksumSha256 = crypto.createHash('sha256').update(snapshotJson, 'utf8').digest('hex');
    const id = crypto.randomUUID();
    const record: StoredBackupRecord = {
      id,
      filename: `aahora-snapshot-${payload.exportedAt.slice(0, 10)}-${id.slice(0, 6)}.json`,
      sizeBytes: Buffer.byteLength(snapshotJson, 'utf8'),
      checksumSha256,
      createdBy: req.user!.email,
      createdAt: payload.exportedAt,
      userCount: store.users.length,
      orderCount: store.paymentOrders.length,
      snapshotJson,
    };
    store.backups.unshift(record);
    if (store.backups.length > 20) store.backups.length = 20;
    addAudit(req.user!.email, 'backup.snapshot_created', record.filename);
    saveStore(store);
    const { snapshotJson: _omit, ...summary } = record;
    res.status(201).json({ backup: summary });
  });

  router.get('/backups/:id/download', requirePermission('backup.manage'), (req: AuthedRequest, res) => {
    const id = String(req.params.id);
    const rec = store.backups.find((b) => b.id === id);
    if (!rec) {
      res.status(404).json({ error: 'Backup snapshot not found.' });
      return;
    }
    addAudit(req.user!.email, 'backup.snapshot_downloaded', rec.filename);
    saveStore(store);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${rec.filename}"`);
    res.send(rec.snapshotJson);
  });

  router.post('/backups/:id/restore', requirePermission('backup.manage'), (req: AuthedRequest, res) => {
    const id = String(req.params.id);
    const rec = store.backups.find((b) => b.id === id);
    if (!rec) {
      res.status(404).json({ error: 'Backup snapshot not found.' });
      return;
    }
    const parsed = z
      .object({
        passcode: z.string().min(8).max(128),
        confirm: z.literal('RESTORE'),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Current admin secret passcode and confirmation "RESTORE" are required.' });
      return;
    }
    const envPasscode = getEnvAdminPasscode();
    if (!envPasscode || !safeSecretEqual(parsed.data.passcode, envPasscode)) {
      addAudit(req.user!.email, 'backup.restore_denied', rec.filename, 'error');
      saveStore(store);
      res.status(401).json({ error: 'Invalid admin secret passcode.' });
      return;
    }

    const computed = crypto.createHash('sha256').update(rec.snapshotJson, 'utf8').digest('hex');
    if (computed !== rec.checksumSha256) {
      res.status(422).json({ error: 'Backup integrity checksum verification failed.' });
      return;
    }

    let snapshot: Record<string, unknown>;
    try {
      snapshot = JSON.parse(rec.snapshotJson) as Record<string, unknown>;
    } catch {
      res.status(422).json({ error: 'Backup snapshot JSON is corrupted.' });
      return;
    }

    // Create automatic pre-restore safety snapshot first
    const prePayload = createSanitizedBackupPayload(`auto-pre-restore:${req.user!.email}`);
    const preJson = JSON.stringify(prePayload);
    store.backups.unshift({
      id: crypto.randomUUID(),
      filename: `aahora-pre-restore-${new Date().toISOString().slice(0, 10)}.json`,
      sizeBytes: Buffer.byteLength(preJson, 'utf8'),
      checksumSha256: crypto.createHash('sha256').update(preJson, 'utf8').digest('hex'),
      createdBy: req.user!.email,
      createdAt: new Date().toISOString(),
      userCount: store.users.length,
      orderCount: store.paymentOrders.length,
      snapshotJson: preJson,
    });
    if (store.backups.length > 20) store.backups.length = 20;

    if (snapshot.siteSettings && typeof snapshot.siteSettings === 'object' && !Array.isArray(snapshot.siteSettings)) {
      Object.assign(store.siteSettings, stripDangerousKeys(snapshot.siteSettings as Record<string, unknown>));
    }
    if (snapshot.seoSettings && typeof snapshot.seoSettings === 'object' && !Array.isArray(snapshot.seoSettings)) {
      Object.assign(store.seoSettings, stripDangerousKeys(snapshot.seoSettings as Record<string, unknown>));
    }
    if (snapshot.paymentSettings && typeof snapshot.paymentSettings === 'object' && !Array.isArray(snapshot.paymentSettings)) {
      Object.assign(store.paymentSettings, stripDangerousKeys(snapshot.paymentSettings as Record<string, unknown>));
    }
    if (Array.isArray(snapshot.plans)) store.plans = snapshot.plans as DataStore['plans'];
    if (Array.isArray(snapshot.disabledTools)) store.disabledTools = snapshot.disabledTools as string[];
    if (snapshot.toolOverrides && typeof snapshot.toolOverrides === 'object' && !Array.isArray(snapshot.toolOverrides)) {
      store.toolOverrides = stripDangerousKeys(snapshot.toolOverrides as Record<string, unknown>) as DataStore['toolOverrides'];
    }
    if (Array.isArray(snapshot.coupons)) store.coupons = snapshot.coupons as CouponCode[];
    if (Array.isArray(snapshot.announcements)) store.announcements = snapshot.announcements as StoredAnnouncement[];
    if (Array.isArray(snapshot.tickets)) store.tickets = snapshot.tickets as DataStore['tickets'];
    if (Array.isArray(snapshot.paymentOrders)) store.paymentOrders = snapshot.paymentOrders as StoredPaymentOrder[];
    if (Array.isArray(snapshot.gmailEvents)) store.gmailEvents = snapshot.gmailEvents as DataStore['gmailEvents'];

    rebuildPaymentIndices();
    addAudit(req.user!.email, 'backup.restored', rec.filename);
    addNotification('system', 'Backup Restored', `Configuration restored from ${rec.filename} by ${req.user!.email}`, 'backups');
    saveStore(store);
    res.json({ ok: true, restoredFrom: rec.filename });
  });

  router.delete('/backups/:id', requirePermission('backup.manage'), (req: AuthedRequest, res) => {
    const id = String(req.params.id);
    store.backups = store.backups.filter((b) => b.id !== id);
    addAudit(req.user!.email, 'backup.snapshot_deleted', id);
    saveStore(store);
    res.json({ ok: true });
  });

  // --- Humanizer Studio Management (zero secrets exposed) ---
  router.get('/humanizer', requirePermission('tools.manage'), (_req: AuthedRequest, res) => {
    const { settings, stats, jobs } = ensureHumanizerStoreDefaults(store);
    const provider = getHumanizerProviderInfo();
    const recentJobs = jobs.slice(0, 25).map(({ accessToken: _t, ...rest }) => rest);
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      settings,
      stats,
      provider: {
        configured: provider.configured,
        activeProvider: provider.activeProvider,
        providerLabel: provider.providerLabel,
        model: provider.model,
        ocrSupport: 'detection_only',
        disclosure: provider.disclosure,
      },
      activeTempJobs: jobs.length,
      recentJobs,
    });
  });

  router.patch('/humanizer', requirePermission('tools.manage'), (req: AuthedRequest, res) => {
    const parsed = z
      .object({
        enabled: z.boolean().optional(),
        maxPages: z.number().int().min(1).max(25).optional(),
        maxFileMb: z.number().int().min(1).max(50).optional(),
        maxTextChars: z.number().int().min(1000).max(120_000).optional(),
        rateLimitPerMin: z.number().int().min(1).max(120).optional(),
        retentionMinutes: z.number().int().min(5).max(1440).optional(),
        requireAuth: z.boolean().optional(),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid Humanizer settings.' });
      return;
    }

    const { settings } = ensureHumanizerStoreDefaults(store);
    Object.assign(settings, parsed.data);
    store.humanizerSettings = settings;
    addAudit(req.user!.email, 'humanizer.settings_updated', JSON.stringify(parsed.data));
    saveStore(store);
    res.json({ settings });
  });

  router.post('/humanizer/cleanup', requirePermission('tools.manage'), (req: AuthedRequest, res) => {
    const forceAll = Boolean((req.body as { forceAll?: boolean } | undefined)?.forceAll);
    const result = cleanupExpiredHumanizerFiles(store, saveStore, ctx.dataDir, forceAll);
    addAudit(
      req.user!.email,
      'humanizer.cleanup',
      `removedJobs=${result.removedJobs}, removedFiles=${result.removedFiles}, forceAll=${forceAll}`
    );
    res.json({ ok: true, ...result });
  });

  return router;
}
