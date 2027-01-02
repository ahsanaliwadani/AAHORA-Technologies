import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import fs from 'node:fs';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import { z } from 'zod';
import { createAdminRouter } from './server/adminRouter.ts';
import {
  cleanupExpiredHumanizerFiles,
  createHumanizerRouter,
  DEFAULT_HUMANIZER_ADMIN_SETTINGS,
  DEFAULT_HUMANIZER_USAGE_STATS,
  ensureHumanizerStoreDefaults,
} from './server/humanizerRouter.ts';
import {
  buildGoogleAuthorizationUrl,
  buildAuthErrorRedirect,
  consumeGoogleOAuthState,
  createGoogleOAuthState,
  exchangeAndVerifyGoogleCode,
  getSessionCookieOptions,
  getStateCookieOptions,
  isAllowedMutationOrigin,
  renderGoogleCallbackHtml,
  resolveGoogleOAuthConfig,
  resolveOrCreateGoogleUser,
  SESSION_COOKIE_NAME,
  SESSION_TTL_MS,
  STATE_COOKIE_NAME,
} from './server/googleAuth.ts';
import {
  buildOtpEmailHtml,
  buildPaymentVerifiedEmailHtml,
  buildPlanExpiredEmailHtml,
  buildPlanExpiryReminderEmailHtml,
  buildSystemTestEmailHtml,
} from './server/emailTemplates.ts';
import {
  AppsScriptWebhookPayloadSchema,
  createPaymentUniqueIndices,
  doesPaymentAmountMatch,
  findMatchingGmailEventForOrder,
  findMatchingOrderForGmailEvent,
  getOrderTidLast11,
  getReceiverExcludeNumbersFromStore,
  isTidAlreadyClaimed,
  pickStrongerTid,
  processAppsScriptWebhookPayload,
  recordClaimedTid,
  verifyWebhookHmacRequest,
} from './server/paymentGateway.ts';
import {
  computeHmacWebhookSignature,
  createRateLimiter,
  generateOtpCode,
  generateToken,
  hashOtpCode,
  hashPassword,
  isSafeRedirectTarget,
  isValidDomain,
  normalizePaymentId,
  validateSafeExternalUrl,
  verifyOtpHash,
  verifyPassword,
} from './server/security.ts';
import type {
  AuthedRequest,
  DataStore,
  PendingRegistration,
  StoredAnnouncement,
  StoredApiKey,
  StoredAudit,
  StoredJob,
  StoredPaymentOrder,
  StoredPlan,
  StoredProject,
  StoredTicket,
  StoredUsage,
  StoredUser,
  StoredWebhook,
} from './server/storeTypes.ts';
import { TOOL_REGISTRY } from './src/data/toolRegistry.ts';
import { NAYAPAY_BENEFICIARY_IBAN } from './src/lib/emvQr.ts';
import {
  extractAmountPkrFromText,
  extractDigitRunsLast11,
  extractDigitsLast11,
  extractTransactionIdFromText,
} from './src/lib/paymentHelpers.ts';
import { generateRobotsTxt, generateSitemapXml, HOME_SEO_DESCRIPTION, HOME_SEO_TITLE, isKnownSpaRoute } from './src/lib/seo.ts';
import type { AdminNotification, AdminTabId, WebhookDelivery } from './src/types/toolnova.ts';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = path.resolve(process.cwd(), process.env.DATA_DIR || './data');
const STORE_PATH = path.resolve(DATA_DIR, 'toolnova-store.json');
const MAX_CONCURRENT_JOBS = Math.max(1, Number(process.env.MAX_CONCURRENT_JOBS || 2));
const OTP_HMAC_KEY = (process.env.SESSION_SECRET || '').trim() || crypto.randomBytes(32).toString('hex');

// Shared store & request types imported from ./server/storeTypes.ts

const DEFAULT_PLANS: StoredPlan[] = [
  {
    id: 'free',
    name: 'Free',
    audience: 'For individuals & quick tasks',
    priceMonthly: 0,
    priceAnnual: 0,
    dailyOperations: 40,
    maxUploadMb: 15,
    storageMb: 0,
    batchLimit: 3,
    features: [
      'Full access to Developer, Text & QR tools',
      'PDF Studio text editing, annotations & signatures',
      'FileForge PDF & Image conversions up to 15 MB',
      'Favorite tools & instant browser processing',
    ],
  },
  {
    id: 'pro',
    name: 'Pro',
    audience: 'For power users & freelancers',
    priceMonthly: 4.99,
    priceAnnual: 49.99,
    dailyOperations: 500,
    maxUploadMb: 100,
    storageMb: 0,
    batchLimit: 25,
    features: [
      'Unlimited PDF Studio multi-document workflows',
      'Batch FileForge conversions & ZIP exports',
      'AcroForm creation, watermarks & flattening',
      'Complete usage history & saved tool presets',
      'Higher SEO & Network inspection quotas',
    ],
  },
  {
    id: 'business',
    name: 'Business',
    audience: 'For teams & client operations',
    priceMonthly: 9.99,
    priceAnnual: 99.99,
    dailyOperations: 2500,
    maxUploadMb: 250,
    storageMb: 0,
    batchLimit: 100,
    features: [
      'Everything in Pro plus priority processing',
      'Team workspace & shared tool presets',
      'Higher daily limits & 100-file batch jobs',
      'REST API keys & webhook integration support',
      'Dedicated audit trail & priority support',
    ],
  },
];

function createInitialStore(): DataStore {
  return {
    users: [],
    sessions: [],
    pendingRegistrations: [],
    paymentOrders: [],
    gmailEvents: [],
    seenGmailMessageIds: [],
    usedPaymentTids: [],
    paymentSettings: {
      accountName: 'Ahsan Ali',
      accountNumber: '03346920422',
      nayapayId: 'ahsan.ali.wadani@nayapay',
      pkrPerUsd: 278,
      qrUrl: '/assets/nayapay-qr.png',
      lastWebhookPingAt: null,
      lastWebhookStatus: null,
    },
    plans: DEFAULT_PLANS,
    disabledTools: [],
    toolOverrides: {},
    coupons: [],
    seoSettings: {
      globalTitleSuffix: 'AAHORA',
      defaultOgImage: '/og-preview.png',
      homeTitle: HOME_SEO_TITLE,
      homeDescription: HOME_SEO_DESCRIPTION,
      robotsExtraRules: '',
      customPages: [],
      redirects: [],
    },
    notifications: [],
    apiKeys: [],
    webhooks: [],
    webhookDeliveries: [],
    ipRules: [],
    loginHistory: [],
    backups: [],
    projects: [],
    usage: [],
    announcements: [
      {
        id: 'ann-launch',
        title: 'AAHORA PDF Studio & Text Overlay Editing',
        body: 'Click directly on text inside any PDF to place a background-matched cover mask and vector replacement overlay with matched font style and size.',
        severity: 'update',
        createdAt: new Date().toISOString(),
      },
    ],
    tickets: [],
    waitlist: [],
    waitlistBroadcasts: [],
    auditLogs: [],
    jobs: [],
    adminClaimedHash: null,
    siteSettings: {
      siteTitle: 'AAHORA',
      tagline: 'One Platform. Endless Possibilities.',
      maintenanceMode: false,
      comingSoonMode: false,
      comingSoonBadge: 'Pre-Launch Edition',
      comingSoonTitle: 'Something extraordinary is launching soon.',
      comingSoonMessage:
        'We are putting the finishing touches on AAHORA — a refined workspace bringing 80+ PDF, developer, image, SEO, and productivity tools together under one roof.',
      comingSoonLaunchAt: null,
      comingSoonAutoLaunchedAt: null,
      comingSoonShowCountdown: true,
      comingSoonShowWaitlist: true,
      comingSoonWaitlistButtonLabel: 'Notify Me',
      comingSoonWaitlistSuccessMessage: 'You are on the early-access list. We will email you the moment AAHORA launches.',
      comingSoonAllowAdmins: true,
      comingSoonAllowPreview: true,
      comingSoonHighlights: [
        'PDF Studio — Edit, merge, annotate, and export documents in seconds',
        'Local AI Image Tools — Private on-device background removal & editing',
        'Developer & SEO Suite — Formatters, inspectors, QR & data converters',
      ],
      registrationOpen: true,
      requireEmailVerification: true,
      contactEmail: 'aahora@ahsanali.bond',
      supportPhone: '03346920422',
      defaultLanguage: 'en',
      defaultTimezone: 'Asia/Karachi',
      currencyDisplay: 'PKR / USD',
      maxUploadMbGlobal: 250,
      allowedFileTypes: 'pdf,png,jpg,jpeg,webp,svg,json,csv,txt,xml,yaml,md',
      retentionDays: 90,
      privacySummary:
        'Most AAHORA tools run directly inside your browser without uploading files externally. Account profiles, preferences, and verified payment records are stored securely on AAHORA servers.',
      termsSummary:
        'AAHORA provides web productivity, PDF, and developer tools subject to fair-use limits and security policies.',
      cookiePolicySummary:
        'AAHORA uses an HttpOnly authentication cookie when signed in and stores local UI and consent preferences in your browser.',
      accentColor: '#7654F6',
    },
    humanizerSettings: { ...DEFAULT_HUMANIZER_ADMIN_SETTINGS },
    humanizerStats: { ...DEFAULT_HUMANIZER_USAGE_STATS },
    humanizerJobs: [],
  };
}

function sanitizePlan(plan: StoredPlan): StoredPlan {
  const fallback = DEFAULT_PLANS.find((p) => p.id === plan.id);
  const hasStorageCopy = plan.features.some((f) => /storage/i.test(f));
  return {
    ...plan,
    features: hasStorageCopy && fallback ? fallback.features : plan.features,
  };
}

function loadStore(): DataStore {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(STORE_PATH)) {
      const initial = createInitialStore();
      saveStore(initial);
      return initial;
    }
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<DataStore>;
    const defaults = createInitialStore();
    const plans = Array.isArray(parsed.plans) && parsed.plans.length
      ? parsed.plans.map(sanitizePlan)
      : defaults.plans;
    const announcements = Array.isArray(parsed.announcements)
      ? parsed.announcements.map((a) =>
          a.id === 'ann-launch' ? defaults.announcements[0] : a
        )
      : defaults.announcements;
    const mergedSettings = { ...defaults.siteSettings, ...(parsed.siteSettings || {}) };
    if (mergedSettings.siteTitle === 'TOOLNOVA') mergedSettings.siteTitle = 'AAHORA';
    if (mergedSettings.tagline === 'One Name. Endless Possibilities.') {
      mergedSettings.tagline = defaults.siteSettings.tagline;
    }
    if (mergedSettings.cookiePolicySummary === 'AAHORA stores only minimal local preferences; session tokens remain in memory.') {
      mergedSettings.cookiePolicySummary = defaults.siteSettings.cookiePolicySummary;
    }
    if (
      !mergedSettings.contactEmail ||
      /^(support|noreply|admin)@ahsanali\.bond$/i.test(mergedSettings.contactEmail.trim())
    ) {
      mergedSettings.contactEmail = 'aahora@ahsanali.bond';
    }
    const legacyMailtoRe = /^mailto:(support|noreply|admin)@ahsanali\.bond$/i;
    if (mergedSettings.comingSoonCtaUrl && legacyMailtoRe.test(mergedSettings.comingSoonCtaUrl.trim())) {
      mergedSettings.comingSoonCtaUrl = 'mailto:aahora@ahsanali.bond';
    }
    if (mergedSettings.maintenanceCtaUrl && legacyMailtoRe.test(mergedSettings.maintenanceCtaUrl.trim())) {
      mergedSettings.maintenanceCtaUrl = 'mailto:aahora@ahsanali.bond';
    }
    const mergedPaymentSettings = { ...defaults.paymentSettings, ...(parsed.paymentSettings || {}) };
    const mergedSeoSettings = { ...defaults.seoSettings, ...(parsed.seoSettings || {}) };
    if (mergedSeoSettings.defaultOgImage === '/assets/aahora-logo.png') {
      mergedSeoSettings.defaultOgImage = defaults.seoSettings.defaultOgImage;
    }
    return {
      ...defaults,
      ...parsed,
      pendingRegistrations: Array.isArray(parsed.pendingRegistrations) ? parsed.pendingRegistrations : [],
      paymentOrders: Array.isArray(parsed.paymentOrders) ? parsed.paymentOrders : [],
      gmailEvents: Array.isArray(parsed.gmailEvents) ? parsed.gmailEvents : [],
      seenGmailMessageIds: Array.isArray(parsed.seenGmailMessageIds) ? parsed.seenGmailMessageIds : [],
      usedPaymentTids: Array.isArray(parsed.usedPaymentTids) ? parsed.usedPaymentTids : [],
      paymentSettings: mergedPaymentSettings,
      plans,
      toolOverrides: parsed.toolOverrides && typeof parsed.toolOverrides === 'object' ? parsed.toolOverrides : {},
      coupons: Array.isArray(parsed.coupons) ? parsed.coupons : [],
      seoSettings: mergedSeoSettings,
      notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
      apiKeys: Array.isArray(parsed.apiKeys) ? parsed.apiKeys : [],
      webhooks: Array.isArray(parsed.webhooks) ? parsed.webhooks : [],
      webhookDeliveries: Array.isArray(parsed.webhookDeliveries) ? parsed.webhookDeliveries : [],
      ipRules: Array.isArray(parsed.ipRules) ? parsed.ipRules : [],
      loginHistory: Array.isArray(parsed.loginHistory) ? parsed.loginHistory : [],
      backups: Array.isArray(parsed.backups) ? parsed.backups : [],
      waitlist: Array.isArray(parsed.waitlist) ? parsed.waitlist : [],
      waitlistBroadcasts: Array.isArray(parsed.waitlistBroadcasts) ? parsed.waitlistBroadcasts : [],
      announcements,
      siteSettings: mergedSettings,
      humanizerSettings: { ...DEFAULT_HUMANIZER_ADMIN_SETTINGS, ...(parsed.humanizerSettings || {}) },
      humanizerStats: { ...DEFAULT_HUMANIZER_USAGE_STATS, ...(parsed.humanizerStats || {}) },
      humanizerJobs: Array.isArray(parsed.humanizerJobs) ? parsed.humanizerJobs : [],
    };
  } catch (err) {
    console.error('Failed to load store, starting fresh:', err);
    return createInitialStore();
  }
}

