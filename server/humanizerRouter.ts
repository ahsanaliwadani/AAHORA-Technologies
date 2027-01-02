import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { Router, type Response } from 'express';
import { PDFDocument } from 'pdf-lib';
import { z } from 'zod';
import {
  DEFAULT_HUMANIZER_CONTROLS,
  type HumanizerAdminSettings,
  type HumanizerControls,
  type HumanizerJobSummary,
  type HumanizerPdfValidationReport,
  type HumanizerProviderStatus,
  type HumanizerUsageStats,
} from '../src/types/humanizer.ts';
import {
  HumanizerError,
  getHumanizerProviderInfo,
  normalizeControls,
  rewriteDocumentText,
  rewritePdfBlocksBatch,
} from './humanizerEngine.ts';
import type { AuthedRequest, DataStore } from './storeTypes.ts';

export const DEFAULT_HUMANIZER_ADMIN_SETTINGS: HumanizerAdminSettings = {
  enabled: true,
  maxPages: 25,
  maxFileMb: 20,
  maxTextChars: 30_000,
  rateLimitPerMin: 12,
  retentionMinutes: 60,
  requireAuth: false,
};

export const DEFAULT_HUMANIZER_USAGE_STATS: HumanizerUsageStats = {
  totalJobs: 0,
  textTransformations: 0,
  pdfJobs: 0,
  pdfPagesProcessed: 0,
  failedJobs: 0,
  totalDurationMs: 0,
  avgDurationMs: 0,
  lastJobAt: null,
};

