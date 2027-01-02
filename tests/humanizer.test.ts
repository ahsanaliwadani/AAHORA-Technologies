import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import JSZip from 'jszip';
import { PDFDocument } from 'pdf-lib';
import {
  buildHumanizerSystemPrompt,
  chunkTextForHumanizer,
  getActiveProviderAdapter,
  HumanizerError,
  normalizeControls,
  rewriteDocumentText,
  validateTransformationIntegrity,
  type ProviderCallAdapter,
} from '../server/humanizerEngine.ts';
import {
  cleanupExpiredHumanizerFiles,
  DEFAULT_HUMANIZER_ADMIN_SETTINGS,
  DEFAULT_HUMANIZER_USAGE_STATS,
  ensureHumanizerStoreDefaults,
} from '../server/humanizerRouter.ts';
import { buildCleanTextPdfBytes, buildDocxBytes, computeTextStats } from '../src/lib/humanizerExport.ts';
import { DEFAULT_HUMANIZER_CONTROLS, HUMANIZER_MODES } from '../src/types/humanizer.ts';

test('chunkTextForHumanizer handles empty, short, and long multi-paragraph text', () => {
  assert.deepEqual(chunkTextForHumanizer('   '), []);
  assert.deepEqual(chunkTextForHumanizer('Short paragraph.'), ['Short paragraph.']);

  const longA = 'Sentence one introduces a concept clearly. '.repeat(40).trim();
  const longB = 'Sentence two follows with supporting context. '.repeat(40).trim();
  const longC = 'Sentence three concludes the section cleanly. '.repeat(40).trim();
  const chunks = chunkTextForHumanizer(`${longA}\n\n${longB}\n\n${longC}`, 2000);
  assert.ok(chunks.length >= 3, 'Expected multi-chunk splitting for long text');
  for (const ch of chunks) {
    assert.ok(ch.length <= 2000, `Chunk exceeded maxChars: ${ch.length}`);
  }
});

test('all 12 writing modes and transformation controls affect system prompt', () => {
  assert.equal(HUMANIZER_MODES.length, 12);
  for (const mode of HUMANIZER_MODES) {
    const controls = normalizeControls({
      ...DEFAULT_HUMANIZER_CONTROLS,
      mode: mode.id,
      formality: 'very_formal',
      customInstruction: 'Keep technical terms exact.',
    });
    const prompt = buildHumanizerSystemPrompt(controls, 'pdf_block');
    assert.match(prompt, new RegExp(mode.id));
    assert.match(prompt, /very formal/i);
    assert.match(prompt, /Keep technical terms exact\./);
    assert.match(prompt, /PDF LAYOUT CONSTRAINT/);
    // Must never market AI detector bypass
    assert.doesNotMatch(prompt, /bypass|undetectable/i);
  }
});

test('validateTransformationIntegrity detects missing URLs, citations, numbers, and duplicates', () => {
  const source =
    'According to (Rahman, 2024) teams saved 42% using https://aahora.ahsanali.bond/help [1].\n\nSecond paragraph has sufficient words to test duplication checks reliably.';
  const intact =
    'Teams reported saving 42% (Rahman, 2024) after visiting https://aahora.ahsanali.bond/help [1].\n\nThe second paragraph remains distinct and clearly phrased for readers.';
  const okReport = validateTransformationIntegrity(source, intact, DEFAULT_HUMANIZER_CONTROLS);
  assert.equal(okReport.status, 'passed');
  assert.equal(okReport.missingUrls.length, 0);
  assert.equal(okReport.missingCitations.length, 0);
  assert.equal(okReport.missingNumbers.length, 0);

  const damaged =
    'Teams saved time using the portal.\n\nRepeated content line that is definitely longer than thirty characters for checking.\n\nRepeated content line that is definitely longer than thirty characters for checking.';
  const badReport = validateTransformationIntegrity(source, damaged, DEFAULT_HUMANIZER_CONTROLS);
  assert.equal(badReport.status, 'warning');
  assert.ok(badReport.missingUrls.length >= 1);
  assert.ok(badReport.missingCitations.length >= 1);
  assert.ok(badReport.duplicateParagraphs >= 1);
});