function saveStore(data: DataStore): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpPath = `${STORE_PATH}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, STORE_PATH);
}

const store: DataStore = loadStore();
const paymentIndices = createPaymentUniqueIndices(store);

function rebuildPaymentIndices() {
  const fresh = createPaymentUniqueIndices(store);
  paymentIndices.seenGmailMessageIds.clear();
  fresh.seenGmailMessageIds.forEach((v) => paymentIndices.seenGmailMessageIds.add(v));
  paymentIndices.claimedTids.clear();
  fresh.claimedTids.forEach((v) => paymentIndices.claimedTids.add(v));
  paymentIndices.receivedEventTids.clear();
  fresh.receivedEventTids.forEach((v) => paymentIndices.receivedEventTids.add(v));
}

function pruneExpiredSessions() {
  const now = Date.now();
  store.sessions = store.sessions.filter((s) => new Date(s.expiresAt).getTime() > now);
}

function addAudit(actor: string, action: string, target: string, result: 'ok' | 'error' = 'ok') {
  store.auditLogs.unshift({
    id: crypto.randomUUID(),
    actor,
    action,
    target,
    result,
    createdAt: new Date().toISOString(),
  });
  if (store.auditLogs.length > 400) store.auditLogs.length = 400;
}

function addNotification(
  category: AdminNotification['category'],
  title: string,
  body: string,
  targetSection?: AdminTabId
) {
  store.notifications.unshift({
    id: crypto.randomUUID(),
    category,
    title,
    body,
    read: false,
    targetSection,
    createdAt: new Date().toISOString(),
  });
  if (store.notifications.length > 150) store.notifications.length = 150;
}

function recordLoginHistory(email: string, kind: 'user' | 'admin', success: boolean, ip: string, reason?: string) {
  store.loginHistory.unshift({
    id: crypto.randomUUID(),
    email,
    kind,
    success,
    ip: ip.replace(/^::ffff:/, ''),
    reason,
    createdAt: new Date().toISOString(),
  });
  if (store.loginHistory.length > 300) store.loginHistory.length = 300;
}

function hashApiKey(rawKey: string): string {
  return crypto.createHmac('sha256', OTP_HMAC_KEY).update(rawKey, 'utf8').digest('hex');
}

function sanitizeUser(u: StoredUser) {
  const { passwordHash, googleId, ...safe } = u;
  const authProviders = Array.isArray(u.authProviders) && u.authProviders.length
    ? u.authProviders
    : ([
        ...(passwordHash ? (['password'] as const) : []),
        ...(googleId ? (['google'] as const) : []),
      ]);
  return {
    ...safe,
    authProviders,
    googleLinked: Boolean(googleId),
    hasPassword: Boolean(passwordHash),
  };
}

async function deliverWebhookSingle(
  webhook: StoredWebhook,
  event: string,
  payload: Record<string, unknown>
): Promise<WebhookDelivery> {
  const ts = String(Math.floor(Date.now() / 1000));
  const bodyStr = JSON.stringify({ event, timestamp: new Date().toISOString(), data: payload });
  const sig = computeHmacWebhookSignature(ts, bodyStr, webhook.secret);
  const start = Date.now();
  let statusCode: number | null = null;
  let success = false;
  let responseSnippet = '';

  try {
    const check = await validateSafeExternalUrl(webhook.url);
    if (!check.ok || !check.url) {
      throw new Error(check.reason || 'Blocked by outbound security policy.');
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const resp = await fetch(check.url.toString(), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-AAHORA-Event': event,
          'X-AAHORA-Timestamp': ts,
          'X-AAHORA-Signature': sig,
        },
        body: bodyStr,
        redirect: 'manual',
        signal: controller.signal,
      });
      statusCode = resp.status;
      success = resp.ok;
      const text = await resp.text().catch(() => '');
      responseSnippet = text.slice(0, 300) || `HTTP ${resp.status}`;
    } finally {
      clearTimeout(timer);
    }
  } catch (err) {
    responseSnippet = err instanceof Error ? err.message : 'Delivery failed.';
  }

  const delivery: WebhookDelivery = {
    id: crypto.randomUUID(),
    webhookId: webhook.id,
    webhookName: webhook.name,
    event,
    url: webhook.url,
    statusCode,
    success,
    durationMs: Date.now() - start,
    responseSnippet,
    payload: bodyStr,
    createdAt: new Date().toISOString(),
  };
  store.webhookDeliveries.unshift(delivery);
  if (store.webhookDeliveries.length > 200) store.webhookDeliveries.length = 200;
  return delivery;
}

async function dispatchOutboundWebhooks(event: string, payload: Record<string, unknown>) {
  const matching = store.webhooks.filter(
    (w) => w.enabled && (w.events.includes(event) || w.events.includes('*'))
  );
  if (!matching.length) return;
  await Promise.allSettled(matching.map((w) => deliverWebhookSingle(w, event, payload)));
  saveStore(store);
}

// Bounded concurrency queue & HTTP metrics
let activeJobCount = 0;
const jobWaitQueue: Array<() => Promise<void>> = [];
let totalHttpRequests = 0;
let totalHttpErrors = 0;
let totalHttpMs = 0;

function enqueueJob(task: () => Promise<void>) {
  jobWaitQueue.push(task);
  drainJobQueue();
}

function drainJobQueue() {
  while (activeJobCount < MAX_CONCURRENT_JOBS && jobWaitQueue.length > 0) {
    const next = jobWaitQueue.shift()!;
    activeJobCount += 1;
    next()
      .catch((err) => console.error('Job error:', err))
      .finally(() => {
        activeJobCount -= 1;
        drainJobQueue();
      });
  }
}

function extractBearer(req: Request): string | null {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) return null;
  const token = auth.slice(7).trim();
  return token || null;
}

function attachUser(req: AuthedRequest, _res: Response, next: NextFunction) {
  pruneExpiredSessions();
  const bearerToken = extractBearer(req);
  const cookieToken =
    typeof req.cookies?.[SESSION_COOKIE_NAME] === 'string'
      ? req.cookies[SESSION_COOKIE_NAME].trim()
      : null;
  const token = bearerToken || cookieToken || null;
  const authSource = bearerToken ? 'bearer' : cookieToken ? 'cookie' : undefined;

  if (token) {
    const sess = store.sessions.find((s) => s.token === token);
    if (sess) {
      const user = store.users.find((u) => u.id === sess.userId);
      if (user && !user.banned && !user.deletedAt) {
        sess.lastSeenAt = new Date().toISOString();
        req.user = user;
        req.sessionToken = token;
        req.isAdminSession = Boolean(sess.isAdminSession);
        req.authSource = authSource;
      }
    }
  }
  next();
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  next();
}

// Rate limiters
const authLimiter = createRateLimiter(60_000, 20);
const adminLimiter = createRateLimiter(15 * 60_000, 5);
const adminGateLimiter = createRateLimiter(15 * 60_000, 120);
const networkLimiter = createRateLimiter(60_000, 30);

// Per-IP & per-email failed admin secret lockouts (5 failures -> 30 min lock, bounded at 5,000 keys)
const adminFailMap = new Map<string, { failures: number; lockedUntil: number }>();
const adminEmailFailMap = new Map<string, { failures: number; lockedUntil: number }>();

function recordBoundedFail(
  map: Map<string, { failures: number; lockedUntil: number }>,
  key: string
): { failures: number; lockedUntil: number } {
  const now = Date.now();
  const prev = map.get(key);
  const prevFailures = prev && prev.lockedUntil <= now ? prev.failures : 0;
  const failures = prevFailures + 1;
  const lockedUntil = failures >= 5 ? now + 30 * 60_000 : 0;
  if (map.size >= 5000) {
    for (const [k, v] of map) {
      if (v.lockedUntil <= now) map.delete(k);
    }
    if (map.size >= 5000) {
      const oldest = map.keys().next().value;
      if (oldest !== undefined) map.delete(oldest);
    }
  }
  const entry = { failures, lockedUntil };
  map.set(key, entry);
  return entry;
}

function getEnvAdminPanelPath(): string {
  const raw = (process.env.ADMIN_PANEL_PATH || '')
    .trim()
    .replace(/^['"]|['"]$/g, '')
    .replace(/^#\/?/, '')
    .replace(/^\/+|\/+$/g, '');
  if (!raw) return '';
  if (!/^[a-z0-9][a-z0-9_-]{5,63}$/i.test(raw)) return '';
  if (raw.toLowerCase() === 'admin') return '';
  return raw;
}

function isAdminGateSlugValid(candidate: string): boolean {
  const cleaned = (candidate || '').trim().replace(/^\/+|\/+$/g, '');
  if (!cleaned) return false;
  const configured = getEnvAdminPanelPath();
  if (configured) {
    return safeSecretEqual(cleaned, configured);
  }
  // Never allow predictable /admin slug in production without ADMIN_PANEL_PATH configured
  if (process.env.NODE_ENV === 'production') {
    return false;
  }
  return safeSecretEqual(cleaned, 'admin');
}

function checkAndAutoLaunchIfDue(): boolean {
  if (!store.siteSettings.comingSoonMode) return false;
  const launchIso = store.siteSettings.comingSoonLaunchAt;
  if (!launchIso) return false;
  const targetMs = new Date(launchIso).getTime();
  if (!Number.isFinite(targetMs) || targetMs > Date.now()) return false;

  const launchedAt = new Date().toISOString();
  store.siteSettings.comingSoonMode = false;
  store.siteSettings.comingSoonAutoLaunchedAt = launchedAt;
  addAudit('system', 'site.auto_launch', `launchAt=${launchIso}`);
  saveStore(store);
  console.log(`AAHORA auto-launched live at ${launchedAt} (target was ${launchIso})`);
  return true;
}

function isMaintenanceCurrentlyActive(
  settings = store.siteSettings,
  nowMs = Date.now()
): { active: boolean; scheduledActive: boolean } {
  const startMs = settings.maintenanceStartAt ? new Date(settings.maintenanceStartAt).getTime() : NaN;
  const endMs = settings.maintenanceEndAt ? new Date(settings.maintenanceEndAt).getTime() : NaN;
  const hasValidStart = Number.isFinite(startMs);
  const hasValidEnd = Number.isFinite(endMs);
  const scheduledActive = hasValidStart && startMs <= nowMs && (!hasValidEnd || nowMs < endMs);
  return {
    active: Boolean(settings.maintenanceMode) || scheduledActive,
    scheduledActive,
  };
}

let expiryCheckRunning = false;
async function checkPlanExpiriesAndReminders(): Promise<{
  downgraded: number;
  reminded: number;
  emailsSent: number;
}> {
  if (expiryCheckRunning) return { downgraded: 0, reminded: 0, emailsSent: 0 };
  expiryCheckRunning = true;
  let downgraded = 0;
  let reminded = 0;
  let emailsSent = 0;
  let dirty = false;
  try {
    const nowMs = Date.now();
    const threeDaysMs = 72 * 3_600_000;
    const cfg = getResendConfig();

    for (const user of store.users) {
      if (user.plan === 'free' || !user.planExpiresAt) continue;
      const expMs = new Date(user.planExpiresAt).getTime();
      if (!Number.isFinite(expMs)) continue;

      if (expMs <= nowMs) {
        const previousPlan = user.plan;
        user.plan = 'free';
        user.planExpiresAt = null;
        user.planExpiryReminderSentFor = null;
        dirty = true;
        downgraded += 1;
        addAudit('system', 'plan.auto_downgrade', `${user.email}:${previousPlan}->free`);
        addNotification(
          'subscription',
          'Plan Expired & Downgraded',
          `${user.email} (${previousPlan.toUpperCase()}) expired and moved to Free.`,
          'users'
        );
        if (cfg.configured) {
          const sent = await sendResendEmail({
            to: user.email,
            subject: `Your AAHORA ${previousPlan.toUpperCase()} plan has ended`,
            html: buildPlanExpiredEmailHtml({
              userName: user.name,
              previousPlan,
              appUrl: cfg.appUrl,
            }),
            text: `Hi ${user.name}, your AAHORA ${previousPlan.toUpperCase()} plan has ended and your account moved back to the Free tier. Your saved projects remain safe.`,
          });
          if (sent.ok) emailsSent += 1;
        }
      } else if (expMs - nowMs <= threeDaysMs && user.planExpiryReminderSentFor !== user.planExpiresAt) {
        const daysLeft = Math.max(1, Math.ceil((expMs - nowMs) / 86_400_000));
        user.planExpiryReminderSentFor = user.planExpiresAt;
        dirty = true;
        reminded += 1;
        addAudit('system', 'plan.expiry_reminder', `${user.email}:${user.plan}:${daysLeft}d`);
        if (cfg.configured) {
          const sent = await sendResendEmail({
            to: user.email,
            subject: `Reminder: Your AAHORA ${user.plan.toUpperCase()} plan expires in ${daysLeft} day${daysLeft === 1 ? '' : 's'}`,
            html: buildPlanExpiryReminderEmailHtml({
              userName: user.name,
              planName: user.plan,
              billingCycle: user.billingCycle || 'monthly',
              expiresAt: user.planExpiresAt,
              daysLeft,
              appUrl: cfg.appUrl,
            }),
            text: `Hi ${user.name}, your AAHORA ${user.plan.toUpperCase()} plan expires on ${new Date(user.planExpiresAt).toLocaleString('en-US')}. Renew before it ends to avoid interruption.`,
          });
          if (sent.ok) emailsSent += 1;
        }
      }
    }

    if (dirty) {
      saveStore(store);
    }
  } finally {
    expiryCheckRunning = false;
  }
  return { downgraded, reminded, emailsSent };
}

function requireLaunchedOrAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  checkAndAutoLaunchIfDue();
  if (store.siteSettings.comingSoonMode && req.user?.role !== 'admin') {
    res.status(423).json({
      error: 'This tool unlocks on launch day. Join the launch list on the Coming Soon page to get notified.',
      comingSoon: true,
    });
    return;
  }
  next();
}

function safeSecretEqual(input: string, expected: string): boolean {
  const a = crypto.createHash('sha256').update(input, 'utf8').digest();
  const b = crypto.createHash('sha256').update(expected, 'utf8').digest();
  return crypto.timingSafeEqual(a, b);
}

function limitMiddleware(limiter: ReturnType<typeof createRateLimiter>) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const result = limiter(ip);
    if (!result.allowed) {
      res.status(429).json({
        error: `Too many requests. Please wait ${result.retryAfterSec}s before trying again.`,
      });
      return;
    }
    next();
  };
}

// Safe external HTTP fetch helper with manual redirect validation & body cap
async function safeFetchExternal(
  rawUrl: string,
  options: {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
    maxBytes?: number;
    timeoutMs?: number;
    maxRedirects?: number;
  } = {}
) {
  const maxBytes = Math.min(options.maxBytes ?? 256 * 1024, 512 * 1024);
  const timeoutMs = Math.min(options.timeoutMs ?? 6000, 10000);
  const maxRedirects = options.maxRedirects ?? 5;
  const redirectChain: Array<{ url: string; status: number }> = [];

  let currentUrl = rawUrl;
  let method = (options.method || 'GET').toUpperCase();
  const allowedMethods = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'];
  if (!allowedMethods.includes(method)) {
    throw new Error(`HTTP method ${method} is not allowed.`);
  }

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const check = await validateSafeExternalUrl(currentUrl);
    if (!check.ok || !check.url) {
      throw new Error(check.reason || 'URL blocked by security policy.');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const start = Date.now();
    try {
      const safeHeaders: Record<string, string> = {
        'User-Agent': 'AAHORA-Inspector/1.0 (+https://aahora.ahsanali.bond)',
      };
      if (options.headers) {
        for (const [k, v] of Object.entries(options.headers)) {
          const lk = k.toLowerCase();
          if (
            lk === 'host' ||
            lk === 'connection' ||
            lk === 'content-length' ||
            lk === 'cookie' ||
            lk === 'proxy-authorization'
          ) {
            continue;
          }
          safeHeaders[k] = String(v).slice(0, 2000);
        }
      }

      const fetchInit: RequestInit = {
        method,
        headers: safeHeaders,
        redirect: 'manual',
        signal: controller.signal,
      };
      if (options.body && !['GET', 'HEAD'].includes(method) && hop === 0) {
        fetchInit.body = options.body;
      }

      const response = await fetch(check.url.toString(), fetchInit);
      const durationMs = Date.now() - start;

      if (response.status >= 300 && response.status < 400 && response.headers.get('location')) {
        const location = response.headers.get('location')!;
        redirectChain.push({ url: check.url.toString(), status: response.status });
        const nextUrl = new URL(location, check.url).toString();
        currentUrl = nextUrl;
        if (response.status === 303) method = 'GET';
        continue;
      }

      // Stream response up to maxBytes
      const reader = response.body?.getReader();
      const chunks: Uint8Array[] = [];
      let totalBytes = 0;
      let truncated = false;
      if (reader) {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (totalBytes + value.byteLength > maxBytes) {
            const sliceLen = maxBytes - totalBytes;
            if (sliceLen > 0) chunks.push(value.subarray(0, sliceLen));
            totalBytes = maxBytes;
            truncated = true;
            await reader.cancel();
            break;
          }
          chunks.push(value);
          totalBytes += value.byteLength;
        }
      }

      const combined = Buffer.concat(chunks.map((c) => Buffer.from(c)));
      const headersOut: Record<string, string> = {};
      response.headers.forEach((value, key) => {
        headersOut[key] = value;
      });

      return {
        finalUrl: check.url.toString(),
        status: response.status,
        statusText: response.statusText,
        durationMs,
        headers: headersOut,
        bodyText: combined.toString('utf8'),
        byteLength: totalBytes,
        truncated,
        redirects: redirectChain,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  throw new Error('Too many redirects (maximum 5 hops exceeded).');
}

function getEnvAdminPasscode(): string {
  return (process.env.ADMIN_PASSCODE || '').trim();
}

function getResendConfig() {
  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  const rawFrom = (process.env.RESEND_FROM_EMAIL || '')
    .trim()
    .replace(/^(['"])(.*)\1$/, '$2')
    .trim();
  const normalizedFrom = (rawFrom || 'AAHORA <aahora@ahsanali.bond>')
    .replace(/@aahora\.ahsanali\.bond\b/gi, '@ahsanali.bond')
    .replace(/\bnoreply@ahsanali\.bond\b/gi, 'aahora@ahsanali.bond');
  const appUrl = (process.env.APP_URL || '').trim() || 'https://aahora.ahsanali.bond';
  const configured = Boolean(apiKey && !apiKey.startsWith('MY_'));
  return { apiKey, from: normalizedFrom, appUrl, configured };
}

async function sendResendEmail(payload: {
  to: string;
  subject: string;
  html: string;
  text: string;
}): Promise<{ ok: true; id?: string } | { ok: false; error: string; status: number }> {
  const cfg = getResendConfig();
  if (!cfg.configured) {
    return {
      ok: false,
      status: 503,
      error: 'Email verification service is not configured yet (RESEND_API_KEY missing on server).',
    };
  }
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: cfg.from,
        to: [payload.to],
        subject: payload.subject,
        html: payload.html,
        text: payload.text,
      }),
    });
    const body = (await res.json().catch(() => ({}))) as { id?: string; message?: string; name?: string };
    if (!res.ok) {
      return {
        ok: false,
        status: 502,
        error: body.message || `Email provider returned HTTP ${res.status}.`,
      };
    }
    return { ok: true, id: body.id };
  } catch (err) {
    return {
      ok: false,
      status: 502,
      error: err instanceof Error ? err.message : 'Unable to reach email provider.',
    };
  }
}

function pruneExpiredPendingRegistrations() {
  const now = Date.now();
  store.pendingRegistrations = store.pendingRegistrations.filter(
    (p) => new Date(p.expiresAt).getTime() > now
  );
}

function createOrderReferenceCode(): string {
  for (let i = 0; i < 8; i += 1) {
    const code = `AAH-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    if (!store.paymentOrders.some((o) => o.referenceCode === code)) return code;
  }
  return `AAH-${Date.now().toString(36).toUpperCase().slice(-6)}`;
}

