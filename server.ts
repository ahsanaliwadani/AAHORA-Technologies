import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import { z } from 'zod';
import {
  createRateLimiter,
  generateToken,
  hashPassword,
  isValidDomain,
  validateSafeExternalUrl,
  verifyPassword,
} from './server/security.ts';
import { generateRobotsTxt, generateSitemapXml } from './src/lib/seo.ts';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = path.resolve(process.cwd(), process.env.DATA_DIR || './data');
const STORE_PATH = path.resolve(DATA_DIR, 'toolnova-store.json');
const MAX_CONCURRENT_JOBS = Math.max(1, Number(process.env.MAX_CONCURRENT_JOBS || 2));

interface StoredUser {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
  role: 'user' | 'admin';
  plan: 'free' | 'pro' | 'business';
  billingCycle: 'monthly' | 'annual';
  createdAt: string;
  favorites: string[];
  storageUsedBytes: number;
}

interface StoredSession {
  token: string;
  userId: string;
  createdAt: string;
  expiresAt: string;
  isAdminSession?: boolean;
}

interface StoredPlan {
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

interface StoredProject {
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

interface StoredUsage {
  id: string;
  userId: string | null;
  toolId: string;
  toolName: string;
  processing: 'browser' | 'server' | 'hybrid';
  durationMs: number;
  status: 'ok' | 'error';
  createdAt: string;
}

interface StoredAnnouncement {
  id: string;
  title: string;
  body: string;
  severity: 'info' | 'update' | 'maintenance';
  createdAt: string;
}

interface StoredTicket {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  status: 'open' | 'in_progress' | 'resolved';
  createdAt: string;
}

interface StoredAudit {
  id: string;
  actor: string;
  action: string;
  target: string;
  createdAt: string;
}

interface StoredJob {
  id: string;
  userId: string | null;
  toolId: string;
  status: 'queued' | 'running' | 'completed' | 'failed';
  progress: number;
  summary: string;
  createdAt: string;
  completedAt?: string;
}

interface DataStore {
  users: StoredUser[];
  sessions: StoredSession[];
  plans: StoredPlan[];
  disabledTools: string[];
  projects: StoredProject[];
  usage: StoredUsage[];
  announcements: StoredAnnouncement[];
  tickets: StoredTicket[];
  auditLogs: StoredAudit[];
  jobs: StoredJob[];
  adminClaimedHash: string | null;
  siteSettings: {
    siteTitle: string;
    maintenanceMode: boolean;
  };
}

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
    plans: DEFAULT_PLANS,
    disabledTools: [],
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
      maintenanceMode: false,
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
    return {
      ...defaults,
      ...parsed,
      plans,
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

function addAudit(actor: string, action: string, target: string) {
  store.auditLogs.unshift({
    id: crypto.randomUUID(),
    actor,
    action,
    target,
    createdAt: new Date().toISOString(),
  });
  if (store.auditLogs.length > 200) store.auditLogs.length = 200;
}

function sanitizeUser(u: StoredUser) {
  const { passwordHash: _omit, ...safe } = u;
  return safe;
}

// Bounded concurrency queue for server background jobs
let activeJobCount = 0;
const jobWaitQueue: Array<() => Promise<void>> = [];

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

// Auth types
interface AuthedRequest extends Request {
  user?: StoredUser;
  sessionToken?: string;
  isAdminSession?: boolean;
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
      if (user) {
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

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  res.setHeader('Cache-Control', 'no-store');
  if (!req.user || req.user.role !== 'admin' || !req.isAdminSession) {
    res.status(403).json({ error: 'Forbidden.' });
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

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '4mb' }));

  // Basic security headers (no X-Frame-Options to preserve iframe preview compatibility)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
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

  // Public config (plans, disabled tools, announcements, optional env-configured analytics IDs)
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
    res.json({
      plans: store.plans,
      disabledTools: store.disabledTools,
      announcements: store.announcements.slice(0, 5),
      siteTitle: store.siteSettings.siteTitle,
      maintenanceMode: store.siteSettings.maintenanceMode,
      ...(analytics ? { analytics } : {}),
    });
  });

