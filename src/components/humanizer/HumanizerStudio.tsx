import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardPaste,
  Copy,
  Download,
  FileCheck2,
  FileDown,
  FileText,
  FileUp,
  GitCompare,
  History,
  Info,
  Loader2,
  Maximize2,
  Minimize2,
  Moon,
  PanelRightClose,
  PanelRightOpen,
  PenTool,
  Redo2,
  RotateCcw,
  ScanSearch,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Square,
  Sun,
  Trash2,
  Undo2,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { api, getAuthToken } from '../../lib/api';
import {
  computeLineDiffStats,
  computeParagraphDiff,
  computeTextStats,
  computeWordDiff,
  buildPdfReportText,
  downloadTextAsDocx,
  downloadTextAsPdf,
  downloadTextAsTxt,
  sanitizeDownloadFilename,
  triggerBlobDownload,
} from '../../lib/humanizerExport';
const loadHumanizerPdfEngine = () => import('../../lib/humanizerPdfEngine');
import {
  DEFAULT_HUMANIZER_CONTROLS,
  HUMANIZER_MODES,
  type HumanizerControls,
  type HumanizerIntegrityReport,
  type HumanizerJobSummary,
  type HumanizerPdfPageAnalysis,
  type HumanizerPdfValidationReport,
  type HumanizerProviderStatus,
} from '../../types/humanizer';
import type { AppRoute, UserProfile } from '../../types/toolnova';
import { BrandLogo } from '../BrandLogo';

interface HumanizerStudioProps {
  user: UserProfile | null;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onNavigate: (r: AppRoute) => void;
}

type StudioWorkspace = 'text' | 'pdf' | 'history' | 'settings';
type TextCompareView = 'output' | 'split' | 'diff' | 'paragraphs';
type PdfViewMode = 'original' | 'processed' | 'split';

const SAMPLE_TEXT = `In today's rapidly evolving digital landscape, it is important to note that organizations must leverage innovative tools in order to optimize their overall operational efficiency. Furthermore, the implementation of streamlined workflows plays a crucial role in ensuring that teams are able to collaborate effectively across various departments.

According to internal benchmarks from 2024 (Rahman & Patel, 2024), teams that reduced manual formatting tasks saved approximately 38% of their weekly review time. Additional documentation is available at https://aahora.ahsanali.bond/help for reference. In conclusion, adopting structured document processes ultimately facilitates better outcomes for both stakeholders and end users.`;