function activatePaidOrder(
  order: StoredPaymentOrder,
  verifiedBy: 'gmail_apps_script' | 'admin' | 'coupon',
  gmailEventId?: string
): StoredUser | undefined {
  const now = new Date().toISOString();
  order.status = 'verified';
  order.verifiedBy = verifiedBy;
  order.verifiedAt = now;
  order.updatedAt = now;
  if (gmailEventId) order.matchedGmailEventId = gmailEventId;
  if (verifiedBy !== 'coupon') {
    recordClaimedTid(store, paymentIndices, order.tid, getOrderTidLast11(order));
  }

  const user = store.users.find((u) => u.id === order.userId);
  if (user) {
    const nowMs = Date.now();
    const existingExpMs = user.planExpiresAt ? new Date(user.planExpiresAt).getTime() : NaN;
    const samePlanActive =
      user.plan === order.plan && Number.isFinite(existingExpMs) && existingExpMs > nowMs;

    user.plan = order.plan;
    user.billingCycle = order.billingCycle;
    user.planExpiryReminderSentFor = null;

    if (verifiedBy === 'coupon') {
      const couponObj = order.couponCode
        ? store.coupons.find((cp) => cp.code === order.couponCode)
        : undefined;
      if (couponObj && couponObj.trialDurationDays === null) {
        user.planExpiresAt = null;
      } else {
        const trialDays = couponObj?.trialDurationDays ?? 30;
        user.planExpiresAt = new Date(nowMs + trialDays * 86_400_000).toISOString();
      }
    } else {
      const durationDays = order.billingCycle === 'annual' ? 365 : 30;
      const baseMs = samePlanActive ? existingExpMs : nowMs;
      user.planExpiresAt = new Date(baseMs + durationDays * 86_400_000).toISOString();
    }

    const cfg = getResendConfig();
    if (cfg.configured) {
      const isFreeCoupon = verifiedBy === 'coupon';
      void sendResendEmail({
        to: user.email,
        subject: isFreeCoupon
          ? `AAHORA ${order.plan.toUpperCase()} Free Trial Activated (${order.referenceCode})`
          : `AAHORA ${order.plan.toUpperCase()} Plan Activated (${order.referenceCode})`,
        html: buildPaymentVerifiedEmailHtml(order, cfg.appUrl),
        text: isFreeCoupon
          ? `Hi ${user.name}, your 100% free coupon ${order.couponCode || ''} was applied (Ref: ${order.referenceCode}, Total: Rs. 0). AAHORA ${order.plan.toUpperCase()} (${order.billingCycle}) is now active.`
          : `Hi ${user.name}, your payment (Ref: ${order.referenceCode}, Amount: Rs. ${order.amountPkr}) has been verified. AAHORA ${order.plan.toUpperCase()} (${order.billingCycle}) is now active.`,
      });
    }
  }
  if (order.couponCode) {
    const c = store.coupons.find((cp) => cp.code === order.couponCode);
    if (c) c.usedCount += 1;
  }
  return user;
}

function sanitizeOrderForUser(order: StoredPaymentOrder) {
  const { matchedGmailEventId: _internalEvt, verifiedBy, ...rest } = order;
  return {
    ...rest,
    ...(verifiedBy
      ? { verifiedBy: verifiedBy === 'gmail_apps_script' ? ('gateway' as const) : verifiedBy }
      : {}),
  };
}

