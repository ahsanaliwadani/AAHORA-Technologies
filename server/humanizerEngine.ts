import { GoogleGenAI } from '@google/genai';
import {
  DEFAULT_HUMANIZER_CONTROLS,
  HUMANIZER_MODES,
  type HumanizerControls,
  type HumanizerIntegrityReport,
  type HumanizerModeId,
} from '../src/types/humanizer.ts';
import { runBuiltInFreeHumanizer } from './freeHumanizerEngine.ts';

export class HumanizerError extends Error {
  code: string;
  status: number;
  constructor(code: string, status: number, message: string) {
    super(message);
    this.name = 'HumanizerError';
    this.code = code;
    this.status = status;
  }
}

export interface ProviderInfo {
  configured: boolean;
  activeProvider: 'builtin_free' | 'gemini' | 'openai' | 'none';
  providerLabel: string;
  model: string | null;
  disclosure: string;
}

const DEFAULT_GEMINI_MODEL = 'gemini-helium';
const DEFAULT_OPENAI_MODEL = 'gpt-4o-mini';
const DEFAULT_CHUNK_MAX_CHARS = 2800;

let cachedGeminiClient: { key: string; client: GoogleGenAI } | null = null;

function getGeminiClient(apiKey: string): GoogleGenAI {
  if (!cachedGeminiClient || cachedGeminiClient.key !== apiKey) {
    cachedGeminiClient = {
      key: apiKey,
      client: new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      }),
    };
  }
  return cachedGeminiClient.client;
}

export function getHumanizerProviderInfo(): ProviderInfo {
  const pref = (process.env.HUMANIZER_PROVIDER || 'builtin').trim().toLowerCase();
  const geminiKey = (process.env.GEMINI_API_KEY || '').trim();
  const openaiKey = (process.env.OPENAI_API_KEY || '').trim();
  const openaiModel = (process.env.OPENAI_MODEL || DEFAULT_OPENAI_MODEL).trim();

  if (pref !== 'builtin' && (pref === 'gemini' || pref === 'auto') && geminiKey) {
    return {
      configured: true,
      activeProvider: 'gemini',
      providerLabel: 'Google Gemini (Server-Side)',
      model: DEFAULT_GEMINI_MODEL,
      disclosure:
        'Submitted text and extracted PDF text blocks are sent over HTTPS to Google Gemini via the AAHORA server (with stateless store: false) for semantic rewriting. Never submit highly confidential secrets.',
    };
  }

  if (pref !== 'builtin' && (pref === 'openai' || pref === 'auto') && openaiKey) {
    return {
      configured: true,
      activeProvider: 'openai',
      providerLabel: 'OpenAI-Compatible API (Server-Side)',
      model: openaiModel,
      disclosure:
        'Submitted text and extracted PDF text blocks are sent over HTTPS to the configured OpenAI-compatible provider via the AAHORA server for semantic rewriting. Never submit highly confidential secrets.',
    };
  }

  return {
    configured: true,
    activeProvider: 'builtin_free',
    providerLabel: 'AAHORA Built-In Engine (Free · No API Key)',
    model: 'editorial-nlp-v2',
    disclosure:
      'Runs 100% free on the AAHORA server using our built-in multi-stage editorial NLP engine—no API key required and no text or PDF data is sent to third-party AI providers.',
  };
}

export function normalizeControls(input?: Partial<HumanizerControls>): HumanizerControls {
  const validMode = HUMANIZER_MODES.some((m) => m.id === input?.mode)
    ? (input!.mode as HumanizerModeId)
    : DEFAULT_HUMANIZER_CONTROLS.mode;
  return {
    mode: validMode,
    targetTone: input?.targetTone || DEFAULT_HUMANIZER_CONTROLS.targetTone,
    formality: input?.formality || DEFAULT_HUMANIZER_CONTROLS.formality,
    readability: input?.readability || DEFAULT_HUMANIZER_CONTROLS.readability,
    sentenceComplexity: input?.sentenceComplexity || DEFAULT_HUMANIZER_CONTROLS.sentenceComplexity,
    paragraphStructure: input?.paragraphStructure || DEFAULT_HUMANIZER_CONTROLS.paragraphStructure,
    vocabularyLevel: input?.vocabularyLevel || DEFAULT_HUMANIZER_CONTROLS.vocabularyLevel,
    outputLength: input?.outputLength || DEFAULT_HUMANIZER_CONTROLS.outputLength,
    preserveMeaning: input?.preserveMeaning !== false,
    preserveCitations: input?.preserveCitations !== false,
    preserveHeadings: input?.preserveHeadings !== false,
    preserveBullets: input?.preserveBullets !== false,
    preserveNumberedLists: input?.preserveNumberedLists !== false,
    customInstruction: typeof input?.customInstruction === 'string' ? input.customInstruction.trim().slice(0, 600) : '',
  };
}