test('getActiveProviderAdapter defaults to 100% free builtin_free engine when no API keys are set', async () => {
  const savedGemini = process.env.GEMINI_API_KEY;
  const savedOpenai = process.env.OPENAI_API_KEY;
  const savedPref = process.env.HUMANIZER_PROVIDER;
  delete process.env.GEMINI_API_KEY;
  delete process.env.OPENAI_API_KEY;
  delete process.env.HUMANIZER_PROVIDER;

  try {
    const adapter = getActiveProviderAdapter();
    assert.equal(adapter.provider, 'builtin_free');
    assert.equal(adapter.model, 'editorial-nlp-v2');

    const sample =
      "In today's rapidly evolving digital landscape, it is important to note that organizations must leverage innovative tools in order to optimize their overall operational efficiency. Furthermore, internal benchmarks (Rahman & Patel, 2024) saved 38% via https://aahora.ahsanali.bond/help [1].";

    const natural = await rewriteDocumentText({
      text: sample,
      controls: { ...DEFAULT_HUMANIZER_CONTROLS, mode: 'natural_fluent' },
    });
    assert.equal(natural.provider, 'builtin_free');
    assert.notEqual(natural.transformedText, sample);
    assert.doesNotMatch(natural.transformedText, /in today's rapidly evolving digital landscape/i);
    assert.doesNotMatch(natural.transformedText, /in order to/i);
    assert.match(natural.transformedText, /https:\/\/aahora\.ahsanali\.bond\/help/);
    assert.match(natural.transformedText, /\(Rahman & Patel, 2024\)/);
    assert.match(natural.transformedText, /38%/);
    assert.match(natural.transformedText, /\[1\]/);

    const casual = await rewriteDocumentText({
      text: 'We do not have the ability to finalize this because it is not ready.',
      controls: { ...DEFAULT_HUMANIZER_CONTROLS, mode: 'conversational', formality: 'casual' },
    });
    assert.match(casual.transformedText, /don't|isn't/i);

    const formal = await rewriteDocumentText({
      text: "We don't think it's ready right now, so we can't launch.",
      controls: { ...DEFAULT_HUMANIZER_CONTROLS, mode: 'formal', formality: 'very_formal' },
    });
    assert.match(formal.transformedText, /do not/i);
    assert.match(formal.transformedText, /cannot/i);

    const withList = await rewriteDocumentText({
      text: '# Project Overview\n\n- In order to utilize this feature, click save.\n- We are able to assist users.',
      controls: { ...DEFAULT_HUMANIZER_CONTROLS, mode: 'simple_english', preserveHeadings: true, preserveBullets: true },
    });
    assert.match(withList.transformedText, /^# Project Overview/m);
    assert.match(withList.transformedText, /^- /m);
  } finally {
    if (savedGemini !== undefined) process.env.GEMINI_API_KEY = savedGemini;
    if (savedOpenai !== undefined) process.env.OPENAI_API_KEY = savedOpenai;
    if (savedPref !== undefined) process.env.HUMANIZER_PROVIDER = savedPref;
  }
});

test('rewriteDocumentText rejects empty AI output and supports cancellation', async () => {
  const emptyAdapter: ProviderCallAdapter = {
    provider: 'gemini',
    model: 'test-model',
    rewrite: async () => '   ',
  };
  await assert.rejects(
    () =>
      rewriteDocumentText({
        text: 'Hello world from AAHORA Humanizer Studio.',
        controls: DEFAULT_HUMANIZER_CONTROLS,
        adapterOverride: emptyAdapter,
      }),
    (err: unknown) => err instanceof HumanizerError && err.code === 'INVALID_AI_OUTPUT'
  );

  const abortCtrl = new AbortController();
  abortCtrl.abort();
  await assert.rejects(
    () =>
      rewriteDocumentText({
        text: 'Hello world.',
        controls: DEFAULT_HUMANIZER_CONTROLS,
        signal: abortCtrl.signal,
        adapterOverride: {
          provider: 'gemini',
          model: 'test-model',
          rewrite: async () => 'Rewritten output.',
        },
      }),
    (err: unknown) => err instanceof HumanizerError && err.code === 'CANCELLED'
  );
});

test('rewriteDocumentText preserves paragraph order across chunks with adapter mock', async () => {
  let calls = 0;
  const mockAdapter: ProviderCallAdapter = {
    provider: 'gemini',
    model: 'mock-test',
    rewrite: async ({ userText }) => {
      calls += 1;
      return `Naturalized(${calls}): ${userText}`;
    },
  };
  const progressEvents: number[] = [];
  const res = await rewriteDocumentText({
    text: `${'Alpha block content. '.repeat(90)}\n\n${'Beta block content. '.repeat(90)}`,
    controls: DEFAULT_HUMANIZER_CONTROLS,
    adapterOverride: mockAdapter,
    onProgress: (ev) => progressEvents.push(ev.chunkIndex),
  });
  assert.ok(calls >= 2);
  assert.equal(progressEvents.length, calls);
  assert.match(res.transformedText, /Naturalized\(1\): Alpha/);
  assert.ok(res.transformedText.includes('Beta block content.'));
});

test('DOCX OOXML export generates valid ZIP with escaped XML and proper text stats', async () => {
  const sample = 'First line with <tags> & "quotes".\n\nSecond paragraph has four words.';
  const stats = computeTextStats(sample);
  assert.equal(stats.paragraphs, 2);
  assert.ok(stats.words >= 10);

  const docxBytes = await buildDocxBytes(sample, 'AAHORA Test');
  const zip = await JSZip.loadAsync(docxBytes);
  assert.ok(zip.file('[Content_Types].xml'));
  assert.ok(zip.file('word/document.xml'));
  const docXml = await zip.file('word/document.xml')!.async('string');
  assert.match(docXml, /&lt;tags&gt; &amp; &quot;quotes&quot;/);
});

test('PDF export and structural page count validation (1, 25 valid vs 26 limit)', async () => {
  const textPdf = await buildCleanTextPdfBytes('Paragraph one.\n\nParagraph two.', 'AAHORA PDF Export');
  assert.equal(Buffer.from(textPdf).subarray(0, 5).toString('latin1'), '%PDF-');
  const loaded = await PDFDocument.load(textPdf);
  assert.ok(loaded.getPageCount() >= 1);

  const pdf25 = await PDFDocument.create();
  for (let i = 0; i < 25; i += 1) pdf25.addPage([595, 842]);
  const bytes25 = await pdf25.save();
  const parsed25 = await PDFDocument.load(bytes25);
  assert.equal(parsed25.getPageCount(), 25);

  const pdf26 = await PDFDocument.create();
  for (let i = 0; i < 26; i += 1) pdf26.addPage([595, 842]);
  const bytes26 = await pdf26.save();
  const parsed26 = await PDFDocument.load(bytes26);
  assert.ok(parsed26.getPageCount() > DEFAULT_HUMANIZER_ADMIN_SETTINGS.maxPages);
});

test('cleanupExpiredHumanizerFiles purges expired jobs and orphaned temp files safely', () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'aahora-hum-test-'));
  const tmpDir = path.join(tmpRoot, 'humanizer-tmp');
  fs.mkdirSync(tmpDir, { recursive: true });

  const expiredId = crypto.randomUUID();
  const activeId = crypto.randomUUID();
  const orphanId = crypto.randomUUID();

  fs.writeFileSync(path.join(tmpDir, `${expiredId}.orig.pdf`), '%PDF-1.4 expired');
  fs.writeFileSync(path.join(tmpDir, `${activeId}.orig.pdf`), '%PDF-1.4 active');
  fs.writeFileSync(path.join(tmpDir, `${orphanId}.out.pdf`), '%PDF-1.4 orphan');

  const fakeStore = {
    humanizerSettings: { ...DEFAULT_HUMANIZER_ADMIN_SETTINGS },
    humanizerStats: { ...DEFAULT_HUMANIZER_USAGE_STATS },
    humanizerJobs: [
      {
        id: expiredId,
        userId: null,
        type: 'pdf' as const,
        fileName: 'old.pdf',
        fileSizeBytes: 16,
        pageCount: 1,
        pagesProcessed: 1,
        mode: 'natural_fluent' as const,
        status: 'completed' as const,
        progress: 100,
        durationMs: 100,
        hasProcessedFile: false,
        hasReport: false,
        warningsCount: 0,
        createdAt: new Date(Date.now() - 120_000).toISOString(),
        expiresAt: new Date(Date.now() - 60_000).toISOString(),
      },
      {
        id: activeId,
        userId: null,
        type: 'pdf' as const,
        fileName: 'fresh.pdf',
        fileSizeBytes: 16,
        pageCount: 1,
        pagesProcessed: 0,
        mode: 'natural_fluent' as const,
        status: 'uploaded' as const,
        progress: 0,
        durationMs: 0,
        hasProcessedFile: false,
        hasReport: false,
        warningsCount: 0,
        createdAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      },
    ],
  } as Parameters<typeof ensureHumanizerStoreDefaults>[0];

  let saved = false;
  const res = cleanupExpiredHumanizerFiles(
    fakeStore,
    () => {
      saved = true;
    },
    tmpRoot,
    false
  );

  assert.equal(saved, true);
  assert.equal(res.removedJobs, 1);
  assert.equal(res.removedFiles, 2);
  assert.equal(fs.existsSync(path.join(tmpDir, `${expiredId}.orig.pdf`)), false);
  assert.equal(fs.existsSync(path.join(tmpDir, `${orphanId}.out.pdf`)), false);
  assert.equal(fs.existsSync(path.join(tmpDir, `${activeId}.orig.pdf`)), true);

  fs.rmSync(tmpRoot, { recursive: true, force: true });
});