function reprocessUnmatchedGmailEvents(): {
  rescanned: number;
  upgradedTids: number;
  autoMatched: number;
} {
  let rescanned = 0;
  let upgradedTids = 0;
  let autoMatched = 0;
  const excludes = getReceiverExcludeNumbersFromStore(store);

  for (const evt of store.gmailEvents) {
    if (evt.matchStatus !== 'unmatched') continue;
    rescanned += 1;

    const combinedText = `${evt.subject || ''}\n${evt.snippet || ''}`;
    const recoveredTid = extractTransactionIdFromText(combinedText, excludes);
    const bestTid = pickStrongerTid(evt.extractedTid || '', recoveredTid);
    if (bestTid && bestTid !== (evt.extractedTid || '')) {
      evt.extractedTid = bestTid;
      upgradedTids += 1;
    }

    const bestLast11 =
      extractDigitsLast11(bestTid) ||
      extractDigitsLast11(evt.extractedTidLast11 || '') ||
      extractDigitRunsLast11(combinedText, excludes)[0] ||
      '';
    if (bestLast11) {
      evt.extractedTidLast11 = bestLast11;
    }

    if (!evt.extractedAmountPkr) {
      const amt = extractAmountPkrFromText(combinedText);
      if (amt) evt.extractedAmountPkr = amt;
    }

    const matchedOrder = findMatchingOrderForGmailEvent(store, paymentIndices, {
      extractedTid: evt.extractedTid || '',
      extractedTidLast11: evt.extractedTidLast11 || '',
      extractedReference: evt.extractedReference || '',
      extractedAmountPkr: evt.extractedAmountPkr,
      subject: evt.subject || '',
      snippet: evt.snippet || '',
    });

    if (
      matchedOrder &&
      doesPaymentAmountMatch(evt.extractedAmountPkr, matchedOrder.amountPkr) &&
      !isTidAlreadyClaimed(
        store,
        paymentIndices,
        matchedOrder.id,
        matchedOrder.tid || evt.extractedTid || '',
        getOrderTidLast11(matchedOrder) || evt.extractedTidLast11 || ''
      )
    ) {
      evt.matchStatus = 'matched';
      evt.matchedOrderId = matchedOrder.id;
      evt.matchedUserEmail = matchedOrder.userEmail;
      if (!matchedOrder.tid && evt.extractedTid) {
        matchedOrder.tid = evt.extractedTid;
        matchedOrder.tidLast11 = evt.extractedTidLast11 || extractDigitsLast11(evt.extractedTid);
      }
      activatePaidOrder(matchedOrder, 'gmail_apps_script', evt.id);
      autoMatched += 1;
      addAudit('admin-rescan', 'payment.verified_gmail_rescan', `${matchedOrder.referenceCode}:${matchedOrder.userEmail}`);
      addNotification(
        'payment',
        'Payment Matched on Rescan',
        `${matchedOrder.referenceCode} verified automatically for ${matchedOrder.userEmail}`,
        'payments'
      );
    }
  }

  if (upgradedTids > 0 || autoMatched > 0) {
    saveStore(store);
  }
  return { rescanned, upgradedTids, autoMatched };
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  const defaultJsonParser = express.json({
    limit: '4mb',
    verify: (req, _res, buf) => {
      (req as Request & { rawBody?: string }).rawBody = buf.toString('utf8');
    },
  });
  app.use((req, res, next) => {
    if (req.path.startsWith('/api/humanizer/jobs')) {
      next();
      return;
    }
    defaultJsonParser(req, res, next);
  });

  app.use(cookieParser());

  // Security headers & lightweight HTTP telemetry + IP block enforcement
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
    if (req.secure || proto === 'https') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }

    const start = Date.now();
    res.on('finish', () => {
      if (req.path.startsWith('/api')) {
        totalHttpRequests += 1;
        totalHttpMs += Date.now() - start;
        if (res.statusCode >= 500) totalHttpErrors += 1;
      }
    });

    if (req.path !== '/api/health') {
      const clientIp = (req.ip || req.socket.remoteAddress || '').replace(/^::ffff:/, '');
      const isBlocked = store.ipRules.some((r) => r.mode === 'block' && r.ip === clientIp);
      if (isBlocked) {
        res.status(403).json({ error: 'Access denied by administrator security rule.' });
        return;
      }
    }
    next();
  });

  app.use(attachUser);

  // CSRF origin verification for cookie-authenticated state-changing requests
  app.use((req: AuthedRequest, res, next) => {
    if (
      req.authSource === 'cookie' &&
      ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) &&
      !isAllowedMutationOrigin(req)
    ) {
      res.status(403).json({ error: 'Cross-site request blocked.' });
      return;
    }
    next();
  });

  // Health endpoint
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'AAHORA API',
      arch: process.arch,
      platform: process.platform,
      uptimeSec: Math.round(process.uptime()),
      memoryRssMb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
      activeJobs: activeJobCount,
      queuedJobs: jobWaitQueue.length,
    });
  });

  // Public config (plans, disabled tools, overrides, SEO, announcements, optional env-configured analytics IDs)
  app.get('/api/config/public', (_req, res) => {
    checkAndAutoLaunchIfDue();
    const gaMeasurementId = (process.env.GA_MEASUREMENT_ID || '').trim();
    const gscVerification = (process.env.GSC_VERIFICATION || '').trim();
    const bingVerification = (process.env.BING_VERIFICATION || '').trim();
    const analytics =
      gaMeasurementId || gscVerification || bingVerification
        ? {
            ...(gaMeasurementId ? { gaMeasurementId } : {}),
            ...(gscVerification ? { gscVerification } : {}),
            ...(bingVerification ? { bingVerification } : {}),
          }
        : undefined;
    const nowMs = Date.now();
    const activeAnnouncements = store.announcements
      .filter((a) => {
        if (a.active === false) return false;
        if (a.startsAt && new Date(a.startsAt).getTime() > nowMs) return false;
        if (a.expiresAt && new Date(a.expiresAt).getTime() < nowMs) return false;
        return true;
      })
      .slice(0, 12);

    const maintStatus = isMaintenanceCurrentlyActive(store.siteSettings, nowMs);

    res.json({
      plans: store.plans,
      disabledTools: store.disabledTools,
      toolOverrides: store.toolOverrides,
      announcements: activeAnnouncements,
      siteTitle: store.siteSettings.siteTitle,
      maintenanceMode: maintStatus.active,
      comingSoonMode: Boolean(store.siteSettings.comingSoonMode),
      autoLaunchedAt: store.siteSettings.comingSoonAutoLaunchedAt || null,
      serverNow: new Date().toISOString(),
      siteSettings: {
        siteTitle: store.siteSettings.siteTitle,
        tagline: store.siteSettings.tagline,
        maintenanceMode: maintStatus.active,
        maintenanceScheduledActive: maintStatus.scheduledActive,
        maintenanceStartAt: store.siteSettings.maintenanceStartAt || null,
        maintenanceEndAt: store.siteSettings.maintenanceEndAt || null,
        maintenanceTitle: store.siteSettings.maintenanceTitle,
        maintenanceMessage: store.siteSettings.maintenanceMessage,
        maintenanceEta: store.siteSettings.maintenanceEta,
        maintenanceImageUrl: store.siteSettings.maintenanceImageUrl,
        maintenanceCtaLabel: store.siteSettings.maintenanceCtaLabel,
        maintenanceCtaUrl: store.siteSettings.maintenanceCtaUrl,
        maintenanceShowCountdown: store.siteSettings.maintenanceShowCountdown ?? true,
        maintenanceAllowAdmins: store.siteSettings.maintenanceAllowAdmins ?? true,
        comingSoonMode: Boolean(store.siteSettings.comingSoonMode),
        comingSoonBadge: store.siteSettings.comingSoonBadge,
        comingSoonTitle: store.siteSettings.comingSoonTitle,
        comingSoonMessage: store.siteSettings.comingSoonMessage,
        comingSoonLaunchAt: store.siteSettings.comingSoonLaunchAt,
        comingSoonAutoLaunchedAt: store.siteSettings.comingSoonAutoLaunchedAt || null,
        comingSoonImageUrl: store.siteSettings.comingSoonImageUrl,
        comingSoonShowCountdown: store.siteSettings.comingSoonShowCountdown ?? true,
        comingSoonShowWaitlist: store.siteSettings.comingSoonShowWaitlist ?? true,
        comingSoonWaitlistButtonLabel: store.siteSettings.comingSoonWaitlistButtonLabel,
        comingSoonWaitlistSuccessMessage: store.siteSettings.comingSoonWaitlistSuccessMessage,
        comingSoonAllowAdmins: store.siteSettings.comingSoonAllowAdmins ?? true,
        comingSoonAllowPreview: store.siteSettings.comingSoonAllowPreview ?? true,
        comingSoonCtaLabel: store.siteSettings.comingSoonCtaLabel,
        comingSoonCtaUrl: store.siteSettings.comingSoonCtaUrl,
        comingSoonHighlights: store.siteSettings.comingSoonHighlights,
        registrationOpen: store.siteSettings.registrationOpen ?? true,
        allowGuestTools: store.siteSettings.allowGuestTools ?? true,
        showPricingNav: store.siteSettings.showPricingNav ?? true,
        cookieNoticeEnabled: store.siteSettings.cookieNoticeEnabled ?? false,
        cookieNoticeText: store.siteSettings.cookieNoticeText,
        footerCopyright: store.siteSettings.footerCopyright,
        contactEmail: store.siteSettings.contactEmail,
        privacySummary: store.siteSettings.privacySummary,
        termsSummary: store.siteSettings.termsSummary,
        topBarEnabled: store.siteSettings.topBarEnabled ?? false,
        topBarMessage: store.siteSettings.topBarMessage,
        topBarTone: store.siteSettings.topBarTone || 'info',
        topBarCtaLabel: store.siteSettings.topBarCtaLabel,
        topBarCtaUrl: store.siteSettings.topBarCtaUrl,
        topBarDismissible: store.siteSettings.topBarDismissible ?? true,
        welcomePopupEnabled: store.siteSettings.welcomePopupEnabled ?? false,
        welcomePopupBadge: store.siteSettings.welcomePopupBadge,
        welcomePopupTitle: store.siteSettings.welcomePopupTitle,
        welcomePopupMessage: store.siteSettings.welcomePopupMessage,
        welcomePopupImageUrl: store.siteSettings.welcomePopupImageUrl,
        welcomePopupCtaLabel: store.siteSettings.welcomePopupCtaLabel,
        welcomePopupCtaUrl: store.siteSettings.welcomePopupCtaUrl,
        welcomePopupSecondaryLabel: store.siteSettings.welcomePopupSecondaryLabel,
        welcomePopupSecondaryUrl: store.siteSettings.welcomePopupSecondaryUrl,
        welcomePopupDelaySeconds: store.siteSettings.welcomePopupDelaySeconds ?? 2,
        welcomePopupFrequency: store.siteSettings.welcomePopupFrequency || 'once_session',
        welcomePopupDismissible: store.siteSettings.welcomePopupDismissible ?? true,
        socialTwitter: store.siteSettings.socialTwitter,
        socialGithub: store.siteSettings.socialGithub,
        socialLinkedin: store.siteSettings.socialLinkedin,
        socialYoutube: store.siteSettings.socialYoutube,
      },
      seoSettings: {
        globalTitleSuffix: store.seoSettings.globalTitleSuffix,
        defaultOgImage: store.seoSettings.defaultOgImage,
        homeTitle: store.seoSettings.homeTitle,
        homeDescription: store.seoSettings.homeDescription,
        customPages: store.seoSettings.customPages,
      },
      ...(analytics ? { analytics } : {}),
    });
  });

  // Auth routes (OTP email verification required before any account is created)
  const registerSchema = z.object({
    name: z.string().trim().min(2).max(80),
    email: z.string().trim().email().max(180),
    password: z.string().min(8).max(128),
  });

  app.post('/api/auth/request-otp', limitMiddleware(authLimiter), async (req, res) => {
    if (store.siteSettings.registrationOpen === false) {
      res.status(403).json({ error: 'New account registrations are temporarily closed by the administrator.' });
      return;
    }
    pruneExpiredPendingRegistrations();
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration details.' });
      return;
    }

    const email = parsed.data.email.toLowerCase();
    const existingAccount = store.users.find((u) => u.email === email);
    if (existingAccount) {
      if (existingAccount.banned) {
        res.status(403).json({
          error: existingAccount.banReason
            ? `This account has been suspended: ${existingAccount.banReason}`
            : 'This account has been suspended by an administrator.',
        });
        return;
      }
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const existing = store.pendingRegistrations.find((p) => p.email === email);
    if (existing) {
      const elapsedSec = Math.floor((Date.now() - new Date(existing.lastSentAt).getTime()) / 1000);
      if (elapsedSec < 45) {
        res.status(429).json({
          error: `Please wait ${45 - elapsedSec}s before requesting a new verification code.`,
          challengeId: existing.id,
        });
        return;
      }
    }

    const challengeId = existing?.id || crypto.randomUUID();
    const otp = generateOtpCode();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 10 * 60 * 1000).toISOString();
    const cfg = getResendConfig();

    const sent = await sendResendEmail({
      to: email,
      subject: `AAHORA Verification Code: ${otp}`,
      html: buildOtpEmailHtml(parsed.data.name, otp, cfg.appUrl),
      text: `Hi ${parsed.data.name}, your AAHORA email verification code is ${otp}. It expires in 10 minutes.`,
    });

    if (!sent.ok) {
      res.status(sent.status).json({ error: sent.error });
      return;
    }

    const record: PendingRegistration = {
      id: challengeId,
      name: parsed.data.name,
      email,
      passwordHash: hashPassword(parsed.data.password),
      otpHash: hashOtpCode(challengeId, otp, OTP_HMAC_KEY),
      attempts: 0,
      lastSentAt: now.toISOString(),
      expiresAt,
      createdAt: existing?.createdAt || now.toISOString(),
    };
    store.pendingRegistrations = [
      record,
      ...store.pendingRegistrations.filter((p) => p.id !== challengeId && p.email !== email),
    ];
    addAudit(email, 'auth.otp_sent', challengeId);
    saveStore(store);

    res.json({
      challengeId,
      email,
      expiresInSec: 600,
      resendCooldownSec: 45,
      message: `Verification code sent to ${email}.`,
    });
  });

  app.post('/api/auth/resend-otp', limitMiddleware(authLimiter), async (req, res) => {
    pruneExpiredPendingRegistrations();
    const parsed = z.object({ challengeId: z.string().min(10).max(80) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid verification session.' });
      return;
    }
    const challenge = store.pendingRegistrations.find((p) => p.id === parsed.data.challengeId);
    if (!challenge) {
      res.status(404).json({ error: 'Verification session expired. Please submit your registration details again.' });
      return;
    }
    const elapsedSec = Math.floor((Date.now() - new Date(challenge.lastSentAt).getTime()) / 1000);
    if (elapsedSec < 45) {
      res.status(429).json({ error: `Please wait ${45 - elapsedSec}s before resending.` });
      return;
    }

    const otp = generateOtpCode();
    const now = new Date();
    const cfg = getResendConfig();
    const sent = await sendResendEmail({
      to: challenge.email,
      subject: `AAHORA Verification Code: ${otp}`,
      html: buildOtpEmailHtml(challenge.name, otp, cfg.appUrl),
      text: `Hi ${challenge.name}, your new AAHORA email verification code is ${otp}. It expires in 10 minutes.`,
    });
    if (!sent.ok) {
      res.status(sent.status).json({ error: sent.error });
      return;
    }

    challenge.otpHash = hashOtpCode(challenge.id, otp, OTP_HMAC_KEY);
    challenge.attempts = 0;
    challenge.lastSentAt = now.toISOString();
    challenge.expiresAt = new Date(now.getTime() + 10 * 60 * 1000).toISOString();
    saveStore(store);

    res.json({
      challengeId: challenge.id,
      email: challenge.email,
      expiresInSec: 600,
      resendCooldownSec: 45,
      message: `A fresh verification code was sent to ${challenge.email}.`,
    });
  });

  const completeVerifiedRegistration = (challengeId: string, otp: string) => {
    pruneExpiredPendingRegistrations();
    const idx = store.pendingRegistrations.findIndex((p) => p.id === challengeId);
    if (idx === -1) {
      return { ok: false as const, status: 404, error: 'Verification code expired or invalid. Please request a new code.' };
    }
    const challenge = store.pendingRegistrations[idx];
    if (challenge.attempts >= 5) {
      store.pendingRegistrations.splice(idx, 1);
      saveStore(store);
      return { ok: false as const, status: 429, error: 'Too many failed attempts. Please request a fresh verification code.' };
    }
    if (!verifyOtpHash(challenge.id, otp, OTP_HMAC_KEY, challenge.otpHash)) {
      challenge.attempts += 1;
      if (challenge.attempts >= 5) {
        store.pendingRegistrations.splice(idx, 1);
      }
      saveStore(store);
      return {
        ok: false as const,
        status: 400,
        error:
          challenge.attempts >= 5
            ? 'Too many incorrect codes. Please request a new verification code.'
            : `Incorrect verification code. ${5 - challenge.attempts} attempts remaining.`,
      };
    }

    if (store.users.some((u) => u.email === challenge.email)) {
      store.pendingRegistrations.splice(idx, 1);
      saveStore(store);
      return { ok: false as const, status: 409, error: 'An account with this email already exists.' };
    }

    const nowIso = new Date().toISOString();
    const user: StoredUser = {
      id: crypto.randomUUID(),
      email: challenge.email,
      name: challenge.name,
      passwordHash: challenge.passwordHash,
      authProviders: ['password'],
      role: 'user',
      plan: 'free',
      billingCycle: 'monthly',
      emailVerified: true,
      lastLoginAt: nowIso,
      createdAt: nowIso,
      favorites: [],
      storageUsedBytes: 0,
    };
    const token = generateToken();
    store.pendingRegistrations.splice(idx, 1);
    store.users.push(user);
    store.sessions.push({
      id: crypto.randomUUID(),
      token,
      userId: user.id,
      createdAt: nowIso,
      lastSeenAt: nowIso,
      expiresAt: new Date(Date.now() + SESSION_TTL_MS).toISOString(),
      authMethod: 'password',
    });
    addAudit(user.email, 'user.register_verified', user.id);
    addNotification('registration', 'New User Registered', `${user.name} (${user.email}) verified & joined AAHORA.`, 'users');
    void dispatchOutboundWebhooks('user.registered', { userId: user.id, email: user.email, name: user.name });
    saveStore(store);
    return { ok: true as const, token, user };
  };

  app.post('/api/auth/verify-otp', limitMiddleware(authLimiter), (req, res) => {
    const parsed = z
      .object({
        challengeId: z.string().min(10).max(80),
        otp: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit verification code.'),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid verification code.' });
      return;
    }
    const result = completeVerifiedRegistration(parsed.data.challengeId, parsed.data.otp);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.cookie(SESSION_COOKIE_NAME, result.token, getSessionCookieOptions(req));
    res.status(201).json({ token: result.token, user: sanitizeUser(result.user) });
  });

  app.post('/api/auth/register', limitMiddleware(authLimiter), (req, res) => {
    const parsed = z
      .object({
        challengeId: z.string().min(10).max(80),
        otp: z.string().trim().regex(/^\d{6}$/),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Email OTP verification is required before creating an account. Request a verification code first.',
      });
      return;
    }
    const result = completeVerifiedRegistration(parsed.data.challengeId, parsed.data.otp);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.cookie(SESSION_COOKIE_NAME, result.token, getSessionCookieOptions(req));
    res.status(201).json({ token: result.token, user: sanitizeUser(result.user) });
  });

  const loginSchema = z.object({
    email: z.string().trim().email(),
    password: z.string().min(1),
  });

  app.post('/api/auth/login', limitMiddleware(authLimiter), (req, res) => {
    const ip = (req.ip || req.socket.remoteAddress || 'unknown').replace(/^::ffff:/, '');
    const ua = String(req.headers['user-agent'] || 'Browser').slice(0, 180);
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please enter a valid email and password.' });
      return;
    }
    const email = parsed.data.email.toLowerCase();
    const user = store.users.find((u) => u.email === email);
    if (!user || user.deletedAt || !user.passwordHash || !verifyPassword(parsed.data.password, user.passwordHash)) {
      recordLoginHistory(email, 'user', false, ip, 'Invalid credentials');
      saveStore(store);
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    if (user.banned) {
      recordLoginHistory(email, 'user', false, ip, 'Account suspended');
      saveStore(store);
      res.status(403).json({
        error: user.banReason
          ? `Account suspended: ${user.banReason}`
          : 'This account has been suspended by an administrator.',
      });
      return;
    }
    const nowIso = new Date().toISOString();
    user.lastLoginAt = nowIso;
    const token = generateToken();
    const oldCookieToken =
      typeof req.cookies?.[SESSION_COOKIE_NAME] === 'string'
        ? req.cookies[SESSION_COOKIE_NAME].trim()
        : '';
    if (oldCookieToken) {
      store.sessions = store.sessions.filter((s) => s.token !== oldCookieToken);
    }
    store.sessions.push({
      id: crypto.randomUUID(),
      token,
      userId: user.id,
      ip,
      userAgent: ua,
      createdAt: nowIso,
      lastSeenAt: nowIso,
      expiresAt: new Date(Date.now() + SESSION_TTL_MS).toISOString(),
      authMethod: 'password',
    });
    recordLoginHistory(email, 'user', true, ip);
    saveStore(store);
    res.cookie(SESSION_COOKIE_NAME, token, getSessionCookieOptions(req));
    res.json({ token, user: sanitizeUser(user) });
  });

  const handleLogoutRequest = (req: AuthedRequest, res: Response) => {
    const cookieToken =
      typeof req.cookies?.[SESSION_COOKIE_NAME] === 'string'
        ? req.cookies[SESSION_COOKIE_NAME].trim()
        : '';
    if ((req.authSource === 'cookie' || cookieToken) && !isAllowedMutationOrigin(req)) {
      res.status(403).json({ error: 'Cross-site request blocked.' });
      return;
    }
    const tokensToDelete = new Set<string>();
    if (req.sessionToken) tokensToDelete.add(req.sessionToken);
    if (cookieToken) tokensToDelete.add(cookieToken);
    if (tokensToDelete.size > 0) {
      store.sessions = store.sessions.filter((s) => !tokensToDelete.has(s.token));
      saveStore(store);
    }
    const sessionClearOpts = getSessionCookieOptions(req, 0);
    delete sessionClearOpts.maxAge;
    const stateClearOpts = getStateCookieOptions(req, 0);
    delete stateClearOpts.maxAge;
    res.clearCookie(SESSION_COOKIE_NAME, sessionClearOpts);
    res.clearCookie(STATE_COOKIE_NAME, stateClearOpts);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true });
  };

  app.post('/api/auth/logout', handleLogoutRequest);
  app.post('/auth/logout', handleLogoutRequest);

  // Google OAuth 2.0 / OpenID Connect routes
  app.get('/auth/google/status', (req: AuthedRequest, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const config = resolveGoogleOAuthConfig(req);
    res.json({
      configured: config.configured,
      authenticated: Boolean(req.user),
      isAdminSession: Boolean(req.user?.role === 'admin' && req.isAdminSession),
      user: req.user ? sanitizeUser(req.user) : null,
    });
  });

  app.get('/auth/google', limitMiddleware(authLimiter), (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const config = resolveGoogleOAuthConfig(req);
    const wantsJson = req.query.format === 'json';

    if (!config.configured) {
      const msg = 'Google Sign-In is not configured on the server yet.';
      if (wantsJson) {
        res.status(503).json({ error: msg });
        return;
      }
      res.redirect(302, buildAuthErrorRedirect(msg));
      return;
    }

    const mode = req.query.mode === 'register' ? 'register' : 'login';
    const redirectTo = typeof req.query.redirect === 'string' ? req.query.redirect : '/#/dashboard/overview';
    const { state, stateNonce, oidcNonce } = createGoogleOAuthState(mode, redirectTo);
    res.cookie(STATE_COOKIE_NAME, stateNonce, getStateCookieOptions(req));

    const authUrl = buildGoogleAuthorizationUrl(config, { state, oidcNonce });
    if (wantsJson) {
      res.json({ url: authUrl });
      return;
    }
    res.redirect(302, authUrl);
  });

  const handleGoogleCallback = async (req: AuthedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const ip = (req.ip || req.socket.remoteAddress || 'unknown').replace(/^::ffff:/, '');
    const ua = String(req.headers['user-agent'] || 'Browser').slice(0, 180);

    const clearStateCookie = () => {
      const clearOpts = getStateCookieOptions(req, 0);
      delete clearOpts.maxAge;
      res.clearCookie(STATE_COOKIE_NAME, clearOpts);
    };

    const sendCallbackError = (errorMessage: string) => {
      clearStateCookie();
      res.status(200).type('html').send(
        renderGoogleCallbackHtml({
          ok: false,
          redirectTo: '/#/login',
          errorMessage,
        })
      );
    };

    const providerError = typeof req.query.error === 'string' ? req.query.error : '';
    if (providerError) {
      const msg =
        providerError === 'access_denied'
          ? 'Google sign-in was cancelled.'
          : 'Google could not complete sign-in. Please try again.';
      sendCallbackError(msg);
      return;
    }

    const stateCheck = consumeGoogleOAuthState(req.query.state, req.cookies?.[STATE_COOKIE_NAME]);
    clearStateCookie();
    if (!stateCheck.ok) {
      sendCallbackError(stateCheck.error);
      return;
    }

    const code = typeof req.query.code === 'string' ? req.query.code.trim() : '';
    if (!code) {
      sendCallbackError('Missing Google authorization code. Please try again.');
      return;
    }

    const config = resolveGoogleOAuthConfig(req);
    if (!config.configured) {
      sendCallbackError('Google Sign-In is not configured on the server.');
      return;
    }

    try {
      const verified = await exchangeAndVerifyGoogleCode(config, code, stateCheck.oidcNonceHash);
      if (!verified.ok) {
        recordLoginHistory('google-oauth', 'user', false, ip, verified.error);
        saveStore(store);
        sendCallbackError(verified.error);
        return;
      }

      const resolved = resolveOrCreateGoogleUser(store, verified.profile, {
        addAudit,
        addNotification,
        dispatchOutboundWebhooks: (event, payload) => {
          void dispatchOutboundWebhooks(event, payload);
        },
      });

      if (!resolved.ok) {
        recordLoginHistory(verified.profile.email, 'user', false, ip, resolved.error);
        saveStore(store);
        sendCallbackError(resolved.error);
        return;
      }

      // Regenerate session token and remove any previous cookie session
      const priorCookieToken =
        typeof req.cookies?.[SESSION_COOKIE_NAME] === 'string'
          ? req.cookies[SESSION_COOKIE_NAME].trim()
          : '';
      if (priorCookieToken) {
        store.sessions = store.sessions.filter((s) => s.token !== priorCookieToken);
      }

      const nowIso = new Date().toISOString();
      const sessionToken = generateToken();
      store.sessions.push({
        id: crypto.randomUUID(),
        token: sessionToken,
        userId: resolved.user.id,
        ip,
        userAgent: ua,
        createdAt: nowIso,
        lastSeenAt: nowIso,
        expiresAt: new Date(Date.now() + SESSION_TTL_MS).toISOString(),
        authMethod: 'google',
      });
      recordLoginHistory(resolved.user.email, 'user', true, ip, `google:${resolved.action}`);
      saveStore(store);

      res.cookie(SESSION_COOKIE_NAME, sessionToken, getSessionCookieOptions(req));
      res.status(200).type('html').send(
        renderGoogleCallbackHtml({
          ok: true,
          redirectTo: stateCheck.redirectTo,
        })
      );
    } catch (err) {
      console.error('Google OAuth callback verification failed:', err instanceof Error ? err.message : err);
      recordLoginHistory('google-oauth', 'user', false, ip, 'Google token exchange failed');
      saveStore(store);
      sendCallbackError('Unable to verify your Google sign-in. Please try again.');
    }
  };

  app.get(['/auth/google/callback', '/auth/google/callback/'], limitMiddleware(authLimiter), handleGoogleCallback);

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
    res.json({ user: sanitizeUser(req.user!) });
  });

  app.patch('/api/auth/profile', requireAuth, (req: AuthedRequest, res) => {
    const parsed = z.object({ name: z.string().trim().min(2).max(80) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Name must be between 2 and 80 characters.' });
      return;
    }
    req.user!.name = parsed.data.name;
    saveStore(store);
    res.json({ user: sanitizeUser(req.user!) });
  });

  app.post('/api/auth/change-password', requireAuth, limitMiddleware(authLimiter), (req: AuthedRequest, res) => {
    const parsed = z
      .object({
        currentPassword: z.string().optional(),
        newPassword: z.string().min(8).max(128),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'New password must be at least 8 characters.' });
      return;
    }
    if (req.user!.passwordHash) {
      if (!parsed.data.currentPassword || !verifyPassword(parsed.data.currentPassword, req.user!.passwordHash)) {
        res.status(400).json({ error: 'Current password is incorrect.' });
        return;
      }
    }
    req.user!.passwordHash = hashPassword(parsed.data.newPassword);
    const providers = new Set<'password' | 'google'>(
      Array.isArray(req.user!.authProviders) ? req.user!.authProviders : []
    );
    providers.add('password');
    req.user!.authProviders = Array.from(providers);
    // Revoke other sessions
    store.sessions = store.sessions.filter(
      (s) => s.userId !== req.user!.id || s.token === req.sessionToken
    );
    addAudit(req.user!.email, 'user.password_change', req.user!.id);
    saveStore(store);
    res.json({ ok: true, user: sanitizeUser(req.user!) });
  });

  // Prevent indexing/caching of all admin endpoints
  app.use('/api/admin', (_req, res, next) => {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  // Stealth secret-slug check (never leaks ADMIN_PANEL_PATH to the browser)
  app.post('/api/admin/gate-check', limitMiddleware(adminGateLimiter), (req, res) => {
    const rawSlug = typeof req.body?.slug === 'string' ? req.body.slug : '';
    const slug = rawSlug.trim().replace(/^#\/?/, '').replace(/^\/+|\/+$/g, '').split('/')[0] || '';
    const allowed = isAdminGateSlugValid(slug);
    if (!allowed) {
      res.status(404).json({ allowed: false });
      return;
    }
    res.json({
      allowed: true,
      secretPathConfigured: Boolean(getEnvAdminPanelPath()),
    });
  });

  // Hardened secret-only admin access (fail-closed if ADMIN_PASSCODE env secret is unset or gate slug invalid)
  app.get('/api/admin/status', (req, res) => {
    const gateHeader = String(req.headers['x-admin-gate'] || '');
    if (!isAdminGateSlugValid(gateHeader)) {
      res.status(404).json({ error: 'Not found.' });
      return;
    }
    res.json({
      available: Boolean(getEnvAdminPasscode() && getEnvAdminPasscode().length >= 8),
      secretPathConfigured: Boolean(getEnvAdminPanelPath()),
    });
  });

  app.post('/api/admin/claim', limitMiddleware(adminLimiter), async (req: AuthedRequest, res) => {
    const gateKey = String(req.headers['x-admin-gate'] || req.body?.gateKey || '');
    if (!isAdminGateSlugValid(gateKey)) {
      res.status(404).json({ error: 'Not found.' });
      return;
    }

    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const failRecord = adminFailMap.get(ip);
    if (failRecord && failRecord.lockedUntil > Date.now()) {
      const waitMin = Math.ceil((failRecord.lockedUntil - Date.now()) / 60_000);
      res.status(429).json({ error: `Access temporarily locked. Try again in ${waitMin} min.` });
      return;
    }

    const envPasscode = getEnvAdminPasscode();
    if (!envPasscode || envPasscode.length < 8) {
      res.status(503).json({ error: 'Access is currently disabled.' });
      return;
    }

    const parsed = z
      .object({
        passcode: z.string().min(8).max(128),
        email: z.string().trim().email().max(180),
        gateKey: z.string().max(100).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid email and access key are required.' });
      return;
    }

    const submittedEmail = parsed.data.email.toLowerCase();
    const emailLock = adminEmailFailMap.get(submittedEmail);
    if (emailLock && emailLock.lockedUntil > Date.now()) {
      const waitMin = Math.ceil((emailLock.lockedUntil - Date.now()) / 60_000);
      res.status(429).json({ error: `Access temporarily locked. Try again in ${waitMin} min.` });
      return;
    }

    const envAdminEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
    const secretOk = safeSecretEqual(parsed.data.passcode, envPasscode);
    const emailOk = !envAdminEmail || safeSecretEqual(submittedEmail, envAdminEmail);

    if (!secretOk || !emailOk) {
      const ipEntry = recordBoundedFail(adminFailMap, ip);
      const emailEntry = recordBoundedFail(adminEmailFailMap, submittedEmail);
      const locked = Boolean(ipEntry.lockedUntil || emailEntry.lockedUntil);
      addAudit(submittedEmail, locked ? 'admin.lockout' : 'admin.auth_failed', ip, 'error');
      recordLoginHistory(submittedEmail, 'admin', false, ip, locked ? 'Lockout triggered' : 'Invalid secret/email');
      if (locked) {
        addNotification('security', 'Admin Lockout Triggered', `Locked for 30m after 5 failed admin sign-in attempts (${ip}).`, 'security');
      }
      saveStore(store);
      await new Promise((r) => setTimeout(r, 350));
      res.status(401).json({ error: 'Invalid credentials.' });
      return;
    }

    // Clear failure trackers on success
    adminFailMap.delete(ip);
    adminEmailFailMap.delete(submittedEmail);
    const nowIso = new Date().toISOString();
    const ua = String(req.headers['user-agent'] || 'Browser').slice(0, 180);

    // Find or provision dedicated admin account matching submitted email
    let adminUser = store.users.find((u) => u.email === submittedEmail);
    if (!adminUser) {
      adminUser = {
        id: crypto.randomUUID(),
        email: submittedEmail,
        name: 'Platform Owner',
        passwordHash: hashPassword(crypto.randomBytes(32).toString('hex')),
        role: 'admin',
        adminRole: 'super_owner',
        plan: 'business',
        billingCycle: 'annual',
        emailVerified: true,
        lastLoginAt: nowIso,
        createdAt: nowIso,
        favorites: [],
        storageUsedBytes: 0,
      };
      store.users.push(adminUser);
    } else {
      if (adminUser.role !== 'admin') adminUser.role = 'admin';
      if (!adminUser.adminRole) adminUser.adminRole = 'super_owner';
      adminUser.lastLoginAt = nowIso;
    }

    // Rotate away any prior session cookie before issuing the dedicated admin session
    const prevCookieToken =
      typeof req.cookies?.[SESSION_COOKIE_NAME] === 'string'
        ? req.cookies[SESSION_COOKIE_NAME].trim()
        : '';
    if (prevCookieToken) {
      store.sessions = store.sessions.filter((s) => s.token !== prevCookieToken);
    }

    // Issue dedicated short-lived (4-hour) admin session token + HttpOnly cookie for refresh persistence
    const ADMIN_SESSION_TTL_MS = 4 * 60 * 60 * 1000;
    const token = generateToken();
    store.sessions.push({
      id: crypto.randomUUID(),
      token,
      userId: adminUser.id,
      ip: ip.replace(/^::ffff:/, ''),
      userAgent: ua,
      createdAt: nowIso,
      lastSeenAt: nowIso,
      expiresAt: new Date(Date.now() + ADMIN_SESSION_TTL_MS).toISOString(),
      isAdminSession: true,
      authMethod: 'admin',
    });
    recordLoginHistory(adminUser.email, 'admin', true, ip);
    addAudit(adminUser.email, 'admin.session_opened', ip);
    saveStore(store);
    res.cookie(SESSION_COOKIE_NAME, token, getSessionCookieOptions(req, ADMIN_SESSION_TTL_MS));
    res.setHeader('Cache-Control', 'no-store');
    res.json({ token, isAdminSession: true, user: sanitizeUser(adminUser) });
  });

  // Enterprise Control Center Router (RBAC-enforced across all modules)
  app.use(
    '/api/admin',
    createAdminRouter({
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
      getQueueState: () => ({
        activeJobCount,
        queuedJobs: jobWaitQueue.length,
        maxConcurrentJobs: MAX_CONCURRENT_JOBS,
      }),
      getMetricsState: () => ({
        totalRequests: totalHttpRequests,
        errorResponses: totalHttpErrors,
        avgResponseMs: totalHttpRequests ? Math.round(totalHttpMs / totalHttpRequests) : 0,
      }),
      hashApiKey,
      dispatchOutboundWebhooks,
      deliverWebhookSingle,
      reprocessUnmatchedGmailEvents,
      rebuildPaymentIndices,
      runPlanExpiryCheck: checkPlanExpiriesAndReminders,
      dataDir: DATA_DIR,
    })
  );

  // AAHORA Humanizer Studio Router (Text & PDF Document Naturalizer)
  ensureHumanizerStoreDefaults(store);
  app.use(
    '/api/humanizer',
    createHumanizerRouter({
      store,
      saveStore,
      addAudit,
      dataDir: DATA_DIR,
      safeSecretEqual,
    })
  );

  // Saved Projects (owner-isolated)
  app.get('/api/projects', requireAuth, (req: AuthedRequest, res) => {
    const mine = store.projects
      .filter((p) => p.userId === req.user!.id)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    res.json({ projects: mine });
  });

  app.post('/api/projects', requireAuth, (req: AuthedRequest, res) => {
    const parsed = z
      .object({
        toolId: z.string().min(1).max(80),
        title: z.string().trim().min(1).max(120),
        category: z.string().min(1).max(40),
        payloadSummary: z.string().max(200),
        data: z.string().max(1_500_000),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid project payload or size limit exceeded.' });
      return;
    }
    const sizeBytes = Buffer.byteLength(parsed.data.data, 'utf8');
    const project: StoredProject = {
      id: crypto.randomUUID(),
      userId: req.user!.id,
      ...parsed.data,
      sizeBytes,
      updatedAt: new Date().toISOString(),
    };
    store.projects.unshift(project);
    req.user!.storageUsedBytes += sizeBytes;
    saveStore(store);
    res.status(201).json({ project });
  });

  app.delete('/api/projects/:id', requireAuth, (req: AuthedRequest, res) => {
    const id = String(req.params.id);
    const idx = store.projects.findIndex((p) => p.id === id && p.userId === req.user!.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    const [removed] = store.projects.splice(idx, 1);
    req.user!.storageUsedBytes = Math.max(0, req.user!.storageUsedBytes - removed.sizeBytes);
    saveStore(store);
    res.json({ ok: true });
  });

  // Favorites
  app.post('/api/favorites/toggle', requireAuth, (req: AuthedRequest, res) => {
    const parsed = z.object({ toolId: z.string().min(1).max(80) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid tool ID.' });
      return;
    }
    const set = new Set(req.user!.favorites);
    if (set.has(parsed.data.toolId)) set.delete(parsed.data.toolId);
    else set.add(parsed.data.toolId);
    req.user!.favorites = Array.from(set);
    saveStore(store);
    res.json({ favorites: req.user!.favorites });
  });

  // Usage logs
  app.get('/api/usage', requireAuth, (req: AuthedRequest, res) => {
    const mine = store.usage.filter((u) => u.userId === req.user!.id).slice(0, 100);
    res.json({ usage: mine });
  });

  app.post('/api/usage', limitMiddleware(networkLimiter), (req: AuthedRequest, res) => {
    const parsed = z
      .object({
        toolId: z.string().min(1).max(80),
        toolName: z.string().min(1).max(120),
        processing: z.enum(['browser', 'server', 'hybrid']),
        durationMs: z.number().min(0).max(600000).optional(),
        status: z.enum(['ok', 'error']).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid usage entry.' });
      return;
    }
    const entry: StoredUsage = {
      id: crypto.randomUUID(),
      userId: req.user?.id || null,
      toolId: parsed.data.toolId,
      toolName: parsed.data.toolName,
      processing: parsed.data.processing,
      durationMs: Math.round(parsed.data.durationMs || 0),
      status: parsed.data.status || 'ok',
      createdAt: new Date().toISOString(),
    };
    store.usage.unshift(entry);
    if (store.usage.length > 2000) store.usage.length = 2000;
    saveStore(store);
    res.status(201).json({ ok: true });
  });

  // Public payment display config (NayaPay account + IBAN + QR)
  app.get('/api/payments/config', (_req, res) => {
    res.json({
      accountName: store.paymentSettings.accountName,
      accountNumber: store.paymentSettings.accountNumber,
      nayapayId: store.paymentSettings.nayapayId,
      iban: store.paymentSettings.iban || NAYAPAY_BENEFICIARY_IBAN,
      pkrPerUsd: store.paymentSettings.pkrPerUsd,
      qrUrl: store.paymentSettings.qrUrl,
    });
  });

  // Authenticated user's payment orders
  app.get('/api/payments/my', requireAuth, (req: AuthedRequest, res) => {
    const orders = store.paymentOrders
      .filter((o) => o.userId === req.user!.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(sanitizeOrderForUser);
    res.json({ orders });
  });

  function evaluateCouponForOrder(
    rawCouponInput: string,
    userId: string,
    plan: 'pro' | 'business',
    baseUsd: number
  ):
    | { ok: false; error: string }
    | {
        ok: true;
        code: string;
        type: 'percentage' | 'fixed_usd';
        value: number;
        planRestriction: 'all' | 'pro' | 'business';
        discountUsd: number;
        amountUsd: number;
        amountPkr: number;
        isFree: boolean;
      } {
    const rawCoupon = rawCouponInput.trim().toUpperCase();
    const coupon = store.coupons.find((c) => c.code === rawCoupon);
    if (!coupon || !coupon.active) {
      return { ok: false, error: 'Coupon code is invalid or inactive.' };
    }
    if (coupon.expiresAt && new Date(coupon.expiresAt).getTime() <= Date.now()) {
      return { ok: false, error: 'This coupon code has expired.' };
    }
    if (coupon.usedCount >= coupon.maxUses) {
      return { ok: false, error: 'This coupon has reached its redemption limit.' };
    }
    if (coupon.planRestriction !== 'all' && coupon.planRestriction !== plan) {
      return {
        ok: false,
        error: `Coupon ${coupon.code} is only valid for ${coupon.planRestriction.toUpperCase()} plans.`,
      };
    }
    const userRedemptions = store.paymentOrders.filter(
      (o) => o.userId === userId && o.status === 'verified' && o.couponCode === coupon.code
    ).length;
    if (userRedemptions >= coupon.perUserLimit) {
      return { ok: false, error: 'You have already used this coupon code.' };
    }
    const rawDiscount =
      coupon.type === 'percentage'
        ? Number(((baseUsd * coupon.value) / 100).toFixed(2))
        : Number(coupon.value.toFixed(2));
    const discountUsd = Number(Math.min(rawDiscount, baseUsd).toFixed(2));
    const remainingUsd = Number((baseUsd - discountUsd).toFixed(2));
    const isFree = remainingUsd <= 0;
    const amountUsd = isFree ? 0 : Number(Math.max(0.5, remainingUsd).toFixed(2));
    const amountPkr = isFree ? 0 : Math.max(1, Math.round(amountUsd * store.paymentSettings.pkrPerUsd));

    return {
      ok: true,
      code: coupon.code,
      type: coupon.type,
      value: coupon.value,
      planRestriction: coupon.planRestriction,
      discountUsd: isFree ? baseUsd : discountUsd,
      amountUsd,
      amountPkr,
      isFree,
    };
  }

  // Preview/validate a promotional coupon (including 100% free launch-trial codes)
  app.post('/api/payments/check-coupon', requireAuth, limitMiddleware(authLimiter), (req: AuthedRequest, res) => {
    const parsed = z
      .object({
        couponCode: z.string().trim().min(1).max(32),
        plan: z.enum(['pro', 'business']).default('pro'),
        billingCycle: z.enum(['monthly', 'annual']).default('monthly'),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a valid promo code.' });
      return;
    }
    const planDef = store.plans.find((p) => p.id === parsed.data.plan);
    if (!planDef) {
      res.status(404).json({ error: 'Plan not found.' });
      return;
    }
    const baseUsd =
      parsed.data.billingCycle === 'monthly' ? planDef.priceMonthly : planDef.priceAnnual;
    const result = evaluateCouponForOrder(
      parsed.data.couponCode,
      req.user!.id,
      parsed.data.plan,
      baseUsd
    );
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({
      valid: true,
      code: result.code,
      type: result.type,
      value: result.value,
      planRestriction: result.planRestriction,
      isFree: result.isFree,
      originalUsd: baseUsd,
      discountUsd: result.discountUsd,
      finalUsd: result.amountUsd,
      finalPkr: result.amountPkr,
    });
  });

  // Create a server-priced payment order for NayaPay / Raast QR checkout (or instant free-trial coupon activation)
  app.post('/api/payments/create-intent', requireAuth, limitMiddleware(authLimiter), (req: AuthedRequest, res) => {
    const parsed = z
      .object({
        plan: z.enum(['pro', 'business']),
        billingCycle: z.enum(['monthly', 'annual']),
        couponCode: z.string().trim().max(32).optional(),
        paymentMethod: z.enum(['nayapay', 'raast', 'jazzcash', 'easypaisa', 'bank']).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid plan or billing cycle.' });
      return;
    }
    const planDef = store.plans.find((p) => p.id === parsed.data.plan);
    if (!planDef) {
      res.status(404).json({ error: 'Plan not found.' });
      return;
    }
    const baseUsd =
      parsed.data.billingCycle === 'monthly' ? planDef.priceMonthly : planDef.priceAnnual;

    let appliedCouponCode: string | undefined;
    let discountUsd = 0;
    let isFreeCouponActivation = false;
    let amountUsd = baseUsd;
    let amountPkr = Math.max(1, Math.round(amountUsd * store.paymentSettings.pkrPerUsd));

    const rawCoupon = (parsed.data.couponCode || '').trim().toUpperCase();
    if (rawCoupon) {
      const evaluated = evaluateCouponForOrder(rawCoupon, req.user!.id, parsed.data.plan, baseUsd);
      if (!evaluated.ok) {
        res.status(400).json({ error: evaluated.error });
        return;
      }
      appliedCouponCode = evaluated.code;
      discountUsd = evaluated.discountUsd;
      amountUsd = evaluated.amountUsd;
      amountPkr = evaluated.amountPkr;
      isFreeCouponActivation = evaluated.isFree;
    }

    const paymentAccount = {
      accountName: store.paymentSettings.accountName,
      accountNumber: store.paymentSettings.accountNumber,
      nayapayId: store.paymentSettings.nayapayId,
      iban: store.paymentSettings.iban || NAYAPAY_BENEFICIARY_IBAN,
      pkrPerUsd: store.paymentSettings.pkrPerUsd,
      qrUrl: store.paymentSettings.qrUrl,
    };

    // Instant activation for 100% free launch-trial coupons (no bank transfer or TID required)
    if (isFreeCouponActivation && appliedCouponCode) {
      if (req.user!.plan === parsed.data.plan && req.user!.billingCycle === parsed.data.billingCycle) {
        res.status(400).json({ error: `You are already on the ${parsed.data.plan.toUpperCase()} (${parsed.data.billingCycle}) plan.` });
        return;
      }
      const nowIso = new Date().toISOString();
      const refCode = createOrderReferenceCode();
      const order: StoredPaymentOrder = {
        id: crypto.randomUUID(),
        referenceCode: refCode,
        userId: req.user!.id,
        userEmail: req.user!.email,
        userName: req.user!.name,
        plan: parsed.data.plan,
        billingCycle: parsed.data.billingCycle,
        amountUsd: 0,
        amountPkr: 0,
        couponCode: appliedCouponCode,
        discountUsd,
        tid: `FREE-TRIAL-${refCode.replace(/^AAH-/, '')}`,
        senderAccount: 'Promotional Free Trial',
        paymentNote: `100% Free Launch Coupon (${appliedCouponCode})`,
        status: 'awaiting_payment',
        createdAt: nowIso,
        updatedAt: nowIso,
        expiresAt: nowIso,
      };
      store.paymentOrders.unshift(order);
      if (store.paymentOrders.length > 500) store.paymentOrders.length = 500;
      const updatedUser = activatePaidOrder(order, 'coupon');
      addAudit(
        req.user!.email,
        'payment.free_coupon_activated',
        `${order.referenceCode}:${order.plan}:${appliedCouponCode}`
      );
      saveStore(store);

      res.status(201).json({
        order: sanitizeOrderForUser(order),
        activated: true,
        user: sanitizeUser(updatedUser || req.user!),
        paymentAccount,
      });
      return;
    }

    // Reuse an existing active awaiting_payment order for same user+plan+cycle+amount+coupon if recent (< 12h)
    const now = Date.now();
    const reusable = store.paymentOrders.find(
      (o) =>
        o.userId === req.user!.id &&
        o.plan === parsed.data.plan &&
        o.billingCycle === parsed.data.billingCycle &&
        o.amountPkr === amountPkr &&
        (o.couponCode || undefined) === appliedCouponCode &&
        o.status === 'awaiting_payment' &&
        new Date(o.expiresAt).getTime() > now + 60 * 60 * 1000
    );
    if (reusable) {
      if (parsed.data.paymentMethod) {
        reusable.paymentMethod = parsed.data.paymentMethod;
        reusable.updatedAt = new Date().toISOString();
        saveStore(store);
      }
      res.json({
        order: sanitizeOrderForUser(reusable),
        paymentAccount: {
          accountName: store.paymentSettings.accountName,
          accountNumber: store.paymentSettings.accountNumber,
          nayapayId: store.paymentSettings.nayapayId,
          iban: store.paymentSettings.iban || NAYAPAY_BENEFICIARY_IBAN,
          pkrPerUsd: store.paymentSettings.pkrPerUsd,
          qrUrl: store.paymentSettings.qrUrl,
        },
      });
      return;
    }

    const nowIso = new Date().toISOString();
    const order: StoredPaymentOrder = {
      id: crypto.randomUUID(),
      referenceCode: createOrderReferenceCode(),
      userId: req.user!.id,
      userEmail: req.user!.email,
      userName: req.user!.name,
      plan: parsed.data.plan,
      billingCycle: parsed.data.billingCycle,
      ...(parsed.data.paymentMethod ? { paymentMethod: parsed.data.paymentMethod } : {}),
      amountUsd,
      amountPkr,
      ...(appliedCouponCode ? { couponCode: appliedCouponCode, discountUsd } : {}),
      tid: '',
      senderAccount: '',
      paymentNote: '',
      status: 'awaiting_payment',
      createdAt: nowIso,
      updatedAt: nowIso,
      expiresAt: new Date(now + 24 * 60 * 60 * 1000).toISOString(),
    };
    store.paymentOrders.unshift(order);
    if (store.paymentOrders.length > 500) store.paymentOrders.length = 500;
    addAudit(req.user!.email, 'payment.intent_created', `${order.referenceCode}:${order.plan}`);
    saveStore(store);

    res.status(201).json({
      order: sanitizeOrderForUser(order),
      paymentAccount: {
        accountName: store.paymentSettings.accountName,
        accountNumber: store.paymentSettings.accountNumber,
        nayapayId: store.paymentSettings.nayapayId,
        iban: store.paymentSettings.iban || NAYAPAY_BENEFICIARY_IBAN,
        pkrPerUsd: store.paymentSettings.pkrPerUsd,
        qrUrl: store.paymentSettings.qrUrl,
      },
    });
  });

  // Submit TID / payment proof; also checks any unmatched Gmail alerts for instant auto-verification
  app.post('/api/payments/submit-proof', requireAuth, limitMiddleware(authLimiter), (req: AuthedRequest, res) => {
    const parsed = z
      .object({
        orderId: z.string().min(10).max(80),
        tid: z.string().trim().min(4).max(64),
        senderAccount: z.string().trim().max(80).optional(),
        note: z.string().trim().max(240).optional(),
        paymentMethod: z.enum(['nayapay', 'raast', 'jazzcash', 'easypaisa', 'bank']).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Enter a valid Transaction ID (TID).' });
      return;
    }

    const order = store.paymentOrders.find(
      (o) => o.id === parsed.data.orderId && o.userId === req.user!.id
    );
    if (!order) {
      res.status(404).json({ error: 'Payment order not found.' });
      return;
    }
    if (order.status === 'verified') {
      res.json({ order: sanitizeOrderForUser(order), autoVerified: true, user: sanitizeUser(req.user!) });
      return;
    }

    const normalizedTid = normalizePaymentId(parsed.data.tid);
    if (normalizedTid.length < 4) {
      res.status(400).json({ error: 'Transaction ID must contain at least 4 alphanumeric characters.' });
      return;
    }
    const tidLast11 = extractDigitsLast11(parsed.data.tid);

    // Prevent reusing an already-verified TID (full normalized OR last 11 digits collision)
    if (isTidAlreadyClaimed(store, paymentIndices, order.id, parsed.data.tid, tidLast11)) {
      res.status(409).json({ error: 'This Transaction ID has already been claimed on another verified order.' });
      return;
    }

    order.tid = parsed.data.tid.trim().toUpperCase();
    order.tidLast11 = tidLast11 || undefined;
    if (parsed.data.paymentMethod) {
      order.paymentMethod = parsed.data.paymentMethod;
    }
    order.senderAccount = parsed.data.senderAccount || '';
    order.paymentNote = parsed.data.note || '';
    order.status = 'submitted';
    order.rejectionReason = undefined;
    order.updatedAt = new Date().toISOString();

    // Retroactive real-time check against already-arrived Gmail payment notifications
    const matchedEvt = findMatchingGmailEventForOrder(store, paymentIndices, order);
    let autoVerified = false;
    if (matchedEvt && doesPaymentAmountMatch(matchedEvt.extractedAmountPkr, order.amountPkr)) {
      matchedEvt.matchStatus = 'matched';
      matchedEvt.matchedOrderId = order.id;
      matchedEvt.matchedUserEmail = order.userEmail;
      activatePaidOrder(order, 'gmail_apps_script', matchedEvt.id);
      autoVerified = true;
      addAudit(req.user!.email, 'payment.auto_verified_gmail', `${order.referenceCode}:${order.tid}`);
      addNotification('payment', 'Payment Auto-Verified', `${order.referenceCode} matched via Gmail Apps Script`, 'payments');
      void dispatchOutboundWebhooks('payment.verified', { orderId: order.id, referenceCode: order.referenceCode, userEmail: order.userEmail, plan: order.plan, amountPkr: order.amountPkr });
    } else {
      addAudit(req.user!.email, 'payment.proof_submitted', `${order.referenceCode}:${order.tid}`);
      addNotification('payment', 'Payment Proof Submitted', `${order.userEmail} submitted TID ${order.tid} (${order.referenceCode})`, 'payments');
      void dispatchOutboundWebhooks('payment.submitted', { orderId: order.id, referenceCode: order.referenceCode, tid: order.tid, userEmail: order.userEmail });
    }

    saveStore(store);
    res.json({
      order: sanitizeOrderForUser(order),
      autoVerified,
      user: sanitizeUser(req.user!),
    });
  });

  // Real-time status polling endpoint for user checkout modal (re-checks pending events instantly)
  app.get('/api/payments/:id/status', requireAuth, (req: AuthedRequest, res) => {
    const order = store.paymentOrders.find(
      (o) => o.id === String(req.params.id) && o.userId === req.user!.id
    );
    if (!order) {
      res.status(404).json({ error: 'Payment order not found.' });
      return;
    }

    if (order.status === 'submitted') {
      const matchedEvt = findMatchingGmailEventForOrder(store, paymentIndices, order);
      if (
        matchedEvt &&
        doesPaymentAmountMatch(matchedEvt.extractedAmountPkr, order.amountPkr) &&
        !isTidAlreadyClaimed(store, paymentIndices, order.id, order.tid, getOrderTidLast11(order))
      ) {
        matchedEvt.matchStatus = 'matched';
        matchedEvt.matchedOrderId = order.id;
        matchedEvt.matchedUserEmail = order.userEmail;
        activatePaidOrder(order, 'gmail_apps_script', matchedEvt.id);
        addAudit(req.user!.email, 'payment.auto_verified_gmail', `${order.referenceCode}:${order.tid}`);
        addNotification('payment', 'Payment Auto-Verified', `${order.referenceCode} matched automatically`, 'payments');
        void dispatchOutboundWebhooks('payment.verified', {
          orderId: order.id,
          referenceCode: order.referenceCode,
          userEmail: order.userEmail,
          plan: order.plan,
          amountPkr: order.amountPkr,
        });
        saveStore(store);
      }
    }

    res.json({ order: sanitizeOrderForUser(order), user: sanitizeUser(req.user!) });
  });

  // Strict HMAC-SHA256 + timestamp-verified Google Apps Script Gmail Payment Gateway Webhook
  app.post('/api/payments/apps-script-webhook', limitMiddleware(networkLimiter), (req: Request & { rawBody?: string }, res) => {
    const webhookSecret = (process.env.PAYMENT_WEBHOOK_SECRET || '').trim();
    const sigHeader = String(req.headers['x-aahora-signature'] || '');
    const tsHeader = String(req.headers['x-aahora-timestamp'] || '');
    const rawBody = req.rawBody ?? JSON.stringify(req.body || {});

    const authCheck = verifyWebhookHmacRequest({
      timestampHeader: tsHeader,
      signatureHeader: sigHeader,
      rawBody,
      webhookSecret,
    });

    if (!authCheck.ok) {
      if (authCheck.status === 401) {
        addAudit('apps-script-webhook', 'payment.webhook_unauthorized', req.ip || 'unknown');
        saveStore(store);
      }
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }

    const parsed = AppsScriptWebhookPayloadSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid webhook payload.' });
      return;
    }

    const outcome = processAppsScriptWebhookPayload(store, paymentIndices, parsed.data, {
      activatePaidOrder,
      addAudit,
      addNotification,
      dispatchOutboundWebhooks,
      saveStore,
    });
    res.status(outcome.status).json(outcome.body);
  });

  // Subscription plan change (Free downgrade is direct; paid tiers require verified payment)
  app.post('/api/subscription/change', requireAuth, (req: AuthedRequest, res) => {
    const parsed = z
      .object({
        plan: z.enum(['free', 'pro', 'business']),
        billingCycle: z.enum(['monthly', 'annual']),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid plan selection.' });
      return;
    }
    if (parsed.data.plan !== 'free' && req.user!.role !== 'admin') {
      res.status(402).json({
        error: 'Paid plans require NayaPay QR payment verification. Please complete checkout.',
      });
      return;
    }
    req.user!.plan = parsed.data.plan;
    req.user!.billingCycle = parsed.data.billingCycle;
    addAudit(req.user!.email, 'subscription.change', `${parsed.data.plan}:${parsed.data.billingCycle}`);
    saveStore(store);
    res.json({
      user: sanitizeUser(req.user!),
      note: 'Switched to Free plan.',
    });
  });

  // Support tickets
  app.post('/api/support', limitMiddleware(authLimiter), (req, res) => {
    const parsed = z
      .object({
        name: z.string().trim().min(2).max(80),
        email: z.string().trim().email(),
        subject: z.string().trim().min(3).max(120),
        message: z.string().trim().min(10).max(2000),
        category: z.enum(['general', 'billing', 'bug', 'feature', 'account']).optional(),
        priority: z.enum(['low', 'medium', 'high', 'urgent']).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Please complete all fields.' });
      return;
    }
    const nowIso = new Date().toISOString();
    const ticket: StoredTicket = {
      id: crypto.randomUUID(),
      name: parsed.data.name,
      email: parsed.data.email,
      subject: parsed.data.subject,
      message: parsed.data.message,
      category: parsed.data.category || 'general',
      priority: parsed.data.priority || 'medium',
      status: 'open',
      replies: [],
      updatedAt: nowIso,
      createdAt: nowIso,
    };
    store.tickets.unshift(ticket);
    addNotification('ticket', 'New Support Ticket', `${ticket.subject} (${ticket.email})`, 'tickets');
    void dispatchOutboundWebhooks('ticket.created', { id: ticket.id, subject: ticket.subject, email: ticket.email, priority: ticket.priority });
    saveStore(store);
    res.status(201).json({ ticketId: ticket.id, status: ticket.status });
  });

  // Coming Soon early-access waitlist signup
  app.post('/api/waitlist', limitMiddleware(authLimiter), (req, res) => {
    const parsed = z
      .object({
        email: z.string().trim().email('Please enter a valid email address.').max(160),
        source: z.string().trim().max(40).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Please enter a valid email address.' });
      return;
    }
    const email = parsed.data.email.toLowerCase();
    if (!Array.isArray(store.waitlist)) store.waitlist = [];
    const existing = store.waitlist.find((w) => w.email.toLowerCase() === email);
    if (existing) {
      res.status(200).json({
        ok: true,
        alreadySubscribed: true,
        message: 'This email is already on our launch notification list.',
      });
      return;
    }
    if (store.waitlist.length >= 10_000) {
      res.status(429).json({ error: 'The waitlist is temporarily full. Please check back shortly.' });
      return;
    }
    const entry = {
      id: crypto.randomUUID(),
      email,
      source: parsed.data.source || 'coming_soon',
      createdAt: new Date().toISOString(),
    };
    store.waitlist.unshift(entry);
    addNotification('system', 'New Waitlist Subscriber', `${email} joined the launch list.`, 'settings');
    saveStore(store);
    res.status(201).json({
      ok: true,
      alreadySubscribed: false,
      message:
        store.siteSettings.comingSoonWaitlistSuccessMessage?.trim() ||
        'You are on the early-access list. We will email you the moment AAHORA launches.',
    });
  });

  // Public Developer API (/api/v1/*) authenticated via hashed DeveloperApiKey
  const apiV1Buckets = new Map<string, { count: number; resetAt: number }>();
  function requireDeveloperApiKey(requiredScope: string) {
    return (req: Request & { apiKeyRecord?: StoredApiKey }, res: Response, next: NextFunction) => {
      const headerKey = String(req.headers['x-api-key'] || '').trim();
      const authHeader = String(req.headers.authorization || '').trim();
      const rawKey = headerKey || (authHeader.startsWith('Bearer aahora_live_') ? authHeader.slice(7).trim() : '');
      if (!rawKey) {
        res.status(401).json({ error: 'Missing API key. Pass x-api-key or Authorization: Bearer aahora_live_...' });
        return;
      }
      const keyHash = hashApiKey(rawKey);
      const record = store.apiKeys.find((k) => k.keyHash === keyHash && k.status === 'active');
      if (!record) {
        res.status(401).json({ error: 'Invalid or revoked API key.' });
        return;
      }
      if (!record.scopes.includes(requiredScope)) {
        res.status(403).json({ error: `API key lacks required scope: ${requiredScope}` });
        return;
      }
      const now = Date.now();
      const b = apiV1Buckets.get(record.id);
      if (!b || b.resetAt <= now) {
        if (!b && apiV1Buckets.size >= 5000) {
          for (const [k, v] of apiV1Buckets) {
            if (v.resetAt <= now) apiV1Buckets.delete(k);
          }
          if (apiV1Buckets.size >= 5000) {
            const oldest = apiV1Buckets.keys().next().value;
            if (oldest !== undefined) apiV1Buckets.delete(oldest);
          }
        }
        apiV1Buckets.set(record.id, { count: 1, resetAt: now + 60_000 });
      } else if (b.count >= record.rateLimitPerMin) {
        res.status(429).json({ error: 'API key rate limit exceeded. Try again next minute.' });
        return;
      } else {
        b.count += 1;
      }
      record.usageCount += 1;
      record.lastUsedAt = new Date().toISOString();
      req.apiKeyRecord = record;
      next();
    };
  }

  app.get('/api/v1/status', requireDeveloperApiKey('status:read'), (req: Request & { apiKeyRecord?: StoredApiKey }, res) => {
    checkAndAutoLaunchIfDue();
    saveStore(store);
    const maintStatus = isMaintenanceCurrentlyActive(store.siteSettings);
    res.json({
      ok: true,
      service: 'AAHORA Public API v1',
      maintenanceMode: maintStatus.active,
      comingSoonMode: Boolean(store.siteSettings.comingSoonMode),
      activeTools: TOOL_REGISTRY.length - store.disabledTools.length,
      keyPrefix: req.apiKeyRecord?.prefix,
      uptimeSec: Math.round(process.uptime()),
    });
  });

  app.get('/api/v1/tools', requireDeveloperApiKey('tools:read'), (_req, res) => {
    saveStore(store);
    const disabledSet = new Set(store.disabledTools);
    const tools = TOOL_REGISTRY.filter((t) => !disabledSet.has(t.id) && !store.toolOverrides[t.id]?.hidden).map((t) => {
      const ov = store.toolOverrides[t.id];
      return {
        id: t.id,
        name: t.name,
        category: ov?.category || t.category,
        tier: ov?.tier || t.tier,
        maintenance: Boolean(ov?.maintenance),
        description: ov?.description || t.description,
        route: t.route,
      };
    });
    res.json({ total: tools.length, tools });
  });

  // Real DNS Lookup endpoint (safe domain validation, locked during Coming Soon for non-admins)
  app.post('/api/network/dns', requireLaunchedOrAdmin, limitMiddleware(networkLimiter), async (req, res) => {
    const parsed = z
      .object({
        domain: z.string().trim().min(3).max(253),
        type: z.enum(['A', 'AAAA', 'MX', 'TXT', 'CNAME', 'NS']).default('A'),
      })
      .safeParse(req.body);
    if (!parsed.success || !isValidDomain(parsed.data.domain)) {
      res.status(400).json({ error: 'Enter a valid public domain name (e.g., example.com).' });
      return;
    }
    const { domain, type } = parsed.data;
    const start = Date.now();
    try {
      let records: unknown = [];
      if (type === 'A') records = await dns.resolve4(domain);
      else if (type === 'AAAA') records = await dns.resolve6(domain);
      else if (type === 'MX') records = await dns.resolveMx(domain);
      else if (type === 'TXT') records = await dns.resolveTxt(domain);
      else if (type === 'CNAME') records = await dns.resolveCname(domain);
      else if (type === 'NS') records = await dns.resolveNs(domain);

      res.json({
        domain,
        type,
        durationMs: Date.now() - start,
        records,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'DNS lookup failed.';
      res.status(422).json({ error: `No ${type} records returned for ${domain} (${message}).` });
    }
  });

  // SSRF-protected Website / HTTP / SEO Inspector (locked during Coming Soon for non-admins)
  app.post('/api/network/http-inspect', requireLaunchedOrAdmin, limitMiddleware(networkLimiter), async (req, res) => {
    const parsed = z
      .object({
        url: z.string().trim().min(4).max(1000),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a valid HTTP or HTTPS URL.' });
      return;
    }
    try {
      const result = await safeFetchExternal(parsed.data.url, { method: 'GET', maxBytes: 256 * 1024 });
      const html = result.bodyText;
      const getMeta = (pattern: RegExp) => {
        const m = html.match(pattern);
        return m ? m[1].replace(/\s+/g, ' ').trim() : '';
      };

      const title = getMeta(/<title[^>]*>([^<]*)<\/title>/i);
      const description =
        getMeta(/<meta[^>]*name=["']description["'][^>]*content=["']([^"']*)["']/i) ||
        getMeta(/<meta[^>]*content=["']([^"']*)["'][^>]*name=["']description["']/i);
      const canonical = getMeta(/<link[^>]*rel=["']canonical["'][^>]*href=["']([^"']*)["']/i);
      const ogTitle = getMeta(/<meta[^>]*property=["']og:title["'][^>]*content=["']([^"']*)["']/i);
      const ogDescription = getMeta(/<meta[^>]*property=["']og:description["'][^>]*content=["']([^"']*)["']/i);
      const ogImage = getMeta(/<meta[^>]*property=["']og:image["'][^>]*content=["']([^"']*)["']/i);
      const twitterCard = getMeta(/<meta[^>]*name=["']twitter:card["'][^>]*content=["']([^"']*)["']/i);
      const robotsMeta = getMeta(/<meta[^>]*name=["']robots["'][^>]*content=["']([^"']*)["']/i);
      const h1Count = (html.match(/<h1\b[^>]*>/gi) || []).length;
      const strippedText = html
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      const wordCount = strippedText ? strippedText.split(' ').length : 0;

      res.json({
        finalUrl: result.finalUrl,
        status: result.status,
        statusText: result.statusText,
        durationMs: result.durationMs,
        byteLength: result.byteLength,
        truncated: result.truncated,
        headers: result.headers,
        redirects: result.redirects,
        seo: {
          title,
          description,
          canonical,
          ogTitle,
          ogDescription,
          ogImage,
          twitterCard,
          robotsMeta,
          h1Count,
          wordCount,
        },
        bodyPreview: html.slice(0, 6000),
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Request failed.';
      res.status(400).json({ error: msg });
    }
  });

  // SSRF-protected API Request Builder Proxy (locked during Coming Soon for non-admins)
  app.post('/api/network/api-proxy', requireLaunchedOrAdmin, limitMiddleware(networkLimiter), async (req, res) => {
    const parsed = z
      .object({
        url: z.string().trim().min(4).max(1500),
        method: z.enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']).default('GET'),
        headers: z.record(z.string(), z.string()).optional(),
        body: z.string().max(100_000).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid API request parameters.' });
      return;
    }
    try {
      const result = await safeFetchExternal(parsed.data.url, {
        method: parsed.data.method,
        headers: parsed.data.headers,
        body: parsed.data.body,
        maxBytes: 256 * 1024,
        timeoutMs: 8000,
      });
      res.json(result);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Request failed.';
      res.status(400).json({ error: msg });
    }
  });

  // Bounded job queue tracking (locked during Coming Soon for non-admins)
  app.post('/api/jobs/submit', requireLaunchedOrAdmin, limitMiddleware(networkLimiter), (req: AuthedRequest, res) => {
    const parsed = z
      .object({
        toolId: z.string().min(1).max(80),
        summary: z.string().min(1).max(160),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid job submission.' });
      return;
    }
    const job: StoredJob = {
      id: crypto.randomUUID(),
      userId: req.user?.id || null,
      toolId: parsed.data.toolId,
      status: 'queued',
      progress: 0,
      summary: parsed.data.summary,
      createdAt: new Date().toISOString(),
    };
    store.jobs.unshift(job);
    if (store.jobs.length > 100) store.jobs.length = 100;
    saveStore(store);

    enqueueJob(async () => {
      job.status = 'running';
      job.progress = 50;
      await new Promise((r) => setTimeout(r, 250));
      job.status = 'completed';
      job.progress = 100;
      job.completedAt = new Date().toISOString();
      saveStore(store);
    });

    res.status(202).json({ job });
  });

  app.get('/api/jobs', requireAuth, (req: AuthedRequest, res) => {
    const mine = store.jobs.filter((j) => j.userId === req.user!.id).slice(0, 30);
    res.json({ jobs: mine });
  });

  // Dynamic SEO endpoints
  const resolveSiteBase = (req: Request) => {
    const envUrl = (process.env.APP_URL || '').trim();
    if (envUrl && envUrl !== 'MY_APP_URL' && /^https?:\/\//i.test(envUrl)) {
      return envUrl.replace(/\/+$/, '');
    }
    const host = req.get('x-forwarded-host') || req.get('host') || `localhost:${PORT}`;
    const proto = (req.get('x-forwarded-proto') || req.protocol || 'http').split(',')[0].trim();
    return `${proto}://${host}`.replace(/\/+$/, '');
  };

  app.get('/robots.txt', (req, res) => {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(generateRobotsTxt(resolveSiteBase(req), store.seoSettings));
  });

  app.get('/sitemap.xml', (req, res) => {
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(generateSitemapXml(resolveSiteBase(req), store.seoSettings));
  });

  // Server-enforced SEO redirects (verified safe destination)
  app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api')) {
      next();
      return;
    }
    const rule = store.seoSettings.redirects.find((r) => r.enabled && r.fromPath === req.path);
    if (rule && isSafeRedirectTarget(rule.toPath)) {
      res.redirect(rule.statusCode, rule.toPath);
      return;
    }
    next();
  });

  // Ensure unknown API routes always return JSON 404 rather than HTML fallback
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Always return clean JSON errors for body-parser limits / invalid JSON on API routes
  app.use((err: Error & { type?: string; status?: number }, req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    if (req.path.startsWith('/api')) {
      if (err?.type === 'entity.too.large' || err?.status === 413) {
        res.status(413).json({
          code: 'PAYLOAD_TOO_LARGE',
          error: 'Upload payload exceeds the server limit. Try a smaller PDF (under 20 MB).',
        });
        return;
      }
      if (err?.type === 'entity.parse.failed' || err instanceof SyntaxError) {
        res.status(400).json({
          code: 'INVALID_JSON',
          error: 'Malformed request payload.',
        });
        return;
      }
      res.status(err?.status && err.status >= 400 && err.status < 600 ? err.status : 500).json({
        error: err?.message || 'Unexpected server error.',
      });
      return;
    }
    next(err);
  });

  // Vite dev middleware or static serving
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const indexPath = path.resolve(distDir, 'index.html');
    app.use(express.static(distDir));
    app.get('*', (req, res) => {
      const secretAdminSlug = getEnvAdminPanelPath();
      if (
        isKnownSpaRoute(req.path, store.seoSettings.customPages, {
          allowDefaultAdmin: !secretAdminSlug && !isProd,
          secretAdminSlug: secretAdminSlug || undefined,
        })
      ) {
        res.sendFile(indexPath);
        return;
      }
      const ext = path.extname(req.path);
      if (ext && ext !== '.html') {
        res.status(404).type('text/plain').send('Not Found');
        return;
      }
      res.status(404).sendFile(indexPath);
    });
  }

  checkAndAutoLaunchIfDue();
  const autoLaunchInterval = setInterval(checkAndAutoLaunchIfDue, 10_000);
  autoLaunchInterval.unref?.();

  const initialExpiryTimer = setTimeout(() => void checkPlanExpiriesAndReminders(), 5_000);
  initialExpiryTimer.unref?.();
  const expiryInterval = setInterval(() => void checkPlanExpiriesAndReminders(), 5 * 60_000);
  expiryInterval.unref?.();

  // Periodic cleanup for expired Humanizer Studio temporary PDF/report files
  const initialHumanizerCleanup = setTimeout(
    () => cleanupExpiredHumanizerFiles(store, saveStore, DATA_DIR),
    12_000
  );
  initialHumanizerCleanup.unref?.();
  const humanizerCleanupInterval = setInterval(
    () => cleanupExpiredHumanizerFiles(store, saveStore, DATA_DIR),
    15 * 60_000
  );
  humanizerCleanupInterval.unref?.();

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AAHORA server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