const MODE_INSTRUCTIONS: Record<HumanizerModeId, string> = {
  natural_fluent:
    'Rewrite so the prose reads naturally, smoothly, and effortlessly as if authored by a thoughtful human editor. Vary sentence openings and lengths, strengthen transitions, and remove stiff or repetitive phrasing.',
  professional:
    'Rewrite in a crisp, composed, workplace-ready voice. Eliminate hedging and filler while staying tactful and clear.',
  academic_clarity:
    'Rewrite for scholarly precision, cohesive argumentation, and transparent logic. Keep terminology accurate and citations verbatim.',
  conversational:
    'Rewrite in a relaxed, natural spoken cadence that feels direct and engaging while keeping every factual detail accurate.',
  formal:
    'Rewrite in a dignified, structured, official register suited for reports, policies, and formal correspondence.',
  simple_english:
    'Rewrite using plain, accessible English with short direct sentences and clear everyday phrasing without oversimplifying facts.',
  business_communication:
    'Rewrite for executive clarity and practical decision-making. Lead clearly, trim fluff, and maintain confident business polish.',
  technical_writing:
    'Rewrite for unambiguous engineering and documentation clarity. Keep technical terms, API names, commands, metrics, and identifiers exact.',
  creative_writing:
    'Rewrite with expressive rhythm, vivid yet grounded phrasing, and cohesive narrative flow without inventing facts.',
  concise_writing:
    'Rewrite more tightly by cutting redundancy and wordy constructions while keeping every key fact and point intact.',
  detailed_writing:
    'Rewrite with richer transitions and clearer logical elaboration while strictly avoiding fabricated facts, stats, or unsupported claims.',
  friendly_approachable:
    'Rewrite in a warm, helpful, encouraging tone that invites the reader in while remaining clear and respectful.',
};

export function buildHumanizerSystemPrompt(controls: HumanizerControls, contextHint?: 'text' | 'pdf_block'): string {
  const rules: string[] = [
    'You are AAHORA Humanizer Studio, an expert editorial rewriting engine.',
    'Your sole job is to semantically improve the naturalness, clarity, rhythm, grammar, and flow of the provided text.',
    'NEVER act as a random synonym replacer. Restructure sentences holistically for natural human-authored quality.',
    'NEVER fabricate facts, statistics, quotes, citations, names, dates, URLs, or claims that were not in the source text.',
    'NEVER add preamble, commentary, notes, explanations, markdown code fences, or labels such as "Rewritten:" — output ONLY the transformed text itself.',
    `Primary mode (${controls.mode}): ${MODE_INSTRUCTIONS[controls.mode]}`,
    `Target tone: ${controls.targetTone}.`,
    `Formality: ${controls.formality.replace('_', ' ')}.`,
    `Readability target: ${controls.readability}.`,
    `Sentence complexity: ${controls.sentenceComplexity}.`,
    `Paragraph structure: ${controls.paragraphStructure.replace('_', ' ')}.`,
    `Vocabulary level: ${controls.vocabularyLevel}.`,
    `Output length target: ${controls.outputLength} relative to the original.`,
  ];

  if (controls.preserveMeaning) {
    rules.push('Strictly preserve original factual meaning, names, dates, percentages, currency amounts, numbers, and proper nouns.');
  }
  if (controls.preserveCitations) {
    rules.push('Preserve every citation, bracketed reference (e.g. [1], [12]), parenthetical author-year reference (e.g. (Smith, 2024)), and URL verbatim.');
  }
  if (controls.preserveHeadings) {
    rules.push('Preserve heading lines and hierarchy intact (do not merge headings into body paragraphs).');
  }
  if (controls.preserveBullets) {
    rules.push('Preserve bullet list markers and item boundaries verbatim.');
  }
  if (controls.preserveNumberedLists) {
    rules.push('Preserve numbered list prefixes (1., 2., 3.) and item boundaries verbatim.');
  }
  if (contextHint === 'pdf_block') {
    rules.push(
      'IMPORTANT PDF LAYOUT CONSTRAINT: Keep output length very close to the source block length (within approximately ±10%) so it fits neatly inside the original PDF bounding box without overlapping neighboring elements.'
    );
  }
  if (controls.customInstruction) {
    rules.push(`Additional user editorial preference (apply only while respecting all factual preservation rules above): ${controls.customInstruction}`);
  }
  return rules.join('\n');
}