const QUICK_INSTRUCTIONS = [
  'Make this paragraph more natural and readable.',
  'Improve the flow without changing the meaning.',
  'Make the writing clearer and more professional.',
  'Remove unnecessary repetition.',
  'Improve sentence structure.',
  'Preserve technical terminology.',
];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDuration(ms: number): string {
  if (!ms || ms < 1000) return `${ms || 0}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

export function HumanizerStudio({
  user,
  theme,
  onToggleTheme,
  onNavigate,
}: HumanizerStudioProps) {
  const [workspace, setWorkspace] = useState<StudioWorkspace>('text');
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState(false);

  // Server status
  const [status, setStatus] = useState<HumanizerProviderStatus | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [toast, setToast] = useState<{ kind: 'success' | 'error' | 'info'; message: string } | null>(null);

  const pushToast = useCallback((kind: 'success' | 'error' | 'info', message: string) => {
    setToast({ kind, message });
    window.setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 4200);
  }, []);

  // Transformation controls (shared across Text & PDF workspaces)
  const [controls, setControls] = useState<HumanizerControls>({ ...DEFAULT_HUMANIZER_CONTROLS });

  // --- Workspace A: Text Humanizer ---
  const [inputText, setInputText] = useState('');
  const [outputText, setOutputText] = useState('');
  const [originalSnapshot, setOriginalSnapshot] = useState('');
  const [transformScope, setTransformScope] = useState<'full' | 'selection'>('full');
  const [selectedSlice, setSelectedSlice] = useState<{ start: number; end: number; text: string } | null>(null);
  const [undoStack, setUndoStack] = useState<string[]>([]);
  const [redoStack, setRedoStack] = useState<string[]>([]);
  const [textView, setTextView] = useState<TextCompareView>('split');
  const [textProcessing, setTextProcessing] = useState(false);
  const [textProgress, setTextProgress] = useState<{ percent: number; label: string } | null>(null);
  const [textError, setTextError] = useState<{ code?: string; message: string } | null>(null);
  const [textIntegrity, setTextIntegrity] = useState<HumanizerIntegrityReport | null>(null);
  const [textMeta, setTextMeta] = useState<{ provider: string; model: string; durationMs: number; chunks: number } | null>(null);
  const [acceptedParagraphs, setAcceptedParagraphs] = useState<Record<number, 'accepted' | 'rejected'>>({});
  const textAbortRef = useRef<AbortController | null>(null);
  const inputTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  // --- Workspace B: PDF Humanizer ---
  const [pdfFile, setPdfFile] = useState<{ name: string; size: number; bytes: Uint8Array } | null>(null);
  const [pdfJob, setPdfJob] = useState<HumanizerJobSummary | null>(null);
  const [pdfAccessToken, setPdfAccessToken] = useState<string | undefined>(undefined);
  const [pdfPages, setPdfPages] = useState<HumanizerPdfPageAnalysis[]>([]);
  const [pdfActivePage, setPdfActivePage] = useState(1);
  const [pdfProcessedBytes, setPdfProcessedBytes] = useState<Uint8Array | null>(null);
  const [pdfReport, setPdfReport] = useState<HumanizerPdfValidationReport | null>(null);
  const [pdfViewMode, setPdfViewMode] = useState<PdfViewMode>('original');
  const [pdfZoom, setPdfZoom] = useState(1.1);
  const [pdfFullscreen, setPdfFullscreen] = useState(false);
  const [pdfAnalyzing, setPdfAnalyzing] = useState(false);
  const [pdfProcessing, setPdfProcessing] = useState(false);
  const [pdfProgress, setPdfProgress] = useState<{ percent: number; label: string } | null>(null);
  const [pdfError, setPdfError] = useState<{ code?: string; message: string } | null>(null);
  const [showBlocksDrawer, setShowBlocksDrawer] = useState(false);
  const [isDraggingPdf, setIsDraggingPdf] = useState(false);
  const pdfAbortRef = useRef<AbortController | null>(null);
  const pdfInputRef = useRef<HTMLInputElement | null>(null);
  const origCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const outCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const pdfViewerStageRef = useRef<HTMLDivElement | null>(null);

  // --- History ---
  const [historyJobs, setHistoryJobs] = useState<HumanizerJobSummary[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  const fetchStatus = useCallback(async () => {
    setStatusLoading(true);
    try {
      const s = await api.getHumanizerStatus();
      setStatus(s);
    } catch {
      setStatus(null);
    } finally {
      setStatusLoading(false);
    }
  }, []);

  const fetchHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      const { jobs } = await api.listHumanizerJobs();
      setHistoryJobs(jobs);
    } catch {
      // Keep local list
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchStatus();
  }, [fetchStatus]);

  useEffect(() => {
    if (workspace === 'history') {
      void fetchHistory();
    }
  }, [workspace, fetchHistory, user?.id]);

  // Collapse desktop inspector automatically on narrower screens
  useEffect(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 1100) {
      setInspectorOpen(false);
    }
  }, []);

  // Re-render PDF canvases when page / zoom / bytes / view mode change
  useEffect(() => {
    if (workspace !== 'pdf' || !pdfFile) return;
    let cancelled = false;
    void loadHumanizerPdfEngine()
      .then(({ renderPdfPageToCanvas }) => {
        if (cancelled) return;
        if ((pdfViewMode === 'original' || pdfViewMode === 'split') && origCanvasRef.current) {
          void renderPdfPageToCanvas(pdfFile.bytes, pdfActivePage, origCanvasRef.current, pdfZoom).catch(() => {});
        }
        if ((pdfViewMode === 'processed' || pdfViewMode === 'split') && pdfProcessedBytes && outCanvasRef.current) {
          void renderPdfPageToCanvas(pdfProcessedBytes, pdfActivePage, outCanvasRef.current, pdfZoom).catch(() => {});
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [workspace, pdfFile, pdfProcessedBytes, pdfActivePage, pdfZoom, pdfViewMode]);

  // Computed stats & diffs
  const inputStats = useMemo(() => computeTextStats(inputText), [inputText]);
  const outputStats = useMemo(() => computeTextStats(outputText), [outputText]);
  const wordDiff = useMemo(() => {
    if (!originalSnapshot || !outputText || textView !== 'diff') return [];
    return computeWordDiff(originalSnapshot, outputText);
  }, [originalSnapshot, outputText, textView]);
  const paragraphDiffs = useMemo(() => {
    if (!originalSnapshot || !outputText || textView !== 'paragraphs') return [];
    return computeParagraphDiff(originalSnapshot, outputText);
  }, [originalSnapshot, outputText, textView]);
  const diffStats = useMemo(() => {
    if (!originalSnapshot || !outputText) return null;
    return computeLineDiffStats(originalSnapshot, outputText);
  }, [originalSnapshot, outputText]);

  const activePageMeta = pdfPages[pdfActivePage - 1] || null;
  const maxPages = status?.maxPages ?? 25;
  const maxFileMb = status?.maxFileMb ?? 20;
  const maxTextChars = status?.maxTextChars ?? 30_000;

  const updateInputWithHistory = useCallback(
    (next: string) => {
      if (next === inputText) return;
      setUndoStack((prev) => [...prev.slice(-24), inputText]);
      setRedoStack([]);
      setInputText(next);
    },
    [inputText]
  );

  const handleUndo = useCallback(() => {
    if (!undoStack.length) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((r) => [...r, inputText]);
    setInputText(prev);
  }, [undoStack, inputText]);

  const handleRedo = useCallback(() => {
    if (!redoStack.length) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((u) => [...u, inputText]);
    setInputText(next);
  }, [redoStack, inputText]);

  const captureTextareaSelection = useCallback(() => {
    const el = inputTextareaRef.current;
    if (!el) return;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    if (end > start) {
      setSelectedSlice({ start, end, text: el.value.slice(start, end) });
    } else {
      setSelectedSlice(null);
    }
  }, []);

  const handleSelectMode = (modeId: HumanizerControls['mode']) => {
    const meta = HUMANIZER_MODES.find((m) => m.id === modeId);
    setControls((prev) => ({
      ...prev,
      mode: modeId,
      formality: meta?.defaultFormality ?? prev.formality,
      targetTone: meta?.defaultTone ?? prev.targetTone,
    }));
  };

  // --- Text Transformation Handler ---
  const handleTransformText = async () => {
    const targetText =
      transformScope === 'selection' && selectedSlice?.text.trim()
        ? selectedSlice.text
        : inputText;

    if (!targetText.trim()) {
      setTextError({ message: 'Please enter or select text before clicking Humanize.' });
      return;
    }
    if (targetText.length > maxTextChars) {
      setTextError({
        message: `Input length (${targetText.length.toLocaleString()} chars) exceeds the limit of ${maxTextChars.toLocaleString()} characters.`,
      });
      return;
    }

    textAbortRef.current?.abort();
    const controller = new AbortController();
    textAbortRef.current = controller;

    setTextProcessing(true);
    setTextError(null);
    setAcceptedParagraphs({});
    setTextProgress({ percent: 8, label: 'Connecting to server-side AI engine...' });
    setOriginalSnapshot(targetText);

    try {
      const result = await api.humanizeTextStream(
        { text: targetText, controls },
        {
          signal: controller.signal,
          onStart: (d) => {
            setTextProgress({
              percent: 14,
              label: `Processing with ${d.provider || 'AI engine'}...`,
            });
          },
          onProgress: (ev) => {
            setOutputText(ev.partialText);
            setTextProgress({
              percent: Math.max(15, Math.min(96, ev.percent)),
              label: `Processed section ${ev.chunkIndex + 1} of ${ev.totalChunks}`,
            });
          },
        }
      );

      if (transformScope === 'selection' && selectedSlice) {
        const merged =
          inputText.slice(0, selectedSlice.start) +
          result.transformedText +
          inputText.slice(selectedSlice.end);
        setOutputText(result.transformedText);
        setOriginalSnapshot(selectedSlice.text);
        pushToast('success', 'Selected passage transformed. You can copy or replace it in the editor.');
        void merged;
      } else {
        setOutputText(result.transformedText);
        pushToast('success', `Text transformed in ${formatDuration(result.durationMs)}.`);
      }

      setTextIntegrity(result.integrity);
      setTextMeta({
        provider: result.provider,
        model: result.model,
        durationMs: result.durationMs,
        chunks: result.chunksProcessed,
      });
      if (textView === 'output') setTextView('split');
    } catch (err) {
      if (controller.signal.aborted) {
        setTextError({ code: 'CANCELLED', message: 'Transformation cancelled. Original text is preserved.' });
      } else {
        const e = err as Error & { code?: string };
        setTextError({ code: e.code, message: e.message || 'Unable to transform text.' });
      }
    } finally {
      setTextProcessing(false);
      setTextProgress(null);
      if (textAbortRef.current === controller) textAbortRef.current = null;
    }
  };

  const handleCancelText = () => {
    textAbortRef.current?.abort();
  };

  const handleApplyParagraphDecisions = () => {
    if (!paragraphDiffs.length) return;
    const merged = paragraphDiffs
      .map((p) => (acceptedParagraphs[p.index] === 'rejected' ? p.original : p.transformed))
      .filter((t) => t.trim().length > 0)
      .join('\n\n');
    setOutputText(merged);
    pushToast('success', 'Updated output with your paragraph-level review decisions.');
  };

  const handleCopyOutput = async () => {
    if (!outputText) return;
    try {
      await navigator.clipboard.writeText(outputText);
      pushToast('success', 'Transformed text copied to clipboard.');
    } catch {
      pushToast('error', 'Clipboard access was blocked by the browser.');
    }
  };

  const handlePasteInput = async () => {
    try {
      const txt = await navigator.clipboard.readText();
      if (txt) {
        updateInputWithHistory(txt);
        pushToast('info', 'Pasted text from clipboard.');
      }
    } catch {
      pushToast('error', 'Paste permission blocked. Use Ctrl+V inside the editor.');
    }
  };

  // --- PDF Upload & Analysis ---
  const processPdfFile = useCallback(
    async (file: File) => {
      setPdfError(null);
      setPdfProcessedBytes(null);
      setPdfReport(null);
      setPdfPages([]);
      setPdfJob(null);
      setPdfAccessToken(undefined);

      if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
        setPdfError({ code: 'INVALID_TYPE', message: 'Please upload a valid PDF (.pdf) document.' });
        return;
      }
      if (file.size > maxFileMb * 1024 * 1024) {
        setPdfError({
          code: 'FILE_TOO_LARGE',
          message: `File size (${formatBytes(file.size)}) exceeds the ${maxFileMb} MB limit.`,
        });
        return;
      }

      pdfAbortRef.current?.abort();
      const analyzeController = new AbortController();
      pdfAbortRef.current = analyzeController;

      setPdfAnalyzing(true);
      setPdfProgress({ percent: 8, label: 'Reading PDF document...' });

      try {
        const buffer = await file.arrayBuffer();
        const bytes = new Uint8Array(buffer);

        // 1) Fast binary upload with live progress + server-side structural validation
        setPdfProgress({ percent: 10, label: 'Uploading PDF for validation (0%)...' });
        const uploadRes = await api.uploadHumanizerPdf({
          fileName: file.name,
          bytes,
          mode: controls.mode,
          onProgress: (pct) => {
            setPdfProgress({
              percent: 10 + Math.round(pct * 0.2),
              label: pct < 100 ? `Uploading PDF (${pct}%)...` : 'Validating PDF structure on server...',
            });
          },
        });
        if (analyzeController.signal.aborted) {
          throw new Error('PDF analysis was cancelled.');
        }
        const job = uploadRes?.job;
        if (!job || !job.id) {
          throw new Error('Could not initialize PDF validation job on the server. Please try again.');
        }
        setPdfJob(job);
        setPdfAccessToken(job.accessToken);
        setPdfFile({ name: file.name, size: file.size, bytes });

        // 2) Fast single-pass client-side layout extraction & thumbnail rendering
        setPdfProgress({ percent: 32, label: `Analyzing layout across ${job.pageCount} page(s)...` });
        const { analyzePdfDocument } = await loadHumanizerPdfEngine();
        const analysis = await analyzePdfDocument(bytes, {
          maxPages,
          signal: analyzeController.signal,
          onProgress: (p, total) => {
            setPdfProgress({
              percent: 32 + Math.round((p / Math.max(1, total)) * 65),
              label: `Mapping page ${p} / ${total}...`,
            });
          },
        });

        setPdfPages(analysis.pages);
        setPdfActivePage(1);
        setPdfViewMode('original');

        const scannedCount = analysis.pages.filter((p) => p.isScannedLike).length;
        if (scannedCount > 0) {
          pushToast(
            'info',
            `Loaded ${analysis.pageCount} page(s). ${scannedCount} page(s) appear image-only and will be preserved verbatim.`
          );
        } else {
          pushToast('success', `Validated & mapped ${analysis.pageCount} page(s). Ready to humanize.`);
        }
      } catch (err) {
        const e = err as Error & { code?: string };
        setPdfError({ code: e.code, message: e.message || 'Could not validate or read this PDF.' });
        setPdfFile(null);
      } finally {
        setPdfAnalyzing(false);
        setPdfProgress(null);
        if (pdfAbortRef.current === analyzeController) pdfAbortRef.current = null;
      }
    },
    [controls.mode, maxFileMb, maxPages, pushToast]
  );

  const handlePdfInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) void processPdfFile(file);
    e.target.value = '';
  };

  const handlePdfDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingPdf(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void processPdfFile(file);
  };

  const handleRunPdfHumanizer = async () => {
    if (!pdfFile || !pdfJob || !pdfPages.length) return;

    const editableBlocks = pdfPages
      .flatMap((p) => p.blocks)
      .filter((b) => !b.skipTransform && b.text.trim().length > 0)
      .map((b) => ({ id: b.id, text: b.text, kind: b.kind }));

    if (editableBlocks.length === 0) {
      setPdfError({
        code: 'NO_EDITABLE_TEXT',
        message:
          'No transformable body text blocks were detected (pages may be scanned images, headers/footers, or short labels). Toggle block selection below or upload a text-based PDF.',
      });
      return;
    }

    pdfAbortRef.current?.abort();
    const controller = new AbortController();
    pdfAbortRef.current = controller;

    setPdfProcessing(true);
    setPdfError(null);
    setPdfProgress({ percent: 5, label: `Transforming ${editableBlocks.length} text block(s)...` });

    try {
      const outcome = await api.transformHumanizerPdfBlocksStream(
        pdfJob.id,
        { blocks: editableBlocks, controls },
        {
          accessToken: pdfAccessToken,
          signal: controller.signal,
          onProgress: (ev) => {
            setPdfProgress({
              percent: Math.max(8, Math.min(82, Math.round(ev.percent * 0.85))),
              label: `Rewriting block ${ev.doneCount} of ${ev.total}...`,
            });
          },
        }
      );

      const transformedMap = new Map(outcome.results.map((r) => [r.id, r]));
      const mergedPages: HumanizerPdfPageAnalysis[] = pdfPages.map((p) => ({
        ...p,
        blocks: p.blocks.map((b) => {
          const hit = transformedMap.get(b.id);
          if (!hit) return b;
          return {
            ...b,
            transformedText: hit.transformedText,
            overflowWarning: hit.error,
          };
        }),
      }));

      setPdfProgress({ percent: 84, label: 'Reconstructing layout-preserving PDF...' });
      const { reconstructNaturalizedPdf } = await loadHumanizerPdfEngine();
      const rebuilt = await reconstructNaturalizedPdf(pdfFile.bytes, mergedPages, controls, {
        onProgress: (p, total) => {
          setPdfProgress({
            percent: 84 + Math.round((p / Math.max(1, total)) * 10),
            label: `Rebuilding page ${p} / ${total}...`,
          });
        },
      });

      setPdfPages(rebuilt.updatedPages);
      setPdfProcessedBytes(rebuilt.outputBytes);
      setPdfReport(rebuilt.report);
      setPdfViewMode('split');

      setPdfProgress({ percent: 96, label: 'Saving verified output to workspace...' });
      try {
        const saved = await api.saveProcessedHumanizerPdf(
          pdfJob.id,
          {
            bytes: rebuilt.outputBytes,
            report: rebuilt.report,
            pagesProcessed: rebuilt.report.pagesProcessed,
            warningsCount: rebuilt.report.warnings.length,
          },
          pdfAccessToken
        );
        if (saved?.job) setPdfJob(saved.job);
      } catch {
        // Keep locally generated PDF available immediately even if background server sync fails
        pushToast('info', 'PDF is ready to preview and download locally (workspace sync skipped).');
      }
      pushToast(
        rebuilt.report.overallStatus === 'verified' ? 'success' : 'info',
        rebuilt.report.overallStatus === 'verified'
          ? 'PDF humanized and layout verified.'
          : 'PDF humanized. Please review flagged warnings before sharing.'
      );
    } catch (err) {
      if (controller.signal.aborted) {
        setPdfError({ code: 'CANCELLED', message: 'PDF transformation cancelled. Original PDF preserved.' });
      } else {
        const e = err as Error & { code?: string };
        setPdfError({ code: e.code, message: e.message || 'PDF transformation failed.' });
      }
    } finally {
      setPdfProcessing(false);
      setPdfProgress(null);
      if (pdfAbortRef.current === controller) pdfAbortRef.current = null;
    }
  };

  const handleRebuildFromManualBlockEdits = async () => {
    if (!pdfFile || !pdfPages.length) return;
    setPdfProcessing(true);
    setPdfProgress({ percent: 40, label: 'Rebuilding PDF from block edits...' });
    try {
      const { reconstructNaturalizedPdf } = await loadHumanizerPdfEngine();
      const rebuilt = await reconstructNaturalizedPdf(pdfFile.bytes, pdfPages, controls, {
        onProgress: (p, total) => {
          setPdfProgress({
            percent: 40 + Math.round((p / Math.max(1, total)) * 50),
            label: `Rebuilding page ${p} / ${total}...`,
          });
        },
      });
      setPdfPages(rebuilt.updatedPages);
      setPdfProcessedBytes(rebuilt.outputBytes);
      setPdfReport(rebuilt.report);
      if (pdfJob) {
        try {
          const saved = await api.saveProcessedHumanizerPdf(
            pdfJob.id,
            {
              bytes: rebuilt.outputBytes,
              report: rebuilt.report,
              pagesProcessed: rebuilt.report.pagesProcessed,
              warningsCount: rebuilt.report.warnings.length,
            },
            pdfAccessToken
          );
          if (saved?.job) setPdfJob(saved.job);
        } catch {
          // Local rebuilt output stays usable even if server sync times out
        }
      }
      setPdfViewMode('split');
      pushToast('success', 'PDF rebuilt with your updated block wording.');
    } catch (err) {
      setPdfError({ message: err instanceof Error ? err.message : 'Rebuild failed.' });
    } finally {
      setPdfProcessing(false);
      setPdfProgress(null);
    }
  };

  const handleCancelPdf = () => {
    pdfAbortRef.current?.abort();
    if (pdfJob) {
      void api.cancelHumanizerJob(pdfJob.id, pdfAccessToken).catch(() => {});
    }
  };

  const downloadPdfKind = async (kind: 'original' | 'processed' | 'report') => {
    if (!pdfFile) return;
    if (kind === 'original') {
      triggerBlobDownload(
        new Blob([pdfFile.bytes.slice()], { type: 'application/pdf' }),
        sanitizeDownloadFilename(pdfFile.name, 'original', 'pdf')
      );
      return;
    }
    if (kind === 'processed' && pdfProcessedBytes) {
      triggerBlobDownload(
        new Blob([pdfProcessedBytes.slice()], { type: 'application/pdf' }),
        sanitizeDownloadFilename(pdfFile.name, 'humanized', 'pdf')
      );
      return;
    }
    if (kind === 'report' && pdfReport) {
      const reportText = buildPdfReportText(pdfFile.name, pdfReport);
      downloadTextAsTxt(reportText, sanitizeDownloadFilename(pdfFile.name, 'report', 'txt'));
      return;
    }
    // Fallback to server file if available
    if (pdfJob) {
      const qs = pdfAccessToken ? `?token=${encodeURIComponent(pdfAccessToken)}` : '';
      const headers: Record<string, string> = {};
      const t = getAuthToken();
      if (t) headers.Authorization = `Bearer ${t}`;
      const res = await fetch(`/api/humanizer/jobs/${encodeURIComponent(pdfJob.id)}/file/${kind}${qs}`, {
        credentials: 'include',
        headers,
      });
      if (res.ok) {
        const blob = await res.blob();
        const ext = kind === 'report' ? 'json' : 'pdf';
        const suffix = kind === 'report' ? 'report' : kind;
        triggerBlobDownload(blob, sanitizeDownloadFilename(pdfFile.name, suffix, ext));
      }
    }
  };

  const togglePdfFullscreen = () => {
    const el = pdfViewerStageRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      void el.requestFullscreen?.().then(() => setPdfFullscreen(true)).catch(() => {});
    } else {
      void document.exitFullscreen?.().then(() => setPdfFullscreen(false)).catch(() => {});
    }
  };

  const toggleBlockSkip = (pageNum: number, blockId: string) => {
    setPdfPages((prev) =>
      prev.map((p) =>
        p.pageNumber !== pageNum
          ? p
          : {
              ...p,
              blocks: p.blocks.map((b) =>
                b.id !== blockId ? b : { ...b, skipTransform: !b.skipTransform }
              ),
            }
      )
    );
  };

  const updateBlockTransformedText = (pageNum: number, blockId: string, val: string) => {
    setPdfPages((prev) =>
      prev.map((p) =>
        p.pageNumber !== pageNum
          ? p
          : {
              ...p,
              blocks: p.blocks.map((b) => (b.id !== blockId ? b : { ...b, transformedText: val })),
            }
      )
    );
  };

  const handleDeleteHistoryJob = async (jobId: string) => {
    try {
      await api.deleteHumanizerJob(jobId);
      setHistoryJobs((prev) => prev.filter((j) => j.id !== jobId));
      pushToast('success', 'Document job and temporary files deleted.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Could not delete job.');
    }
  };

  const inspectorContent = (
    <div className="flex flex-col h-full bg-[var(--aa-surface)]">
      <div className="px-4 py-3 border-b border-[var(--aa-border)] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <SlidersHorizontal className="w-4 h-4 text-[#7654F6] dark:text-[#A78BFA] shrink-0" />
          <span className="font-display text-xs font-semibold tracking-wide text-[var(--aa-text)] truncate">
            Transformation Controls
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setControls({ ...DEFAULT_HUMANIZER_CONTROLS })}
            title="Reset controls"
            className="p-1.5 rounded-md text-[var(--aa-muted)] hover:text-[var(--aa-text)] hover:bg-[var(--aa-hover)] cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setInspectorOpen(false);
              setMobileInspectorOpen(false);
            }}
            title="Close inspector"
            className="p-1.5 rounded-md text-[var(--aa-muted)] hover:text-[var(--aa-text)] hover:bg-[var(--aa-hover)] cursor-pointer"
          >
            <PanelRightClose className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5 text-xs">
        {/* Writing Modes (all 12) */}
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-[var(--aa-text)] tracking-tight">Writing Mode</h3>
            <span className="text-[11px] text-[var(--aa-muted)]">12 presets</span>
          </div>
          <div className="grid grid-cols-1 gap-1.5">
            {HUMANIZER_MODES.map((m) => {
              const active = controls.mode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => handleSelectMode(m.id)}
                  className={`text-left px-3 py-2 rounded-lg border transition-colors cursor-pointer ${
                    active
                      ? 'border-[#7654F6] bg-[#7654F6]/12 text-[var(--aa-text)]'
                      : 'border-[var(--aa-border)] hover:bg-[var(--aa-hover)] text-[var(--aa-muted)] hover:text-[var(--aa-text)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className={`font-medium ${active ? 'text-[#7654F6] dark:text-[#A78BFA]' : 'text-[var(--aa-text)]'}`}>
                      {m.label}
                    </span>
                    {active && <Check className="w-3.5 h-3.5 text-[#7654F6] dark:text-[#A78BFA] shrink-0" />}
                  </div>
                  <div className="text-[11px] text-[var(--aa-muted)] mt-0.5 leading-snug">{m.shortDesc}</div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Fine-tuned editorial selects */}
        <section className="space-y-3 pt-4 border-t border-[var(--aa-border)]">
          <h3 className="font-semibold text-[var(--aa-text)] tracking-tight">Style & Cadence</h3>
          <div className="grid grid-cols-2 gap-2.5">
            <label className="space-y-1">
              <span className="text-[11px] text-[var(--aa-muted)]">Target Tone</span>
              <select
                value={controls.targetTone}
                onChange={(e) => setControls((c) => ({ ...c, targetTone: e.target.value as HumanizerControls['targetTone'] }))}
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--aa-border)] bg-[var(--aa-bg)] text-[var(--aa-text)] text-xs focus:outline-none focus:border-[#7654F6]"
              >
                <option value="neutral">Neutral</option>
                <option value="warm">Warm</option>
                <option value="confident">Confident</option>
                <option value="objective">Objective</option>
                <option value="authoritative">Authoritative</option>
                <option value="expressive">Expressive</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[11px] text-[var(--aa-muted)]">Formality</span>
              <select
                value={controls.formality}
                onChange={(e) => setControls((c) => ({ ...c, formality: e.target.value as HumanizerControls['formality'] }))}
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--aa-border)] bg-[var(--aa-bg)] text-[var(--aa-text)] text-xs focus:outline-none focus:border-[#7654F6]"
              >
                <option value="casual">Casual</option>
                <option value="balanced">Balanced</option>
                <option value="formal">Formal</option>
                <option value="very_formal">Very Formal</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[11px] text-[var(--aa-muted)]">Readability</span>
              <select
                value={controls.readability}
                onChange={(e) => setControls((c) => ({ ...c, readability: e.target.value as HumanizerControls['readability'] }))}
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--aa-border)] bg-[var(--aa-bg)] text-[var(--aa-text)] text-xs focus:outline-none focus:border-[#7654F6]"
              >
                <option value="simple">Simple</option>
                <option value="standard">Standard</option>
                <option value="advanced">Advanced</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[11px] text-[var(--aa-muted)]">Sentence Variety</span>
              <select
                value={controls.sentenceComplexity}
                onChange={(e) =>
                  setControls((c) => ({ ...c, sentenceComplexity: e.target.value as HumanizerControls['sentenceComplexity'] }))
                }
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--aa-border)] bg-[var(--aa-bg)] text-[var(--aa-text)] text-xs focus:outline-none focus:border-[#7654F6]"
              >
                <option value="short">Short & crisp</option>
                <option value="varied">Varied rhythm</option>
                <option value="complex">Complex</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[11px] text-[var(--aa-muted)]">Paragraph Flow</span>
              <select
                value={controls.paragraphStructure}
                onChange={(e) =>
                  setControls((c) => ({ ...c, paragraphStructure: e.target.value as HumanizerControls['paragraphStructure'] }))
                }
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--aa-border)] bg-[var(--aa-bg)] text-[var(--aa-text)] text-xs focus:outline-none focus:border-[#7654F6]"
              >
                <option value="preserve">Preserve breaks</option>
                <option value="tighten">Tighten spacing</option>
                <option value="smooth_flow">Smooth transitions</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[11px] text-[var(--aa-muted)]">Vocabulary</span>
              <select
                value={controls.vocabularyLevel}
                onChange={(e) =>
                  setControls((c) => ({ ...c, vocabularyLevel: e.target.value as HumanizerControls['vocabularyLevel'] }))
                }
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--aa-border)] bg-[var(--aa-bg)] text-[var(--aa-text)] text-xs focus:outline-none focus:border-[#7654F6]"
              >
                <option value="everyday">Everyday</option>
                <option value="standard">Standard</option>
                <option value="elevated">Elevated</option>
              </select>
            </label>
          </div>
          <label className="block space-y-1">
            <span className="text-[11px] text-[var(--aa-muted)]">Output Length Target</span>
            <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[var(--aa-bg)] border border-[var(--aa-border)]">
              {(['shorter', 'similar', 'longer'] as const).map((len) => (
                <button
                  key={len}
                  type="button"
                  onClick={() => setControls((c) => ({ ...c, outputLength: len }))}
                  className={`py-1.5 rounded-md text-[11px] font-medium capitalize transition-colors cursor-pointer ${
                    controls.outputLength === len
                      ? 'bg-[#7654F6] text-white'
                      : 'text-[var(--aa-muted)] hover:text-[var(--aa-text)]'
                  }`}
                >
                  {len}
                </button>
              ))}
            </div>
          </label>
        </section>

        {/* Preservation Guards */}
        <section className="space-y-2 pt-4 border-t border-[var(--aa-border)]">
          <h3 className="font-semibold text-[var(--aa-text)] tracking-tight">Preservation Rules</h3>
          {(
            [
              ['preserveMeaning', 'Preserve original meaning & facts'],
              ['preserveCitations', 'Preserve citations, references & URLs'],
              ['preserveHeadings', 'Preserve document headings'],
              ['preserveBullets', 'Preserve bullet list structure'],
              ['preserveNumberedLists', 'Preserve numbered lists'],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="flex items-center justify-between gap-2 py-1 cursor-pointer select-none">
              <span className="text-[var(--aa-text)]/90">{label}</span>
              <input
                type="checkbox"
                checked={controls[key]}
                onChange={(e) => setControls((c) => ({ ...c, [key]: e.target.checked }))}
                className="w-4 h-4 accent-[#7654F6] rounded cursor-pointer"
              />
            </label>
          ))}
        </section>

        {/* Custom Instruction */}
        <section className="space-y-2 pt-4 border-t border-[var(--aa-border)]">
          <h3 className="font-semibold text-[var(--aa-text)] tracking-tight">Custom Instruction</h3>
          <textarea
            rows={3}
            maxLength={600}
            value={controls.customInstruction}
            onChange={(e) => setControls((c) => ({ ...c, customInstruction: e.target.value }))}
            placeholder="Describe how you want the writing refined..."
            className="w-full px-3 py-2 rounded-lg border border-[var(--aa-border)] bg-[var(--aa-bg)] text-[var(--aa-text)] placeholder:text-[var(--aa-subtle)] text-xs focus:outline-none focus:border-[#7654F6] resize-none"
          />
          <div className="flex flex-wrap gap-1.5">
            {QUICK_INSTRUCTIONS.map((tip) => (
              <button
                key={tip}
                type="button"
                onClick={() => setControls((c) => ({ ...c, customInstruction: tip }))}
                className="px-2 py-1 rounded-md border border-[var(--aa-border)] bg-[var(--aa-bg)] hover:border-[#7654F6]/60 text-[10px] text-[var(--aa-muted)] hover:text-[var(--aa-text)] transition-colors cursor-pointer"
              >
                {tip.replace(/\.$/, '')}
              </button>
            ))}
          </div>
        </section>

        {/* Privacy Notice */}
        <section className="p-3 rounded-lg border border-[var(--aa-border)] bg-[var(--aa-bg)]/80 space-y-1.5">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--aa-text)]">
            <ShieldCheck className="w-3.5 h-3.5 text-[#7654F6] dark:text-[#A78BFA]" />
            <span>Data Processing Notice</span>
          </div>
          <p className="text-[11px] text-[var(--aa-muted)] leading-relaxed">
            {status?.disclosure ||
              'Text submitted for transformation is processed server-side through the configured AI provider. Never submit confidential passwords or private keys.'}
          </p>
        </section>
      </div>
    </div>
  );

  const navItems: Array<{ id: StudioWorkspace; label: string; icon: typeof Sparkles }> = [
    { id: 'text', label: 'Text Humanizer', icon: FileText },
    { id: 'pdf', label: 'PDF Humanizer', icon: FileUp },
    { id: 'history', label: 'History', icon: History },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const renderProviderBadge = () => {
    if (statusLoading) {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] border border-[var(--aa-border)] text-[var(--aa-muted)]">
          <Loader2 className="w-3 h-3 animate-spin" />
          <span className="hidden sm:inline">Checking engine</span>
        </span>
      );
    }
    if (!status?.enabled) {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] border border-red-500/35 bg-red-500/10 text-red-500 dark:text-red-300">
          <AlertTriangle className="w-3 h-3" />
          <span>Disabled</span>
        </span>
      );
    }
    if (status.providerConfigured) {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
          <span className="hidden sm:inline">
            {status.activeProvider === 'builtin_free'
              ? 'Free Built-In Ready'
              : status.activeProvider === 'gemini'
                ? 'Gemini AI Ready'
                : 'AI Provider Ready'}
          </span>
          <span className="sm:hidden">Ready</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300">
        <AlertTriangle className="w-3 h-3" />
        <span>Provider Setup Required</span>
      </span>
    );
  };

  return (
    <div className="h-screen w-screen overflow-hidden flex bg-[var(--aa-bg)] text-[var(--aa-text)]">
      {/* Left Desktop Navigation Rail */}
      <aside className="hidden md:flex flex-col w-56 shrink-0 border-r border-[var(--aa-border)] bg-[var(--aa-surface)]">
        <div className="h-14 px-4 border-b border-[var(--aa-border)] flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onNavigate({ page: 'home' })}
            className="flex items-center gap-2 cursor-pointer"
            title="Return to AAHORA Home"
          >
            <BrandLogo size="sm" />
          </button>
        </div>

        <div className="px-4 py-3 border-b border-[var(--aa-border)]">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#7654F6] dark:text-[#A78BFA]" />
            <span className="font-display text-xs font-bold tracking-tight text-[var(--aa-text)]">
              Humanizer Studio
            </span>
          </div>
          <p className="text-[11px] text-[var(--aa-muted)] mt-0.5 leading-snug">
            Editorial rewriting &amp; layout-aware PDF naturalization
          </p>
        </div>

        <nav className="flex-1 p-2.5 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = workspace === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setWorkspace(item.id)}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#7654F6]/15 text-[#7654F6] dark:text-[#A78BFA]'
                    : 'text-[var(--aa-muted)] hover:bg-[var(--aa-hover)] hover:text-[var(--aa-text)]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-2.5 border-t border-[var(--aa-border)] space-y-1">
          <button
            type="button"
            onClick={() => onNavigate({ page: 'pdf-studio' })}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs text-[var(--aa-muted)] hover:text-[var(--aa-text)] hover:bg-[var(--aa-hover)] cursor-pointer"
          >
            <PenTool className="w-3.5 h-3.5" />
            <span>Open PDF Studio</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate({ page: 'tools', category: 'all' })}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs text-[var(--aa-muted)] hover:text-[var(--aa-text)] hover:bg-[var(--aa-hover)] cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to All Tools</span>
          </button>
        </div>
      </aside>

      {/* Center Column */}
      <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
        {/* Studio Top Toolbar */}
        <header className="h-14 px-3 sm:px-5 border-b border-[var(--aa-border)] bg-[var(--aa-surface)] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => onNavigate({ page: 'home' })}
              aria-label="Back to home"
              className="md:hidden p-1.5 rounded-lg text-[var(--aa-muted)] hover:text-[var(--aa-text)] hover:bg-[var(--aa-hover)] cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <div className="font-display text-sm font-semibold text-[var(--aa-text)] truncate">
                {workspace === 'text' && 'Text Humanizer'}
                {workspace === 'pdf' && 'PDF Document Naturalizer'}
                {workspace === 'history' && 'Job History'}
                {workspace === 'settings' && 'Workspace Limits & Privacy'}
              </div>
              <div className="hidden sm:block text-[11px] text-[var(--aa-muted)] truncate">
                {HUMANIZER_MODES.find((m) => m.id === controls.mode)?.label} · {controls.formality.replace('_', ' ')} ·{' '}
                {controls.targetTone}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {renderProviderBadge()}
            {workspace === 'text' && (
              <div className="hidden sm:flex items-center border-l border-[var(--aa-border)] pl-2 gap-0.5">
                <button
                  type="button"
                  onClick={handleUndo}
                  disabled={!undoStack.length}
                  title="Undo"
                  className="p-1.5 rounded-md text-[var(--aa-muted)] hover:text-[var(--aa-text)] hover:bg-[var(--aa-hover)] disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                >
                  <Undo2 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={handleRedo}
                  disabled={!redoStack.length}
                  title="Redo"
                  className="p-1.5 rounded-md text-[var(--aa-muted)] hover:text-[var(--aa-text)] hover:bg-[var(--aa-hover)] disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                >
                  <Redo2 className="w-4 h-4" />
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label="Toggle theme"
              className="p-1.5 rounded-lg text-[var(--aa-muted)] hover:text-[var(--aa-text)] hover:bg-[var(--aa-hover)] cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => {
                if (window.innerWidth < 1024) setMobileInspectorOpen(true);
                else setInspectorOpen((v) => !v);
              }}
              aria-label="Toggle transformation controls"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--aa-border)] hover:bg-[var(--aa-hover)] text-xs font-medium text-[var(--aa-text)] cursor-pointer"
            >
              {inspectorOpen ? <PanelRightClose className="w-3.5 h-3.5 hidden lg:block" /> : <PanelRightOpen className="w-3.5 h-3.5 hidden lg:block" />}
              <SlidersHorizontal className="w-3.5 h-3.5 lg:hidden" />
              <span className="hidden sm:inline">Controls</span>
            </button>
          </div>
        </header>

        {/* Mobile Workspace Tab Bar */}
        <div className="md:hidden flex border-b border-[var(--aa-border)] bg-[var(--aa-surface)] overflow-x-auto shrink-0">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = workspace === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setWorkspace(item.id)}
                className={`flex-1 min-w-[84px] flex items-center justify-center gap-1.5 py-2.5 text-[11px] font-medium border-b-2 transition-colors cursor-pointer ${
                  active
                    ? 'border-[#7654F6] text-[#7654F6] dark:text-[#A78BFA]'
                    : 'border-transparent text-[var(--aa-muted)]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.id === 'text' ? 'Text' : item.id === 'pdf' ? 'PDF' : item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Provider Setup Notice if unconfigured */}
        {!statusLoading && status && !status.providerConfigured && (workspace === 'text' || workspace === 'pdf') && (
          <div className="px-4 py-2.5 border-b border-amber-500/30 bg-amber-500/10 flex items-center justify-between gap-3 text-xs shrink-0">
            <div className="flex items-center gap-2 text-amber-800 dark:text-amber-200 min-w-0">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span className="truncate sm:whitespace-normal">
                <strong>Engine temporarily unavailable:</strong> Click Recheck to connect to the built-in free rewriting engine.
              </span>
            </div>
            <button
              type="button"
              onClick={() => void fetchStatus()}
              className="px-2.5 py-1 rounded-md border border-amber-500/40 text-amber-800 dark:text-amber-200 hover:bg-amber-500/15 text-[11px] font-medium shrink-0 cursor-pointer"
            >
              Recheck
            </button>
          </div>
        )}

        {/* Toast Bar */}
        {toast && (
          <div
            role="status"
            className={`fixed bottom-5 right-5 z-[100] max-w-sm px-4 py-3 rounded-xl border shadow-xl flex items-center gap-2.5 text-xs font-medium backdrop-blur-md ${
              toast.kind === 'success'
                ? 'border-emerald-500/40 bg-emerald-950/90 text-emerald-100'
                : toast.kind === 'error'
                  ? 'border-red-500/40 bg-red-950/90 text-red-100'
                  : 'border-[#7654F6]/40 bg-[#17102B]/95 text-[#F8F7FF]'
            }`}
          >
            {toast.kind === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
            ) : toast.kind === 'error' ? (
              <AlertTriangle className="w-4 h-4 shrink-0 text-red-400" />
            ) : (
              <Info className="w-4 h-4 shrink-0 text-[#A78BFA]" />
            )}
            <span>{toast.message}</span>
            <button type="button" onClick={() => setToast(null)} className="ml-1 opacity-70 hover:opacity-100 cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Main Workspace Body */}
        <div className="flex-1 overflow-y-auto">
          {/* ==================== WORKSPACE A: TEXT HUMANIZER ==================== */}
          {workspace === 'text' && (
            <div className="h-full flex flex-col">
              {/* Editor Action Ribbon */}
              <div className="px-4 py-2.5 border-b border-[var(--aa-border)] bg-[var(--aa-bg)] flex flex-wrap items-center justify-between gap-2 shrink-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handlePasteInput}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--aa-border)] hover:bg-[var(--aa-hover)] text-xs text-[var(--aa-text)] cursor-pointer"
                  >
                    <ClipboardPaste className="w-3.5 h-3.5 text-[var(--aa-muted)]" />
                    <span>Paste</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => updateInputWithHistory(SAMPLE_TEXT)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--aa-border)] hover:bg-[var(--aa-hover)] text-xs text-[var(--aa-text)] cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5 text-[var(--aa-muted)]" />
                    <span>Sample</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      updateInputWithHistory('');
                      setOutputText('');
                      setOriginalSnapshot('');
                      setTextIntegrity(null);
                      setTextError(null);
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--aa-border)] hover:bg-[var(--aa-hover)] text-xs text-[var(--aa-muted)] hover:text-[var(--aa-text)] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Clear</span>
                  </button>
                  {selectedSlice && (
                    <button
                      type="button"
                      onClick={() => setTransformScope((s) => (s === 'selection' ? 'full' : 'selection'))}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium cursor-pointer ${
                        transformScope === 'selection'
                          ? 'border-[#7654F6] bg-[#7654F6]/15 text-[#7654F6] dark:text-[#A78BFA]'
                          : 'border-[var(--aa-border)] text-[var(--aa-muted)]'
                      }`}
                    >
                      <span>{transformScope === 'selection' ? `Selection (${selectedSlice.text.length} ch)` : 'Transform Selection'}</span>
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {textProcessing ? (
                    <button
                      type="button"
                      onClick={handleCancelText}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-red-500/40 bg-red-500/10 text-red-600 dark:text-red-300 text-xs font-semibold cursor-pointer"
                    >
                      <Square className="w-3 h-3 fill-current" />
                      <span>Cancel</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleTransformText()}
                      disabled={!inputText.trim()}
                      className="inline-flex items-center gap-2 px-4 py-1.5 rounded-lg bg-[#7654F6] hover:bg-[#6644E8] disabled:opacity-45 text-white text-xs font-semibold transition-colors cursor-pointer disabled:cursor-not-allowed shadow-sm shadow-[#7654F6]/30"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Humanize Text</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Live progress bar */}
              {textProgress && (
                <div className="px-4 py-2 border-b border-[var(--aa-border)] bg-[#7654F6]/8 shrink-0 space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-[var(--aa-text)]">
                    <span className="flex items-center gap-1.5">
                      <Loader2 className="w-3 h-3 animate-spin text-[#7654F6] dark:text-[#A78BFA]" />
                      {textProgress.label}
                    </span>
                    <span className="font-mono tabular-nums">{textProgress.percent}%</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-[var(--aa-border)] overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-[#7654F6] to-[#F09BCB] transition-all duration-300"
                      style={{ width: `${textProgress.percent}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Error banner */}
              {textError && (
                <div className="px-4 py-2.5 border-b border-red-500/30 bg-red-500/10 flex items-center justify-between gap-3 text-xs text-red-700 dark:text-red-200 shrink-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>{textError.message}</span>
                  </div>
                  <button type="button" onClick={() => setTextError(null)} className="opacity-70 hover:opacity-100 cursor-pointer">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Split Editor Surface */}
              <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-[var(--aa-border)] overflow-y-auto lg:overflow-hidden">
                {/* Input Pane */}
                <div className="flex flex-col min-h-[280px] lg:min-h-0 lg:h-full">
                  <div className="px-4 py-2 border-b border-[var(--aa-border)] flex items-center justify-between gap-2 text-[11px] text-[var(--aa-muted)] bg-[var(--aa-surface)]/50">
                    <span className="font-semibold text-[var(--aa-text)]">Original Source</span>
                    <span className="font-mono tabular-nums">
                      {inputStats.words} w · {inputStats.characters.toLocaleString()}/{maxTextChars.toLocaleString()} ch · {inputStats.paragraphs} ¶ · {inputStats.readingTimeMinutes > 0 ? `${inputStats.readingTimeMinutes} min read` : '0 min'}
                    </span>
                  </div>
                  <textarea
                    ref={inputTextareaRef}
                    value={inputText}
                    onChange={(e) => {
                      updateInputWithHistory(e.target.value);
                      if (textError) setTextError(null);
                    }}
                    onSelect={captureTextareaSelection}
                    placeholder="Paste or type your article, report, email, or academic draft here. Select a specific passage if you only want to transform part of it."
                    className="flex-1 w-full p-5 bg-transparent text-[var(--aa-text)] placeholder:text-[var(--aa-subtle)] text-[14px] leading-relaxed focus:outline-none resize-none font-sans"
                  />
                </div>

                {/* Output & Comparison Pane */}
                <div className="flex flex-col min-h-[300px] lg:min-h-0 lg:h-full">
                  <div className="px-4 py-1.5 border-b border-[var(--aa-border)] flex flex-wrap items-center justify-between gap-2 bg-[var(--aa-surface)]/50">
                    <div className="flex items-center gap-1">
                      {(
                        [
                          ['split', 'Clean Output'],
                          ['diff', 'Word Diff'],
                          ['paragraphs', 'Paragraph Review'],
                        ] as const
                      ).map(([id, label]) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => setTextView(id)}
                          className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                            textView === id
                              ? 'bg-[#7654F6]/15 text-[#7654F6] dark:text-[#A78BFA]'
                              : 'text-[var(--aa-muted)] hover:text-[var(--aa-text)]'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void handleCopyOutput()}
                        disabled={!outputText}
                        title="Copy output"
                        className="p-1.5 rounded-md text-[var(--aa-muted)] hover:text-[var(--aa-text)] hover:bg-[var(--aa-hover)] disabled:opacity-35 cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => outputText && downloadTextAsTxt(outputText, 'aahora-humanized.txt')}
                        disabled={!outputText}
                        className="px-2 py-1 rounded-md border border-[var(--aa-border)] text-[10px] font-medium text-[var(--aa-text)] hover:bg-[var(--aa-hover)] disabled:opacity-35 cursor-pointer"
                      >
                        TXT
                      </button>
                      <button
                        type="button"
                        onClick={() => outputText && void downloadTextAsDocx(outputText, 'aahora-humanized.docx')}
                        disabled={!outputText}
                        className="px-2 py-1 rounded-md border border-[var(--aa-border)] text-[10px] font-medium text-[var(--aa-text)] hover:bg-[var(--aa-hover)] disabled:opacity-35 cursor-pointer"
                      >
                        DOCX
                      </button>
                      <button
                        type="button"
                        onClick={() => outputText && void downloadTextAsPdf(outputText, 'aahora-humanized.pdf')}
                        disabled={!outputText}
                        className="px-2 py-1 rounded-md border border-[var(--aa-border)] text-[10px] font-medium text-[var(--aa-text)] hover:bg-[var(--aa-hover)] disabled:opacity-35 cursor-pointer"
                      >
                        PDF
                      </button>
                    </div>
                  </div>

                  {/* Output Content Area */}
                  <div className="flex-1 overflow-y-auto p-5">
                    {!outputText ? (
                      <div className="h-full min-h-[200px] flex flex-col items-center justify-center text-center space-y-2.5 text-[var(--aa-muted)]">
                        <div className="w-11 h-11 rounded-xl border border-[var(--aa-border)] bg-[var(--aa-surface)] flex items-center justify-center text-[#7654F6] dark:text-[#A78BFA]">
                          <GitCompare className="w-5 h-5" />
                        </div>
                        <div className="text-xs font-medium text-[var(--aa-text)]">Ready to refine your prose</div>
                        <p className="text-[11px] max-w-xs leading-relaxed">
                          Choose a writing mode and controls on the right, then click <strong>Humanize Text</strong> to inspect side-by-side results, word diffs, and integrity checks.
                        </p>
                      </div>
                    ) : textView === 'diff' ? (
                      <div className="text-[14px] leading-relaxed whitespace-pre-wrap font-sans">
                        {wordDiff.map((part, i) => (
                          <span
                            key={i}
                            className={
                              part.added
                                ? 'bg-emerald-500/20 text-emerald-800 dark:text-emerald-200 rounded px-0.5'
                                : part.removed
                                  ? 'bg-red-500/20 text-red-700 dark:text-red-300 line-through rounded px-0.5 opacity-80'
                                  : 'text-[var(--aa-text)]'
                            }
                          >
                            {part.value}
                          </span>
                        ))}
                      </div>
                    ) : textView === 'paragraphs' ? (
                      <div className="space-y-4">
                        <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--aa-border)]">
                          <span className="text-[11px] text-[var(--aa-muted)]">
                            Review each paragraph change and accept or restore the original.
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setOutputText(originalSnapshot);
                                pushToast('info', 'Restored original source text.');
                              }}
                              className="px-2 py-1 rounded-md border border-[var(--aa-border)] text-[11px] text-[var(--aa-muted)] hover:text-[var(--aa-text)] cursor-pointer"
                            >
                              Restore All
                            </button>
                            <button
                              type="button"
                              onClick={handleApplyParagraphDecisions}
                              className="px-2.5 py-1 rounded-md bg-[#7654F6] text-white text-[11px] font-medium cursor-pointer"
                            >
                              Apply Selection
                            </button>
                          </div>
                        </div>
                        {paragraphDiffs.map((p) => {
                          const decision = acceptedParagraphs[p.index] || 'accepted';
                          return (
                            <div
                              key={p.index}
                              className={`p-3 rounded-lg border text-xs space-y-2 ${
                                decision === 'rejected'
                                  ? 'border-amber-500/35 bg-amber-500/5'
                                  : 'border-[var(--aa-border)] bg-[var(--aa-surface)]/40'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-mono text-[10px] text-[var(--aa-muted)]">
                                  Paragraph {p.index + 1} · {p.changed ? 'Modified' : 'Unchanged'}
                                </span>
                                {p.changed && (
                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => setAcceptedParagraphs((m) => ({ ...m, [p.index]: 'accepted' }))}
                                      className={`px-2 py-0.5 rounded text-[10px] font-medium cursor-pointer ${
                                        decision === 'accepted'
                                          ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                                          : 'text-[var(--aa-muted)] hover:text-[var(--aa-text)]'
                                      }`}
                                    >
                                      Accept
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setAcceptedParagraphs((m) => ({ ...m, [p.index]: 'rejected' }))}
                                      className={`px-2 py-0.5 rounded text-[10px] font-medium cursor-pointer ${
                                        decision === 'rejected'
                                          ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                                          : 'text-[var(--aa-muted)] hover:text-[var(--aa-text)]'
                                      }`}
                                    >
                                      Keep Original
                                    </button>
                                  </div>
                                )}
                              </div>
                              {p.changed && (
                                <p className="text-[11px] text-[var(--aa-muted)] line-through leading-relaxed">{p.original}</p>
                              )}
                              <p className="text-[13px] text-[var(--aa-text)] leading-relaxed">
                                {decision === 'rejected' ? p.original : p.transformed}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <textarea
                        value={outputText}
                        onChange={(e) => setOutputText(e.target.value)}
                        className="w-full h-full min-h-[240px] bg-transparent text-[var(--aa-text)] text-[14px] leading-relaxed focus:outline-none resize-none font-sans"
                      />
                    )}
                  </div>

                  {/* Output Integrity Footer */}
                  {outputText && (
                    <div className="px-4 py-2 border-t border-[var(--aa-border)] bg-[var(--aa-surface)]/50 flex flex-wrap items-center justify-between gap-2 text-[11px] shrink-0">
                      <div className="flex flex-wrap items-center gap-3 text-[var(--aa-muted)] font-mono tabular-nums">
                        <span>{outputStats.words} w</span>
                        <span>{outputStats.readingTimeMinutes > 0 ? `${outputStats.readingTimeMinutes} min read` : '0 min'}</span>
                        {diffStats && (
                          <span className="text-[#7654F6] dark:text-[#A78BFA]">
                            +{diffStats.addedLines} / -{diffStats.removedLines} lines
                          </span>
                        )}
                        {textMeta && <span>{formatDuration(textMeta.durationMs)}</span>}
                      </div>
                      {textIntegrity && (
                        <span
                          className={`inline-flex items-center gap-1 font-medium ${
                            textIntegrity.status === 'passed'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : textIntegrity.status === 'review'
                                ? 'text-amber-600 dark:text-amber-300'
                                : 'text-red-600 dark:text-red-400'
                          }`}
                        >
                          {textIntegrity.status === 'passed' ? (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          ) : (
                            <AlertTriangle className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {textIntegrity.status === 'passed'
                              ? 'Facts & citations intact'
                              : `${textIntegrity.warnings.length} integrity note(s)`}
                          </span>
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ==================== WORKSPACE B: PDF HUMANIZER ==================== */}
          {workspace === 'pdf' && (
            <div className="h-full flex flex-col">
              <input
                ref={pdfInputRef}
                type="file"
                accept="application/pdf,.pdf"
                onChange={handlePdfInputChange}
                className="hidden"
              />

              {!pdfFile ? (
                <div className="flex-1 flex items-center justify-center p-6">
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDraggingPdf(true);
                    }}
                    onDragLeave={() => setIsDraggingPdf(false)}
                    onDrop={handlePdfDrop}
                    className={`w-full max-w-2xl p-10 rounded-2xl border-2 border-dashed transition-colors text-center space-y-5 ${
                      isDraggingPdf
                        ? 'border-[#7654F6] bg-[#7654F6]/10'
                        : 'border-[var(--aa-border)] bg-[var(--aa-surface)]/50'
                    }`}
                  >
                    <div className="w-14 h-14 mx-auto rounded-2xl bg-[#7654F6]/15 border border-[#7654F6]/30 flex items-center justify-center text-[#7654F6] dark:text-[#A78BFA]">
                      {pdfAnalyzing ? <Loader2 className="w-7 h-7 animate-spin" /> : <Upload className="w-7 h-7" />}
                    </div>
                    <div className="space-y-1.5">
                      <h2 className="font-display text-xl font-semibold text-[var(--aa-text)]">
                        {pdfAnalyzing ? 'Analyzing document layout...' : 'Upload a PDF to naturalize'}
                      </h2>
                      <p className="text-xs text-[var(--aa-muted)] max-w-md mx-auto leading-relaxed">
                        Supports up to <strong>{maxPages} pages</strong> ({maxFileMb} MB max). Original page size, orientation, images, logos, tables, headers, footers, and page numbers are preserved via layout-aware text replacement.
                      </p>
                    </div>
                    {pdfProgress && (
                      <div className="max-w-sm mx-auto space-y-1.5">
                        <div className="flex items-center justify-between text-[11px] text-[var(--aa-muted)]">
                          <span>{pdfProgress.label}</span>
                          <span className="font-mono">{pdfProgress.percent}%</span>
                        </div>
                        <div className="h-1.5 rounded-full bg-[var(--aa-border)] overflow-hidden">
                          <div
                            className="h-full bg-gradient-to-r from-[#7654F6] to-[#F09BCB] transition-all"
                            style={{ width: `${pdfProgress.percent}%` }}
                          />
                        </div>
                      </div>
                    )}
                    {pdfError && (
                      <div className="max-w-md mx-auto p-3 rounded-lg border border-red-500/35 bg-red-500/10 text-xs text-red-700 dark:text-red-200 flex items-start gap-2 text-left">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>{pdfError.message}</span>
                      </div>
                    )}
                    {pdfAnalyzing ? (
                      <div className="flex flex-wrap items-center justify-center gap-3">
                        <button
                          type="button"
                          onClick={handleCancelPdf}
                          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-red-500/40 bg-red-500/10 text-red-600 dark:text-red-300 text-xs font-semibold cursor-pointer"
                        >
                          <Square className="w-3 h-3 fill-current" />
                          <span>Cancel</span>
                        </button>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center justify-center gap-3">
                        <button
                          type="button"
                          onClick={() => pdfInputRef.current?.click()}
                          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#7654F6] hover:bg-[#6644E8] text-white text-xs font-semibold cursor-pointer shadow-sm shadow-[#7654F6]/30"
                        >
                          <FileUp className="w-4 h-4" />
                          <span>Choose PDF Document</span>
                        </button>
                      </div>
                    )}
                    <div className="pt-2 flex flex-wrap justify-center gap-4 text-[11px] text-[var(--aa-muted)]">
                      <span className="flex items-center gap-1"><ShieldCheck className="w-3.5 h-3.5 text-[#7654F6]" /> %PDF structure validated</span>
                      <span className="flex items-center gap-1"><ScanSearch className="w-3.5 h-3.5 text-[#7654F6]" /> Scanned-page detection</span>
                      <span className="flex items-center gap-1"><FileCheck2 className="w-3.5 h-3.5 text-[#7654F6]" /> Originals never overwritten</span>
                    </div>
                  </div>
                </div>
              ) : (
                <>
                  {/* PDF Action Toolbar */}
                  <div className="px-4 py-2 border-b border-[var(--aa-border)] bg-[var(--aa-bg)] flex flex-wrap items-center justify-between gap-2 shrink-0">
                    <div className="flex items-center gap-2 min-w-0">
                      <FileText className="w-4 h-4 text-[#7654F6] dark:text-[#A78BFA] shrink-0" />
                      <span className="text-xs font-semibold text-[var(--aa-text)] truncate max-w-[200px]">{pdfFile.name}</span>
                      <span className="text-[11px] text-[var(--aa-muted)] font-mono hidden sm:inline">
                        {formatBytes(pdfFile.size)} · {pdfPages.length}p
                      </span>
                      <button
                        type="button"
                        onClick={() => pdfInputRef.current?.click()}
                        className="px-2 py-1 rounded border border-[var(--aa-border)] text-[11px] text-[var(--aa-muted)] hover:text-[var(--aa-text)] cursor-pointer"
                      >
                        Replace
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {/* View Toggle */}
                      <div className="inline-flex rounded-lg border border-[var(--aa-border)] bg-[var(--aa-surface)] p-0.5 text-[11px]">
                        {(
                          [
                            ['original', 'Original'],
                            ['processed', 'Processed'],
                            ['split', 'Compare'],
                          ] as const
                        ).map(([mode, label]) => (
                          <button
                            key={mode}
                            type="button"
                            disabled={mode !== 'original' && !pdfProcessedBytes}
                            onClick={() => setPdfViewMode(mode)}
                            className={`px-2 py-1 rounded-md font-medium cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                              pdfViewMode === mode
                                ? 'bg-[#7654F6] text-white'
                                : 'text-[var(--aa-muted)] hover:text-[var(--aa-text)]'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>

                      <button
                        type="button"
                        onClick={() => setShowBlocksDrawer((v) => !v)}
                        className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-medium cursor-pointer ${
                          showBlocksDrawer
                            ? 'border-[#7654F6] bg-[#7654F6]/15 text-[#7654F6] dark:text-[#A78BFA]'
                            : 'border-[var(--aa-border)] text-[var(--aa-text)] hover:bg-[var(--aa-hover)]'
                        }`}
                      >
                        Blocks ({activePageMeta?.blocks.length || 0})
                      </button>

                      {pdfProcessing ? (
                        <button
                          type="button"
                          onClick={handleCancelPdf}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-500/40 bg-red-500/10 text-red-600 dark:text-red-300 text-xs font-semibold cursor-pointer"
                        >
                          <Square className="w-3 h-3 fill-current" />
                          <span>Cancel</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleRunPdfHumanizer()}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#7654F6] hover:bg-[#6644E8] text-white text-xs font-semibold cursor-pointer shadow-sm shadow-[#7654F6]/30"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>Humanize PDF</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Progress / Error banners */}
                  {pdfProgress && (
                    <div className="px-4 py-2 border-b border-[var(--aa-border)] bg-[#7654F6]/8 shrink-0 space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="flex items-center gap-1.5">
                          <Loader2 className="w-3 h-3 animate-spin text-[#7654F6]" />
                          {pdfProgress.label}
                        </span>
                        <span className="font-mono">{pdfProgress.percent}%</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-[var(--aa-border)] overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-[#7654F6] to-[#F09BCB] transition-all"
                          style={{ width: `${pdfProgress.percent}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {pdfError && (
                    <div className="px-4 py-2 border-b border-red-500/30 bg-red-500/10 flex items-center justify-between gap-2 text-xs text-red-700 dark:text-red-200 shrink-0">
                      <span className="flex items-center gap-2"><AlertTriangle className="w-4 h-4 shrink-0" />{pdfError.message}</span>
                      <button type="button" onClick={() => setPdfError(null)} className="cursor-pointer"><X className="w-3.5 h-3.5" /></button>
                    </div>
                  )}

                  {/* Scanned / Needs OCR page alert */}
                  {activePageMeta?.isScannedLike && (
                    <div className="px-4 py-2 border-b border-amber-500/30 bg-amber-500/10 text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2 shrink-0">
                      <ScanSearch className="w-4 h-4 shrink-0" />
                      <span>
                        <strong>Page {activePageMeta.pageNumber} appears scanned / image-only (needs_ocr).</strong> Built-in OCR text replacement is not active on this server, so this page&apos;s original visual content is preserved verbatim.
                      </span>
                    </div>
                  )}

                  {/* Main PDF Stage */}
                  <div ref={pdfViewerStageRef} className="flex-1 min-h-0 flex overflow-hidden bg-[var(--aa-bg)]">
                    {/* Thumbnails Column */}
                    <aside className="hidden sm:flex flex-col w-28 shrink-0 border-r border-[var(--aa-border)] bg-[var(--aa-surface)] overflow-y-auto p-2 space-y-2">
                      {pdfPages.map((p) => {
                        const active = p.pageNumber === pdfActivePage;
                        return (
                          <button
                            key={p.pageNumber}
                            type="button"
                            onClick={() => setPdfActivePage(p.pageNumber)}
                            className={`w-full rounded-lg p-1 border transition-colors cursor-pointer ${
                              active
                                ? 'border-[#7654F6] bg-[#7654F6]/12'
                                : 'border-[var(--aa-border)] hover:border-[var(--aa-subtle)]'
                            }`}
                          >
                            {p.thumbnailDataUrl ? (
                              <img
                                src={p.thumbnailDataUrl}
                                alt={`Page ${p.pageNumber}`}
                                className="w-full rounded bg-white object-contain"
                              />
                            ) : (
                              <div className="h-20 rounded bg-[var(--aa-hover)] flex items-center justify-center text-[10px] text-[var(--aa-muted)]">
                                p.{p.pageNumber}
                              </div>
                            )}
                            <div className="mt-1 flex items-center justify-between px-0.5 text-[10px] text-[var(--aa-muted)]">
                              <span className="font-mono">{p.pageNumber}</span>
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${
                                  p.status === 'processed'
                                    ? 'bg-emerald-500'
                                    : p.status === 'needs_review'
                                      ? 'bg-amber-500'
                                      : 'bg-[var(--aa-subtle)]'
                                }`}
                                title={p.status}
                              />
                            </div>
                          </button>
                        );
                      })}
                    </aside>

                    {/* Preview Canvas & Optional Blocks Inspector */}
                    <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
                      <div className="flex-1 overflow-auto p-4 sm:p-6">
                        <div className={`mx-auto flex flex-col ${pdfViewMode === 'split' ? 'xl:flex-row' : ''} items-start justify-center gap-5`}>
                          {(pdfViewMode === 'original' || pdfViewMode === 'split') && (
                            <div className="space-y-2 max-w-full">
                              <div className="text-[11px] font-semibold text-[var(--aa-muted)] flex items-center justify-between">
                                <span>Original · Page {pdfActivePage}</span>
                                <span className="font-mono">{activePageMeta ? `${activePageMeta.width}×${activePageMeta.height}pt` : ''}</span>
                              </div>
                              <div className="rounded-lg overflow-auto border border-[var(--aa-border)] bg-white shadow-lg max-w-full">
                                <canvas ref={origCanvasRef} className="block max-w-full h-auto" />
                              </div>
                            </div>
                          )}
                          {(pdfViewMode === 'processed' || pdfViewMode === 'split') && pdfProcessedBytes && (
                            <div className="space-y-2 max-w-full">
                              <div className="text-[11px] font-semibold text-[#7654F6] dark:text-[#A78BFA] flex items-center justify-between">
                                <span>Humanized · Page {pdfActivePage}</span>
                                <span>Layout preserved</span>
                              </div>
                              <div className="rounded-lg overflow-auto border border-[#7654F6]/40 bg-white shadow-lg max-w-full">
                                <canvas ref={outCanvasRef} className="block max-w-full h-auto" />
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Validation Report Summary */}
                        {pdfReport && (
                          <div className="mt-6 max-w-4xl mx-auto p-4 rounded-xl border border-[var(--aa-border)] bg-[var(--aa-surface)] space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                {pdfReport.overallStatus === 'verified' ? (
                                  <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                                ) : (
                                  <AlertTriangle className="w-4 h-4 text-amber-500" />
                                )}
                                <span className="font-display text-xs font-semibold text-[var(--aa-text)]">
                                  Quality Validation Report — {pdfReport.overallStatus.replace('_', ' ').toUpperCase()}
                                </span>
                              </div>
                              <div className="flex flex-wrap gap-2 text-[11px] text-[var(--aa-muted)] font-mono">
                                <span>{pdfReport.blocksTransformed} transformed</span>
                                <span>{pdfReport.blocksSkipped} preserved</span>
                                {pdfReport.overflowCount > 0 && <span className="text-amber-500">{pdfReport.overflowCount} reflow</span>}
                              </div>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                              {pdfReport.checks.map((chk) => (
                                <div key={chk.id} className="p-2.5 rounded-lg border border-[var(--aa-border)] bg-[var(--aa-bg)] space-y-0.5">
                                  <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--aa-text)]">
                                    {chk.severity === 'ok' ? (
                                      <Check className="w-3.5 h-3.5 text-emerald-500" />
                                    ) : (
                                      <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
                                    )}
                                    <span>{chk.label}</span>
                                  </div>
                                  <div className="text-[10px] text-[var(--aa-muted)]">{chk.detail}</div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Collapsible Extracted Text Blocks Inspector */}
                      {showBlocksDrawer && activePageMeta && (
                        <div className="h-60 border-t border-[var(--aa-border)] bg-[var(--aa-surface)] flex flex-col shrink-0">
                          <div className="px-4 py-2 border-b border-[var(--aa-border)] flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-[var(--aa-text)]">
                              Page {activePageMeta.pageNumber} Text Blocks ({activePageMeta.blocks.length})
                            </span>
                            <div className="flex items-center gap-2">
                              {pdfProcessedBytes && (
                                <button
                                  type="button"
                                  onClick={() => void handleRebuildFromManualBlockEdits()}
                                  className="px-2.5 py-1 rounded-md bg-[#7654F6] text-white text-[11px] font-medium cursor-pointer"
                                >
                                  Rebuild PDF
                                </button>
                              )}
                              <button type="button" onClick={() => setShowBlocksDrawer(false)} className="text-[var(--aa-muted)] hover:text-[var(--aa-text)] cursor-pointer">
                                <X className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                          <div className="flex-1 overflow-y-auto p-3 space-y-2">
                            {activePageMeta.blocks.length === 0 ? (
                              <div className="text-xs text-[var(--aa-muted)] text-center py-8">No extractable text blocks found on this page.</div>
                            ) : (
                              activePageMeta.blocks.map((blk) => (
                                <div key={blk.id} className="p-2.5 rounded-lg border border-[var(--aa-border)] bg-[var(--aa-bg)] space-y-1.5 text-xs">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex items-center gap-2">
                                      <input
                                        type="checkbox"
                                        checked={!blk.skipTransform}
                                        onChange={() => toggleBlockSkip(activePageMeta.pageNumber, blk.id)}
                                        className="accent-[#7654F6] cursor-pointer"
                                      />
                                      <span className="font-mono text-[10px] text-[#7654F6] dark:text-[#A78BFA] uppercase">{blk.kind}</span>
                                      <span className="font-mono text-[10px] text-[var(--aa-muted)]">{blk.fontFamily} {blk.fontSize}pt</span>
                                      {blk.overflowWarning && (
                                        <span className="text-[10px] text-amber-500">Reflow note</span>
                                      )}
                                    </div>
                                    {blk.skipReason && blk.skipTransform && (
                                      <span className="text-[10px] text-[var(--aa-muted)]">{blk.skipReason}</span>
                                    )}
                                  </div>
                                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                    <div className="text-[11px] text-[var(--aa-muted)] leading-snug">{blk.text}</div>
                                    <textarea
                                      rows={2}
                                      value={blk.transformedText ?? ''}
                                      placeholder="Run Humanize PDF or edit wording manually..."
                                      onChange={(e) => updateBlockTransformedText(activePageMeta.pageNumber, blk.id, e.target.value)}
                                      className="px-2 py-1 rounded border border-[var(--aa-border)] bg-[var(--aa-surface)] text-[11px] text-[var(--aa-text)] focus:outline-none focus:border-[#7654F6] resize-none"
                                    />
                                  </div>
                                </div>
                              ))
                            )}
                          </div>
                        </div>
                      )}

                      {/* PDF Footer Navigation & Downloads */}
                      <div className="px-4 py-2 border-t border-[var(--aa-border)] bg-[var(--aa-surface)] flex flex-wrap items-center justify-between gap-2 shrink-0 text-xs">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={pdfActivePage <= 1}
                            onClick={() => setPdfActivePage((p) => Math.max(1, p - 1))}
                            className="p-1.5 rounded-md border border-[var(--aa-border)] disabled:opacity-35 cursor-pointer"
                          >
                            <ChevronLeft className="w-3.5 h-3.5" />
                          </button>
                          <span className="font-mono text-[11px] px-1.5">
                            {pdfActivePage} / {pdfPages.length}
                          </span>
                          <button
                            type="button"
                            disabled={pdfActivePage >= pdfPages.length}
                            onClick={() => setPdfActivePage((p) => Math.min(pdfPages.length, p + 1))}
                            className="p-1.5 rounded-md border border-[var(--aa-border)] disabled:opacity-35 cursor-pointer"
                          >
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>

                          <div className="hidden sm:flex items-center gap-1 pl-2 ml-1 border-l border-[var(--aa-border)]">
                            <button
                              type="button"
                              onClick={() => setPdfZoom((z) => Math.max(0.5, Number((z - 0.15).toFixed(2))))}
                              className="p-1.5 rounded-md hover:bg-[var(--aa-hover)] text-[var(--aa-muted)] cursor-pointer"
                              title="Zoom out"
                            >
                              <ZoomOut className="w-3.5 h-3.5" />
                            </button>
                            <span className="font-mono text-[11px] w-10 text-center">{Math.round(pdfZoom * 100)}%</span>
                            <button
                              type="button"
                              onClick={() => setPdfZoom((z) => Math.min(2.4, Number((z + 0.15).toFixed(2))))}
                              className="p-1.5 rounded-md hover:bg-[var(--aa-hover)] text-[var(--aa-muted)] cursor-pointer"
                              title="Zoom in"
                            >
                              <ZoomIn className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setPdfZoom(1.0)}
                              className="px-2 py-1 rounded-md hover:bg-[var(--aa-hover)] text-[10px] text-[var(--aa-muted)] cursor-pointer"
                            >
                              Fit
                            </button>
                            <button
                              type="button"
                              onClick={togglePdfFullscreen}
                              className="p-1.5 rounded-md hover:bg-[var(--aa-hover)] text-[var(--aa-muted)] cursor-pointer"
                              title="Fullscreen"
                            >
                              {pdfFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                            </button>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void downloadPdfKind('original')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--aa-border)] hover:bg-[var(--aa-hover)] text-[11px] cursor-pointer"
                          >
                            <Download className="w-3 h-3" />
                            <span>Original PDF</span>
                          </button>
                          <button
                            type="button"
                            disabled={!pdfReport}
                            onClick={() => void downloadPdfKind('report')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--aa-border)] hover:bg-[var(--aa-hover)] text-[11px] disabled:opacity-35 cursor-pointer"
                          >
                            <FileDown className="w-3 h-3" />
                            <span>Report</span>
                          </button>
                          <button
                            type="button"
                            disabled={!pdfProcessedBytes}
                            onClick={() => void downloadPdfKind('processed')}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#7654F6] hover:bg-[#6644E8] text-white text-[11px] font-semibold disabled:opacity-35 cursor-pointer"
                          >
                            <Download className="w-3 h-3" />
                            <span>Download PDF</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {/* ==================== WORKSPACE C: HISTORY ==================== */}
          {workspace === 'history' && (
            <div className="max-w-5xl mx-auto p-6 space-y-5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-semibold text-[var(--aa-text)]">Recent Document Jobs</h2>
                  <p className="text-xs text-[var(--aa-muted)] mt-0.5">
                    Temporary PDF files expire automatically after {status?.retentionMinutes ?? 60} minutes.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void fetchHistory()}
                  className="px-3 py-1.5 rounded-lg border border-[var(--aa-border)] text-xs hover:bg-[var(--aa-hover)] cursor-pointer"
                >
                  Refresh
                </button>
              </div>

              {!user && (
                <div className="p-4 rounded-xl border border-[var(--aa-border)] bg-[var(--aa-surface)] text-xs text-[var(--aa-muted)] flex items-center justify-between gap-4">
                  <span>Sign in to view and manage your private job history across sessions.</span>
                  <button
                    type="button"
                    onClick={() => onNavigate({ page: 'auth', mode: 'login' })}
                    className="px-3 py-1.5 rounded-lg bg-[#7654F6] text-white font-medium cursor-pointer shrink-0"
                  >
                    Sign In
                  </button>
                </div>
              )}

              {historyLoading ? (
                <div className="py-12 text-center text-xs text-[var(--aa-muted)] flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" /> Loading job history...
                </div>
              ) : historyJobs.length === 0 ? (
                <div className="py-16 text-center rounded-xl border border-[var(--aa-border)] bg-[var(--aa-surface)]/40 space-y-2">
                  <History className="w-6 h-6 mx-auto text-[var(--aa-muted)]" />
                  <div className="text-xs font-medium text-[var(--aa-text)]">No recent PDF jobs yet</div>
                  <p className="text-[11px] text-[var(--aa-muted)]">Upload a document in the PDF Humanizer tab to get started.</p>
                </div>
              ) : (
                <div className="rounded-xl border border-[var(--aa-border)] overflow-x-auto bg-[var(--aa-surface)]">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[var(--aa-border)] text-[11px] text-[var(--aa-muted)]">
                      <tr>
                        <th className="px-4 py-2.5 font-medium">Document</th>
                        <th className="px-4 py-2.5 font-medium">Pages</th>
                        <th className="px-4 py-2.5 font-medium">Mode</th>
                        <th className="px-4 py-2.5 font-medium">Status</th>
                        <th className="px-4 py-2.5 font-medium">Created</th>
                        <th className="px-4 py-2.5 font-medium text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--aa-border)]">
                      {historyJobs.map((j) => (
                        <tr key={j.id} className="hover:bg-[var(--aa-hover)]/50">
                          <td className="px-4 py-3 font-medium text-[var(--aa-text)]">{j.fileName}</td>
                          <td className="px-4 py-3 font-mono text-[var(--aa-muted)]">{j.pageCount}</td>
                          <td className="px-4 py-3 text-[var(--aa-muted)]">{j.mode.replace(/_/g, ' ')}</td>
                          <td className="px-4 py-3">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-medium ${
                                j.status === 'completed'
                                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                                  : j.status === 'failed'
                                    ? 'bg-red-500/15 text-red-600 dark:text-red-300'
                                    : 'bg-[#7654F6]/15 text-[#7654F6] dark:text-[#A78BFA]'
                              }`}
                            >
                              {j.status}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-[var(--aa-muted)] font-mono text-[11px]">
                            {new Date(j.createdAt).toLocaleString()}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => void handleDeleteHistoryJob(j.id)}
                              className="p-1.5 rounded hover:bg-red-500/15 text-[var(--aa-muted)] hover:text-red-500 cursor-pointer"
                              title="Delete job & files"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* ==================== WORKSPACE D: SETTINGS ==================== */}
          {workspace === 'settings' && (
            <div className="max-w-3xl mx-auto p-6 space-y-6">
              <div>
                <h2 className="font-display text-lg font-semibold text-[var(--aa-text)]">Workspace Limits &amp; Privacy</h2>
                <p className="text-xs text-[var(--aa-muted)] mt-0.5">
                  AI providers and secret API keys are configured exclusively on the server environment by the platform operator.
                </p>
              </div>

              <div className="rounded-xl border border-[var(--aa-border)] bg-[var(--aa-surface)] divide-y divide-[var(--aa-border)] text-xs">
                {[
                  ['AI Engine Status', status?.providerConfigured ? `${status.providerLabel} (${status.model})` : 'AAHORA Built-In Engine (Free · No API Key)'],
                  ['API Key Requirement', status?.activeProvider === 'builtin_free' || !status ? 'None — 100% free & built-in' : 'Server-side env key active'],
                  ['Maximum PDF Length', `${status?.maxPages ?? 25} pages per document`],
                  ['Maximum PDF File Size', `${status?.maxFileMb ?? 20} MB`],
                  ['Maximum Text Input', `${(status?.maxTextChars ?? 30_000).toLocaleString()} characters`],
                  ['Rate Limit', `${status?.rateLimitPerMin ?? 12} requests / minute`],
                  ['Temporary File Retention', `${status?.retentionMinutes ?? 60} minutes (auto-deleted)`],
                  ['Scanned PDF Handling', 'Automatic detection (needs_ocr flagging; original page preserved)'],
                  ['Sign-In Required', status?.requireAuth ? 'Yes' : 'No (guest jobs isolated with random access tokens)'],
                ].map(([label, val]) => (
                  <div key={label} className="px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
                    <span className="text-[var(--aa-muted)]">{label}</span>
                    <span className="font-medium text-[var(--aa-text)]">{val}</span>
                  </div>
                ))}
              </div>

              <div className="p-4 rounded-xl border border-[var(--aa-border)] bg-[var(--aa-surface)] space-y-2 text-xs">
                <div className="font-semibold text-[var(--aa-text)] flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#7654F6] dark:text-[#A78BFA]" />
                  <span>Privacy &amp; Editorial Integrity</span>
                </div>
                <p className="text-[var(--aa-muted)] leading-relaxed">
                  {status?.disclosure} AAHORA Humanizer Studio focuses strictly on semantic clarity, grammar, tone, natural flow, and layout-preserving document editing—never fabricating facts or presenting misleading bypass claims.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Desktop Right Inspector */}
      {inspectorOpen && (workspace === 'text' || workspace === 'pdf') && (
        <aside className="hidden lg:flex w-80 shrink-0 border-l border-[var(--aa-border)] overflow-hidden">
          {inspectorContent}
        </aside>
      )}

      {/* Mobile Inspector Drawer */}
      {mobileInspectorOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex justify-end bg-black/55 backdrop-blur-xs">
          <div className="w-full max-w-xs h-full shadow-2xl border-l border-[var(--aa-border)]">
            {inspectorContent}
          </div>
        </div>
      )}
    </div>
  );
}