export interface HumanizerRouterContext {
  store: DataStore;
  saveStore: (data: DataStore) => void;
  addAudit: (actor: string, action: string, target: string, result?: 'ok' | 'error') => void;
  dataDir: string;
  safeSecretEqual: (input: string, expected: string) => boolean;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const controlsSchema = z
  .object({
    mode: z
      .enum([
        'natural_fluent',
        'professional',
        'academic_clarity',
        'conversational',
        'formal',
        'simple_english',
        'business_communication',
        'technical_writing',
        'creative_writing',
        'concise_writing',
        'detailed_writing',
        'friendly_approachable',
      ])
      .optional(),
    targetTone: z.enum(['neutral', 'warm', 'confident', 'objective', 'authoritative', 'expressive']).optional(),
    formality: z.enum(['casual', 'balanced', 'formal', 'very_formal']).optional(),
    readability: z.enum(['simple', 'standard', 'advanced']).optional(),
    sentenceComplexity: z.enum(['short', 'varied', 'complex']).optional(),
    paragraphStructure: z.enum(['preserve', 'tighten', 'smooth_flow']).optional(),
    vocabularyLevel: z.enum(['everyday', 'standard', 'elevated']).optional(),
    outputLength: z.enum(['shorter', 'similar', 'longer']).optional(),
    preserveMeaning: z.boolean().optional(),
    preserveCitations: z.boolean().optional(),
    preserveHeadings: z.boolean().optional(),
    preserveBullets: z.boolean().optional(),
    preserveNumberedLists: z.boolean().optional(),
    customInstruction: z.string().max(600).optional(),
  })
  .optional();

export function getHumanizerTmpDir(dataDir: string): string {
  const base = path.resolve(dataDir, 'humanizer-tmp');
  if (!fs.existsSync(base)) {
    fs.mkdirSync(base, { recursive: true });
  }
  return base;
}

function safeTempPath(tmpDir: string, fileName: string): string {
  const baseName = path.basename(fileName);
  const resolved = path.resolve(tmpDir, baseName);
  if (!resolved.startsWith(tmpDir + path.sep)) {
    throw new HumanizerError('INVALID_PATH', 400, 'Invalid file path.');
  }
  return resolved;
}

function removeJobTempFiles(tmpDir: string, jobId: string): void {
  if (!UUID_RE.test(jobId)) return;
  for (const suffix of ['.orig.pdf', '.out.pdf', '.report.json']) {
    try {
      const target = safeTempPath(tmpDir, `${jobId}${suffix}`);
      if (fs.existsSync(target)) {
        fs.unlinkSync(target);
      }
    } catch {
      // Ignore individual unlink failures during cleanup
    }
  }
}

export function ensureHumanizerStoreDefaults(store: DataStore): {
  settings: HumanizerAdminSettings;
  stats: HumanizerUsageStats;
  jobs: HumanizerJobSummary[];
} {
  if (!store.humanizerSettings || typeof store.humanizerSettings !== 'object') {
    store.humanizerSettings = { ...DEFAULT_HUMANIZER_ADMIN_SETTINGS };
  } else {
    store.humanizerSettings = {
      ...DEFAULT_HUMANIZER_ADMIN_SETTINGS,
      ...store.humanizerSettings,
    };
  }
  if (!store.humanizerStats || typeof store.humanizerStats !== 'object') {
    store.humanizerStats = { ...DEFAULT_HUMANIZER_USAGE_STATS };
  } else {
    store.humanizerStats = {
      ...DEFAULT_HUMANIZER_USAGE_STATS,
      ...store.humanizerStats,
    };
  }
  if (!Array.isArray(store.humanizerJobs)) {
    store.humanizerJobs = [];
  }
  return {
    settings: store.humanizerSettings,
    stats: store.humanizerStats,
    jobs: store.humanizerJobs,
  };
}

export function cleanupExpiredHumanizerFiles(
  store: DataStore,
  saveStore: (data: DataStore) => void,
  dataDir: string,
  forceAll = false
): { removedJobs: number; removedFiles: number } {
  const tmpDir = getHumanizerTmpDir(dataDir);
  const { jobs } = ensureHumanizerStoreDefaults(store);
  const now = Date.now();
  let removedJobs = 0;
  let removedFiles = 0;

  const kept: HumanizerJobSummary[] = [];
  const activeIds = new Set<string>();

  for (const job of jobs) {
    const exp = Date.parse(job.expiresAt || '');
    const isExpired = forceAll || !Number.isFinite(exp) || exp <= now;
    if (isExpired) {
      for (const suffix of ['.orig.pdf', '.out.pdf', '.report.json']) {
        try {
          const p = safeTempPath(tmpDir, `${job.id}${suffix}`);
          if (fs.existsSync(p)) {
            fs.unlinkSync(p);
            removedFiles += 1;
          }
        } catch {
          // ignore
        }
      }
      removedJobs += 1;
    } else {
      kept.push(job);
      activeIds.add(job.id);
    }
  }

  // Sweep orphaned temp files that have no active job record
  try {
    const entries = fs.readdirSync(tmpDir);
    for (const entry of entries) {
      const m = entry.match(/^([0-9a-f-]{36})\.(orig\.pdf|out\.pdf|report\.json)$/i);
      if (!m) continue;
      if (forceAll || !activeIds.has(m[1])) {
        const p = safeTempPath(tmpDir, entry);
        fs.unlinkSync(p);
        removedFiles += 1;
      }
    }
  } catch {
    // ignore sweep errors
  }

  if (removedJobs > 0 || forceAll) {
    store.humanizerJobs = kept;
    saveStore(store);
  }
  return { removedJobs, removedFiles };
}

function recordUsageStat(
  store: DataStore,
  opts: {
    type: 'text' | 'pdf';
    pages?: number;
    failed?: boolean;
    durationMs: number;
  }
): void {
  const { stats } = ensureHumanizerStoreDefaults(store);
  stats.totalJobs += 1;
  if (opts.failed) {
    stats.failedJobs += 1;
  } else if (opts.type === 'text') {
    stats.textTransformations += 1;
  } else {
    stats.pdfJobs += 1;
    stats.pdfPagesProcessed += Math.max(0, opts.pages || 0);
  }
  stats.totalDurationMs += Math.max(0, Math.round(opts.durationMs));
  stats.avgDurationMs = stats.totalJobs > 0 ? Math.round(stats.totalDurationMs / stats.totalJobs) : 0;
  stats.lastJobAt = new Date().toISOString();
}

function sanitizePublicJob(job: HumanizerJobSummary): HumanizerJobSummary {
  const { accessToken: _secret, ...rest } = job;
  return rest;
}

function sanitizeDownloadFilename(name: string, suffix: string): string {
  const base = path.basename(name || 'document.pdf', path.extname(name || 'document.pdf'));
  const clean = base.replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64) || 'document';
  return `${clean}${suffix}`;
}

function hasPdfMagicBytes(buf: Buffer): boolean {
  if (buf.length < 5) return false;
  return buf.subarray(0, 5).toString('latin1') === '%PDF-';
}