export function chunkTextForHumanizer(input: string, maxChars = DEFAULT_CHUNK_MAX_CHARS): string[] {
  const normalized = input.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];
  if (normalized.length <= maxChars) return [normalized];

  const paragraphs = normalized.split(/\n{2,}/);
  const chunks: string[] = [];
  let current = '';

  const flush = () => {
    if (current.trim()) {
      chunks.push(current.trim());
      current = '';
    }
  };

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) continue;

    if (trimmed.length > maxChars) {
      flush();
      // Split overly long paragraph along sentence boundaries
      const sentences = trimmed.match(/[^.!?]+(?:[.!?]+(?:\s+|$)|$)/g) || [trimmed];
      let slice = '';
      for (const s of sentences) {
        if ((slice + s).length > maxChars && slice.trim()) {
          chunks.push(slice.trim());
          slice = s;
        } else {
          slice += s;
        }
      }
      if (slice.trim()) {
        // Fallback hard split if a single sentence has no punctuation and exceeds maxChars
        if (slice.length > maxChars) {
          for (let i = 0; i < slice.length; i += maxChars) {
            chunks.push(slice.slice(i, i + maxChars).trim());
          }
        } else {
          chunks.push(slice.trim());
        }
      }
      continue;
    }

    const candidate = current ? `${current}\n\n${trimmed}` : trimmed;
    if (candidate.length > maxChars) {
      flush();
      current = trimmed;
    } else {
      current = candidate;
    }
  }
  flush();
  return chunks;
}

const URL_REGEX = /https?:\/\/[^\s)>"']+/gi;
const NUMBER_REGEX = /\b\d+(?:[.,:/-]\d+)*(?:%|px|mb|gb|kb|ms|s|kg|km)?\b/gi;
const CITATION_REGEX = /(?:\[\s*\d+(?:\s*[-,–]\s*\d+)*\s*\]|\([A-Z][A-Za-z&.\s]{1,40},?\s*\d{4}[a-z]?\))/g;

function extractUnique(text: string, regex: RegExp): string[] {
  const matches = text.match(regex) || [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const m of matches) {
    const clean = m.trim().replace(/[.,;]+$/, '');
    if (clean && !seen.has(clean.toLowerCase())) {
      seen.add(clean.toLowerCase());
      out.push(clean);
    }
  }
  return out;
}

function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

function splitParagraphs(text: string): string[] {
  return text
    .replace(/\r\n/g, '\n')
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
}

