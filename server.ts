import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import { z } from 'zod';
import { createAdminRouter } from './server/adminRouter.ts';
import {
  computeHmacWebhookSignature,
  createRateLimiter,
  generateOtpCode,
  generateToken,
  hashOtpCode,
  hashPassword,
  isValidDomain,
  normalizePaymentId,
  validateSafeExternalUrl,
  verifyHmacWebhookSignature,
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
  StoredGmailEvent,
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
import { extractAmountPkrFromText, extractDigitRunsLast11, extractDigitsLast11 } from './src/lib/paymentHelpers.ts';
import { generateRobotsTxt, generateSitemapXml, HOME_SEO_DESCRIPTION, HOME_SEO_TITLE } from './src/lib/seo.ts';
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
      defaultOgImage: '/assets/aahora-logo.png',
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
    auditLogs: [],
    jobs: [],
    adminClaimedHash: null,
    siteSettings: {
      siteTitle: 'AAHORA',
      tagline: 'One Name. Endless Possibilities.',
      maintenanceMode: false,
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
      privacySummary: 'Most AAHORA tools process files directly inside your browser without uploading data to external servers.',
      termsSummary: 'AAHORA provides web productivity, PDF, and developer tools subject to fair-use limits and security policies.',
      cookiePolicySummary: 'AAHORA stores only minimal local preferences; session tokens remain in memory.',
      accentColor: '#7654F6',
    },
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
    const mergedPaymentSettings = { ...defaults.paymentSettings, ...(parsed.paymentSettings || {}) };
    const mergedSeoSettings = { ...defaults.seoSettings, ...(parsed.seoSettings || {}) };
    return {
      ...defaults,
      ...parsed,
      pendingRegistrations: Array.isArray(parsed.pendingRegistrations) ? parsed.pendingRegistrations : [],
      paymentOrders: Array.isArray(parsed.paymentOrders) ? parsed.paymentOrders : [],
      gmailEvents: Array.isArray(parsed.gmailEvents) ? parsed.gmailEvents : [],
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
      announcements,
      siteSettings: mergedSettings,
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
  const { passwordHash: _omit, ...safe } = u;
  return safe;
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
  const token = extractBearer(req);
  if (token) {
    const sess = store.sessions.find((s) => s.token === token);
    if (sess) {
      const user = store.users.find((u) => u.id === sess.userId);
      if (user && !user.banned) {
        sess.lastSeenAt = new Date().toISOString();
        req.user = user;
        req.sessionToken = token;
        req.isAdminSession = Boolean(sess.isAdminSession);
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
const networkLimiter = createRateLimiter(60_000, 30);

// Per-IP failed admin secret lockout (5 failures -> 30 min lock)
const adminFailMap = new Map<string, { failures: number; lockedUntil: number }>();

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
        'User-Agent': 'AAHORA-Inspector/1.0 (+https://aahora.app)',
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

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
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

function sanitizeEmailHref(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed.replace(/\/+$/, '');
  return 'https://aahora.ahsanali.bond';
}

function buildAahoraEmailLayout(opts: {
  preheader: string;
  eyebrow: string;
  eyebrowColor?: string;
  title: string;
  lead: string;
  bodyHtml: string;
  ctaLabel?: string;
  ctaUrl?: string;
  securityNote?: string;
  appUrl: string;
}): string {
  const baseUrl = sanitizeEmailHref(opts.appUrl);
  const safeBaseUrl = escapeHtml(baseUrl);
  const safePreheader = escapeHtml(opts.preheader);
  const safeEyebrow = escapeHtml(opts.eyebrow);
  const eyebrowColor = opts.eyebrowColor || '#A78BFA';
  const safeTitle = escapeHtml(opts.title);
  const safeLead = escapeHtml(opts.lead);
  const safeCtaUrl = opts.ctaUrl ? escapeHtml(opts.ctaUrl) : safeBaseUrl;
  const year = new Date().getFullYear();

  const ctaBlock = opts.ctaLabel
    ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:26px 0 8px;">
        <tr>
          <td align="center" bgcolor="#7654F6" style="border-radius:10px;background:linear-gradient(135deg,#7654F6 0%,#6344E8 100%);">
            <a href="${safeCtaUrl}" target="_blank" style="display:inline-block;padding:12px 24px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:13px;font-weight:600;color:#FFFFFF;text-decoration:none;letter-spacing:0.01em;border-radius:10px;">${escapeHtml(opts.ctaLabel)} &rarr;</a>
          </td>
        </tr>
      </table>`
    : '';

  const noteBlock = opts.securityNote
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:24px;">
        <tr>
          <td style="padding:12px 14px;background-color:#1A162B;border:1px solid rgba(167,139,250,0.18);border-radius:10px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:12px;line-height:1.55;color:#A7A2B8;">
            ${escapeHtml(opts.securityNote)}
          </td>
        </tr>
      </table>`
    : '';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <meta name="color-scheme" content="dark" />
  <meta name="supported-color-schemes" content="dark" />
  <title>${safeTitle}</title>
</head>
<body style="margin:0;padding:0;background-color:#090811;color:#F8F7FF;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;-webkit-font-smoothing:antialiased;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;mso-hide:all;">${safePreheader}&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#090811" style="background-color:#090811;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:580px;width:100%;">
          <!-- Brand Header -->
          <tr>
            <td style="padding:0 4px 18px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td align="left" valign="middle">
                    <a href="${safeBaseUrl}" target="_blank" style="text-decoration:none;display:inline-block;">
                      <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                        <tr>
                          <td align="center" valign="middle" width="32" height="32" bgcolor="#7654F6" style="width:32px;height:32px;border-radius:9px;background:linear-gradient(135deg,#7654F6 0%,#F09BCB 100%);font-size:13px;font-weight:800;color:#FFFFFF;letter-spacing:-0.04em;">AA</td>
                          <td style="padding-left:10px;vertical-align:middle;">
                            <div style="font-size:15px;font-weight:700;color:#F8F7FF;letter-spacing:0.06em;line-height:1.1;">AAHORA</div>
                            <div style="font-size:10px;color:#A7A2B8;letter-spacing:0.04em;margin-top:2px;">One Platform. Endless Possibilities.</div>
                          </td>
                        </tr>
                      </table>
                    </a>
                  </td>
                  <td align="right" valign="middle" style="font-size:11px;color:#78728E;">
                    <a href="${safeBaseUrl}/#/help" target="_blank" style="color:#A7A2B8;text-decoration:none;">Help Center</a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Main Card -->
          <tr>
            <td bgcolor="#131020" style="background-color:#131020;border:1px solid rgba(255,255,255,0.10);border-radius:16px;overflow:hidden;">
              <!-- Top Gradient Accent -->
              <div style="height:3px;width:100%;background:linear-gradient(90deg,#7654F6 0%,#A78BFA 52%,#F09BCB 100%);font-size:0;line-height:0;">&nbsp;</div>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td style="padding:32px 30px 28px;">
                    <div style="font-size:11px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;color:${eyebrowColor};margin-bottom:10px;">${safeEyebrow}</div>
                    <h1 style="margin:0 0 12px;font-size:24px;line-height:1.25;font-weight:700;color:#F8F7FF;letter-spacing:-0.02em;">${safeTitle}</h1>
                    <p style="margin:0 0 22px;font-size:14px;line-height:1.65;color:#B8B3CA;">${safeLead}</p>
                    ${opts.bodyHtml}
                    ${ctaBlock}
                    ${noteBlock}
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Legal & Support Footer -->
          <tr>
            <td style="padding:22px 8px 0;text-align:center;">
              <div style="height:1px;width:100%;background:linear-gradient(90deg,rgba(118,84,246,0) 0%,rgba(167,139,250,0.28) 50%,rgba(118,84,246,0) 100%);margin-bottom:18px;font-size:0;line-height:0;">&nbsp;</div>
              <p style="margin:0 0 10px;font-size:11px;line-height:1.8;color:#A7A2B8;">
                <a href="${safeBaseUrl}/#/privacy" target="_blank" style="color:#A7A2B8;text-decoration:none;">Privacy Policy</a>
                &nbsp;&middot;&nbsp;
                <a href="${safeBaseUrl}/#/terms" target="_blank" style="color:#A7A2B8;text-decoration:none;">Terms of Service</a>
                &nbsp;&middot;&nbsp;
                <a href="${safeBaseUrl}/#/terms" target="_blank" style="color:#A7A2B8;text-decoration:none;">Acceptable Use</a>
                &nbsp;&middot;&nbsp;
                <a href="${safeBaseUrl}/#/privacy" target="_blank" style="color:#A7A2B8;text-decoration:none;">Cookie Notice</a>
                &nbsp;&middot;&nbsp;
                <a href="${safeBaseUrl}/#/pricing" target="_blank" style="color:#A7A2B8;text-decoration:none;">Billing &amp; Plans</a>
              </p>
              <p style="margin:0 0 12px;font-size:11px;line-height:1.8;color:#78728E;">
                <a href="${safeBaseUrl}/#/help" target="_blank" style="color:#A78BFA;text-decoration:none;">Help Center</a>
                &nbsp;&middot;&nbsp;
                <a href="${safeBaseUrl}/#/contact" target="_blank" style="color:#A78BFA;text-decoration:none;">Contact Support</a>
                &nbsp;&middot;&nbsp;
                <a href="${safeBaseUrl}" target="_blank" style="color:#A78BFA;text-decoration:none;">aahora.ahsanali.bond</a>
              </p>
              <p style="margin:0 0 6px;font-size:11px;line-height:1.6;color:#6E6884;">
                This automated message was sent by <strong style="color:#A7A2B8;font-weight:600;">AAHORA Technologies</strong> from <span style="font-family:'JetBrains Mono',Consolas,monospace;">aahora@ahsanali.bond</span>.
                Please do not reply directly to this notification — reach us anytime through our Contact Support page.
              </p>
              <p style="margin:0;font-size:11px;color:#58526B;">
                &copy; ${year} AAHORA Technologies. All rights reserved.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function buildOtpEmailHtml(name: string, otp: string, appUrl: string): string {
  const safeOtp = escapeHtml(otp);
  const bodyHtml = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:6px 0 4px;">
      <tr>
        <td align="center" bgcolor="#0C0A15" style="background-color:#0C0A15;border:1px solid rgba(118,84,246,0.45);border-radius:12px;padding:24px 16px;">
          <div style="font-size:11px;font-weight:600;letter-spacing:0.12em;text-transform:uppercase;color:#A78BFA;margin-bottom:10px;">One-Time Verification Code</div>
          <div style="font-family:'JetBrains Mono',Consolas,'Courier New',monospace;font-size:36px;font-weight:700;letter-spacing:0.28em;color:#FFFFFF;padding-left:0.28em;">${safeOtp}</div>
          <div style="margin-top:12px;font-size:12px;color:#A7A2B8;">Expires in <strong style="color:#F8F7FF;">10 minutes</strong> &middot; Single use only</div>
        </td>
      </tr>
    </table>`;

  return buildAahoraEmailLayout({
    preheader: `Your AAHORA verification code is ${otp}. Valid for 10 minutes.`,
    eyebrow: 'Email Verification',
    eyebrowColor: '#A78BFA',
    title: 'Verify your email address',
    lead: `Hi ${name}, enter the 6-digit security code below to finish creating your AAHORA workspace. Your account is only activated once this step is complete.`,
    bodyHtml,
    ctaLabel: 'Return to AAHORA',
    ctaUrl: sanitizeEmailHref(appUrl),
    securityNote:
      'Security reminder: Never share this code with anyone. AAHORA staff will never ask for your verification code or password. If you did not request this email, you can safely ignore it.',
    appUrl,
  });
}

function buildPaymentVerifiedEmailHtml(order: StoredPaymentOrder, appUrl: string): string {
  const baseUrl = sanitizeEmailHref(appUrl);
  const safePlan = escapeHtml(order.plan.toUpperCase());
  const safeCycle = escapeHtml(order.billingCycle === 'annual' ? 'Annual' : 'Monthly');
  const safeRef = escapeHtml(order.referenceCode);
  const safeTid = escapeHtml(order.tid || 'Verified');
  const safeDate = escapeHtml(
    new Date(order.verifiedAt || order.updatedAt || Date.now()).toLocaleString('en-US', {
      dateStyle: 'medium',
      timeStyle: 'short',
    })
  );
  const discountRow =
    order.couponCode && order.discountUsd
      ? `<tr>
          <td style="padding:9px 0;border-bottom:1px solid rgba(255,255,255,0.06);color:#A7A2B8;font-size:13px;">Promo Discount (${escapeHtml(order.couponCode)})</td>
          <td align="right" style="padding:9px 0;border-bottom:1px solid rgba(255,255,255,0.06);color:#34D399;font-size:13px;font-family:'JetBrains Mono',Consolas,monospace;">&minus;$${order.discountUsd.toFixed(2)}</td>
        </tr>`
      : '';

  const bodyHtml = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#0C0A15" style="background-color:#0C0A15;border:1px solid rgba(52,211,153,0.28);border-radius:12px;overflow:hidden;">
      <tr>
        <td style="padding:18px 20px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
            <tr>
              <td style="padding:0 0 12px;border-bottom:1px solid rgba(255,255,255,0.08);font-size:11px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#34D399;">Payment Receipt</td>
              <td align="right" style="padding:0 0 12px;border-bottom:1px solid rgba(255,255,255,0.08);font-size:11px;font-weight:600;color:#34D399;">&#10003; Verified &amp; Active</td>
            </tr>
            <tr>
              <td style="padding:10px 0 9px;border-bottom:1px solid rgba(255,255,255,0.06);color:#A7A2B8;font-size:13px;">Subscription Plan</td>
              <td align="right" style="padding:10px 0 9px;border-bottom:1px solid rgba(255,255,255,0.06);color:#F8F7FF;font-size:13px;font-weight:600;">AAHORA ${safePlan} (${safeCycle})</td>
            </tr>
            <tr>
              <td style="padding:9px 0;border-bottom:1px solid rgba(255,255,255,0.06);color:#A7A2B8;font-size:13px;">Reference Code</td>
              <td align="right" style="padding:9px 0;border-bottom:1px solid rgba(255,255,255,0.06);color:#F8F7FF;font-size:12px;font-family:'JetBrains Mono',Consolas,monospace;">${safeRef}</td>
            </tr>
            <tr>
              <td style="padding:9px 0;border-bottom:1px solid rgba(255,255,255,0.06);color:#A7A2B8;font-size:13px;">Transaction ID</td>
              <td align="right" style="padding:9px 0;border-bottom:1px solid rgba(255,255,255,0.06);color:#F8F7FF;font-size:12px;font-family:'JetBrains Mono',Consolas,monospace;word-break:break-all;">${safeTid}</td>
            </tr>
            <tr>
              <td style="padding:9px 0;border-bottom:1px solid rgba(255,255,255,0.06);color:#A7A2B8;font-size:13px;">Verified On</td>
              <td align="right" style="padding:9px 0;border-bottom:1px solid rgba(255,255,255,0.06);color:#F8F7FF;font-size:13px;">${safeDate}</td>
            </tr>
            ${discountRow}
            <tr>
              <td style="padding:12px 0 2px;color:#F8F7FF;font-size:14px;font-weight:600;">Total Paid</td>
              <td align="right" style="padding:12px 0 2px;color:#A78BFA;font-size:16px;font-weight:700;font-family:'JetBrains Mono',Consolas,monospace;">Rs. ${order.amountPkr.toLocaleString()} <span style="font-size:11px;font-weight:500;color:#A7A2B8;">($${order.amountUsd.toFixed(2)})</span></td>
            </tr>
          </table>
        </td>
      </tr>
    </table>`;

  return buildAahoraEmailLayout({
    preheader: `Payment verified! Your AAHORA ${order.plan.toUpperCase()} plan (${order.referenceCode}) is now active.`,
    eyebrow: 'Payment Confirmed',
    eyebrowColor: '#34D399',
    title: `AAHORA ${order.plan.toUpperCase()} Plan Activated`,
    lead: `Hi ${order.userName}, thank you for upgrading! Your payment has been confirmed and all ${order.plan.toUpperCase()} features and higher limits are unlocked immediately on your account.`,
    bodyHtml,
    ctaLabel: 'Open My Dashboard',
    ctaUrl: `${baseUrl}/#/dashboard/billing`,
    securityNote:
      'Keep this receipt for your records. Need billing assistance or have a question about your subscription? Visit our Contact Support page with your reference code.',
    appUrl,
  });
}

function buildSystemTestEmailHtml(name: string, fromEmail: string, appUrl: string): string {
  const baseUrl = sanitizeEmailHref(appUrl);
  const safeFrom = escapeHtml(fromEmail);
  const safeHost = escapeHtml(baseUrl);
  const safeTime = escapeHtml(
    new Date().toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'medium' })
  );

  const bodyHtml = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#0C0A15" style="background-color:#0C0A15;border:1px solid rgba(118,84,246,0.32);border-radius:12px;">
      <tr>
        <td style="padding:18px 20px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
            <tr>
              <td style="padding:0 0 10px;border-bottom:1px solid rgba(255,255,255,0.06);color:#A7A2B8;font-size:12px;">Delivery Status</td>
              <td align="right" style="padding:0 0 10px;border-bottom:1px solid rgba(255,255,255,0.06);color:#34D399;font-size:12px;font-weight:600;">&#10003; Connected &amp; Verified</td>
            </tr>
            <tr>
              <td style="padding:9px 0;border-bottom:1px solid rgba(255,255,255,0.06);color:#A7A2B8;font-size:12px;">Sender Identity</td>
              <td align="right" style="padding:9px 0;border-bottom:1px solid rgba(255,255,255,0.06);color:#F8F7FF;font-size:12px;font-family:'JetBrains Mono',Consolas,monospace;">${safeFrom}</td>
            </tr>
            <tr>
              <td style="padding:9px 0;border-bottom:1px solid rgba(255,255,255,0.06);color:#A7A2B8;font-size:12px;">Application Domain</td>
              <td align="right" style="padding:9px 0;border-bottom:1px solid rgba(255,255,255,0.06);color:#A78BFA;font-size:12px;font-family:'JetBrains Mono',Consolas,monospace;">${safeHost}</td>
            </tr>
            <tr>
              <td style="padding:9px 0 0;color:#A7A2B8;font-size:12px;">Dispatched At</td>
              <td align="right" style="padding:9px 0 0;color:#F8F7FF;font-size:12px;">${safeTime}</td>
            </tr>
          </table>
        </td>
      </tr>
    </table>`;

  return buildAahoraEmailLayout({
    preheader: 'AAHORA transactional email delivery test succeeded.',
    eyebrow: 'Email System Check',
    eyebrowColor: '#F09BCB',
    title: 'Transactional email is live',
    lead: `Hi ${name}, this diagnostic message confirms that your AAHORA email delivery pipeline is properly authenticated and ready to send verification codes and payment receipts.`,
    bodyHtml,
    ctaLabel: 'Open Control Center',
    ctaUrl: `${baseUrl}/#/admin/payments`,
    securityNote:
      'Triggered manually from the AAHORA Control Center. No customer accounts or billing records were modified.',
    appUrl,
  });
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
  verifiedBy: 'gmail_apps_script' | 'admin',
  gmailEventId?: string
): StoredUser | undefined {
  const now = new Date().toISOString();
  order.status = 'verified';
  order.verifiedBy = verifiedBy;
  order.verifiedAt = now;
  order.updatedAt = now;
  if (gmailEventId) order.matchedGmailEventId = gmailEventId;

  const user = store.users.find((u) => u.id === order.userId);
  if (user) {
    user.plan = order.plan;
    user.billingCycle = order.billingCycle;
    const cfg = getResendConfig();
    if (cfg.configured) {
      void sendResendEmail({
        to: user.email,
        subject: `AAHORA ${order.plan.toUpperCase()} Plan Activated (${order.referenceCode})`,
        html: buildPaymentVerifiedEmailHtml(order, cfg.appUrl),
        text: `Hi ${user.name}, your payment (Ref: ${order.referenceCode}, Amount: Rs. ${order.amountPkr}) has been verified. AAHORA ${order.plan.toUpperCase()} (${order.billingCycle}) is now active.`,
      });
    }
  }
  if (order.couponCode) {
    const c = store.coupons.find((cp) => cp.code === order.couponCode);
    if (c) c.usedCount += 1;
  }
  return user;
}

function getReceiverExcludeNumbers(): string[] {
  return [
    store.paymentSettings.accountNumber || '',
    store.paymentSettings.iban || NAYAPAY_BENEFICIARY_IBAN,
    NAYAPAY_BENEFICIARY_IBAN,
  ].filter(Boolean);
}

function getOrderTidLast11(order: StoredPaymentOrder): string {
  return order.tidLast11 || extractDigitsLast11(order.tid || '');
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

function isTidAlreadyClaimed(orderId: string, tid: string, tidLast11: string): boolean {
  const normalizedTid = normalizePaymentId(tid);
  if (normalizedTid.length < 4 && !tidLast11) return false;
  return store.paymentOrders.some((o) => {
    if (o.id === orderId || o.status !== 'verified') return false;
    if (normalizedTid.length >= 4 && normalizePaymentId(o.tid) === normalizedTid) return true;
    const existingLast11 = getOrderTidLast11(o);
    return Boolean(tidLast11 && existingLast11 && existingLast11 === tidLast11);
  });
}

function findMatchingOrderForGmailEvent(evt: {
  extractedTid: string;
  extractedTidLast11?: string;
  extractedReference: string;
  extractedAmountPkr: number | null;
  subject: string;
  snippet: string;
}): StoredPaymentOrder | undefined {
  const now = Date.now();
  const candidates = store.paymentOrders.filter(
    (o) =>
      (o.status === 'submitted' || o.status === 'awaiting_payment') &&
      new Date(o.expiresAt).getTime() > now
  );

  const normEventTid = normalizePaymentId(evt.extractedTid || '');
  const eventLast11 = evt.extractedTidLast11 || extractDigitsLast11(evt.extractedTid || '');
  const combinedHaystack = `${evt.subject}\n${evt.snippet}`.toUpperCase();
  const combinedNormHaystack = normalizePaymentId(combinedHaystack);
  const bodyLast11Runs = new Set(extractDigitRunsLast11(combinedHaystack, getReceiverExcludeNumbers()));
  if (eventLast11) bodyLast11Runs.add(eventLast11);
  const normEventRef = (evt.extractedReference || '').trim().toUpperCase();

  // 1. Primary: exact trailing 11 numeric digits match (prefers submitted orders first)
  const sortedCandidates = [...candidates].sort((a, b) => {
    const aScore = a.status === 'submitted' ? 0 : 1;
    const bScore = b.status === 'submitted' ? 0 : 1;
    return aScore - bScore || b.updatedAt.localeCompare(a.updatedAt);
  });

  if (bodyLast11Runs.size > 0) {
    const last11Match = sortedCandidates.find((o) => {
      const oLast11 = getOrderTidLast11(o);
      if (!oLast11) return false;
      const amountOk = evt.extractedAmountPkr === null || evt.extractedAmountPkr >= o.amountPkr - 5;
      return amountOk && bodyLast11Runs.has(oLast11);
    });
    if (last11Match) return last11Match;
  }

  // 2. Fallback: exact / substring normalized TID match (for alphanumeric or < 11 digit IDs)
  if (normEventTid.length >= 5) {
    const tidMatch = sortedCandidates.find((o) => {
      const orderTid = normalizePaymentId(o.tid || '');
      return orderTid.length >= 5 && (orderTid === normEventTid || normEventTid.includes(orderTid) || orderTid.includes(normEventTid));
    });
    if (tidMatch) {
      if (evt.extractedAmountPkr === null || evt.extractedAmountPkr >= tidMatch.amountPkr - 5) {
        return tidMatch;
      }
    }
  }

  const bodyTidMatch = sortedCandidates.find((o) => {
    const orderTid = normalizePaymentId(o.tid || '');
    if (orderTid.length < 5) return false;
    const hasTid = combinedNormHaystack.includes(orderTid);
    const amountOk = evt.extractedAmountPkr === null || evt.extractedAmountPkr >= o.amountPkr - 5;
    return hasTid && amountOk;
  });
  if (bodyTidMatch) return bodyTidMatch;

  // 3. Exact unique Reference Code (AAH-XXXXXX) match + sufficient PKR amount
  if (normEventRef) {
    const refMatch = sortedCandidates.find((o) => o.referenceCode.toUpperCase() === normEventRef);
    if (refMatch && (evt.extractedAmountPkr === null || evt.extractedAmountPkr >= refMatch.amountPkr - 5)) {
      return refMatch;
    }
  }

  return sortedCandidates.find((o) => {
    const hasRef = combinedHaystack.includes(o.referenceCode.toUpperCase());
    const amountOk = evt.extractedAmountPkr === null || evt.extractedAmountPkr >= o.amountPkr - 5;
    return hasRef && amountOk;
  });
}

function findMatchingGmailEventForOrder(order: StoredPaymentOrder): StoredGmailEvent | undefined {
  const orderTid = normalizePaymentId(order.tid || '');
  const orderLast11 = getOrderTidLast11(order);
  const orderRef = order.referenceCode.toUpperCase();
  const excludedNumbers = getReceiverExcludeNumbers();
  const candidates = store.gmailEvents.filter((g) => g.matchStatus === 'unmatched');

  return candidates.find((g) => {
    const amtOk = g.extractedAmountPkr === null || g.extractedAmountPkr >= order.amountPkr - 5;
    if (!amtOk) return false;

    const fullText = `${g.subject}\n${g.snippet}`;
    if (orderLast11) {
      const gLast11 = g.extractedTidLast11 || extractDigitsLast11(g.extractedTid || '');
      if (gLast11 && gLast11 === orderLast11) return true;
      const runs = extractDigitRunsLast11(fullText, excludedNumbers);
      if (runs.includes(orderLast11)) return true;
    }

    const gTid = normalizePaymentId(g.extractedTid || '');
    const gHaystack = normalizePaymentId(fullText);
    const tidHit =
      orderTid.length >= 5 &&
      ((gTid.length >= 5 && (gTid === orderTid || gTid.includes(orderTid) || orderTid.includes(gTid))) ||
        gHaystack.includes(orderTid));
    const refHit =
      (g.extractedReference && g.extractedReference.toUpperCase() === orderRef) ||
      fullText.toUpperCase().includes(orderRef);
    return tidHit || refHit;
  });
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(
    express.json({
      limit: '4mb',
      verify: (req, _res, buf) => {
        (req as Request & { rawBody?: string }).rawBody = buf.toString('utf8');
      },
    })
  );

  // Security headers & lightweight HTTP telemetry + IP block enforcement
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');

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

    res.json({
      plans: store.plans,
      disabledTools: store.disabledTools,
      toolOverrides: store.toolOverrides,
      announcements: activeAnnouncements,
      siteTitle: store.siteSettings.siteTitle,
      maintenanceMode: store.siteSettings.maintenanceMode,
      siteSettings: {
        siteTitle: store.siteSettings.siteTitle,
        tagline: store.siteSettings.tagline,
        maintenanceMode: store.siteSettings.maintenanceMode,
        maintenanceTitle: store.siteSettings.maintenanceTitle,
        maintenanceMessage: store.siteSettings.maintenanceMessage,
        maintenanceEta: store.siteSettings.maintenanceEta,
        maintenanceImageUrl: store.siteSettings.maintenanceImageUrl,
        maintenanceCtaLabel: store.siteSettings.maintenanceCtaLabel,
        maintenanceCtaUrl: store.siteSettings.maintenanceCtaUrl,
        maintenanceShowCountdown: store.siteSettings.maintenanceShowCountdown ?? true,
        maintenanceAllowAdmins: store.siteSettings.maintenanceAllowAdmins ?? true,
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
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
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
    if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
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
    store.sessions.push({
      id: crypto.randomUUID(),
      token,
      userId: user.id,
      ip,
      userAgent: ua,
      createdAt: nowIso,
      lastSeenAt: nowIso,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
    });
    recordLoginHistory(email, 'user', true, ip);
    saveStore(store);
    res.json({ token, user: sanitizeUser(user) });
  });

  app.post('/api/auth/logout', (req: AuthedRequest, res) => {
    if (req.sessionToken) {
      store.sessions = store.sessions.filter((s) => s.token !== req.sessionToken);
      saveStore(store);
    }
    res.json({ ok: true });
  });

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
        currentPassword: z.string().min(1),
        newPassword: z.string().min(8).max(128),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'New password must be at least 8 characters.' });
      return;
    }
    if (!verifyPassword(parsed.data.currentPassword, req.user!.passwordHash)) {
      res.status(400).json({ error: 'Current password is incorrect.' });
      return;
    }
    req.user!.passwordHash = hashPassword(parsed.data.newPassword);
    // Revoke other sessions
    store.sessions = store.sessions.filter(
      (s) => s.userId !== req.user!.id || s.token === req.sessionToken
    );
    addAudit(req.user!.email, 'user.password_change', req.user!.id);
    saveStore(store);
    res.json({ ok: true });
  });

  // Hardened secret-only admin access (fail-closed if ADMIN_PASSCODE env secret is unset; no open first-run claim!)
  app.get('/api/admin/status', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      available: Boolean(getEnvAdminPasscode() && getEnvAdminPasscode().length >= 8),
    });
  });

  app.post('/api/admin/claim', limitMiddleware(adminLimiter), (req: AuthedRequest, res) => {
    res.setHeader('Cache-Control', 'no-store');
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
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid email and secret key are required.' });
      return;
    }

    const envAdminEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
    const submittedEmail = parsed.data.email.toLowerCase();
    const secretOk = safeSecretEqual(parsed.data.passcode, envPasscode);
    const emailOk = !envAdminEmail || safeSecretEqual(submittedEmail, envAdminEmail);

    if (!secretOk || !emailOk) {
      const prevFailures = failRecord && failRecord.lockedUntil <= Date.now() ? failRecord.failures : 0;
      const failures = prevFailures + 1;
      const lockedUntil = failures >= 5 ? Date.now() + 30 * 60_000 : 0;
      adminFailMap.set(ip, { failures, lockedUntil });
      addAudit(submittedEmail, lockedUntil ? 'admin.lockout' : 'admin.auth_failed', ip, 'error');
      recordLoginHistory(submittedEmail, 'admin', false, ip, lockedUntil ? 'Lockout triggered' : 'Invalid secret/email');
      if (lockedUntil) {
        addNotification('security', 'Admin Lockout Triggered', `IP ${ip} locked for 30m after 5 failed admin sign-in attempts.`, 'security');
      }
      saveStore(store);
      res.status(401).json({ error: 'Invalid credentials.' });
      return;
    }

    // Clear failure tracker on success
    adminFailMap.delete(ip);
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

    // Issue dedicated short-lived (4-hour) admin session token
    const token = generateToken();
    store.sessions.push({
      id: crypto.randomUUID(),
      token,
      userId: adminUser.id,
      ip: ip.replace(/^::ffff:/, ''),
      userAgent: ua,
      createdAt: nowIso,
      lastSeenAt: nowIso,
      expiresAt: new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString(),
      isAdminSession: true,
    });
    recordLoginHistory(adminUser.email, 'admin', true, ip);
    addAudit(adminUser.email, 'admin.session_opened', ip);
    saveStore(store);
    res.json({ token, user: sanitizeUser(adminUser) });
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

  // Create a server-priced payment order for NayaPay / Raast QR checkout (with optional promotional coupon)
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
    const rawCoupon = (parsed.data.couponCode || '').trim().toUpperCase();
    if (rawCoupon) {
      const coupon = store.coupons.find((c) => c.code === rawCoupon);
      if (!coupon || !coupon.active) {
        res.status(400).json({ error: 'Coupon code is invalid or inactive.' });
        return;
      }
      if (coupon.expiresAt && new Date(coupon.expiresAt).getTime() <= Date.now()) {
        res.status(400).json({ error: 'This coupon code has expired.' });
        return;
      }
      if (coupon.usedCount >= coupon.maxUses) {
        res.status(400).json({ error: 'This coupon has reached its redemption limit.' });
        return;
      }
      if (coupon.planRestriction !== 'all' && coupon.planRestriction !== parsed.data.plan) {
        res.status(400).json({ error: `Coupon ${coupon.code} is only valid for ${coupon.planRestriction.toUpperCase()} plans.` });
        return;
      }
      const userRedemptions = store.paymentOrders.filter(
        (o) => o.userId === req.user!.id && o.status === 'verified' && o.couponCode === coupon.code
      ).length;
      if (userRedemptions >= coupon.perUserLimit) {
        res.status(400).json({ error: 'You have already used this coupon code.' });
        return;
      }
      discountUsd =
        coupon.type === 'percentage'
          ? Number(((baseUsd * coupon.value) / 100).toFixed(2))
          : Number(coupon.value.toFixed(2));
      discountUsd = Math.min(discountUsd, Math.max(0, baseUsd - 0.5));
      appliedCouponCode = coupon.code;
    }

    const amountUsd = Number(Math.max(0.5, baseUsd - discountUsd).toFixed(2));
    const amountPkr = Math.max(1, Math.round(amountUsd * store.paymentSettings.pkrPerUsd));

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
    const duplicateVerified = store.paymentOrders.some((o) => {
      if (o.id === order.id || o.status !== 'verified') return false;
      if (normalizePaymentId(o.tid) === normalizedTid) return true;
      const existingLast11 = getOrderTidLast11(o);
      return Boolean(tidLast11 && existingLast11 && existingLast11 === tidLast11);
    });
    if (duplicateVerified) {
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
    const matchedEvt = findMatchingGmailEventForOrder(order);
    let autoVerified = false;
    if (matchedEvt) {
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
      const matchedEvt = findMatchingGmailEventForOrder(order);
      if (
        matchedEvt &&
        !isTidAlreadyClaimed(order.id, order.tid, getOrderTidLast11(order))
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

  // HMAC-authenticated Google Apps Script Gmail Payment Gateway Webhook
  app.post('/api/payments/apps-script-webhook', limitMiddleware(networkLimiter), (req: Request & { rawBody?: string }, res) => {
    const webhookSecret = (process.env.PAYMENT_WEBHOOK_SECRET || '').trim();
    if (!webhookSecret || webhookSecret.length < 12) {
      res.status(503).json({ error: 'Payment webhook gateway secret is not configured on the server.' });
      return;
    }

    const sigHeader = String(req.headers['x-aahora-signature'] || '');
    const tsHeader = String(req.headers['x-aahora-timestamp'] || '');
    const directSecretHeader = String(req.headers['x-webhook-secret'] || '');
    const rawBody = req.rawBody ?? JSON.stringify(req.body || {});

    const hmacValid =
      Boolean(sigHeader && tsHeader) &&
      verifyHmacWebhookSignature(tsHeader, rawBody, sigHeader, webhookSecret, 600);
    const directValid =
      Boolean(directSecretHeader) && safeSecretEqual(directSecretHeader, webhookSecret);

    if (!hmacValid && !directValid) {
      addAudit('apps-script-webhook', 'payment.webhook_unauthorized', req.ip || 'unknown');
      saveStore(store);
      res.status(401).json({ error: 'Unauthorized webhook signature.' });
      return;
    }

    const parsed = z
      .object({
        event: z.enum(['ping', 'gmail_payment']).default('gmail_payment'),
        gmailMessageId: z.string().trim().max(180).optional(),
        from: z.string().trim().max(240).optional(),
        subject: z.string().trim().max(300).optional(),
        receivedAt: z.string().trim().max(80).optional(),
        extractedAmountPkr: z.number().nonnegative().nullable().optional(),
        extractedTid: z.string().trim().max(80).optional(),
        extractedTidLast11: z.string().trim().max(20).optional(),
        extractedReference: z.string().trim().max(40).optional(),
        extractedSender: z.string().trim().max(160).optional(),
        snippet: z.string().trim().max(2500).optional(),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid webhook payload.' });
      return;
    }

    const nowIso = new Date().toISOString();
    store.paymentSettings.lastWebhookPingAt = nowIso;

    if (parsed.data.event === 'ping') {
      store.paymentSettings.lastWebhookStatus = 'Connected via Google Apps Script';
      store.gmailEvents.unshift({
        id: crypto.randomUUID(),
        gmailMessageId: `ping-${Date.now()}`,
        from: 'Google Apps Script',
        subject: 'Gateway Connection Check',
        receivedAt: nowIso,
        extractedAmountPkr: null,
        extractedTid: '',
        extractedTidLast11: '',
        extractedReference: '',
        extractedSender: 'System',
        snippet: 'Handshake verified with HMAC-SHA256 signature.',
        matchStatus: 'ping',
        createdAt: nowIso,
      });
      if (store.gmailEvents.length > 200) store.gmailEvents.length = 200;
      addAudit('apps-script', 'payment.webhook_ping', 'connected');
      saveStore(store);
      res.json({ ok: true, status: 'connected', message: 'Connected to AAHORA Payment Verification Gateway!' });
      return;
    }

    const msgId = parsed.data.gmailMessageId || `gmail-${crypto.randomUUID()}`;
    const existingEvt = store.gmailEvents.find((g) => g.gmailMessageId === msgId);
    if (existingEvt) {
      res.json({
        ok: true,
        status: 'duplicate',
        matchStatus: existingEvt.matchStatus,
        matchedOrderId: existingEvt.matchedOrderId || null,
      });
      return;
    }

    const cleanExtractedTid = (parsed.data.extractedTid || '').trim().toUpperCase();
    const derivedLast11 =
      extractDigitsLast11(parsed.data.extractedTidLast11 || '') ||
      extractDigitsLast11(cleanExtractedTid) ||
      extractDigitRunsLast11(
        `${parsed.data.subject || ''}\n${parsed.data.snippet || ''}`,
        getReceiverExcludeNumbers()
      )[0] ||
      '';

    const combinedText = `${parsed.data.subject || ''}\n${parsed.data.snippet || ''}`;
    const derivedAmountPkr =
      typeof parsed.data.extractedAmountPkr === 'number' && parsed.data.extractedAmountPkr > 0
        ? parsed.data.extractedAmountPkr
        : extractAmountPkrFromText(combinedText);

    const evtData = {
      extractedTid: cleanExtractedTid,
      extractedTidLast11: derivedLast11,
      extractedReference: (parsed.data.extractedReference || '').trim().toUpperCase(),
      extractedAmountPkr: derivedAmountPkr,
      subject: parsed.data.subject || '',
      snippet: parsed.data.snippet || '',
    };

    const matchedOrder = findMatchingOrderForGmailEvent(evtData);
    const gmailEvt: StoredGmailEvent = {
      id: crypto.randomUUID(),
      gmailMessageId: msgId,
      from: parsed.data.from || 'Unknown Sender',
      subject: evtData.subject || 'Payment Notification',
      receivedAt: parsed.data.receivedAt || nowIso,
      extractedAmountPkr: evtData.extractedAmountPkr,
      extractedTid: evtData.extractedTid,
      extractedTidLast11: evtData.extractedTidLast11 || undefined,
      extractedReference: evtData.extractedReference,
      extractedSender: parsed.data.extractedSender || '',
      snippet: evtData.snippet,
      matchStatus: matchedOrder ? 'matched' : 'unmatched',
      matchedOrderId: matchedOrder?.id,
      matchedUserEmail: matchedOrder?.userEmail,
      createdAt: nowIso,
    };

    if (matchedOrder) {
      if (!matchedOrder.tid && evtData.extractedTid) {
        matchedOrder.tid = evtData.extractedTid;
      }
      activatePaidOrder(matchedOrder, 'gmail_apps_script', gmailEvt.id);
      store.paymentSettings.lastWebhookStatus = `Auto-verified ${matchedOrder.referenceCode}`;
      addAudit('apps-script', 'payment.verified_gmail', `${matchedOrder.referenceCode}:${matchedOrder.userEmail}`);
      addNotification('payment', 'Payment Verified via Gmail', `${matchedOrder.referenceCode} verified automatically for ${matchedOrder.userEmail}`, 'payments');
      void dispatchOutboundWebhooks('payment.verified', {
        orderId: matchedOrder.id,
        referenceCode: matchedOrder.referenceCode,
        userEmail: matchedOrder.userEmail,
        plan: matchedOrder.plan,
        amountPkr: matchedOrder.amountPkr,
        via: 'gmail_apps_script',
      });
    } else {
      store.paymentSettings.lastWebhookStatus = 'Received notification (awaiting manual/TID match)';
      addAudit('apps-script', 'payment.gmail_unmatched', evtData.extractedTid || gmailEvt.subject.slice(0, 40));
      addNotification('payment', 'Unmatched Gmail Payment Alert', `${gmailEvt.subject.slice(0, 80)}`, 'payments');
    }

    store.gmailEvents.unshift(gmailEvt);
    if (store.gmailEvents.length > 200) store.gmailEvents.length = 200;
    saveStore(store);

    res.json({
      ok: true,
      matchStatus: gmailEvt.matchStatus,
      matchedOrderId: matchedOrder?.id || null,
      referenceCode: matchedOrder?.referenceCode || null,
    });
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
    saveStore(store);
    res.json({
      ok: true,
      service: 'AAHORA Public API v1',
      maintenanceMode: store.siteSettings.maintenanceMode,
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

  // Real DNS Lookup endpoint (safe domain validation)
  app.post('/api/network/dns', limitMiddleware(networkLimiter), async (req, res) => {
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

  // SSRF-protected Website / HTTP / SEO Inspector
  app.post('/api/network/http-inspect', limitMiddleware(networkLimiter), async (req, res) => {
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

  // SSRF-protected API Request Builder Proxy
  app.post('/api/network/api-proxy', limitMiddleware(networkLimiter), async (req, res) => {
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

  // Bounded job queue tracking
  app.post('/api/jobs/submit', limitMiddleware(networkLimiter), (req: AuthedRequest, res) => {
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

  // Server-enforced SEO redirects
  app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api')) {
      next();
      return;
    }
    const rule = store.seoSettings.redirects.find((r) => r.enabled && r.fromPath === req.path);
    if (rule) {
      res.redirect(rule.statusCode, rule.toPath);
      return;
    }
    next();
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
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AAHORA server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