function writeSse(res: Response, event: string, data: Record<string, unknown>): void {
  if (res.writableEnded || res.destroyed) return;
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

function isEncryptedPdfError(err: unknown): boolean {
  const msg = String((err as Error)?.message || '');
  return /encrypt|password/i.test(msg);
}

export function createHumanizerRouter(ctx: HumanizerRouterContext): Router {
  const router = Router();
  const tmpDir = getHumanizerTmpDir(ctx.dataDir);

  // Route-scoped parsers for large PDF upload/save endpoints
  const largeJsonParser = express.json({ limit: '40mb' });
  const rawPdfParser = express.raw({ type: 'application/pdf', limit: '30mb' });
  const pdfUploadParser = (req: AuthedRequest, res: Response, next: express.NextFunction) => {
    if (req.is('application/pdf')) {
      rawPdfParser(req, res, next);
      return;
    }
    largeJsonParser(req, res, next);
  };

  // Per-caller sliding window rate limit map
  const rateBuckets = new Map<string, number[]>();
  const activeAbortControllers = new Map<string, AbortController>();
  let activeTransformCount = 0;
  const MAX_CONCURRENT_TRANSFORMS = 6;

  function checkRateLimit(req: AuthedRequest, limitPerMin: number): boolean {
    const key = req.user?.id ? `u:${req.user.id}` : `ip:${req.ip || req.socket.remoteAddress || 'unknown'}`;
    const now = Date.now();
    const windowStart = now - 60_000;
    const prev = (rateBuckets.get(key) || []).filter((t) => t > windowStart);
    if (prev.length >= Math.max(1, limitPerMin)) {
      rateBuckets.set(key, prev);
      return false;
    }
    prev.push(now);
    rateBuckets.set(key, prev);
    if (rateBuckets.size > 2000) {
      for (const [k, list] of rateBuckets.entries()) {
        if (!list.some((t) => t > windowStart)) rateBuckets.delete(k);
      }
    }
    return true;
  }

  function ensureFeatureAccessible(req: AuthedRequest, res: Response): HumanizerAdminSettings | null {
    const { settings } = ensureHumanizerStoreDefaults(ctx.store);
    if (!settings.enabled) {
      res.status(503).json({
        code: 'FEATURE_DISABLED',
        error: 'AAHORA Humanizer Studio is temporarily disabled by the administrator.',
      });
      return null;
    }
    if (settings.requireAuth && !req.user) {
      res.status(401).json({
        code: 'AUTH_REQUIRED',
        error: 'Please sign in to your AAHORA account to use Humanizer Studio.',
      });
      return null;
    }
    return settings;
  }

  function getProvidedToken(req: AuthedRequest): string {
    const headerVal = req.headers['x-humanizer-token'];
    if (typeof headerVal === 'string' && headerVal.trim()) return headerVal.trim();
    if (typeof req.query.token === 'string' && req.query.token.trim()) return req.query.token.trim();
    return '';
  }

  function authorizeJobAccess(req: AuthedRequest, job: HumanizerJobSummary): boolean {
    if (req.user?.role === 'admin') return true;
    if (job.userId) {
      return Boolean(req.user && req.user.id === job.userId);
    }
    const provided = getProvidedToken(req);
    if (!job.accessToken || !provided) return false;
    return ctx.safeSecretEqual(provided, job.accessToken);
  }

  function findAuthorizedJob(req: AuthedRequest, res: Response, jobId: string): HumanizerJobSummary | null {
    if (!UUID_RE.test(jobId)) {
      res.status(400).json({ error: 'Invalid job identifier.' });
      return null;
    }
    const { jobs } = ensureHumanizerStoreDefaults(ctx.store);
    const job = jobs.find((j) => j.id === jobId);
    if (!job) {
      res.status(404).json({ error: 'Document job not found or expired.' });
      return null;
    }
    if (!authorizeJobAccess(req, job)) {
      res.status(403).json({ error: 'You do not have access to this document job.' });
      return null;
    }
    return job;
  }

  // 1) Public provider status & active limits (zero secrets)
  router.get('/status', (_req, res) => {
    const { settings } = ensureHumanizerStoreDefaults(ctx.store);
    const info = getHumanizerProviderInfo();
    const payload: HumanizerProviderStatus = {
      enabled: settings.enabled,
      providerConfigured: info.configured,
      activeProvider: info.activeProvider,
      providerLabel: info.providerLabel,
      model: info.model,
      maxPages: settings.maxPages,
      maxFileMb: settings.maxFileMb,
      maxTextChars: settings.maxTextChars,
      rateLimitPerMin: settings.rateLimitPerMin,
      retentionMinutes: settings.retentionMinutes,
      requireAuth: settings.requireAuth,
      ocrSupport: 'detection_only',
      disclosure: info.disclosure,
    };
    res.setHeader('Cache-Control', 'no-store');
    res.json(payload);
  });

  // 2) Text Humanizer (standard JSON or chunked SSE progress with cancellation)
  router.post('/text', async (req: AuthedRequest, res) => {
    const settings = ensureFeatureAccessible(req, res);
    if (!settings) return;

    if (!checkRateLimit(req, settings.rateLimitPerMin)) {
      res.status(429).json({
        code: 'RATE_LIMITED',
        error: `Rate limit reached (${settings.rateLimitPerMin} requests/min). Please wait a moment and try again.`,
      });
      return;
    }

    const parsed = z
      .object({
        text: z.string().trim().min(1, 'Please enter text to transform.'),
        controls: controlsSchema,
        stream: z.boolean().optional(),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid transformation request.' });
      return;
    }

    const { text, stream } = parsed.data;
    if (text.length > settings.maxTextChars) {
      res.status(413).json({
        code: 'TEXT_TOO_LONG',
        error: `Input exceeds the maximum limit of ${settings.maxTextChars.toLocaleString()} characters.`,
      });
      return;
    }

    const controls: HumanizerControls = normalizeControls({
      ...DEFAULT_HUMANIZER_CONTROLS,
      ...(parsed.data.controls || {}),
    });

    const providerInfo = getHumanizerProviderInfo();

    if (activeTransformCount >= MAX_CONCURRENT_TRANSFORMS) {
      res.status(429).json({
        code: 'SERVER_BUSY',
        error: 'Humanizer Studio is handling several requests right now. Please try again shortly.',
      });
      return;
    }

    const startedAt = Date.now();
    const controller = new AbortController();
    const onClose = () => {
      if (!res.writableEnded) controller.abort();
    };
    res.on('close', onClose);
    activeTransformCount += 1;

    if (stream) {
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();
      writeSse(res, 'start', { provider: providerInfo.providerLabel, model: providerInfo.model });
    }

    try {
      const result = await rewriteDocumentText({
        text,
        controls,
        signal: controller.signal,
        onProgress: stream
          ? (ev) => {
              writeSse(res, 'progress', {
                chunkIndex: ev.chunkIndex,
                totalChunks: ev.totalChunks,
                percent: Math.round(((ev.chunkIndex + 1) / Math.max(1, ev.totalChunks)) * 100),
                partialText: ev.partialText,
              });
            }
          : undefined,
      });

      const durationMs = Date.now() - startedAt;
      recordUsageStat(ctx.store, { type: 'text', durationMs });
      ctx.saveStore(ctx.store);

      const responsePayload = {
        transformedText: result.transformedText,
        chunksProcessed: result.chunksProcessed,
        provider: result.provider,
        model: result.model,
        durationMs,
        integrity: result.integrity,
      };

      if (stream) {
        writeSse(res, 'done', responsePayload);
        res.end();
      } else {
        res.json(responsePayload);
      }
    } catch (err) {
      const durationMs = Date.now() - startedAt;
      const isCancel = err instanceof HumanizerError && err.code === 'CANCELLED';
      if (!isCancel) {
        recordUsageStat(ctx.store, { type: 'text', failed: true, durationMs });
        ctx.saveStore(ctx.store);
      }
      const status = err instanceof HumanizerError ? err.status : 500;
      const code = err instanceof HumanizerError ? err.code : 'TRANSFORM_FAILED';
      const message =
        err instanceof Error ? err.message : 'Unable to transform text right now. Please try again.';
      if (stream) {
        if (!res.writableEnded && !res.destroyed) {
          writeSse(res, 'error', { code, status, error: message });
          res.end();
        }
      } else if (!res.headersSent) {
        res.status(status === 499 ? 400 : status).json({ code, error: message });
      }
    } finally {
      res.off('close', onClose);
      activeTransformCount = Math.max(0, activeTransformCount - 1);
    }
  });

  // 3) Upload & structurally validate PDF (max 25 pages by default; supports raw binary PDF or JSON base64)
  router.post('/jobs', pdfUploadParser, async (req: AuthedRequest, res) => {
    const settings = ensureFeatureAccessible(req, res);
    if (!settings) return;

    if (!checkRateLimit(req, settings.rateLimitPerMin)) {
      res.status(429).json({
        code: 'RATE_LIMITED',
        error: `Rate limit reached (${settings.rateLimitPerMin} requests/min). Please wait and try again.`,
      });
      return;
    }

    let uploadedFileName = 'document.pdf';
    let uploadedMode: HumanizerControls['mode'] | undefined;
    let pdfBytes: Buffer;

    if (Buffer.isBuffer(req.body)) {
      pdfBytes = req.body;
      const rawName = String(req.headers['x-file-name'] || 'document.pdf');
      try {
        uploadedFileName = decodeURIComponent(rawName).trim() || 'document.pdf';
      } catch {
        uploadedFileName = rawName.trim() || 'document.pdf';
      }
      const modeHeader = String(req.headers['x-humanizer-mode'] || '').trim();
      const modeCheck = controlsSchema.unwrap().shape.mode.optional().safeParse(modeHeader || undefined);
      if (modeCheck.success) uploadedMode = modeCheck.data;
    } else {
      const parsed = z
        .object({
          fileName: z.string().trim().min(1).max(160),
          pdfBase64: z.string().min(10),
          mode: controlsSchema.unwrap().shape.mode.optional(),
        })
        .safeParse(req.body);

      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid PDF upload payload.' });
        return;
      }

      uploadedFileName = parsed.data.fileName;
      uploadedMode = parsed.data.mode;

      let rawBase64 = parsed.data.pdfBase64.trim();
      const commaIdx = rawBase64.indexOf(',');
      if (rawBase64.startsWith('data:') && commaIdx !== -1) {
        rawBase64 = rawBase64.slice(commaIdx + 1);
      }
      pdfBytes = Buffer.from(rawBase64, 'base64');
    }

    if (pdfBytes.length < 16) {
      res.status(400).json({ code: 'PDF_INVALID', error: 'Uploaded file is empty or invalid.' });
      return;
    }

    const maxBytes = settings.maxFileMb * 1024 * 1024;
    if (pdfBytes.length > maxBytes) {
      res.status(413).json({
        code: 'PDF_FILE_TOO_LARGE',
        error: `PDF exceeds the maximum file size of ${settings.maxFileMb} MB.`,
      });
      return;
    }

    // Verify genuine PDF header bytes (do not trust filename or MIME alone)
    if (!hasPdfMagicBytes(pdfBytes)) {
      res.status(422).json({
        code: 'PDF_INVALID_MAGIC',
        error: 'The uploaded file does not appear to be a valid PDF document (missing %PDF header).',
      });
      return;
    }

    let pageCount = 0;
    try {
      const pdfDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: false, updateMetadata: false });
      pageCount = pdfDoc.getPageCount();
    } catch (err) {
      if (isEncryptedPdfError(err)) {
        res.status(422).json({
          code: 'PDF_ENCRYPTED',
          error: 'This PDF is password-protected or encrypted. Remove protection before uploading to Humanizer Studio.',
        });
        return;
      }
      res.status(422).json({
        code: 'PDF_CORRUPTED',
        error: 'This PDF structure could not be parsed cleanly. The file may be corrupted or truncated.',
      });
      return;
    }

    if (pageCount < 1) {
      res.status(422).json({
        code: 'PDF_EMPTY',
        error: 'The uploaded PDF contains zero pages.',
      });
      return;
    }

    if (pageCount > settings.maxPages) {
      res.status(422).json({
        code: 'PDF_PAGE_LIMIT',
        error: `This document has ${pageCount} pages. Humanizer Studio supports up to ${settings.maxPages} pages per job.`,
      });
      return;
    }

    const jobId = crypto.randomUUID();
    const safeFileName = path.basename(uploadedFileName).replace(/[^\w.\s-]+/g, '_').slice(0, 120) || 'document.pdf';
    const origPath = safeTempPath(tmpDir, `${jobId}.orig.pdf`);
    await fs.promises.writeFile(origPath, pdfBytes);

    const now = new Date();
    const expiresAt = new Date(now.getTime() + Math.max(10, settings.retentionMinutes) * 60_000).toISOString();
    const accessToken = req.user ? undefined : crypto.randomBytes(24).toString('hex');

    const job: HumanizerJobSummary = {
      id: jobId,
      userId: req.user?.id || null,
      type: 'pdf',
      fileName: safeFileName,
      fileSizeBytes: pdfBytes.length,
      pageCount,
      pagesProcessed: 0,
      mode: uploadedMode || DEFAULT_HUMANIZER_CONTROLS.mode,
      status: 'uploaded',
      progress: 0,
      durationMs: 0,
      hasProcessedFile: false,
      hasReport: false,
      warningsCount: 0,
      createdAt: now.toISOString(),
      expiresAt,
      accessToken,
    };

    const { jobs } = ensureHumanizerStoreDefaults(ctx.store);
    jobs.unshift(job);
    if (jobs.length > 200) {
      const removed = jobs.splice(200);
      for (const old of removed) {
        removeJobTempFiles(tmpDir, old.id);
      }
    }
    ctx.saveStore(ctx.store);

    res.status(201).json({
      job: {
        ...sanitizePublicJob(job),
        ...(accessToken ? { accessToken } : {}),
      },
    });
  });

  // 4) List authenticated user's own recent jobs
  router.get('/jobs', (req: AuthedRequest, res) => {
    const { jobs } = ensureHumanizerStoreDefaults(ctx.store);
    if (!req.user) {
      res.json({ jobs: [] });
      return;
    }
    const mine = jobs
      .filter((j) => j.userId === req.user!.id)
      .slice(0, 30)
      .map(sanitizePublicJob);
    res.json({ jobs: mine });
  });

  // 5) Fetch single job metadata + optional report (owner or accessToken verified)
  router.get('/jobs/:jobId', (req: AuthedRequest, res) => {
    const job = findAuthorizedJob(req, res, String(req.params.jobId));
    if (!job) return;
    let report: HumanizerPdfValidationReport | undefined;
    if (job.hasReport) {
      try {
        const repPath = safeTempPath(tmpDir, `${job.id}.report.json`);
        if (fs.existsSync(repPath)) {
          report = JSON.parse(fs.readFileSync(repPath, 'utf8')) as HumanizerPdfValidationReport;
        }
      } catch {
        // Ignore corrupt report
      }
    }
    res.json({ job: sanitizePublicJob(job), report });
  });

  // 6) Transform extracted PDF text blocks via server-side AI engine
  router.post('/jobs/:jobId/transform-blocks', largeJsonParser, async (req: AuthedRequest, res) => {
    const settings = ensureFeatureAccessible(req, res);
    if (!settings) return;

    const job = findAuthorizedJob(req, res, String(req.params.jobId));
    if (!job) return;

    if (!checkRateLimit(req, settings.rateLimitPerMin)) {
      res.status(429).json({
        code: 'RATE_LIMITED',
        error: `Rate limit reached (${settings.rateLimitPerMin} requests/min). Please wait and try again.`,
      });
      return;
    }

    const parsed = z
      .object({
        blocks: z
          .array(
            z.object({
              id: z.string().min(1).max(120),
              text: z.string().max(12_000),
              kind: z.string().max(40),
            })
          )
          .min(1)
          .max(400),
        controls: controlsSchema,
        stream: z.boolean().optional(),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid block transformation payload.' });
      return;
    }

    const providerInfo = getHumanizerProviderInfo();

    const totalChars = parsed.data.blocks.reduce((sum, b) => sum + b.text.length, 0);
    if (totalChars > Math.max(settings.maxTextChars * 3, 120_000)) {
      res.status(413).json({
        code: 'DOCUMENT_TEXT_TOO_LARGE',
        error: 'Total extracted text in this document exceeds the per-job processing cap.',
      });
      return;
    }

    const controls = normalizeControls({
      ...DEFAULT_HUMANIZER_CONTROLS,
      ...(parsed.data.controls || {}),
    });

    const existingCtrl = activeAbortControllers.get(job.id);
    if (existingCtrl) existingCtrl.abort();
    const controller = new AbortController();
    activeAbortControllers.set(job.id, controller);

    const startedAt = Date.now();
    job.status = 'processing';
    job.mode = controls.mode;
    job.progress = 2;
    job.error = undefined;
    ctx.saveStore(ctx.store);

    const onClose = () => {
      if (!res.writableEnded) controller.abort();
    };
    res.on('close', onClose);
    activeTransformCount += 1;

    const { stream } = parsed.data;
    if (stream) {
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();
      writeSse(res, 'start', { totalBlocks: parsed.data.blocks.length, provider: providerInfo.providerLabel });
    }

    try {
      let lastSseAt = 0;
      const outcome = await rewritePdfBlocksBatch({
        blocks: parsed.data.blocks,
        controls,
        signal: controller.signal,
        onBlockDone: (doneCount, total, id) => {
          const pct = Math.max(5, Math.min(95, Math.round((doneCount / Math.max(1, total)) * 95)));
          job.progress = pct;
          if (stream) {
            const now = Date.now();
            if (doneCount === 1 || doneCount === total || now - lastSseAt >= 60) {
              lastSseAt = now;
              writeSse(res, 'progress', { doneCount, total, blockId: id, percent: pct });
            }
          }
        },
      });

      const durationMs = Date.now() - startedAt;
      job.durationMs = durationMs;
      job.progress = 96;
      ctx.saveStore(ctx.store);

      const payload = {
        results: outcome.results,
        provider: outcome.provider,
        model: outcome.model,
        durationMs,
      };
      if (stream) {
        writeSse(res, 'done', payload);
        res.end();
      } else {
        res.json(payload);
      }
    } catch (err) {
      const durationMs = Date.now() - startedAt;
      const isCancel = err instanceof HumanizerError && err.code === 'CANCELLED';
      job.status = isCancel ? 'cancelled' : 'failed';
      job.durationMs = durationMs;
      job.error = err instanceof Error ? err.message : 'PDF text transformation failed.';
      if (!isCancel) {
        recordUsageStat(ctx.store, { type: 'pdf', failed: true, durationMs });
      }
      ctx.saveStore(ctx.store);

      const status = err instanceof HumanizerError ? err.status : 500;
      const code = err instanceof HumanizerError ? err.code : 'TRANSFORM_FAILED';
      if (stream) {
        if (!res.writableEnded && !res.destroyed) {
          writeSse(res, 'error', { code, status, error: job.error });
          res.end();
        }
      } else if (!res.headersSent) {
        res.status(status === 499 ? 400 : status).json({ code, error: job.error });
      }
    } finally {
      activeAbortControllers.delete(job.id);
      res.off('close', onClose);
      activeTransformCount = Math.max(0, activeTransformCount - 1);
    }
  });

  // 7) Persist finalized processed PDF (accepts raw binary application/pdf or legacy JSON base64)
  router.put('/jobs/:jobId/processed', pdfUploadParser, async (req: AuthedRequest, res) => {
    const job = findAuthorizedJob(req, res, String(req.params.jobId));
    if (!job) return;

    let outBytes: Buffer;
    let reportPayload: Record<string, unknown> | undefined;
    let pagesProcessed: number | undefined;
    let warningsCount: number | undefined;

    if (Buffer.isBuffer(req.body)) {
      outBytes = req.body;
      const pp = Number(req.headers['x-pages-processed']);
      const wc = Number(req.headers['x-warnings-count']);
      if (Number.isFinite(pp) && pp >= 0 && pp <= 500) pagesProcessed = Math.floor(pp);
      if (Number.isFinite(wc) && wc >= 0 && wc <= 500) warningsCount = Math.floor(wc);
    } else {
      const parsed = z
        .object({
          pdfBase64: z.string().min(10),
          report: z.record(z.string(), z.unknown()).optional(),
          pagesProcessed: z.number().int().min(0).max(500).optional(),
          warningsCount: z.number().int().min(0).max(500).optional(),
        })
        .safeParse(req.body);

      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid processed PDF payload.' });
        return;
      }

      let rawBase64 = parsed.data.pdfBase64.trim();
      const commaIdx = rawBase64.indexOf(',');
      if (rawBase64.startsWith('data:') && commaIdx !== -1) {
        rawBase64 = rawBase64.slice(commaIdx + 1);
      }
      outBytes = Buffer.from(rawBase64, 'base64');
      reportPayload = parsed.data.report;
      pagesProcessed = parsed.data.pagesProcessed;
      warningsCount = parsed.data.warningsCount;
    }

    if (!hasPdfMagicBytes(outBytes)) {
      res.status(422).json({ error: 'Generated output is not a valid PDF document.' });
      return;
    }

    try {
      const checkDoc = await PDFDocument.load(outBytes, { updateMetadata: false });
      const outPageCount = checkDoc.getPageCount();
      if (outPageCount !== job.pageCount) {
        res.status(422).json({
          error: `Processed PDF page count (${outPageCount}) does not match original (${job.pageCount}).`,
        });
        return;
      }
    } catch {
      res.status(422).json({ error: 'Processed PDF failed structural validation.' });
      return;
    }

    const outPath = safeTempPath(tmpDir, `${job.id}.out.pdf`);
    await fs.promises.writeFile(outPath, outBytes);
    job.hasProcessedFile = true;

    if (reportPayload) {
      const repPath = safeTempPath(tmpDir, `${job.id}.report.json`);
      await fs.promises.writeFile(repPath, JSON.stringify(reportPayload, null, 2), 'utf8');
      job.hasReport = true;
    }

    job.pagesProcessed = pagesProcessed ?? job.pageCount;
    job.warningsCount = warningsCount ?? 0;
    job.status = 'completed';
    job.progress = 100;
    job.error = undefined;

    recordUsageStat(ctx.store, {
      type: 'pdf',
      pages: job.pagesProcessed,
      durationMs: job.durationMs,
    });
    ctx.saveStore(ctx.store);

    res.json({ job: sanitizePublicJob(job) });
  });

  // 7b) Save lightweight validation report JSON separately after binary PDF upload
  router.put('/jobs/:jobId/report', express.json({ limit: '1mb' }), async (req: AuthedRequest, res) => {
    const job = findAuthorizedJob(req, res, String(req.params.jobId));
    if (!job) return;
    const parsed = z
      .object({
        report: z.record(z.string(), z.unknown()),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid report payload.' });
      return;
    }
    const repPath = safeTempPath(tmpDir, `${job.id}.report.json`);
    await fs.promises.writeFile(repPath, JSON.stringify(parsed.data.report, null, 2), 'utf8');
    job.hasReport = true;
    ctx.saveStore(ctx.store);
    res.json({ ok: true });
  });

  // 8) Cancel active PDF transformation
  router.post('/jobs/:jobId/cancel', (req: AuthedRequest, res) => {
    const job = findAuthorizedJob(req, res, String(req.params.jobId));
    if (!job) return;
    const ctrl = activeAbortControllers.get(job.id);
    if (ctrl) {
      ctrl.abort();
      activeAbortControllers.delete(job.id);
    }
    if (job.status === 'processing' || job.status === 'uploaded') {
      job.status = 'cancelled';
      ctx.saveStore(ctx.store);
    }
    res.json({ ok: true, job: sanitizePublicJob(job) });
  });

  // 9) Download original PDF, processed PDF, or transformation report
  router.get('/jobs/:jobId/file/:kind', (req: AuthedRequest, res) => {
    const job = findAuthorizedJob(req, res, String(req.params.jobId));
    if (!job) return;
    const kind = String(req.params.kind);
    if (!['original', 'processed', 'report'].includes(kind)) {
      res.status(400).json({ error: 'Invalid download type.' });
      return;
    }

    const suffix = kind === 'original' ? '.orig.pdf' : kind === 'processed' ? '.out.pdf' : '.report.json';
    const filePath = safeTempPath(tmpDir, `${job.id}${suffix}`);
    if (!fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Requested file is not available or has expired.' });
      return;
    }

    const dlName =
      kind === 'original'
        ? sanitizeDownloadFilename(job.fileName, '-original.pdf')
        : kind === 'processed'
          ? sanitizeDownloadFilename(job.fileName, '-humanized.pdf')
          : sanitizeDownloadFilename(job.fileName, '-report.json');

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Disposition', `attachment; filename="${dlName}"`);
    res.setHeader('Content-Type', kind === 'report' ? 'application/json; charset=utf-8' : 'application/pdf');
    fs.createReadStream(filePath).pipe(res);
  });

  // 10) Delete job & purge temporary files immediately
  router.delete('/jobs/:jobId', (req: AuthedRequest, res) => {
    const job = findAuthorizedJob(req, res, String(req.params.jobId));
    if (!job) return;
    const ctrl = activeAbortControllers.get(job.id);
    if (ctrl) {
      ctrl.abort();
      activeAbortControllers.delete(job.id);
    }
    removeJobTempFiles(tmpDir, job.id);
    const { jobs } = ensureHumanizerStoreDefaults(ctx.store);
    ctx.store.humanizerJobs = jobs.filter((j) => j.id !== job.id);
    ctx.saveStore(ctx.store);
    res.json({ ok: true });
  });

  return router;
}