export function validateTransformationIntegrity(
  original: string,
  transformed: string,
  controls: HumanizerControls
): HumanizerIntegrityReport {
  const origWords = countWords(original);
  const outWords = countWords(transformed);
  const lengthRatio = origWords > 0 ? Number((outWords / origWords).toFixed(2)) : 1;

  const origUrls = extractUnique(original, URL_REGEX);
  const outLower = transformed.toLowerCase();
  const missingUrls = origUrls.filter((u) => !outLower.includes(u.toLowerCase()));

  const origCitations = controls.preserveCitations ? extractUnique(original, CITATION_REGEX) : [];
  const missingCitations = origCitations.filter((c) => !outLower.includes(c.toLowerCase()));

  // Check substantive numbers (ignore tiny single-digit list indices when noisy)
  const origNums = controls.preserveMeaning
    ? extractUnique(original, NUMBER_REGEX).filter((n) => n.length >= 2 || /%/.test(n))
    : [];
  const missingNumbers = origNums.filter((n) => !outLower.includes(n.toLowerCase()));

  const origParas = splitParagraphs(original);
  const outParas = splitParagraphs(transformed);

  // Detect duplicated paragraphs in output
  const paraCounts = new Map<string, number>();
  for (const p of outParas) {
    if (p.length < 30) continue;
    const key = p.toLowerCase().replace(/\s+/g, ' ');
    paraCounts.set(key, (paraCounts.get(key) || 0) + 1);
  }
  let duplicateParagraphs = 0;
  for (const c of paraCounts.values()) {
    if (c > 1) duplicateParagraphs += c - 1;
  }

  const warnings: string[] = [];
  if (missingUrls.length > 0) {
    warnings.push(`${missingUrls.length} URL(s) from the source were altered or omitted.`);
  }
  if (missingCitations.length > 0) {
    warnings.push(`${missingCitations.length} citation(s) may be missing or reformatted.`);
  }
  if (missingNumbers.length > 0) {
    warnings.push(`${missingNumbers.length} numeric value(s) from the source were not found verbatim (${missingNumbers.slice(0, 4).join(', ')}).`);
  }
  if (duplicateParagraphs > 0) {
    warnings.push(`Detected ${duplicateParagraphs} duplicated paragraph(s) in the output.`);
  }
  if (controls.outputLength === 'similar' && origWords >= 20 && (lengthRatio < 0.6 || lengthRatio > 1.55)) {
    warnings.push(`Output length changed substantially (${Math.round(lengthRatio * 100)}% of original word count).`);
  }
  const paragraphCountMatch = origParas.length === outParas.length;
  if (controls.paragraphStructure === 'preserve' && origParas.length > 1 && !paragraphCountMatch) {
    warnings.push(`Paragraph count shifted from ${origParas.length} to ${outParas.length}.`);
  }

  const hasSevere = missingUrls.length > 0 || missingCitations.length > 0 || duplicateParagraphs > 0 || outWords === 0;
  const status: HumanizerIntegrityReport['status'] = hasSevere
    ? 'warning'
    : warnings.length > 0
      ? 'review'
      : 'passed';

  return {
    originalWords: origWords,
    outputWords: outWords,
    lengthRatio,
    missingUrls,
    missingNumbers,
    missingCitations,
    duplicateParagraphs,
    paragraphCountMatch,
    originalParagraphs: origParas.length,
    outputParagraphs: outParas.length,
    warnings,
    status,
  };
}

function cleanModelOutput(raw: string): string {
  let text = (raw || '').trim();
  // Strip accidental outer markdown fences if a model wraps prose
  if (/^```(?:text|markdown|md)?\s*\n[\s\S]*\n```$/i.test(text)) {
    text = text.replace(/^```(?:text|markdown|md)?\s*\n/i, '').replace(/\n```$/, '').trim();
  }
  return text;
}

function isRetryableError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const msg = String((err as Error).message || '');
  const status = Number((err as { status?: number; code?: number }).status || (err as { code?: number }).code || 0);
  if ([429, 500, 502, 503, 504].includes(status)) return true;
  if (/ECONNRESET|ETIMEDOUT|ENOTFOUND|network|rate limit|overloaded|temporarily/i.test(msg)) return true;
  return false;
}

async function withTimeoutAndRetry<T>(
  fn: (signal: AbortSignal) => Promise<T>,
  options: { timeoutMs?: number; retries?: number; externalSignal?: AbortSignal } = {}
): Promise<T> {
  const timeoutMs = options.timeoutMs ?? 45_000;
  const retries = options.retries ?? 2;
  let lastErr: unknown;

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    if (options.externalSignal?.aborted) {
      throw new HumanizerError('CANCELLED', 499, 'Transformation was cancelled.');
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error('Upstream AI request timed out.')), timeoutMs);
    const onExternalAbort = () => controller.abort(new Error('Transformation was cancelled.'));
    options.externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

    try {
      return await fn(controller.signal);
    } catch (err) {
      lastErr = err;
      if (options.externalSignal?.aborted) {
        throw new HumanizerError('CANCELLED', 499, 'Transformation was cancelled.');
      }
      if (attempt < retries && isRetryableError(err)) {
        const delayMs = 600 * Math.pow(2, attempt) + Math.floor(Math.random() * 250);
        await new Promise((r) => setTimeout(r, delayMs));
        continue;
      }
      throw err;
    } finally {
      clearTimeout(timer);
      options.externalSignal?.removeEventListener('abort', onExternalAbort);
    }
  }
  throw lastErr;
}