  // Auth routes
  const registerSchema = z.object({
    name: z.string().trim().min(2).max(80),
    email: z.string().trim().email().max(180),
    password: z.string().min(8).max(128),
  });

  app.post('/api/auth/register', limitMiddleware(authLimiter), (req, res) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration details.' });
      return;
    }
    const email = parsed.data.email.toLowerCase();
    if (store.users.some((u) => u.email === email)) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }
    const user: StoredUser = {
      id: crypto.randomUUID(),
      email,
      name: parsed.data.name,
      passwordHash: hashPassword(parsed.data.password),
      role: 'user',
      plan: 'free',
      billingCycle: 'monthly',
      createdAt: new Date().toISOString(),
      favorites: [],
      storageUsedBytes: 0,
    };
    const token = generateToken();
    store.users.push(user);
    store.sessions.push({
      token,
      userId: user.id,
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
    });
    addAudit(email, 'user.register', user.id);
    saveStore(store);
    res.status(201).json({ token, user: sanitizeUser(user) });
  });

  const loginSchema = z.object({
    email: z.string().trim().email(),
    password: z.string().min(1),
  });

  app.post('/api/auth/login', limitMiddleware(authLimiter), (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please enter a valid email and password.' });
      return;
    }
    const email = parsed.data.email.toLowerCase();
    const user = store.users.find((u) => u.email === email);
    if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    const token = generateToken();
    store.sessions.push({
      token,
      userId: user.id,
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
    });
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
      addAudit(submittedEmail, lockedUntil ? 'admin.lockout' : 'admin.auth_failed', ip);
      saveStore(store);
      res.status(401).json({ error: 'Invalid credentials.' });
      return;
    }

    // Clear failure tracker on success
    adminFailMap.delete(ip);

    // Find or provision dedicated admin account matching submitted email
    let adminUser = store.users.find((u) => u.email === submittedEmail);
    if (!adminUser) {
      adminUser = {
        id: crypto.randomUUID(),
        email: submittedEmail,
        name: 'Platform Owner',
        passwordHash: hashPassword(crypto.randomBytes(32).toString('hex')),
        role: 'admin',
        plan: 'business',
        billingCycle: 'annual',
        createdAt: new Date().toISOString(),
        favorites: [],
        storageUsedBytes: 0,
      };
      store.users.push(adminUser);
    } else if (adminUser.role !== 'admin') {
      adminUser.role = 'admin';
    }

    // Issue dedicated short-lived (4-hour) admin session token
    const token = generateToken();
    store.sessions.push({
      token,
      userId: adminUser.id,
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString(),
      isAdminSession: true,
    });
    addAudit(adminUser.email, 'admin.session_opened', ip);
    saveStore(store);
    res.json({ token, user: sanitizeUser(adminUser) });
  });

  // Admin management routes
  app.get('/api/admin/overview', requireAdmin, (_req, res) => {
    const toolUsageMap: Record<string, number> = {};
    for (const u of store.usage) {
      toolUsageMap[u.toolId] = (toolUsageMap[u.toolId] || 0) + 1;
    }
    const topTools = Object.entries(toolUsageMap)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([toolId, count]) => ({ toolId, count }));

    res.json({
      stats: {
        totalUsers: store.users.length,
        proUsers: store.users.filter((u) => u.plan === 'pro').length,
        businessUsers: store.users.filter((u) => u.plan === 'business').length,
        totalProjects: store.projects.length,
        totalOperations: store.usage.length,
        openTickets: store.tickets.filter((t) => t.status !== 'resolved').length,
        disabledToolsCount: store.disabledTools.length,
        activeJobs: activeJobCount,
      },
      topTools,
      users: store.users.map(sanitizeUser),
      plans: store.plans,
      disabledTools: store.disabledTools,
      announcements: store.announcements,
      tickets: store.tickets,
      auditLogs: store.auditLogs.slice(0, 50),
      jobs: store.jobs.slice(0, 30),
      siteSettings: store.siteSettings,
      system: {
        arch: process.arch,
        platform: process.platform,
        nodeVersion: process.version,
        uptimeSec: Math.round(process.uptime()),
        memoryRssMb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
        maxConcurrentJobs: MAX_CONCURRENT_JOBS,
      },
    });
  });

  app.patch('/api/admin/tools/:toolId', requireAdmin, (req: AuthedRequest, res) => {
    const toolId = String(req.params.toolId);
    const parsed = z.object({ enabled: z.boolean() }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid toggle payload.' });
      return;
    }
    const set = new Set(store.disabledTools);
    if (parsed.data.enabled) set.delete(toolId);
    else set.add(toolId);
    store.disabledTools = Array.from(set);
    addAudit(req.user!.email, parsed.data.enabled ? 'tool.enable' : 'tool.disable', toolId);
    saveStore(store);
    res.json({ disabledTools: store.disabledTools });
  });

  app.patch('/api/admin/plans/:planId', requireAdmin, (req: AuthedRequest, res) => {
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
        storageMb: z.number().int().min(10).max(1000000).optional(),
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

  app.post('/api/admin/announcements', requireAdmin, (req: AuthedRequest, res) => {
    const parsed = z
      .object({
        title: z.string().trim().min(3).max(120),
        body: z.string().trim().min(5).max(500),
        severity: z.enum(['info', 'update', 'maintenance']),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please complete title and message.' });
      return;
    }
    const item: StoredAnnouncement = {
      id: crypto.randomUUID(),
      ...parsed.data,
      createdAt: new Date().toISOString(),
    };
    store.announcements.unshift(item);
    addAudit(req.user!.email, 'announcement.create', item.title);
    saveStore(store);
    res.status(201).json({ announcement: item });
  });

  app.delete('/api/admin/announcements/:id', requireAdmin, (req: AuthedRequest, res) => {
    const id = String(req.params.id);
    store.announcements = store.announcements.filter((a) => a.id !== id);
    addAudit(req.user!.email, 'announcement.delete', id);
    saveStore(store);
    res.json({ ok: true });
  });

  app.patch('/api/admin/tickets/:id', requireAdmin, (req: AuthedRequest, res) => {
    const id = String(req.params.id);
    const ticket = store.tickets.find((t) => t.id === id);
    if (!ticket) {
      res.status(404).json({ error: 'Ticket not found.' });
      return;
    }
    const parsed = z.object({ status: z.enum(['open', 'in_progress', 'resolved']) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid ticket status.' });
      return;
    }
    ticket.status = parsed.data.status;
    addAudit(req.user!.email, 'ticket.status', `${id}:${ticket.status}`);
    saveStore(store);
    res.json({ ticket });
  });

  app.patch('/api/admin/settings', requireAdmin, (req: AuthedRequest, res) => {
    const parsed = z
      .object({
        siteTitle: z.string().trim().min(2).max(40).optional(),
        maintenanceMode: z.boolean().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid settings.' });
      return;
    }
    Object.assign(store.siteSettings, parsed.data);
    addAudit(req.user!.email, 'settings.update', 'siteSettings');
    saveStore(store);
    res.json({ siteSettings: store.siteSettings });
  });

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

  // Subscription plan change (modular provider adapter placeholder for live payment webhooks)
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
    req.user!.plan = parsed.data.plan;
    req.user!.billingCycle = parsed.data.billingCycle;
    addAudit(req.user!.email, 'subscription.change', `${parsed.data.plan}:${parsed.data.billingCycle}`);
    saveStore(store);
    res.json({
      user: sanitizeUser(req.user!),
      note:
        parsed.data.plan === 'free'
          ? 'Switched to Free plan.'
          : 'Plan updated in evaluation mode. Connect a live payment provider webhook in production to enforce billing verification.',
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
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Please complete all fields.' });
      return;
    }
    const ticket: StoredTicket = {
      id: crypto.randomUUID(),
      ...parsed.data,
      status: 'open',
      createdAt: new Date().toISOString(),
    };
    store.tickets.unshift(ticket);
    saveStore(store);
    res.status(201).json({ ticketId: ticket.id, status: ticket.status });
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
    res.send(generateRobotsTxt(resolveSiteBase(req)));
  });

  app.get('/sitemap.xml', (req, res) => {
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(generateSitemapXml(resolveSiteBase(req)));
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