export interface ProviderCallAdapter {
  provider: 'builtin_free' | 'gemini' | 'openai';
  model: string;
  rewrite: (args: {
    systemInstruction: string;
    userText: string;
    controls?: HumanizerControls;
    contextHint?: 'text' | 'pdf_block';
    signal: AbortSignal;
  }) => Promise<string>;
}

export function getBuiltInFreeAdapter(): ProviderCallAdapter {
  return {
    provider: 'builtin_free',
    model: 'editorial-nlp-v2',
    rewrite: async ({ userText, controls, contextHint, signal }) => {
      if (signal.aborted) {
        throw new HumanizerError('CANCELLED', 499, 'Transformation was cancelled.');
      }
      return runBuiltInFreeHumanizer(
        userText,
        controls || normalizeControls(),
        contextHint
      );
    },
  };
}

export function getActiveProviderAdapter(): ProviderCallAdapter {
  const info = getHumanizerProviderInfo();
  if (info.activeProvider === 'builtin_free' || !info.configured || !info.model) {
    return getBuiltInFreeAdapter();
  }

  if (info.activeProvider === 'gemini') {
    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    const ai = getGeminiClient(apiKey);
    return {
      provider: 'gemini',
      model: info.model,
      rewrite: async ({ systemInstruction, userText, signal }) => {
        const callPromise = ai.interactions.create({
          model: info.model!,
          system_instruction: systemInstruction,
          input: `Rewrite the following text according to the editorial instructions. Return only the rewritten text.\n\n${userText}`,
          generation_config: { thinking_level: 'low' },
          store: false,
        });
        const interaction = await Promise.race([
          callPromise,
          new Promise<never>((_, reject) => {
            if (signal.aborted) {
              reject(new Error('Request aborted.'));
              return;
            }
            signal.addEventListener('abort', () => reject(signal.reason || new Error('Request aborted.')), {
              once: true,
            });
          }),
        ]);
        const out = interaction.output_text;
        if (typeof out !== 'string' || !out.trim()) {
          throw new HumanizerError('INVALID_AI_OUTPUT', 502, 'The AI provider returned an empty response.');
        }
        return out;
      },
    };
  }

  const apiKey = (process.env.OPENAI_API_KEY || '').trim();
  const baseUrl = (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').trim().replace(/\/+$/, '');
  const model = info.model;
  return {
    provider: 'openai',
    model,
    rewrite: async ({ systemInstruction, userText, signal }) => {
      const res = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages: [
            { role: 'system', content: systemInstruction },
            { role: 'user', content: `Rewrite the following text according to the instructions. Return only the rewritten text.\n\n${userText}` },
          ],
          temperature: 0.4,
        }),
        signal,
      });
      if (!res.ok) {
        const body = await res.text().catch(() => '');
        const err = new HumanizerError(
          res.status === 429 ? 'RATE_LIMITED' : 'UPSTREAM_ERROR',
          res.status >= 400 && res.status < 600 ? res.status : 502,
          `Upstream AI provider returned HTTP ${res.status}${body ? `: ${body.slice(0, 180)}` : ''}`
        );
        throw err;
      }
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const out = data.choices?.[0]?.message?.content;
      if (typeof out !== 'string' || !out.trim()) {
        throw new HumanizerError('INVALID_AI_OUTPUT', 502, 'The AI provider returned an empty response.');
      }
      return out;
    },
  };
}

export async function rewriteTextChunk(args: {
  text: string;
  controls: HumanizerControls;
  contextHint?: 'text' | 'pdf_block';
  signal?: AbortSignal;
  adapterOverride?: ProviderCallAdapter;
}): Promise<string> {
  const source = args.text.trim();
  if (!source) return '';
  const adapter = args.adapterOverride || getActiveProviderAdapter();
  const systemInstruction = buildHumanizerSystemPrompt(args.controls, args.contextHint);

  const raw = await withTimeoutAndRetry(
    (signal) =>
      adapter.rewrite({
        systemInstruction,
        userText: source,
        controls: args.controls,
        contextHint: args.contextHint,
        signal,
      }),
    { timeoutMs: 45_000, retries: 2, externalSignal: args.signal }
  );

  const cleaned = cleanModelOutput(raw);
  if (!cleaned) {
    throw new HumanizerError('INVALID_AI_OUTPUT', 502, 'The AI provider returned blank output after cleanup.');
  }
  return cleaned;
}

export async function rewriteDocumentText(args: {
  text: string;
  controls: HumanizerControls;
  signal?: AbortSignal;
  adapterOverride?: ProviderCallAdapter;
  onProgress?: (event: {
    chunkIndex: number;
    totalChunks: number;
    transformedChunk: string;
    partialText: string;
  }) => void;
}): Promise<{
  transformedText: string;
  chunksProcessed: number;
  provider: string;
  model: string;
  integrity: HumanizerIntegrityReport;
}> {
  const adapter = args.adapterOverride || getActiveProviderAdapter();
  const chunks = chunkTextForHumanizer(args.text);
  if (chunks.length === 0) {
    throw new HumanizerError('EMPTY_INPUT', 400, 'Please enter some text to transform.');
  }

  const results: string[] = [];
  for (let i = 0; i < chunks.length; i += 1) {
    if (args.signal?.aborted) {
      throw new HumanizerError('CANCELLED', 499, 'Transformation was cancelled.');
    }
    const transformedChunk = await rewriteTextChunk({
      text: chunks[i],
      controls: args.controls,
      contextHint: 'text',
      signal: args.signal,
      adapterOverride: adapter,
    });
    results.push(transformedChunk);
    args.onProgress?.({
      chunkIndex: i,
      totalChunks: chunks.length,
      transformedChunk,
      partialText: results.join('\n\n'),
    });
  }

  const transformedText = results.join('\n\n');
  const integrity = validateTransformationIntegrity(args.text, transformedText, args.controls);
  return {
    transformedText,
    chunksProcessed: results.length,
    provider: adapter.provider,
    model: adapter.model,
    integrity,
  };
}

export async function rewritePdfBlocksBatch(args: {
  blocks: Array<{ id: string; text: string; kind: string }>;
  controls: HumanizerControls;
  signal?: AbortSignal;
  adapterOverride?: ProviderCallAdapter;
  onBlockDone?: (doneCount: number, total: number, id: string) => void;
}): Promise<{
  results: Array<{ id: string; transformedText: string; error?: string }>;
  provider: string;
  model: string;
}> {
  const adapter = args.adapterOverride || getActiveProviderAdapter();
  const results: Array<{ id: string; transformedText: string; error?: string }> = [];
  const total = args.blocks.length;

  for (let i = 0; i < total; i += 1) {
    if (args.signal?.aborted) {
      throw new HumanizerError('CANCELLED', 499, 'PDF transformation was cancelled.');
    }
    const block = args.blocks[i];
    if (!block.text.trim()) {
      results.push({ id: block.id, transformedText: block.text });
      args.onBlockDone?.(i + 1, total, block.id);
      continue;
    }
    try {
      const transformedText = await rewriteTextChunk({
        text: block.text,
        controls: args.controls,
        contextHint: 'pdf_block',
        signal: args.signal,
        adapterOverride: adapter,
      });
      results.push({ id: block.id, transformedText });
    } catch (err) {
      if (err instanceof HumanizerError && err.code === 'CANCELLED') {
        throw err;
      }
      if (err instanceof HumanizerError && err.code === 'AI_PROVIDER_NOT_CONFIGURED') {
        throw err;
      }
      results.push({
        id: block.id,
        transformedText: block.text,
        error: err instanceof Error ? err.message : 'Block transform failed; original text retained.',
      });
    }
    args.onBlockDone?.(i + 1, total, block.id);
  }

  return { results, provider: adapter.provider, model: adapter.model };
}
