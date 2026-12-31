import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowUpRight,
  ArrowUpToLine,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Circle,
  Copy,
  Download,
  FilePlus,
  FilePlus2,
  FileText,
  GripVertical,
  Highlighter,
  Image as ImageIcon,
  ImageDown,
  Layers,
  Maximize2,
  MessageSquare,
  Minus,
  MousePointer2,
  PanelLeft,
  Pen,
  Pencil,
  PenTool,
  Printer,
  Redo2,
  Replace,
  RotateCw,
  Search,
  SlidersHorizontal,
  Square,
  Stamp,
  StickyNote,
  Strikethrough,
  TextCursorInput,
  Trash2,
  Type,
  Underline,
  Undo2,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { downloadBlob } from '../../lib/devUtils';
import { base64ToBytes, createSampleStudioPdf, shouldWatermarkPage } from '../../lib/pdfOperations';
import {
  buildTextEditPayload,
  captureBgPatchFromCanvas,
  cssFontFamily,
  extractPdfTextRuns,
  type ExtractedPdfTextRun,
} from '../../lib/pdfTextExtractor';
import type { getPdfJs } from '../../lib/pdfWorker';
import { useStudioStore } from '../../lib/studioStore';
import type { AppRoute, StudioDocument, StudioObject, StudioPoint, StudioToolMode } from '../../types/toolnova';
import { BrandEmblem, BrandLogo } from '../BrandLogo';
import { PdfWatermarkModal } from './PdfWatermarkModal';
import { SignatureModal } from './SignatureModal';

interface PdfStudioProps {
  onNavigate: (r: AppRoute) => void;
}

const TOOL_GROUPS: Array<Array<{ mode: StudioToolMode; label: string; icon: typeof MousePointer2 }>> = [
  [
    { mode: 'select', label: 'Select', icon: MousePointer2 },
    { mode: 'edit-text', label: 'Edit Text', icon: TextCursorInput },
    { mode: 'text', label: 'Add Text', icon: Type },
  ],
  [
    { mode: 'highlight', label: 'Highlight', icon: Highlighter },
    { mode: 'underline', label: 'Underline', icon: Underline },
    { mode: 'strikethrough', label: 'Strike', icon: Strikethrough },
  ],
  [
    { mode: 'pen', label: 'Pen', icon: Pen },
    { mode: 'marker', label: 'Marker', icon: Highlighter },
    { mode: 'rect', label: 'Rectangle', icon: Square },
    { mode: 'circle', label: 'Circle', icon: Circle },
    { mode: 'line', label: 'Line', icon: Minus },
    { mode: 'arrow', label: 'Arrow', icon: ArrowUpRight },
  ],
  [
    { mode: 'note', label: 'Note', icon: StickyNote },
    { mode: 'callout', label: 'Callout', icon: MessageSquare },
    { mode: 'stamp', label: 'Stamp', icon: Stamp },
    { mode: 'signature', label: 'Sign', icon: PenTool },
    { mode: 'image', label: 'Image', icon: ImageIcon },
  ],
  [
    { mode: 'form-text', label: 'Text Field', icon: Type },
    { mode: 'form-checkbox', label: 'Checkbox', icon: CheckSquare },
    { mode: 'form-dropdown', label: 'Dropdown', icon: ChevronDown },
  ],
];

const QUICK_COLORS = ['#111827', '#7654F6', '#0284C7', '#DC2626', '#16A34A', '#CA8A04'];
const STAMP_PRESETS = ['APPROVED', 'DRAFT', 'CONFIDENTIAL', 'PAID', 'REVIEWED', 'VOID', 'FINAL'];

function toolHintForMode(mode: StudioToolMode): string {
  if (mode === 'select') return 'Click any text to edit in place · drag shapes to move';
  if (mode === 'edit-text') return 'Click any PDF text line to edit right where it sits';
  if (mode === 'text') return 'Click anywhere on the page to place a text overlay';
  if (mode === 'rect' || mode === 'circle' || mode === 'highlight' || mode === 'line' || mode === 'arrow') {
    return `Drag across the page to draw ${mode}`;
  }
  if (mode === 'pen' || mode === 'marker') return 'Draw freehand directly on the page';
  if (mode === 'signature') return 'Click on the page to stamp your signature';
  if (mode === 'image') return 'Click on the page to place the selected image';
  if (mode === 'stamp') return 'Click on the page to apply the stamp';
  return 'Click on the page to insert this element';
}

function computeArrowHead(x1: number, y1: number, x2: number, y2: number, strokeW: number): string {
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const len = Math.max(8, strokeW * 4);
  const ax = x2 - len * Math.cos(angle - Math.PI / 6);
  const ay = y2 - len * Math.sin(angle - Math.PI / 6);
  const bx = x2 - len * Math.cos(angle + Math.PI / 6);
  const by = y2 - len * Math.sin(angle + Math.PI / 6);
  return `${x2},${y2} ${ax},${ay} ${bx},${by}`;
}

export function PdfStudio({ onNavigate }: PdfStudioProps) {
  const store = useStudioStore();
  const [showSigModal, setShowSigModal] = useState(false);
  const [showWatermarkModal, setShowWatermarkModal] = useState(false);
  const [showMobileInspector, setShowMobileInspector] = useState(false);
  const [showLeftSidebar, setShowLeftSidebar] = useState(true);
  const [showMobilePages, setShowMobilePages] = useState(false);
  const [leftTab, setLeftTab] = useState<'pages' | 'layers'>('pages');
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [renamingDocId, setRenamingDocId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [pageJumpDraft, setPageJumpDraft] = useState('');
  const [exporting, setExporting] = useState(false);
  const [toast, setToast] = useState('');
  const [searchMatches, setSearchMatches] = useState<string[]>([]);
  const [matchCursor, setMatchCursor] = useState(0);
  const [replaceText, setReplaceText] = useState('');
  const [showReplace, setShowReplace] = useState(false);
  const [thumbUrls, setThumbUrls] = useState<Record<string, string>>({});
  const [dragPageIdx, setDragPageIdx] = useState<number | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [dragState, setDragState] = useState<{
    kind: 'move' | 'resize' | 'move-text';
    objId: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
    undoRecorded: boolean;
  } | null>(null);
  const [drawShape, setDrawShape] = useState<{
    mode: 'rect' | 'circle' | 'highlight' | 'line' | 'arrow';
    start: StudioPoint;
    current: StudioPoint;
  } | null>(null);
  const [drawingPoints, setDrawingPoints] = useState<StudioPoint[] | null>(null);
  const [extractedRuns, setExtractedRuns] = useState<ExtractedPdfTextRun[]>([]);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [editingObjId, setEditingObjId] = useState<string | null>(null);
  const [renderingPage, setRenderingPage] = useState(false);

  const mainCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const inlineInputRef = useRef<HTMLInputElement | null>(null);
  const pendingCaretRef = useRef<{ offset: number; selectAll?: boolean } | null>(null);
  const inlineObjTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const openInputRef = useRef<HTMLInputElement | null>(null);
  const mergeInputRef = useRef<HTMLInputElement | null>(null);
  const imgInputRef = useRef<HTMLInputElement | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const loadPdfJs = async () => (await import('../../lib/pdfWorker')).getPdfJs();
  const pdfCacheRef = useRef<Record<string, Awaited<ReturnType<ReturnType<typeof getPdfJs>['getDocument']>['promise']>>>({});

  const activeDoc = useMemo(
    () => store.documents.find((d) => d.id === store.activeDocId) || null,
    [store.documents, store.activeDocId]
  );

  const activePage = useMemo(
    () => activeDoc?.pages.find((p) => p.id === store.activePageId) || activeDoc?.pages[0] || null,
    [activeDoc, store.activePageId]
  );

  const pageObjects = useMemo(
    () => (activeDoc && activePage ? activeDoc.objects.filter((o) => o.pageId === activePage.id) : []),
    [activeDoc, activePage]
  );

  const pageTextEdits = useMemo(
    () => (activeDoc && activePage ? (activeDoc.textEdits || []).filter((e) => e.pageId === activePage.id) : []),
    [activeDoc, activePage]
  );

  const selectedObj = useMemo(
    () => activeDoc?.objects.find((o) => o.id === store.selectedObjectId) || null,
    [activeDoc, store.selectedObjectId]
  );

  const selectedTextEdit = useMemo(
    () => (activeDoc?.textEdits || []).find((e) => e.id === store.selectedTextEditId) || null,
    [activeDoc, store.selectedTextEditId]
  );

  const canUndo = activeDoc ? (store.undoStack[activeDoc.id]?.length || 0) > 0 : false;
  const canRedo = activeDoc ? (store.redoStack[activeDoc.id]?.length || 0) > 0 : false;
  const totalEditCount = activeDoc ? activeDoc.objects.length + (activeDoc.textEdits?.length || 0) : 0;

  const displayW = activePage
    ? (Math.abs(activePage.rotation % 180) === 90 ? activePage.height : activePage.width)
    : 595.28;
  const displayH = activePage
    ? (Math.abs(activePage.rotation % 180) === 90 ? activePage.width : activePage.height)
    : 841.89;

  const notify = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(''), 2800);
  }, []);

  useEffect(() => {
    if (editingTextId && inlineInputRef.current) {
      const inp = inlineInputRef.current;
      inp.focus();
      const pending = pendingCaretRef.current;
      if (pending?.selectAll) {
        inp.select();
      } else if (pending && typeof pending.offset === 'number') {
        const pos = Math.max(0, Math.min(inp.value.length, pending.offset));
        inp.setSelectionRange(pos, pos);
      }
      pendingCaretRef.current = null;
    }
  }, [editingTextId]);

  useEffect(() => {
    if (editingObjId && inlineObjTextareaRef.current) {
      inlineObjTextareaRef.current.focus();
    }
  }, [editingObjId]);

  useEffect(() => {
    store.loadFromStorage();
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const fitToWidth = useCallback(() => {
    const vp = viewportRef.current;
    if (!vp || !displayW) return;
    const avail = Math.max(280, vp.clientWidth - 48);
    store.setZoom(Math.max(0.35, Math.min(2.2, avail / displayW)));
  }, [displayW, store]);

  // Keyboard shortcuts (Undo/Redo, Duplicate, Delete, Search, Save, Zoom, Arrow nudge, Escape)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput = target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
      const mod = e.metaKey || e.ctrlKey;

      if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault();
        store.persistActiveDoc().then(() => notify('Saved locally to browser storage.'));
        return;
      }
      if (mod && e.key.toLowerCase() === 'f' && activeDoc) {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }
      if (mod && (e.key === '=' || e.key === '+')) {
        e.preventDefault();
        store.setZoom(store.zoom + 0.15);
        return;
      }
      if (mod && e.key === '-') {
        e.preventDefault();
        store.setZoom(store.zoom - 0.15);
        return;
      }
      if (mod && e.key === '0') {
        e.preventDefault();
        store.setZoom(1);
        return;
      }
      if (inInput) return;

      if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        store.undo();
      } else if (mod && ((e.key.toLowerCase() === 'z' && e.shiftKey) || e.key.toLowerCase() === 'y')) {
        e.preventDefault();
        store.redo();
      } else if (mod && e.key.toLowerCase() === 'd' && store.selectedObjectId) {
        e.preventDefault();
        store.duplicateObject(store.selectedObjectId);
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && store.selectedObjectId) {
        e.preventDefault();
        store.deleteObject(store.selectedObjectId);
      } else if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key) && (selectedObj || selectedTextEdit)) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === 'ArrowRight' ? step : e.key === 'ArrowLeft' ? -step : 0;
        const dy = e.key === 'ArrowDown' ? step : e.key === 'ArrowUp' ? -step : 0;
        if (selectedObj) {
          store.updateObject(selectedObj.id, { x: Math.max(0, selectedObj.x + dx), y: Math.max(0, selectedObj.y + dy) });
        } else if (selectedTextEdit) {
          store.updateTextEdit(selectedTextEdit.id, { x: Math.max(0, selectedTextEdit.x + dx), y: Math.max(0, selectedTextEdit.y + dy) });
        }
      } else if (e.key === 'Escape') {
        setEditingTextId(null);
        setEditingObjId(null);
        setDrawShape(null);
        setDrawingPoints(null);
        store.setSelectedObject(null);
        store.setSelectedTextEdit(null);
        store.setToolMode('select');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeDoc, selectedObj, selectedTextEdit, store.selectedObjectId, store.zoom, notify]);

  const getPdfProxy = async (doc: StudioDocument, sourceDocId: string) => {
    const cacheKey = `${doc.id}:${sourceDocId}`;
    if (pdfCacheRef.current[cacheKey]) return pdfCacheRef.current[cacheKey];
    const b64 = doc.sources[sourceDocId];
    if (!b64) return null;
    const pdfjs = await loadPdfJs();
    const proxy = await pdfjs.getDocument({ data: base64ToBytes(b64) }).promise;
    pdfCacheRef.current[cacheKey] = proxy;
    return proxy;
  };

  // Render active PDF page at sharp Retina resolution & extract text runs
  useEffect(() => {
    if (!activeDoc || !activePage || !mainCanvasRef.current) return;
    let cancelled = false;
    const canvas = mainCanvasRef.current;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    const scale = store.zoom;

    const renderPage = async () => {
      setRenderingPage(true);
      try {
        if (activePage.isBlank || activePage.sourcePageIndex < 0) {
          const dpr = Math.min(2, window.devicePixelRatio || 1);
          canvas.width = Math.round(activePage.width * scale * dpr);
          canvas.height = Math.round(activePage.height * scale * dpr);
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          if (!cancelled) setExtractedRuns([]);
          return;
        }
        const proxy = await getPdfProxy(activeDoc, activePage.sourceDocId);
        if (!proxy || cancelled) return;
        const pdfPage = await proxy.getPage(activePage.sourcePageIndex + 1);
        if (cancelled) return;
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const viewport = pdfPage.getViewport({ scale: scale * dpr, rotation: activePage.rotation });
        canvas.width = Math.round(viewport.width);
        canvas.height = Math.round(viewport.height);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await pdfPage.render({ canvas, canvasContext: ctx, viewport }).promise;
        if (cancelled) return;
        const pdfjs = await loadPdfJs();
        const runs = await extractPdfTextRuns(pdfPage, pdfjs, canvas, activePage.rotation);
        if (!cancelled) setExtractedRuns(runs);
      } catch (err) {
        console.error('Page render error:', err);
      } finally {
        if (!cancelled) setRenderingPage(false);
      }
    };

    renderPage();
    return () => { cancelled = true; };
  }, [activeDoc?.id, activePage?.id, activePage?.rotation, store.zoom]);

  // Render left-panel thumbnails
  useEffect(() => {
    if (!activeDoc) return;
    let cancelled = false;
    const generateThumbs = async () => {
      const next: Record<string, string> = {};
      for (const p of activeDoc.pages) {
        if (cancelled) return;
        const thumbKey = `${p.id}-${p.rotation}`;
        if (thumbUrls[thumbKey]) {
          next[thumbKey] = thumbUrls[thumbKey];
          continue;
        }
        if (p.isBlank || p.sourcePageIndex < 0) {
          const c = document.createElement('canvas');
          c.width = 110;
          c.height = 148;
          const ctx = c.getContext('2d')!;
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, 110, 148);
          next[thumbKey] = c.toDataURL();
          continue;
        }
        try {
          const proxy = await getPdfProxy(activeDoc, p.sourceDocId);
          if (!proxy) continue;
          const page = await proxy.getPage(p.sourcePageIndex + 1);
          const vp = page.getViewport({ scale: 0.24, rotation: p.rotation });
          const c = document.createElement('canvas');
          c.width = vp.width;
          c.height = vp.height;
          const ctx = c.getContext('2d')!;
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, c.width, c.height);
          await page.render({ canvas: c, canvasContext: ctx, viewport: vp }).promise;
          next[thumbKey] = c.toDataURL();
        } catch {
          // Ignore thumbnail error
        }
      }
      if (!cancelled) setThumbUrls(next);
    };
    generateThumbs();
    return () => { cancelled = true; };
  }, [activeDoc?.id, activeDoc?.pages.length, activeDoc?.pages.map((p) => `${p.id}:${p.rotation}`).join(',')]);

  const activeSearchLower = store.searchQuery.trim().toLowerCase();

  // Text search across all pages
  const runSearch = async (jumpDelta?: number) => {
    if (!activeDoc || !activeSearchLower) {
      setSearchMatches([]);
      setMatchCursor(0);
      return;
    }
    if (jumpDelta !== undefined && searchMatches.length > 0) {
      const nextIdx = (matchCursor + jumpDelta + searchMatches.length) % searchMatches.length;
      setMatchCursor(nextIdx);
      store.setActivePage(searchMatches[nextIdx]);
      return;
    }
    const matchedIds: string[] = [];
    for (const p of activeDoc.pages) {
      if (p.isBlank || p.sourcePageIndex < 0) continue;
      const proxy = await getPdfProxy(activeDoc, p.sourceDocId);
      if (!proxy) continue;
      const page = await proxy.getPage(p.sourcePageIndex + 1);
      const tc = await page.getTextContent();
      const fullText = tc.items.map((it) => ('str' in it ? it.str : '')).join(' ').toLowerCase();
      if (fullText.includes(activeSearchLower)) matchedIds.push(p.id);
    }
    setSearchMatches(matchedIds);
    setMatchCursor(0);
    if (matchedIds[0]) {
      store.setActivePage(matchedIds[0]);
      notify(`Matched "${store.searchQuery.trim()}" on ${matchedIds.length} page(s).`);
    } else {
      notify(`No text matches for "${store.searchQuery.trim()}".`);
    }
  };

  // Realtime Find & Replace on active page using matched-font cover overlays
  const runReplaceOnPage = () => {
    const find = store.searchQuery.trim();
    if (!activePage || !find) {
      notify('Enter text to find first.');
      return;
    }
    const regex = new RegExp(find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    let count = 0;

    // Update existing textEdits on active page
    for (const ed of pageTextEdits) {
      if (regex.test(ed.text)) {
        const nextVal = ed.text.replace(regex, replaceText);
        const approxW = Math.max(ed.origWidth || 20, nextVal.length * ed.fontSize * 0.58 + 6);
        store.updateTextEdit(ed.id, { text: nextVal, width: Number(approxW.toFixed(1)) });
        count += 1;
      }
      regex.lastIndex = 0;
    }

    // Create textEdits for untouched extracted PDF lines
    for (const run of extractedRuns) {
      const already = pageTextEdits.some(
        (e) => Math.abs((e.origX ?? e.x) - run.x) < 2 && Math.abs((e.origY ?? e.y) - run.y) < 2 && e.origText === run.text
      );
      if (already) continue;
      if (regex.test(run.text)) {
        const payload = buildTextEditPayload(activePage.id, run, mainCanvasRef.current, { w: displayW, h: displayH });
        const nextVal = run.text.replace(regex, replaceText);
        const approxW = Math.max(payload.origWidth || 20, nextVal.length * payload.fontSize * 0.58 + 6);
        const id = store.upsertTextEdit({ ...payload, text: nextVal, width: Number(approxW.toFixed(1)) });
        store.updateTextEdit(id, { text: nextVal, width: Number(approxW.toFixed(1)) }, true);
        count += 1;
      }
      regex.lastIndex = 0;
    }

    notify(count > 0 ? `Replaced "${find}" in ${count} line(s) on this page.` : `No occurrences of "${find}" on this page.`);
  };

  const handleOpenFile = async (f: File | undefined) => {
    if (!f) return;
    if (!f.name.toLowerCase().endsWith('.pdf') && f.type !== 'application/pdf') {
      notify('Please select a valid PDF file.');
      return;
    }
    try {
      const bytes = new Uint8Array(await f.arrayBuffer());
      await store.openPdfBytes(f.name, bytes);
      notify(`Opened ${f.name}`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to open PDF.');
    }
  };

  const handleMergeFile = async (f: File | undefined) => {
    if (!f || !activeDoc) return;
    try {
      const bytes = new Uint8Array(await f.arrayBuffer());
      await store.mergePdfIntoActive(bytes);
      notify(`Merged ${f.name} into ${activeDoc.name}`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to merge PDF.');
    }
  };

  const handleLoadSample = async () => {
    const bytes = await createSampleStudioPdf();
    await store.openPdfBytes('AAHORA-Sample-Agreement.pdf', bytes);
    notify('Loaded multi-page sample PDF ready to edit.');
  };

  const handleImageUpload = (f: File | undefined) => {
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      store.setPendingImage(String(reader.result));
      store.setToolMode('image');
      notify('Click anywhere on the page to place the image.');
    };
    reader.readAsDataURL(f);
  };

  const handleExport = async (onlyCurrent = false) => {
    if (!activeDoc) return;
    setShowExportMenu(false);
    setExporting(true);
    try {
      const { name, bytes } = await store.exportActivePdf(onlyCurrent && activePage ? [activePage.id] : undefined);
      downloadBlob(
        new Blob([bytes as BlobPart], { type: 'application/pdf' }),
        onlyCurrent ? `page-${name}` : `edited-${name}`
      );
      notify(`Exported ${onlyCurrent ? 'selected page' : 'full PDF'} (${(bytes.byteLength / 1024).toFixed(1)} KB).`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setExporting(false);
    }
  };

  // WYSIWYG high-DPI PNG export of current page rendered from real exported PDF bytes
  const handleExportPng = async () => {
    if (!activeDoc || !activePage) return;
    setShowExportMenu(false);
    setExporting(true);
    try {
      const { name, bytes } = await store.exportActivePdf([activePage.id]);
      const pdfjs = await loadPdfJs();
      const loadingTask = pdfjs.getDocument({ data: bytes.slice() });
      const docProxy = await loadingTask.promise;
      const pdfPage = await docProxy.getPage(1);
      const vp = pdfPage.getViewport({ scale: 2 });
      const offscreen = document.createElement('canvas');
      offscreen.width = Math.round(vp.width);
      offscreen.height = Math.round(vp.height);
      const ctx = offscreen.getContext('2d')!;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, offscreen.width, offscreen.height);
      await pdfPage.render({ canvas: offscreen, canvasContext: ctx, viewport: vp }).promise;
      await loadingTask.destroy();
      const base = name.replace(/\.pdf$/i, '');
      const pageNum = activeDoc.pages.findIndex((p) => p.id === activePage.id) + 1;
      await new Promise<void>((resolve) => {
        offscreen.toBlob((blob) => {
          if (blob) downloadBlob(blob, `${base}-page-${pageNum}.png`);
          resolve();
        }, 'image/png');
      });
      notify(`Exported page ${pageNum} as high-res PNG.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'PNG export failed.');
    } finally {
      setExporting(false);
    }
  };

  const handleDropPdf = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingFile(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      if (file.type.startsWith('image/')) handleImageUpload(file);
      else handleOpenFile(file);
    }
  };

  const toPageCoords = (e: React.PointerEvent<HTMLDivElement>): StudioPoint => {
    const rect = stageRef.current!.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(displayW, (e.clientX - rect.left) / store.zoom)),
      y: Math.max(0, Math.min(displayH, (e.clientY - rect.top) / store.zoom)),
    };
  };

  const openTextRunForEditing = (
    run: ExtractedPdfTextRun,
    clickClientX?: number,
    selectAll = false
  ) => {
    if (!activePage) return;
    const payload = buildTextEditPayload(activePage.id, run, mainCanvasRef.current, { w: displayW, h: displayH });
    const id = store.upsertTextEdit(payload);
    if (selectAll) {
      pendingCaretRef.current = { offset: 0, selectAll: true };
    } else if (typeof clickClientX === 'number' && stageRef.current && run.width > 0) {
      const rect = stageRef.current.getBoundingClientRect();
      const clickPageX = (clickClientX - rect.left) / store.zoom;
      const ratio = Math.max(0, Math.min(1, (clickPageX - run.x) / run.width));
      pendingCaretRef.current = { offset: Math.round(ratio * run.text.length) };
    } else {
      pendingCaretRef.current = { offset: run.text.length };
    }
    setEditingObjId(null);
    setEditingTextId(id);
  };

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!activePage || !stageRef.current) return;
    if (e.target !== e.currentTarget && (store.toolMode === 'select' || store.toolMode === 'edit-text')) return;
    const pt = toPageCoords(e);

    if (store.toolMode === 'select' || store.toolMode === 'edit-text') {
      // Only remove unchanged edit if user explicitly clicks empty page canvas
      if (editingTextId) {
        const ed = (activeDoc?.textEdits || []).find((x) => x.id === editingTextId);
        if (
          ed &&
          ed.text === ed.origText &&
          Math.abs(ed.x - (ed.origX ?? ed.x)) < 0.5 &&
          Math.abs(ed.y - (ed.origY ?? ed.y)) < 0.5
        ) {
          store.deleteTextEdit(editingTextId);
        }
        setEditingTextId(null);
      }
      setEditingObjId(null);
      store.setSelectedObject(null);
      store.setSelectedTextEdit(null);
      return;
    }

    stageRef.current.setPointerCapture(e.pointerId);

    if (store.toolMode === 'pen' || store.toolMode === 'marker') {
      setDrawingPoints([pt]);
      return;
    }

    if (
      store.toolMode === 'rect' ||
      store.toolMode === 'circle' ||
      store.toolMode === 'highlight' ||
      store.toolMode === 'line' ||
      store.toolMode === 'arrow'
    ) {
      setDrawShape({ mode: store.toolMode, start: pt, current: pt });
      return;
    }

    const base: Omit<StudioObject, 'id'> = {
      pageId: activePage.id,
      type: store.toolMode,
      x: pt.x,
      y: pt.y,
      width: 140,
      height: 36,
      rotation: 0,
      opacity: 1,
      color: store.activeColor,
      fillColor: store.activeFillColor,
      strokeWidth: store.activeStrokeWidth,
    };

    if (store.toolMode === 'text') {
      const id = store.addObject({
        ...base,
        type: 'text',
        width: 190,
        height: 44,
        text: 'Type text here',
        fontFamily: 'Helvetica',
        fontSize: 15,
        color: store.activeColor === '#7654F6' ? '#111827' : store.activeColor,
        fillColor: 'transparent',
      });
      setEditingObjId(id);
    } else if (store.toolMode === 'underline') {
      store.addObject({ ...base, type: 'underline', width: 160, height: 8, color: '#EF4444' });
    } else if (store.toolMode === 'strikethrough') {
      store.addObject({ ...base, type: 'strikethrough', width: 160, height: 12, color: '#EF4444' });
    } else if (store.toolMode === 'note') {
      const id = store.addObject({ ...base, type: 'note', width: 155, height: 100, text: 'Note...', color: '#CA8A04' });
      setEditingObjId(id);
    } else if (store.toolMode === 'callout') {
      const id = store.addObject({ ...base, type: 'callout', width: 195, height: 58, text: 'Callout annotation', fontFamily: 'Helvetica', fontSize: 12, color: store.activeColor, fillColor: '#F3F0FF' });
      setEditingObjId(id);
    } else if (store.toolMode === 'stamp') {
      store.addObject({ ...base, type: 'stamp', width: 150, height: 42, stampLabel: store.activeStampLabel, color: '#DC2626' });
    } else if (store.toolMode === 'signature') {
      if (!store.pendingSignatureDataUrl) {
        setShowSigModal(true);
        return;
      }
      store.addObject({ ...base, type: 'signature', width: 170, height: 60, imageDataUrl: store.pendingSignatureDataUrl });
      store.setPendingSignature(null);
    } else if (store.toolMode === 'image') {
      if (!store.pendingImageDataUrl) {
        imgInputRef.current?.click();
        return;
      }
      store.addObject({ ...base, type: 'image', width: 180, height: 130, imageDataUrl: store.pendingImageDataUrl });
      store.setPendingImage(null);
    } else if (store.toolMode === 'form-text') {
      store.addObject({ ...base, type: 'form-text', width: 180, height: 28, fieldName: 'text_field', fieldValue: '' });
    } else if (store.toolMode === 'form-checkbox') {
      store.addObject({ ...base, type: 'form-checkbox', width: 20, height: 20, fieldName: 'check_field', checked: false });
    } else if (store.toolMode === 'form-dropdown') {
      store.addObject({
        ...base,
        type: 'form-dropdown',
        width: 170,
        height: 28,
        fieldName: 'select_field',
        fieldValue: 'Approved',
        options: ['Approved', 'Pending', 'Revision Needed'],
      });
    }

    store.setToolMode('select');
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (drawingPoints) {
      const pt = toPageCoords(e);
      setDrawingPoints((prev) => (prev ? [...prev, pt] : [pt]));
      return;
    }
    if (drawShape) {
      setDrawShape((prev) => (prev ? { ...prev, current: toPageCoords(e) } : null));
      return;
    }
    if (!dragState) return;
    const dx = (e.clientX - dragState.startX) / store.zoom;
    const dy = (e.clientY - dragState.startY) / store.zoom;
    if (!dragState.undoRecorded && (Math.abs(dx) > 1 || Math.abs(dy) > 1)) {
      store.recordUndo();
      setDragState((prev) => (prev ? { ...prev, undoRecorded: true } : null));
    }
    if (dragState.kind === 'move-text') {
      store.updateTextEdit(
        dragState.objId,
        { x: Math.max(0, dragState.origX + dx), y: Math.max(0, dragState.origY + dy) },
        true
      );
    } else if (dragState.kind === 'move') {
      store.updateObject(
        dragState.objId,
        { x: Math.max(0, dragState.origX + dx), y: Math.max(0, dragState.origY + dy) },
        true
      );
    } else {
      store.updateObject(
        dragState.objId,
        {
          width: Math.max(20, dragState.origW + dx),
          height: Math.max(14, dragState.origH + dy),
        },
        true
      );
    }
  };

  const handleStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stageRef.current?.hasPointerCapture?.(e.pointerId)) {
      stageRef.current.releasePointerCapture(e.pointerId);
    }
    if (drawingPoints && activePage && drawingPoints.length > 1) {
      const xs = drawingPoints.map((p) => p.x);
      const ys = drawingPoints.map((p) => p.y);
      const minX = Math.min(...xs), minY = Math.min(...ys);
      const maxX = Math.max(...xs), maxY = Math.max(...ys);
      store.addObject({
        pageId: activePage.id,
        type: 'pen',
        x: minX,
        y: minY,
        width: Math.max(10, maxX - minX),
        height: Math.max(10, maxY - minY),
        rotation: 0,
        opacity: store.toolMode === 'marker' ? 0.42 : 1,
        color: store.toolMode === 'marker' ? '#FACC15' : store.activeColor,
        strokeWidth: store.toolMode === 'marker' ? 12 : store.activeStrokeWidth,
        points: drawingPoints,
      });
    } else if (drawShape && activePage) {
      const { mode, start, current } = drawShape;
      const dist = Math.hypot(current.x - start.x, current.y - start.y);
      if (mode === 'line' || mode === 'arrow') {
        const end = dist > 5 ? current : { x: Math.min(displayW, start.x + 150), y: start.y };
        const minX = Math.min(start.x, end.x);
        const minY = Math.min(start.y, end.y);
        store.addObject({
          pageId: activePage.id,
          type: mode,
          x: minX,
          y: minY,
          width: Math.max(12, Math.abs(end.x - start.x)),
          height: Math.max(12, Math.abs(end.y - start.y)),
          rotation: 0,
          opacity: 1,
          color: store.activeColor,
          strokeWidth: store.activeStrokeWidth,
          points: [start, end],
        });
      } else {
        const x = dist > 5 ? Math.min(start.x, current.x) : start.x;
        const y = dist > 5 ? Math.min(start.y, current.y) : start.y;
        const w = dist > 5 ? Math.max(18, Math.abs(current.x - start.x)) : mode === 'highlight' ? 180 : mode === 'circle' ? 110 : 140;
        const h = dist > 5 ? Math.max(14, Math.abs(current.y - start.y)) : mode === 'highlight' ? 22 : mode === 'circle' ? 110 : 90;
        store.addObject({
          pageId: activePage.id,
          type: mode,
          x,
          y,
          width: w,
          height: h,
          rotation: 0,
          opacity: mode === 'highlight' ? 0.36 : 1,
          color: mode === 'highlight' ? '#FACC15' : store.activeColor,
          fillColor: store.activeFillColor,
          strokeWidth: store.activeStrokeWidth,
        });
      }
      store.setToolMode('select');
    }

    setDrawingPoints(null);
    setDrawShape(null);
    setDragState(null);
  };

  const activePageIdx = activeDoc && activePage ? activeDoc.pages.findIndex((p) => p.id === activePage.id) : 0;

  const inspectorContent = activeDoc ? (
    selectedTextEdit ? (
      <div className="space-y-4 text-xs">
        <div className="flex items-center justify-between pb-2 border-b border-white/[0.08]">
          <span className="font-display font-semibold text-sm text-white">Existing PDF Text</span>
          <button
            onClick={() => {
              store.deleteTextEdit(selectedTextEdit.id);
              setEditingTextId(null);
              notify('Reverted line to original PDF text.');
            }}
            className="px-2 py-1 rounded text-[11px] text-amber-300 hover:bg-amber-500/10 cursor-pointer"
          >
            Revert
          </button>
        </div>

        <div className="p-2.5 rounded-lg bg-white/[0.03] border border-white/[0.07] space-y-1">
          <div className="text-[10px] font-medium text-slate-500">Original text</div>
          <div className="text-slate-300 line-clamp-2">{selectedTextEdit.origText}</div>
        </div>

        <div>
          <label className="text-slate-400 block mb-1">Live replacement text</label>
          <textarea
            value={selectedTextEdit.text}
            onChange={(e) => {
              const nextVal = e.target.value;
              const approxWidth = Math.max(
                selectedTextEdit.origWidth || 20,
                nextVal.length * selectedTextEdit.fontSize * 0.58 + 6
              );
              store.updateTextEdit(selectedTextEdit.id, {
                text: nextVal,
                width: Number(approxWidth.toFixed(1)),
              });
            }}
            className="aa-input w-full h-24 p-2.5 rounded-lg text-sm"
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="text-slate-400 block mb-1">Matched font</label>
            <select
              value={selectedTextEdit.fontFamily}
              onChange={(e) =>
                store.updateTextEdit(selectedTextEdit.id, {
                  fontFamily: e.target.value as 'Helvetica' | 'Times' | 'Courier',
                })
              }
              className="aa-input w-full h-8 px-2 rounded-lg"
            >
              <option value="Helvetica">Helvetica</option>
              <option value="Times">Times</option>
              <option value="Courier">Courier</option>
            </select>
          </div>
          <div>
            <label className="text-slate-400 block mb-1">Size (pt)</label>
            <input
              type="number"
              min={6}
              max={96}
              step={0.5}
              value={selectedTextEdit.fontSize}
              onChange={(e) =>
                store.updateTextEdit(selectedTextEdit.id, {
                  fontSize: Math.max(6, Math.min(96, Number(e.target.value) || 12)),
                })
              }
              className="aa-input w-full h-8 px-2 rounded-lg tabular-nums"
            />
          </div>
        </div>

        <div className="flex gap-1.5">
          <button
            onClick={() => store.updateTextEdit(selectedTextEdit.id, { bold: !selectedTextEdit.bold })}
            className={`flex-1 py-1.5 rounded-lg border font-bold cursor-pointer ${
              selectedTextEdit.bold ? 'bg-[#7654F6] border-[#7654F6] text-white' : 'border-white/[0.12] text-slate-300'
            }`}
          >
            B
          </button>
          <button
            onClick={() => store.updateTextEdit(selectedTextEdit.id, { italic: !selectedTextEdit.italic })}
            className={`flex-1 py-1.5 rounded-lg border italic cursor-pointer ${
              selectedTextEdit.italic ? 'bg-[#7654F6] border-[#7654F6] text-white' : 'border-white/[0.12] text-slate-300'
            }`}
          >
            I
          </button>
        </div>

        <div className="space-y-2">
          <div>
            <label className="text-slate-400 block mb-1">Text color</label>
            <input
              type="color"
              value={selectedTextEdit.color}
              onChange={(e) => store.updateTextEdit(selectedTextEdit.id, { color: e.target.value })}
              className="w-full h-8 rounded cursor-pointer bg-transparent"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-slate-400">Original text mask</label>
              <button
                onClick={() => {
                  if (!mainCanvasRef.current) return;
                  const origX = selectedTextEdit.origX ?? selectedTextEdit.x;
                  const origY = selectedTextEdit.origY ?? selectedTextEdit.y;
                  const patch = captureBgPatchFromCanvas(mainCanvasRef.current, displayW, displayH, {
                    x: origX,
                    y: origY,
                    width: selectedTextEdit.origWidth || selectedTextEdit.width,
                    height: selectedTextEdit.origHeight || selectedTextEdit.height,
                  });
                  store.updateTextEdit(selectedTextEdit.id, {
                    bgColor: patch.bgColor,
                    bgPatchDataUrl: patch.bgPatchDataUrl,
                    bgMode: 'auto',
                  });
                  notify(patch.bgIsUniform ? 'Matched solid background color.' : 'Rebuilt seamless background patch.');
                }}
                className="text-[10px] text-[#B9A4FF] hover:text-white cursor-pointer"
              >
                Re-sample BG
              </button>
            </div>
            <div className="grid grid-cols-3 gap-1">
              {(
                [
                  { id: 'auto', label: 'Seamless' },
                  { id: 'solid', label: 'Solid' },
                  { id: 'transparent', label: 'None' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  onClick={() => store.updateTextEdit(selectedTextEdit.id, { bgMode: m.id })}
                  className={`py-1.5 rounded-lg border text-[11px] font-medium cursor-pointer transition-colors ${
                    (selectedTextEdit.bgMode || 'auto') === m.id
                      ? 'bg-[#7654F6] border-[#7654F6] text-white'
                      : 'border-white/[0.12] text-slate-300 hover:bg-white/[0.05]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
            {(selectedTextEdit.bgMode || 'auto') === 'solid' && (
              <input
                type="color"
                value={selectedTextEdit.bgColor}
                onChange={(e) => store.updateTextEdit(selectedTextEdit.id, { bgColor: e.target.value })}
                className="w-full h-8 mt-2 rounded cursor-pointer bg-transparent"
              />
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 pt-1">
          <div>
            <label className="text-slate-400 block mb-1">Position X</label>
            <input
              type="number"
              value={Math.round(selectedTextEdit.x)}
              onChange={(e) => store.updateTextEdit(selectedTextEdit.id, { x: Number(e.target.value) || 0 })}
              className="aa-input w-full h-8 px-2 rounded-lg font-mono tabular-nums"
            />
          </div>
          <div>
            <label className="text-slate-400 block mb-1">Position Y</label>
            <input
              type="number"
              value={Math.round(selectedTextEdit.y)}
              onChange={(e) => store.updateTextEdit(selectedTextEdit.id, { y: Number(e.target.value) || 0 })}
              className="aa-input w-full h-8 px-2 rounded-lg font-mono tabular-nums"
            />
          </div>
        </div>

        <div className="pt-2 border-t border-white/[0.08] text-[11px] text-slate-400 leading-relaxed">
          Only the original glyph area is masked; your edited text stays transparent so gradients, photos, and borders stay clean. Arrow keys nudge position (Shift for 10pt).
        </div>
      </div>
    ) : selectedObj ? (
      <div className="space-y-4 text-xs">
        <div className="flex items-center justify-between pb-2 border-b border-white/[0.08]">
          <span className="font-display font-semibold text-sm capitalize text-white">{selectedObj.type.replace('-', ' ')}</span>
          <div className="flex gap-1">
            <button onClick={() => store.moveObjectOrder(selectedObj.id, 'back')} title="Send Backward" className="p-1.5 rounded-lg hover:bg-white/[0.08] text-slate-300 cursor-pointer"><ArrowDownToLine className="w-3.5 h-3.5" /></button>
            <button onClick={() => store.moveObjectOrder(selectedObj.id, 'front')} title="Bring Forward" className="p-1.5 rounded-lg hover:bg-white/[0.08] text-slate-300 cursor-pointer"><ArrowUpToLine className="w-3.5 h-3.5" /></button>
            <button onClick={() => store.duplicateObject(selectedObj.id)} title="Duplicate (Ctrl+D)" className="p-1.5 rounded-lg hover:bg-white/[0.08] text-slate-300 cursor-pointer"><Copy className="w-3.5 h-3.5" /></button>
            <button onClick={() => store.deleteObject(selectedObj.id)} title="Delete" className="p-1.5 rounded-lg text-red-400 hover:bg-red-500/15 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
          </div>
        </div>

        {(selectedObj.type === 'text' || selectedObj.type === 'note' || selectedObj.type === 'callout') && (
          <>
            <div>
              <label className="text-slate-400 block mb-1">Content (overlay layer)</label>
              <textarea
                value={selectedObj.text || ''}
                onChange={(e) => store.updateObject(selectedObj.id, { text: e.target.value })}
                className="aa-input w-full h-24 p-2.5 rounded-lg"
              />
            </div>
            {(selectedObj.type === 'text' || selectedObj.type === 'callout') && (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={selectedObj.fontFamily || 'Helvetica'}
                    onChange={(e) => store.updateObject(selectedObj.id, { fontFamily: e.target.value as 'Helvetica' | 'Times' | 'Courier' })}
                    className="aa-input h-8 px-2 rounded-lg"
                  >
                    <option value="Helvetica">Helvetica</option>
                    <option value="Times">Times</option>
                    <option value="Courier">Courier</option>
                  </select>
                  <input
                    type="number"
                    min={6}
                    max={96}
                    value={selectedObj.fontSize || 14}
                    onChange={(e) => store.updateObject(selectedObj.id, { fontSize: Math.max(6, Math.min(96, Number(e.target.value) || 14)) })}
                    className="aa-input h-8 px-2 rounded-lg tabular-nums"
                  />
                </div>
                <div className="flex gap-1">
                  <button onClick={() => store.updateObject(selectedObj.id, { bold: !selectedObj.bold })} className={`flex-1 py-1.5 rounded-lg border font-bold cursor-pointer ${selectedObj.bold ? 'bg-[#7654F6] border-[#7654F6] text-white' : 'border-white/[0.12] text-slate-300'}`}>B</button>
                  <button onClick={() => store.updateObject(selectedObj.id, { italic: !selectedObj.italic })} className={`flex-1 py-1.5 rounded-lg border italic cursor-pointer ${selectedObj.italic ? 'bg-[#7654F6] border-[#7654F6] text-white' : 'border-white/[0.12] text-slate-300'}`}>I</button>
                  <button onClick={() => store.updateObject(selectedObj.id, { underline: !selectedObj.underline })} className={`flex-1 py-1.5 rounded-lg border underline cursor-pointer ${selectedObj.underline ? 'bg-[#7654F6] border-[#7654F6] text-white' : 'border-white/[0.12] text-slate-300'}`}>U</button>
                </div>
                <div className="flex gap-1">
                  {(['left', 'center', 'right'] as const).map((a) => (
                    <button key={a} onClick={() => store.updateObject(selectedObj.id, { align: a })} className={`flex-1 py-1.5 rounded-lg border capitalize cursor-pointer ${(selectedObj.align || 'left') === a ? 'bg-[#7654F6] border-[#7654F6] text-white' : 'border-white/[0.12] text-slate-300'}`}>{a}</button>
                  ))}
                </div>
              </>
            )}
          </>
        )}

        {selectedObj.type === 'stamp' && (
          <div className="space-y-2">
            <label className="text-slate-400 block">Stamp text</label>
            <input value={selectedObj.stampLabel || ''} onChange={(e) => store.updateObject(selectedObj.id, { stampLabel: e.target.value })} className="aa-input w-full h-8 px-2.5 rounded-lg" />
            <div className="grid grid-cols-2 gap-1.5">
              {STAMP_PRESETS.map((preset) => (
                <button
                  key={preset}
                  onClick={() => {
                    store.setActiveStampLabel(preset);
                    store.updateObject(selectedObj.id, { stampLabel: preset });
                  }}
                  className={`py-1 rounded-md border text-[10px] font-semibold tracking-wide cursor-pointer transition-colors ${
                    (selectedObj.stampLabel || '').toUpperCase() === preset
                      ? 'bg-[#7654F6] border-[#7654F6] text-white'
                      : 'border-white/[0.1] text-slate-300 hover:bg-white/[0.06]'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>
        )}

        {selectedObj.type.startsWith('form-') && (
          <div>
            <label className="text-slate-400 block mb-1">Form field name</label>
            <input value={selectedObj.fieldName || ''} onChange={(e) => store.updateObject(selectedObj.id, { fieldName: e.target.value })} className="aa-input w-full h-8 px-2.5 rounded-lg font-mono" />
          </div>
        )}

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="text-slate-400 block mb-1">Color</label>
            <input type="color" value={selectedObj.color} onChange={(e) => store.updateObject(selectedObj.id, { color: e.target.value })} className="w-full h-8 rounded cursor-pointer bg-transparent" />
          </div>
          <div>
            <label className="text-slate-400 block mb-1">Opacity ({Math.round(selectedObj.opacity * 100)}%)</label>
            <input type="range" min={0.1} max={1} step={0.05} value={selectedObj.opacity} onChange={(e) => store.updateObject(selectedObj.id, { opacity: Number(e.target.value) })} className="w-full accent-[#7654F6]" />
          </div>
        </div>

        {(selectedObj.type === 'rect' || selectedObj.type === 'circle' || selectedObj.type === 'line' || selectedObj.type === 'arrow' || selectedObj.type === 'pen' || selectedObj.type === 'underline' || selectedObj.type === 'strikethrough') && (
          <div>
            <label className="text-slate-400 block mb-1">Stroke width ({selectedObj.strokeWidth || 2}px)</label>
            <input
              type="range"
              min={1}
              max={16}
              step={0.5}
              value={selectedObj.strokeWidth || 2}
              onChange={(e) => store.updateObject(selectedObj.id, { strokeWidth: Number(e.target.value) })}
              className="w-full accent-[#7654F6]"
            />
          </div>
        )}

        <div className="pt-2 border-t border-white/[0.08] text-[11px] text-slate-400">
          Double-click text, note, or callout overlays to edit right on the page. Arrow keys nudge by 1pt (Shift: 10pt).
        </div>
      </div>
    ) : (
      <div className="space-y-5 text-xs">
        <div>
          <h3 className="font-display font-semibold text-sm text-white mb-2.5">Document Metadata</h3>
          <div className="space-y-2">
            <input
              value={activeDoc.metadata.title}
              onChange={(e) => store.updateDocOptions({ metadata: { ...activeDoc.metadata, title: e.target.value } })}
              placeholder="Title"
              className="aa-input w-full h-8 px-2.5 rounded-lg"
            />
            <input
              value={activeDoc.metadata.author}
              onChange={(e) => store.updateDocOptions({ metadata: { ...activeDoc.metadata, author: e.target.value } })}
              placeholder="Author"
              className="aa-input w-full h-8 px-2.5 rounded-lg"
            />
            <input
              value={activeDoc.metadata.subject}
              onChange={(e) => store.updateDocOptions({ metadata: { ...activeDoc.metadata, subject: e.target.value } })}
              placeholder="Subject"
              className="aa-input w-full h-8 px-2.5 rounded-lg"
            />
          </div>
        </div>

        <div className="pt-3 border-t border-white/[0.08] space-y-2.5">
          <div className="flex items-center justify-between">
            <label className="flex items-center gap-2 font-medium text-white cursor-pointer">
              <input
                type="checkbox"
                checked={activeDoc.watermark.enabled}
                onChange={(e) => store.updateDocOptions({ watermark: { ...activeDoc.watermark, enabled: e.target.checked } })}
                className="accent-[#7654F6]"
              />
              <span>Watermark</span>
            </label>
            <button
              type="button"
              onClick={() => setShowWatermarkModal(true)}
              className="text-[11px] text-[#A78BFA] hover:text-white font-medium cursor-pointer"
            >
              Configure
            </button>
          </div>
          {activeDoc.watermark.enabled && (
            <div className="p-2.5 rounded-lg bg-white/[0.03] border border-white/[0.07] space-y-1 text-[11px] text-slate-300">
              <div className="flex justify-between">
                <span className="text-slate-400">Type</span>
                <span className="capitalize">{activeDoc.watermark.mode || 'text'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Placement</span>
                <span className="capitalize">{(activeDoc.watermark.position || 'center').replace('-', ' ')}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Pages</span>
                <span className="capitalize">{activeDoc.watermark.pageScope || 'all'}</span>
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={() => setShowWatermarkModal(true)}
            className="w-full py-1.5 rounded-lg border border-white/[0.12] hover:bg-white/[0.06] text-xs text-slate-200 inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
          >
            <Stamp className="w-3.5 h-3.5 text-[#A78BFA]" /> Open Watermark Studio
          </button>
        </div>

        <div className="pt-3 border-t border-white/[0.08] space-y-2.5">
          <label className="flex items-center justify-between font-medium text-white cursor-pointer">
            <span>Page Numbers</span>
            <input
              type="checkbox"
              checked={activeDoc.pageNumbers.enabled}
              onChange={(e) => store.updateDocOptions({ pageNumbers: { ...activeDoc.pageNumbers, enabled: e.target.checked } })}
              className="accent-[#7654F6]"
            />
          </label>
          {activeDoc.pageNumbers.enabled && (
            <div className="space-y-2">
              <select
                value={activeDoc.pageNumbers.position}
                onChange={(e) =>
                  store.updateDocOptions({
                    pageNumbers: { ...activeDoc.pageNumbers, position: e.target.value as 'bottom-center' | 'bottom-right' | 'top-right' },
                  })
                }
                className="aa-input w-full h-8 px-2 rounded-lg"
              >
                <option value="bottom-center">Bottom Center</option>
                <option value="bottom-right">Bottom Right</option>
                <option value="top-right">Top Right</option>
              </select>
              <div className="grid grid-cols-2 gap-2">
                <input
                  value={activeDoc.pageNumbers.prefix}
                  onChange={(e) => store.updateDocOptions({ pageNumbers: { ...activeDoc.pageNumbers, prefix: e.target.value } })}
                  placeholder="Prefix"
                  className="aa-input h-8 px-2 rounded-lg"
                />
                <input
                  type="number"
                  min={7}
                  max={24}
                  value={activeDoc.pageNumbers.fontSize}
                  onChange={(e) => store.updateDocOptions({ pageNumbers: { ...activeDoc.pageNumbers, fontSize: Math.max(7, Math.min(24, Number(e.target.value) || 10)) } })}
                  className="aa-input h-8 px-2 rounded-lg tabular-nums"
                />
              </div>
            </div>
          )}
        </div>

        <div className="pt-3 border-t border-white/[0.08]">
          <label className="flex items-center justify-between text-slate-300 cursor-pointer">
            <span>Flatten forms on export</span>
            <input
              type="checkbox"
              checked={activeDoc.flattenFormsOnExport}
              onChange={(e) => store.updateDocOptions({ flattenFormsOnExport: e.target.checked })}
              className="accent-[#7654F6]"
            />
          </label>
        </div>

        <div className="pt-3 border-t border-white/[0.08] text-[11px] text-slate-400 leading-relaxed space-y-1.5">
          <div className="font-semibold text-slate-200">Quick shortcuts</div>
          <div><span className="font-mono text-slate-300">Double-click</span> any text line to edit live.</div>
          <div><span className="font-mono text-slate-300">Ctrl+F</span> find &amp; replace · <span className="font-mono text-slate-300">Ctrl+Z/Y</span> undo/redo.</div>
          <div><span className="font-mono text-slate-300">Ctrl+D</span> duplicate · <span className="font-mono text-slate-300">Arrow keys</span> nudge.</div>
        </div>
      </div>
    )
  ) : null;

  return (
    <div
      className="h-screen w-screen flex flex-col overflow-hidden bg-[#0D101B] text-[#F8FAFC]"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDraggingFile(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDraggingFile(false);
      }}
      onDrop={handleDropPdf}
    >
      {/* Hidden File Inputs */}
      <input ref={openInputRef} type="file" accept="application/pdf,.pdf" onChange={(e) => { handleOpenFile(e.target.files?.[0]); e.target.value = ''; }} className="hidden" />
      <input ref={mergeInputRef} type="file" accept="application/pdf,.pdf" onChange={(e) => { handleMergeFile(e.target.files?.[0]); e.target.value = ''; }} className="hidden" />
      <input ref={imgInputRef} type="file" accept="image/png,image/jpeg" onChange={(e) => { handleImageUpload(e.target.files?.[0]); e.target.value = ''; }} className="hidden" />

      {/* Drag & Drop Overlay */}
      {isDraggingFile && (
        <div className="fixed inset-0 z-50 bg-[#090B14]/80 backdrop-blur-sm flex items-center justify-center pointer-events-none">
          <div className="aa-card-featured rounded-3xl px-10 py-8 text-center space-y-2">
            <Upload className="w-8 h-8 text-[#A78BFA] mx-auto" />
            <div className="font-display text-xl font-bold text-white">Drop PDF or image to open</div>
            <p className="text-xs text-slate-400">Processed locally inside your browser.</p>
          </div>
        </div>
      )}

      {/* Top Toolbar */}
      <div className="h-12 px-3 border-b border-white/[0.07] bg-[#080B13] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
          <button
            onClick={() => onNavigate({ page: 'home' })}
            className="inline-flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-xs text-slate-300 hover:bg-white/[0.06] cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <BrandLogo size="sm" sub="PDF" className="hidden sm:inline-flex" />
          </button>
          <span className="text-slate-800">|</span>
          {activeDoc && (
            <>
              <button
                onClick={() => setShowLeftSidebar((v) => !v)}
                title="Toggle Pages & Layers panel"
                className={`hidden md:inline-flex p-1.5 rounded-lg hover:bg-white/[0.07] cursor-pointer ${showLeftSidebar ? 'text-white bg-white/[0.06]' : 'text-slate-400'}`}
              >
                <PanelLeft className="w-4 h-4" />
              </button>
              <button
                onClick={() => setShowMobilePages(true)}
                title="Pages & Layers"
                className="md:hidden p-1.5 rounded-lg hover:bg-white/[0.07] text-slate-300 cursor-pointer"
              >
                <PanelLeft className="w-4 h-4" />
              </button>
            </>
          )}
          <button onClick={() => openInputRef.current?.click()} className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.08] cursor-pointer whitespace-nowrap shrink-0">
            <Upload className="w-3.5 h-3.5" /> Open PDF
          </button>
          <button onClick={() => store.createBlankDocument('A4')} className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs border border-white/[0.09] hover:bg-white/[0.06] text-slate-200 cursor-pointer whitespace-nowrap shrink-0">
            <FilePlus className="w-3.5 h-3.5" /> Blank
          </button>
          <button onClick={handleLoadSample} className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs border border-white/[0.09] hover:bg-white/[0.06] text-slate-300 cursor-pointer whitespace-nowrap shrink-0">
            Sample
          </button>
          {activeDoc && (
            <>
              <button onClick={() => mergeInputRef.current?.click()} className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs border border-white/[0.09] hover:bg-white/[0.06] text-slate-300 cursor-pointer whitespace-nowrap shrink-0">
                <Layers className="w-3.5 h-3.5" /> Merge
              </button>
              <button
                onClick={() => setShowWatermarkModal(true)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs border cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                  activeDoc.watermark.enabled
                    ? 'border-[#7654F6]/50 bg-[#7654F6]/15 text-[#C4B5FD]'
                    : 'border-white/[0.09] hover:bg-white/[0.06] text-slate-300'
                }`}
              >
                <Stamp className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Watermark</span>
              </button>
            </>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button disabled={!canUndo} onClick={() => store.undo()} title="Undo (Ctrl+Z)" className="p-1.5 rounded-lg hover:bg-white/[0.07] disabled:opacity-30 text-slate-200 cursor-pointer disabled:cursor-default"><Undo2 className="w-4 h-4" /></button>
          <button disabled={!canRedo} onClick={() => store.redo()} title="Redo (Ctrl+Y)" className="p-1.5 rounded-lg hover:bg-white/[0.07] disabled:opacity-30 text-slate-200 cursor-pointer disabled:cursor-default"><Redo2 className="w-4 h-4" /></button>
          {activeDoc && (
            <>
              <div className="hidden lg:flex items-center gap-1 ml-1 bg-[#101524] border border-white/[0.09] rounded-lg px-2 h-8 focus-within:border-[#7654F6]/60 transition-colors">
                <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <input
                  ref={searchInputRef}
                  value={store.searchQuery}
                  onChange={(e) => {
                    store.setSearchQuery(e.target.value);
                    if (!e.target.value.trim()) setSearchMatches([]);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') runSearch(e.shiftKey ? -1 : searchMatches.length > 0 ? 1 : undefined);
                  }}
                  placeholder="Find text..."
                  className="bg-transparent text-xs w-28 focus:outline-none text-white placeholder:text-slate-500"
                />
                {searchMatches.length > 0 && (
                  <span className="text-[10px] font-mono text-[#38BDF8] tabular-nums pr-0.5">
                    {matchCursor + 1}/{searchMatches.length}
                  </span>
                )}
                <button
                  onClick={() => setShowReplace((v) => !v)}
                  title="Find & Replace"
                  className={`p-1 rounded hover:bg-white/[0.08] cursor-pointer ${showReplace ? 'text-[#A78BFA]' : 'text-slate-400'}`}
                >
                  <Replace className="w-3 h-3" />
                </button>
              </div>
              <button
                onClick={() => setShowMobileInspector((v) => !v)}
                title="Toggle Properties"
                className="lg:hidden p-1.5 rounded-lg hover:bg-white/[0.08] text-slate-300 cursor-pointer"
              >
                <SlidersHorizontal className="w-4 h-4" />
              </button>
              <div className="relative">
                <div className="flex items-center rounded-lg overflow-hidden shadow-[0_6px_18px_rgba(118,84,246,0.3)]">
                  <button
                    onClick={() => handleExport(false)}
                    disabled={exporting}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#7654F6] hover:bg-[#6442e8] text-white text-xs font-semibold cursor-pointer whitespace-nowrap disabled:opacity-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {exporting ? 'Exporting...' : 'Export PDF'}
                  </button>
                  <button
                    onClick={() => setShowExportMenu((v) => !v)}
                    disabled={exporting}
                    aria-label="More export options"
                    className="px-1.5 py-1.5 bg-[#6845eb] hover:bg-[#5936dc] border-l border-white/15 text-white cursor-pointer"
                  >
                    <ChevronDown className="w-3.5 h-3.5" />
                  </button>
                </div>
                {showExportMenu && (
                  <>
                    <div className="fixed inset-0 z-30" onClick={() => setShowExportMenu(false)} />
                    <div className="absolute right-0 mt-1.5 w-52 z-40 rounded-xl bg-[#0D111E] border border-white/[0.12] shadow-2xl p-1.5 text-xs">
                      <button onClick={() => handleExport(false)} className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left text-slate-200 hover:bg-white/[0.07] cursor-pointer">
                        <Download className="w-3.5 h-3.5 text-[#A78BFA]" /> Download Full PDF
                      </button>
                      <button onClick={() => handleExport(true)} className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left text-slate-200 hover:bg-white/[0.07] cursor-pointer">
                        <FileText className="w-3.5 h-3.5 text-[#38BDF8]" /> Download Current Page
                      </button>
                      <button onClick={handleExportPng} className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left text-slate-200 hover:bg-white/[0.07] cursor-pointer">
                        <ImageDown className="w-3.5 h-3.5 text-emerald-400" /> Export Page as PNG (2×)
                      </button>
                      <div className="my-1 border-t border-white/[0.07]" />
                      <button onClick={() => { setShowExportMenu(false); window.print(); }} className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left text-slate-300 hover:bg-white/[0.07] cursor-pointer">
                        <Printer className="w-3.5 h-3.5 text-slate-400" /> Print Document
                      </button>
                    </div>
                  </>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Inline Find & Replace Bar */}
      {activeDoc && showReplace && (
        <div className="px-4 py-2 border-b border-white/[0.08] bg-[#0F1422] flex flex-wrap items-center gap-2 text-xs shrink-0">
          <input
            value={store.searchQuery}
            onChange={(e) => store.setSearchQuery(e.target.value)}
            placeholder="Find text..."
            className="aa-input h-8 px-2.5 rounded-lg w-44"
          />
          <input
            value={replaceText}
            onChange={(e) => setReplaceText(e.target.value)}
            placeholder="Replace with..."
            className="aa-input h-8 px-2.5 rounded-lg w-44"
          />
          <button onClick={() => runSearch()} className="px-3 py-1.5 rounded-lg border border-white/[0.12] hover:bg-white/[0.07] text-slate-200 cursor-pointer">Find Pages</button>
          <button onClick={runReplaceOnPage} className="px-3 py-1.5 rounded-lg bg-[#7654F6] hover:bg-[#6442e8] text-white font-medium cursor-pointer">Replace on Page</button>
          <button onClick={() => setShowReplace(false)} className="ml-auto p-1 text-slate-400 hover:text-white cursor-pointer"><X className="w-3.5 h-3.5" /></button>
        </div>
      )}

      {/* Multi-doc Tabs + Grouped Tool Bar */}
      {activeDoc && (
        <>
          <div className="h-9 px-3 border-b border-white/[0.06] bg-[#0A0D16] flex items-center justify-between gap-2 overflow-x-auto shrink-0">
            <div className="flex items-center gap-1">
              {store.documents.map((d) => {
                const isActive = d.id === activeDoc.id;
                const isRenaming = renamingDocId === d.id;
                return (
                  <div
                    key={d.id}
                    className={`inline-flex items-center gap-1.5 px-3 h-7 rounded-md text-xs whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      isActive ? 'bg-[#161D2F] text-white border border-white/[0.1]' : 'text-slate-400 hover:text-white hover:bg-white/[0.04]'
                    }`}
                    onClick={() => store.setActiveDoc(d.id)}
                    onDoubleClick={() => {
                      if (!isActive) return;
                      setRenamingDocId(d.id);
                      setRenameDraft(d.name.replace(/\.pdf$/i, ''));
                    }}
                  >
                    {isRenaming ? (
                      <input
                        autoFocus
                        value={renameDraft}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        onClick={(e) => e.stopPropagation()}
                        onBlur={() => {
                          store.renameActiveDoc(renameDraft);
                          setRenamingDocId(null);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            store.renameActiveDoc(renameDraft);
                            setRenamingDocId(null);
                          } else if (e.key === 'Escape') {
                            setRenamingDocId(null);
                          }
                        }}
                        className="bg-transparent border-b border-[#7654F6] outline-none text-white text-xs w-36"
                      />
                    ) : (
                      <>
                        <span className="max-w-[160px] truncate">{d.name}</span>
                        {isActive && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setRenamingDocId(d.id);
                              setRenameDraft(d.name.replace(/\.pdf$/i, ''));
                            }}
                            title="Rename file"
                            className="text-slate-500 hover:text-slate-200 cursor-pointer"
                          >
                            <Pencil className="w-2.5 h-2.5" />
                          </button>
                        )}
                      </>
                    )}
                    <button
                      onClick={(e) => { e.stopPropagation(); store.closeDoc(d.id); }}
                      className="text-slate-500 hover:text-red-400 cursor-pointer ml-0.5"
                      aria-label={`Close ${d.name}`}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}
            </div>
            <div className="hidden sm:flex items-center gap-2 text-[11px] text-slate-400 shrink-0 tabular-nums">
              <span>{totalEditCount} edit{totalEditCount === 1 ? '' : 's'}</span>
              {renderingPage && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#38BDF8]">Rendering...</span>
                </>
              )}
            </div>
          </div>

          <div className="px-3 py-1.5 border-b border-white/[0.08] bg-[#111626] flex items-center justify-between gap-3 overflow-x-auto shrink-0">
            <div className="flex items-center gap-1">
              {TOOL_GROUPS.map((group, gi) => (
                <div key={gi} className="flex items-center gap-1">
                  {gi > 0 && <span className="w-px h-5 bg-white/[0.1] mx-1 shrink-0" />}
                  {group.map((btn) => {
                    const Icon = btn.icon;
                    const active = store.toolMode === btn.mode;
                    return (
                      <button
                        key={btn.mode}
                        onClick={() => {
                          if (btn.mode === 'signature') {
                            setShowSigModal(true);
                          } else if (btn.mode === 'image') {
                            imgInputRef.current?.click();
                          } else {
                            store.setToolMode(btn.mode);
                          }
                        }}
                        title={btn.label}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                          active ? 'bg-[#7654F6] text-white' : 'text-slate-300 hover:bg-white/[0.07]'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span className="hidden 2xl:inline">{btn.label}</span>
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>

            {/* Quick Ink Swatches & Stroke Width */}
            <div className="hidden xl:flex items-center gap-2 shrink-0 pl-2 border-l border-white/[0.1]">
              <div className="flex items-center gap-1">
                {QUICK_COLORS.map((c) => (
                  <button
                    key={c}
                    onClick={() => {
                      store.setActiveColor(c);
                      if (selectedObj) store.updateObject(selectedObj.id, { color: c });
                    }}
                    title={`Color ${c}`}
                    className={`w-4 h-4 rounded-full border cursor-pointer transition-transform ${
                      store.activeColor.toLowerCase() === c.toLowerCase() ? 'border-white scale-110' : 'border-white/25'
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
              <select
                value={store.activeStrokeWidth}
                onChange={(e) => {
                  const w = Number(e.target.value);
                  store.setActiveStrokeWidth(w);
                  if (selectedObj) store.updateObject(selectedObj.id, { strokeWidth: w });
                }}
                className="aa-input h-7 px-1.5 rounded text-[11px] font-mono tabular-nums"
                title="Stroke width"
              >
                {[1, 2, 3, 4, 6, 8].map((w) => (
                  <option key={w} value={w}>{w}px</option>
                ))}
              </select>
            </div>
          </div>
        </>
      )}

      {/* Main Workspace */}
      {!activeDoc ? (
        <div className="flex-1 aa-studio-desk flex flex-col items-center justify-center p-6 sm:p-10 text-center overflow-y-auto">
          <div className="max-w-2xl w-full space-y-8">
            <div className="bg-[#110E1F]/95 border border-white/[0.1] shadow-2xl rounded-3xl p-8 sm:p-11 space-y-6">
              <BrandEmblem className="w-24 h-24 mx-auto" alt="AAHORA Technologies" />
              <div className="space-y-2.5">
                <h1 className="font-display text-3xl sm:text-4xl font-bold text-white tracking-tight [text-wrap:balance]">
                  AAHORA PDF Studio
                </h1>
                <p className="text-sm sm:text-[15px] text-slate-400 leading-relaxed max-w-lg mx-auto">
                  Click any existing line to edit in place with seamless background preservation, draw vector shapes and signatures, reorder pages, fill forms, and export crisp PDF or PNG files directly in your browser.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                <button
                  onClick={() => openInputRef.current?.click()}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#7654F6] hover:bg-[#6442e8] text-white text-sm font-semibold shadow-[0_8px_28px_rgba(118,84,246,0.38)] cursor-pointer transition-colors"
                >
                  <Upload className="w-4 h-4" />
                  Open PDF File
                </button>
                <button
                  onClick={() => store.createBlankDocument('A4')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-white/[0.06] border border-white/[0.12] hover:bg-white/[0.11] text-slate-100 text-sm font-semibold cursor-pointer transition-colors"
                >
                  <FilePlus className="w-4 h-4" />
                  Blank A4 PDF
                </button>
                <button
                  onClick={handleLoadSample}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-white/[0.09] hover:bg-white/[0.06] text-slate-300 text-sm font-medium cursor-pointer transition-colors"
                >
                  Load Sample
                </button>
              </div>
              <div className="pt-4 border-t border-white/[0.07] grid grid-cols-1 sm:grid-cols-3 gap-4 text-left text-xs text-slate-400">
                <div>
                  <div className="font-semibold text-slate-200 mb-0.5">In-place text editing</div>
                  <p>Seamless background patches keep gradients and cards clean.</p>
                </div>
                <div>
                  <div className="font-semibold text-slate-200 mb-0.5">Annotations &amp; forms</div>
                  <p>Shapes, arrows, ink, stamps, signatures, and fillable fields.</p>
                </div>
                <div>
                  <div className="font-semibold text-slate-200 mb-0.5">Private in-browser processing</div>
                  <p>Files stay on your device with instant Undo and autosave.</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex-1 flex min-h-0 overflow-hidden relative">
          {/* Left Pages & Layers Panel (Desktop) */}
          {showLeftSidebar && (
            <aside className="hidden md:flex w-48 flex-col border-r border-white/[0.07] bg-[#0A0D16] shrink-0">
              <div className="p-2 border-b border-white/[0.07]">
                <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-white/[0.04]">
                  <button
                    onClick={() => setLeftTab('pages')}
                    className={`py-1 rounded-md text-[11px] font-medium cursor-pointer transition-colors ${
                      leftTab === 'pages' ? 'bg-[#1A2236] text-white' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Pages ({activeDoc.pages.length})
                  </button>
                  <button
                    onClick={() => setLeftTab('layers')}
                    className={`py-1 rounded-md text-[11px] font-medium cursor-pointer transition-colors ${
                      leftTab === 'layers' ? 'bg-[#1A2236] text-white' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Layers ({pageTextEdits.length + pageObjects.length})
                  </button>
                </div>
              </div>

              {leftTab === 'pages' ? (
                <>
                  <div className="flex-1 overflow-y-auto p-2.5 space-y-3">
                    {activeDoc.pages.map((p, idx) => {
                      const isSelected = p.id === activePage?.id;
                      const isMatch = searchMatches.includes(p.id);
                      const thumbSrc = thumbUrls[`${p.id}-${p.rotation}`];
                      const pEdits =
                        activeDoc.objects.filter((o) => o.pageId === p.id).length +
                        (activeDoc.textEdits || []).filter((e) => e.pageId === p.id).length;
                      return (
                        <div
                          key={p.id}
                          draggable
                          onDragStart={() => setDragPageIdx(idx)}
                          onDragOver={(e) => e.preventDefault()}
                          onDrop={() => {
                            if (dragPageIdx !== null) store.reorderPages(dragPageIdx, idx);
                            setDragPageIdx(null);
                          }}
                          onClick={() => store.setActivePage(p.id)}
                          className={`group rounded-lg p-1.5 border cursor-pointer transition-colors ${
                            isSelected
                              ? 'border-[#7654F6] bg-[#7654F6]/12'
                              : isMatch
                                ? 'border-[#38BDF8] bg-[#38BDF8]/10'
                                : 'border-white/[0.07] hover:border-white/[0.22]'
                          }`}
                        >
                          <div className="bg-white rounded overflow-hidden aspect-[3/4] flex items-center justify-center">
                            {thumbSrc ? (
                              <img src={thumbSrc} alt={`Page ${idx + 1}`} className="w-full h-full object-contain" />
                            ) : (
                              <span className="text-[10px] text-slate-400">{p.isBlank ? 'Blank' : `Page ${idx + 1}`}</span>
                            )}
                          </div>
                          <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-400 px-0.5">
                            <span className="tabular-nums font-medium">
                              {idx + 1}
                              {pEdits > 0 && <span className="text-[#A78BFA] ml-1">· {pEdits}</span>}
                            </span>
                            <div className="flex items-center gap-0.5 opacity-70 group-hover:opacity-100">
                              <button onClick={(e) => { e.stopPropagation(); store.rotatePage(p.id, 90); }} title="Rotate 90°" className="p-0.5 hover:text-white cursor-pointer"><RotateCw className="w-3 h-3" /></button>
                              <button onClick={(e) => { e.stopPropagation(); store.duplicatePage(p.id); }} title="Duplicate" className="p-0.5 hover:text-white cursor-pointer"><Copy className="w-3 h-3" /></button>
                              <button onClick={(e) => { e.stopPropagation(); store.deletePage(p.id); }} title="Delete" className="p-0.5 hover:text-red-400 cursor-pointer"><Trash2 className="w-3 h-3" /></button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div className="p-2 border-t border-white/[0.07]">
                    <button
                      onClick={() => store.insertBlankPage(activePage?.id)}
                      className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg border border-white/[0.1] hover:bg-white/[0.06] text-[11px] text-slate-300 cursor-pointer"
                    >
                      <FilePlus2 className="w-3.5 h-3.5" /> Add Blank Page
                    </button>
                  </div>
                </>
              ) : (
                <div className="flex-1 overflow-y-auto p-2 space-y-1.5 text-xs">
                  {pageTextEdits.length === 0 && pageObjects.length === 0 ? (
                    <div className="text-center text-[11px] text-slate-500 py-8 px-2">
                      No edits on this page yet. Click any PDF text or pick a tool to add annotations.
                    </div>
                  ) : (
                    <>
                      {pageTextEdits.map((ed) => (
                        <div
                          key={ed.id}
                          onClick={() => store.setSelectedTextEdit(ed.id)}
                          className={`flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-lg border cursor-pointer ${
                            store.selectedTextEditId === ed.id
                              ? 'border-[#7654F6] bg-[#7654F6]/15 text-white'
                              : 'border-white/[0.06] bg-white/[0.02] text-slate-300 hover:border-white/[0.18]'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-[11px] truncate font-medium">{ed.text || '(empty)'}</div>
                            <div className="text-[10px] text-slate-500">Text edit · {ed.fontSize}pt</div>
                          </div>
                          <button
                            onClick={(e) => { e.stopPropagation(); store.deleteTextEdit(ed.id); }}
                            title="Revert edit"
                            className="p-1 text-slate-500 hover:text-amber-300 cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                      {[...pageObjects].reverse().map((obj) => (
                        <div
                          key={obj.id}
                          onClick={() => store.setSelectedObject(obj.id)}
                          className={`flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-lg border cursor-pointer ${
                            store.selectedObjectId === obj.id
                              ? 'border-[#7654F6] bg-[#7654F6]/15 text-white'
                              : 'border-white/[0.06] bg-white/[0.02] text-slate-300 hover:border-white/[0.18]'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-[11px] truncate capitalize font-medium">
                              {obj.text || obj.stampLabel || obj.fieldName || obj.type.replace('-', ' ')}
                            </div>
                            <div className="text-[10px] text-slate-500 capitalize">{obj.type.replace('-', ' ')}</div>
                          </div>
                          <button
                            onClick={(e) => { e.stopPropagation(); store.deleteObject(obj.id); }}
                            title="Delete layer"
                            className="p-1 text-slate-500 hover:text-red-400 cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                      {activePage && (
                        <button
                          onClick={() => {
                            store.clearPageEdits(activePage.id);
                            notify('Cleared edits on this page (Ctrl+Z to undo).');
                          }}
                          className="w-full mt-2 py-1.5 rounded-lg border border-red-500/25 text-[11px] text-red-300 hover:bg-red-500/10 cursor-pointer"
                        >
                          Clear Page Edits
                        </button>
                      )}
                    </>
                  )}
                </div>
              )}
            </aside>
          )}

          {/* Mobile Pages Slide-over Drawer */}
          {showMobilePages && (
            <div className="md:hidden fixed inset-0 z-40 flex bg-black/60" onClick={() => setShowMobilePages(false)}>
              <div className="w-60 max-w-[82vw] h-full bg-[#0A0D16] border-r border-white/[0.1] flex flex-col" onClick={(e) => e.stopPropagation()}>
                <div className="px-3 py-2.5 border-b border-white/[0.08] flex items-center justify-between">
                  <span className="font-display font-semibold text-sm text-white">Pages ({activeDoc.pages.length})</span>
                  <button onClick={() => setShowMobilePages(false)} className="p-1 text-slate-400 hover:text-white cursor-pointer"><X className="w-4 h-4" /></button>
                </div>
                <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
                  {activeDoc.pages.map((p, idx) => {
                    const isSelected = p.id === activePage?.id;
                    const thumbSrc = thumbUrls[`${p.id}-${p.rotation}`];
                    return (
                      <div
                        key={p.id}
                        onClick={() => { store.setActivePage(p.id); setShowMobilePages(false); }}
                        className={`rounded-lg p-1.5 border cursor-pointer ${isSelected ? 'border-[#7654F6] bg-[#7654F6]/12' : 'border-white/[0.08]'}`}
                      >
                        <div className="bg-white rounded overflow-hidden aspect-[3/4] flex items-center justify-center">
                          {thumbSrc ? <img src={thumbSrc} alt={`Page ${idx + 1}`} className="w-full h-full object-contain" /> : <span className="text-[10px] text-slate-400">Page {idx + 1}</span>}
                        </div>
                        <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400 px-0.5">
                          <span className="tabular-nums">Page {idx + 1}</span>
                          <div className="flex gap-1">
                            <button onClick={(e) => { e.stopPropagation(); store.rotatePage(p.id, 90); }} className="p-0.5 hover:text-white cursor-pointer"><RotateCw className="w-3 h-3" /></button>
                            <button onClick={(e) => { e.stopPropagation(); store.deletePage(p.id); }} className="p-0.5 hover:text-red-400 cursor-pointer"><Trash2 className="w-3 h-3" /></button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="p-2.5 border-t border-white/[0.08]">
                  <button
                    onClick={() => store.insertBlankPage(activePage?.id)}
                    className="w-full py-2 rounded-lg border border-white/[0.12] text-xs text-slate-200 cursor-pointer"
                  >
                    Add Blank Page
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Center Canvas Stage */}
          <div ref={viewportRef} className="flex-1 overflow-auto aa-studio-desk p-6 sm:p-8 flex flex-col items-center">
            {toast && (
              <div className="fixed top-28 right-6 z-40 px-4 py-2 rounded-xl bg-[#090B14]/95 backdrop-blur border border-[#7654F6]/60 text-xs text-white shadow-2xl">
                {toast}
              </div>
            )}

            <div
              ref={stageRef}
              onPointerDown={handleStagePointerDown}
              onPointerMove={handleStagePointerMove}
              onPointerUp={handleStagePointerUp}
              onPointerCancel={handleStagePointerUp}
              style={{ width: displayW * store.zoom, height: displayH * store.zoom }}
              className={`relative bg-white aa-paper-shadow shrink-0 select-none ${
                store.toolMode === 'edit-text'
                  ? 'cursor-text'
                  : store.toolMode !== 'select'
                    ? 'cursor-crosshair'
                    : ''
              }`}
            >
              <canvas
                ref={mainCanvasRef}
                style={{ width: displayW * store.zoom, height: displayH * store.zoom }}
                className="block pointer-events-none"
              />

              {/* Existing PDF Text Detection & Search Highlight Layer — Single-click directly on text to edit in place */}
              {(store.toolMode === 'edit-text' || store.toolMode === 'select' || activeSearchLower.length > 0) &&
                extractedRuns.map((run) => {
                  const alreadyEdited = pageTextEdits.some(
                    (e) =>
                      Math.abs((e.origX ?? e.x) - run.x) < 2 &&
                      Math.abs((e.origY ?? e.y) - run.y) < 2 &&
                      e.origText === run.text
                  );
                  if (alreadyEdited) return null;
                  const isEditMode = store.toolMode === 'edit-text';
                  const isSearchHit = Boolean(activeSearchLower && run.text.toLowerCase().includes(activeSearchLower));
                  return (
                    <div
                      key={run.key}
                      onPointerDown={(e) => {
                        if (store.toolMode !== 'edit-text' && store.toolMode !== 'select') return;
                        e.stopPropagation();
                        e.preventDefault();
                        openTextRunForEditing(run, e.clientX, e.detail >= 2);
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        openTextRunForEditing(run, e.clientX, true);
                      }}
                      title={`Click to edit (${run.fontFamily} ${run.fontSize}pt${run.bold ? ' Bold' : ''}${run.italic ? ' Italic' : ''})`}
                      style={{
                        left: (run.x - 1) * store.zoom,
                        top: (run.y - 0.5) * store.zoom,
                        width: (run.width + 2) * store.zoom,
                        height: (run.height + 1) * store.zoom,
                      }}
                      className={`absolute rounded-[2px] transition-colors ${
                        isSearchHit
                          ? 'bg-amber-300/35 ring-1 ring-amber-500 cursor-text'
                          : isEditMode
                            ? 'cursor-text border border-dashed border-[#7654F6]/35 hover:border-[#7654F6] hover:bg-[#7654F6]/[0.06]'
                            : 'cursor-text hover:ring-1 hover:ring-[#7654F6]/45'
                      }`}
                    />
                  );
                })}

              {/* Decoupled Original-Text Mask + Transparent Replacement Text Layer */}
              {pageTextEdits.map((edit) => {
                const isSel = edit.id === store.selectedTextEditId;
                const isEditing = edit.id === editingTextId;
                const bgMode = edit.bgMode || 'auto';
                const padX = 0.8;
                const padY = 0.8;
                const origX = edit.origX ?? edit.x;
                const origY = edit.origY ?? edit.y;
                const maskW = (edit.origWidth || edit.width) + padX * 2;
                const maskH = (edit.origHeight || edit.height) + padY * 2;
                const fontCss = cssFontFamily(edit.fontFamily);
                const fontSizePx = edit.fontSize * store.zoom;
                // Exact vertical alignment relative to PDF baseline
                const baselineTopPx = (edit.baselineOffset - edit.fontSize * 0.86) * store.zoom;
                const usePatch = bgMode === 'auto' && Boolean(edit.bgPatchDataUrl);
                const editW = Math.max(edit.width, edit.text.length * edit.fontSize * 0.58 + 8);

                return (
                  <div key={edit.id} className="contents">
                    {/* Layer A: Mask strictly pinned to original PDF glyph bounds (never stretches over new text/bg) */}
                    {bgMode !== 'transparent' && (
                      usePatch ? (
                        <img
                          src={edit.bgPatchDataUrl}
                          alt=""
                          aria-hidden="true"
                          draggable={false}
                          style={{
                            left: (origX - padX) * store.zoom,
                            top: (origY - padY) * store.zoom,
                            width: maskW * store.zoom,
                            height: maskH * store.zoom,
                          }}
                          className="absolute z-[9] pointer-events-none block select-none"
                        />
                      ) : (
                        <div
                          aria-hidden="true"
                          style={{
                            left: (origX - padX) * store.zoom,
                            top: (origY - padY) * store.zoom,
                            width: maskW * store.zoom,
                            height: maskH * store.zoom,
                            backgroundColor: edit.bgColor || '#FFFFFF',
                          }}
                          className="absolute z-[9] pointer-events-none"
                        />
                      )
                    )}

                    {/* Layer B: Replacement text with 100% transparent background */}
                    <div
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        store.setSelectedTextEdit(edit.id);
                        if (isEditing) return;
                        if (e.detail >= 2) {
                          pendingCaretRef.current = { offset: 0, selectAll: true };
                        } else if (stageRef.current && edit.width > 0) {
                          const rect = stageRef.current.getBoundingClientRect();
                          const clickPageX = (e.clientX - rect.left) / store.zoom;
                          const ratio = Math.max(0, Math.min(1, (clickPageX - edit.x) / edit.width));
                          pendingCaretRef.current = { offset: Math.round(ratio * edit.text.length) };
                        }
                        setEditingTextId(edit.id);
                      }}
                      style={{
                        left: edit.x * store.zoom,
                        top: edit.y * store.zoom,
                        minWidth: Math.max(edit.origWidth || 16, edit.width) * store.zoom,
                        height: Math.max(edit.origHeight || edit.fontSize * 1.1, edit.height) * store.zoom,
                        backgroundColor: 'transparent',
                      }}
                      className={`absolute z-10 flex items-start group ${
                        isEditing
                          ? 'ring-1 ring-[#7654F6]/90 rounded-[2px]'
                          : isSel
                            ? 'ring-1 ring-dashed ring-[#7654F6]/80 rounded-[2px] cursor-text'
                            : 'hover:ring-1 hover:ring-dashed hover:ring-[#7654F6]/60 cursor-text'
                      }`}
                    >
                      {/* Drag handle for repositioning without interfering with direct click-to-edit */}
                      {isSel && (
                        <button
                          type="button"
                          title="Drag to move text"
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            setEditingTextId(null);
                            stageRef.current?.setPointerCapture(e.pointerId);
                            setDragState({
                              kind: 'move-text',
                              objId: edit.id,
                              startX: e.clientX,
                              startY: e.clientY,
                              origX: edit.x,
                              origY: edit.y,
                              origW: edit.width,
                              origH: edit.height,
                              undoRecorded: false,
                            });
                          }}
                          style={{ left: -18 }}
                          className="absolute top-1/2 -translate-y-1/2 w-4 h-5 rounded bg-[#7654F6] text-white flex items-center justify-center cursor-move shadow"
                        >
                          <GripVertical className="w-3 h-3" />
                        </button>
                      )}

                      {isEditing ? (
                        <input
                          ref={inlineInputRef}
                          type="text"
                          value={edit.text}
                          onChange={(e) => {
                            const nextVal = e.target.value;
                            const approxWidth = Math.max(
                              16,
                              nextVal.length * edit.fontSize * 0.58 + 4
                            );
                            store.updateTextEdit(
                              edit.id,
                              { text: nextVal, width: Number(approxWidth.toFixed(1)) },
                              true
                            );
                          }}
                          onBlur={(e) => {
                            const nextTarget = e.relatedTarget as HTMLElement | null;
                            if (nextTarget?.closest?.('[data-studio-inspector]')) {
                              setEditingTextId(null);
                              return;
                            }
                            const unchanged =
                              edit.text === edit.origText &&
                              Math.abs(edit.x - origX) < 0.5 &&
                              Math.abs(edit.y - origY) < 0.5;
                            if (unchanged) {
                              store.deleteTextEdit(edit.id);
                            }
                            setEditingTextId(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              if (
                                edit.text === edit.origText &&
                                Math.abs(edit.x - origX) < 0.5 &&
                                Math.abs(edit.y - origY) < 0.5
                              ) {
                                store.deleteTextEdit(edit.id);
                              }
                              setEditingTextId(null);
                            } else if (e.key === 'Escape') {
                              e.preventDefault();
                              if (edit.text === edit.origText) store.deleteTextEdit(edit.id);
                              setEditingTextId(null);
                            }
                          }}
                          style={{
                            marginTop: Math.max(0, baselineTopPx),
                            width: Math.max(editW, edit.origWidth || 20) * store.zoom,
                            fontFamily: fontCss,
                            fontSize: fontSizePx,
                            fontWeight: edit.bold ? 700 : 400,
                            fontStyle: edit.italic ? 'italic' : 'normal',
                            lineHeight: 1.05,
                            color: edit.color,
                            caretColor: '#7654F6',
                            backgroundColor: 'transparent',
                          }}
                          className="outline-none border-none p-0 m-0 bg-transparent"
                        />
                      ) : (
                        <span
                          style={{
                            marginTop: Math.max(0, baselineTopPx),
                            fontFamily: fontCss,
                            fontSize: fontSizePx,
                            fontWeight: edit.bold ? 700 : 400,
                            fontStyle: edit.italic ? 'italic' : 'normal',
                            lineHeight: 1.05,
                            color: edit.color,
                            whiteSpace: 'pre',
                            backgroundColor: 'transparent',
                          }}
                        >
                          {edit.text}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}

              {/* Interactive SVG layer for freehand ink, lines, arrows, and live drag preview */}
              <svg
                width={displayW * store.zoom}
                height={displayH * store.zoom}
                viewBox={`0 0 ${displayW} ${displayH}`}
                className="absolute inset-0 pointer-events-none"
              >
                {pageObjects
                  .filter((o) => o.type === 'pen' && o.points?.length)
                  .map((o) => (
                    <polyline
                      key={o.id}
                      points={o.points!.map((pt) => `${pt.x},${pt.y}`).join(' ')}
                      fill="none"
                      stroke={o.color}
                      strokeWidth={o.strokeWidth || 2.5}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      opacity={o.opacity}
                    />
                  ))}
                {pageObjects
                  .filter((o) => (o.type === 'line' || o.type === 'arrow'))
                  .map((o) => {
                    const p1 = o.points?.[0] || { x: o.x, y: o.y };
                    const p2 = o.points?.[1] || { x: o.x + o.width, y: o.y + o.height };
                    const sw = o.strokeWidth || 2;
                    return (
                      <g key={o.id} opacity={o.opacity}>
                        <line x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} stroke={o.color} strokeWidth={sw} strokeLinecap="round" />
                        {o.type === 'arrow' && (
                          <polygon points={computeArrowHead(p1.x, p1.y, p2.x, p2.y, sw)} fill={o.color} />
                        )}
                      </g>
                    );
                  })}
                {drawingPoints && (
                  <polyline
                    points={drawingPoints.map((pt) => `${pt.x},${pt.y}`).join(' ')}
                    fill="none"
                    stroke={store.toolMode === 'marker' ? '#FACC15' : store.activeColor}
                    strokeWidth={store.toolMode === 'marker' ? 12 : store.activeStrokeWidth}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    opacity={store.toolMode === 'marker' ? 0.42 : 1}
                  />
                )}
                {drawShape && (drawShape.mode === 'line' || drawShape.mode === 'arrow') && (
                  <g>
                    <line
                      x1={drawShape.start.x}
                      y1={drawShape.start.y}
                      x2={drawShape.current.x}
                      y2={drawShape.current.y}
                      stroke={store.activeColor}
                      strokeWidth={store.activeStrokeWidth}
                      strokeDasharray="4 3"
                    />
                    {drawShape.mode === 'arrow' && (
                      <polygon
                        points={computeArrowHead(
                          drawShape.start.x,
                          drawShape.start.y,
                          drawShape.current.x,
                          drawShape.current.y,
                          store.activeStrokeWidth
                        )}
                        fill={store.activeColor}
                      />
                    )}
                  </g>
                )}
              </svg>

              {/* Live Drag-Draw Box Preview */}
              {drawShape && (drawShape.mode === 'rect' || drawShape.mode === 'circle' || drawShape.mode === 'highlight') && (
                <div
                  style={{
                    left: Math.min(drawShape.start.x, drawShape.current.x) * store.zoom,
                    top: Math.min(drawShape.start.y, drawShape.current.y) * store.zoom,
                    width: Math.abs(drawShape.current.x - drawShape.start.x) * store.zoom,
                    height: Math.abs(drawShape.current.y - drawShape.start.y) * store.zoom,
                    borderColor: drawShape.mode === 'highlight' ? '#FACC15' : store.activeColor,
                    backgroundColor: drawShape.mode === 'highlight' ? 'rgba(250,204,21,0.35)' : undefined,
                  }}
                  className={`absolute pointer-events-none border-2 border-dashed ${drawShape.mode === 'circle' ? 'rounded-full' : ''}`}
                />
              )}

              {/* Live Watermark Preview (matches export placement, image/text, rotation, tiling & page scope) */}
              {activeDoc.watermark.enabled &&
                shouldWatermarkPage(
                  activePageIdx,
                  activeDoc.pages.length,
                  activeDoc.watermark.pageScope || 'all',
                  activeDoc.watermark.pageRange || ''
                ) &&
                (() => {
                  const wm = activeDoc.watermark;
                  const pos = wm.position || 'center';
                  const rot = -(wm.angle ?? 35);
                  const isImg = wm.mode === 'image' && Boolean(wm.imageDataUrl);
                  if (!isImg && !wm.text?.trim()) return null;
                  const cols = Math.max(2, Math.min(4, Math.round(wm.tileDensity ?? 3)));
                  const rows = Math.max(2, Math.min(5, Math.round(cols * (displayH / displayW))));
                  const stampEl = isImg ? (
                    <img
                      src={wm.imageDataUrl!}
                      alt=""
                      style={{
                        width: pos === 'tiled' ? `${Math.min((wm.imageScale ?? 0.35) * 100, 28)}%` : `${(wm.imageScale ?? 0.35) * 100}%`,
                        opacity: wm.opacity,
                        transform: `rotate(${rot}deg)`,
                      }}
                      className="object-contain pointer-events-none select-none max-w-[92%]"
                    />
                  ) : (
                    <span
                      className="font-bold whitespace-nowrap pointer-events-none select-none"
                      style={{
                        color: wm.color,
                        opacity: wm.opacity,
                        fontSize: (pos === 'tiled' ? Math.max(12, Math.min(wm.fontSize || 48, 42)) : wm.fontSize || 48) * store.zoom,
                        fontFamily:
                          wm.fontFamily === 'Times' ? 'Georgia, serif' : wm.fontFamily === 'Courier' ? 'monospace' : 'sans-serif',
                        transform: `rotate(${rot}deg)`,
                      }}
                    >
                      {wm.text}
                    </span>
                  );
                  if (pos === 'tiled') {
                    return (
                      <div
                        className="absolute inset-0 grid pointer-events-none overflow-hidden"
                        style={{ gridTemplateColumns: `repeat(${cols}, 1fr)`, gridTemplateRows: `repeat(${rows}, 1fr)` }}
                      >
                        {Array.from({ length: cols * rows }).map((_, i) => (
                          <div key={i} className="flex items-center justify-center overflow-hidden">
                            {stampEl}
                          </div>
                        ))}
                      </div>
                    );
                  }
                  const alignCls =
                    pos === 'top-left'
                      ? 'items-start justify-start p-7'
                      : pos === 'top-right'
                        ? 'items-start justify-end p-7'
                        : pos === 'bottom-left'
                          ? 'items-end justify-start p-7'
                          : pos === 'bottom-right'
                            ? 'items-end justify-end p-7'
                            : 'items-center justify-center';
                  return <div className={`absolute inset-0 flex pointer-events-none overflow-hidden ${alignCls}`}>{stampEl}</div>;
                })()}

              {/* Live Page Number Preview (matches exact export position) */}
              {activeDoc.pageNumbers.enabled && (
                <div
                  style={{
                    fontSize: (activeDoc.pageNumbers.fontSize || 10) * store.zoom,
                    color: '#4B5563',
                    ...(activeDoc.pageNumbers.position === 'bottom-center'
                      ? { bottom: 20 * store.zoom, left: 0, right: 0, textAlign: 'center' as const }
                      : activeDoc.pageNumbers.position === 'top-right'
                        ? { top: 20 * store.zoom, right: 30 * store.zoom }
                        : { bottom: 20 * store.zoom, right: 30 * store.zoom }),
                  }}
                  className="absolute pointer-events-none font-sans tabular-nums"
                >
                  {activeDoc.pageNumbers.prefix}
                  {activePageIdx + 1} / {activeDoc.pages.length}
                </div>
              )}

              {/* Interactive Overlay Objects */}
              {pageObjects.map((obj) => {
                const isSel = obj.id === store.selectedObjectId;
                const isObjEditing = obj.id === editingObjId;
                const canInlineEdit = obj.type === 'text' || obj.type === 'note' || obj.type === 'callout';

                return (
                  <div
                    key={obj.id}
                    onPointerDown={(e) => {
                      if (isObjEditing) {
                        e.stopPropagation();
                        return;
                      }
                      e.stopPropagation();
                      store.setSelectedObject(obj.id);
                      if (store.toolMode === 'select') {
                        stageRef.current?.setPointerCapture(e.pointerId);
                        setDragState({
                          kind: 'move',
                          objId: obj.id,
                          startX: e.clientX,
                          startY: e.clientY,
                          origX: obj.x,
                          origY: obj.y,
                          origW: obj.width,
                          origH: obj.height,
                          undoRecorded: false,
                        });
                      }
                    }}
                    onDoubleClick={(e) => {
                      if (!canInlineEdit) return;
                      e.stopPropagation();
                      store.recordUndo();
                      store.setSelectedObject(obj.id);
                      setEditingObjId(obj.id);
                    }}
                    style={{
                      left: obj.x * store.zoom,
                      top: obj.y * store.zoom,
                      width: obj.width * store.zoom,
                      height: obj.height * store.zoom,
                      opacity: obj.opacity,
                      transform: obj.rotation ? `rotate(${obj.rotation}deg)` : undefined,
                    }}
                    className={`absolute ${isObjEditing ? 'cursor-text z-20' : 'cursor-move'} ${
                      isSel ? 'ring-2 ring-[#7654F6]' : obj.type === 'line' || obj.type === 'arrow' || obj.type === 'pen' ? 'hover:ring-1 hover:ring-[#7654F6]/40' : ''
                    }`}
                  >
                    {obj.type === 'text' && (
                      isObjEditing ? (
                        <textarea
                          ref={inlineObjTextareaRef}
                          value={obj.text || ''}
                          onChange={(e) => store.updateObject(obj.id, { text: e.target.value }, true)}
                          onBlur={() => setEditingObjId(null)}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') setEditingObjId(null);
                          }}
                          style={{
                            fontFamily: obj.fontFamily === 'Times' ? 'Georgia, serif' : obj.fontFamily === 'Courier' ? 'monospace' : 'Helvetica, sans-serif',
                            fontSize: (obj.fontSize || 14) * store.zoom,
                            fontWeight: obj.bold ? 700 : 400,
                            fontStyle: obj.italic ? 'italic' : 'normal',
                            textDecoration: obj.underline ? 'underline' : 'none',
                            textAlign: obj.align || 'left',
                            lineHeight: obj.lineHeight || 1.3,
                            color: obj.color,
                            backgroundColor: obj.fillColor !== 'transparent' ? obj.fillColor : 'rgba(255,255,255,0.9)',
                          }}
                          className="w-full h-full px-1 outline-none resize-none"
                        />
                      ) : (
                        <div
                          style={{
                            fontFamily: obj.fontFamily === 'Times' ? 'Georgia, serif' : obj.fontFamily === 'Courier' ? 'monospace' : 'Helvetica, sans-serif',
                            fontSize: (obj.fontSize || 14) * store.zoom,
                            fontWeight: obj.bold ? 700 : 400,
                            fontStyle: obj.italic ? 'italic' : 'normal',
                            textDecoration: obj.underline ? 'underline' : 'none',
                            textAlign: obj.align || 'left',
                            lineHeight: obj.lineHeight || 1.3,
                            color: obj.color,
                            backgroundColor: obj.fillColor !== 'transparent' ? obj.fillColor : undefined,
                          }}
                          className="w-full h-full px-1 whitespace-pre-wrap overflow-hidden"
                        >
                          {obj.text}
                        </div>
                      )
                    )}
                    {obj.type === 'callout' && (
                      isObjEditing ? (
                        <textarea
                          ref={inlineObjTextareaRef}
                          value={obj.text || ''}
                          onChange={(e) => store.updateObject(obj.id, { text: e.target.value }, true)}
                          onBlur={() => setEditingObjId(null)}
                          style={{
                            borderColor: obj.color,
                            color: obj.color,
                            backgroundColor: obj.fillColor || '#F3F0FF',
                            fontSize: (obj.fontSize || 12) * store.zoom,
                          }}
                          className="w-full h-full p-1.5 border rounded outline-none resize-none"
                        />
                      ) : (
                        <div
                          style={{
                            borderColor: obj.color,
                            color: obj.color,
                            backgroundColor: obj.fillColor || '#F3F0FF',
                            fontSize: (obj.fontSize || 12) * store.zoom,
                          }}
                          className="w-full h-full p-1.5 border rounded whitespace-pre-wrap overflow-hidden"
                        >
                          {obj.text}
                        </div>
                      )
                    )}
                    {obj.type === 'highlight' && <div className="w-full h-full" style={{ backgroundColor: obj.color }} />}
                    {obj.type === 'underline' && <div className="w-full h-full border-b-2" style={{ borderColor: obj.color }} />}
                    {obj.type === 'strikethrough' && <div className="w-full h-1/2 border-b-2" style={{ borderColor: obj.color }} />}
                    {obj.type === 'rect' && (
                      <div
                        className="w-full h-full"
                        style={{
                          border: `${(obj.strokeWidth || 2) * store.zoom}px solid ${obj.color}`,
                          backgroundColor: obj.fillColor !== 'transparent' ? obj.fillColor : undefined,
                        }}
                      />
                    )}
                    {obj.type === 'circle' && (
                      <div
                        className="w-full h-full rounded-full"
                        style={{
                          border: `${(obj.strokeWidth || 2) * store.zoom}px solid ${obj.color}`,
                          backgroundColor: obj.fillColor !== 'transparent' ? obj.fillColor : undefined,
                        }}
                      />
                    )}
                    {obj.type === 'note' && (
                      isObjEditing ? (
                        <textarea
                          ref={inlineObjTextareaRef}
                          value={obj.text || ''}
                          onChange={(e) => store.updateObject(obj.id, { text: e.target.value }, true)}
                          onBlur={() => setEditingObjId(null)}
                          className="w-full h-full p-2 bg-[#FEF08A] border border-[#CA8A04] text-[#422006] outline-none resize-none"
                          style={{ fontSize: 10 * store.zoom }}
                        />
                      ) : (
                        <div className="w-full h-full p-2 bg-[#FEF08A] border border-[#CA8A04] text-[#422006] overflow-hidden whitespace-pre-wrap" style={{ fontSize: 10 * store.zoom }}>
                          {obj.text}
                        </div>
                      )
                    )}
                    {obj.type === 'stamp' && (
                      <div
                        className="w-full h-full flex items-center justify-center font-bold border-2 uppercase tracking-wider"
                        style={{ borderColor: obj.color, color: obj.color, fontSize: 11 * store.zoom }}
                      >
                        {obj.stampLabel || 'APPROVED'}
                      </div>
                    )}
                    {(obj.type === 'image' || obj.type === 'signature') && obj.imageDataUrl && (
                      <img src={obj.imageDataUrl} alt={obj.type} draggable={false} className="w-full h-full object-contain pointer-events-none" />
                    )}
                    {obj.type === 'form-text' && (
                      <input
                        value={obj.fieldValue || ''}
                        onChange={(e) => store.updateObject(obj.id, { fieldValue: e.target.value })}
                        placeholder={obj.fieldName || 'Text field'}
                        className="w-full h-full px-1.5 border border-slate-500 bg-blue-50/85 text-slate-900"
                        style={{ fontSize: 11 * store.zoom }}
                      />
                    )}
                    {obj.type === 'form-checkbox' && (
                      <div className="w-full h-full flex items-center justify-center border border-slate-600 bg-blue-50/85">
                        <input
                          type="checkbox"
                          checked={Boolean(obj.checked)}
                          onChange={(e) => store.updateObject(obj.id, { checked: e.target.checked })}
                        />
                      </div>
                    )}
                    {obj.type === 'form-dropdown' && (
                      <select
                        value={obj.fieldValue || ''}
                        onChange={(e) => store.updateObject(obj.id, { fieldValue: e.target.value })}
                        className="w-full h-full px-1 border border-slate-500 bg-blue-50/85 text-slate-900"
                        style={{ fontSize: 11 * store.zoom }}
                      >
                        {(obj.options || ['Approved', 'Pending']).map((opt) => (
                          <option key={opt} value={opt}>{opt}</option>
                        ))}
                      </select>
                    )}

                    {/* Resize Handle + Floating Glass Quick Action Bar */}
                    {isSel && !isObjEditing && (
                      <>
                        <div
                          onPointerDown={(e) => e.stopPropagation()}
                          style={{ top: obj.y < 38 ? 'calc(100% + 6px)' : -34 }}
                          className="absolute right-0 z-30 flex items-center gap-0.5 px-1 py-0.5 rounded-lg bg-[#0B0F1D]/95 border border-white/[0.14] shadow-xl whitespace-nowrap"
                        >
                          <button
                            onClick={() => store.moveObjectOrder(obj.id, 'front')}
                            title="Bring Forward"
                            className="p-1 rounded hover:bg-white/[0.1] text-slate-300 cursor-pointer"
                          >
                            <ArrowUpToLine className="w-3 h-3" />
                          </button>
                          <button
                            onClick={() => store.moveObjectOrder(obj.id, 'back')}
                            title="Send Backward"
                            className="p-1 rounded hover:bg-white/[0.1] text-slate-300 cursor-pointer"
                          >
                            <ArrowDownToLine className="w-3 h-3" />
                          </button>
                          <button
                            onClick={() => store.duplicateObject(obj.id)}
                            title="Duplicate (Ctrl+D)"
                            className="p-1 rounded hover:bg-white/[0.1] text-slate-300 cursor-pointer"
                          >
                            <Copy className="w-3 h-3" />
                          </button>
                          <button
                            onClick={() => store.deleteObject(obj.id)}
                            title="Delete"
                            className="p-1 rounded hover:bg-red-500/20 text-red-400 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                        <div
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            stageRef.current?.setPointerCapture(e.pointerId);
                            setDragState({
                              kind: 'resize',
                              objId: obj.id,
                              startX: e.clientX,
                              startY: e.clientY,
                              origX: obj.x,
                              origY: obj.y,
                              origW: obj.width,
                              origH: obj.height,
                              undoRecorded: false,
                            });
                          }}
                          className="absolute -right-1.5 -bottom-1.5 w-3.5 h-3.5 rounded-sm bg-[#7654F6] border-2 border-white cursor-se-resize shadow"
                        />
                      </>
                    )}
                  </div>
                );
              })}
            </div>
            <div className="mt-3 text-[11px] text-slate-500 tabular-nums">
              {Math.round(displayW)} × {Math.round(displayH)} pt
              {activePage && activePage.rotation % 360 !== 0 ? ` · Rotated ${activePage.rotation % 360}°` : ''}
            </div>
          </div>

          {/* Right Properties Panel (Desktop) */}
          <aside
            data-studio-inspector="true"
            className="hidden lg:flex w-72 flex-col border-l border-white/[0.08] bg-[#0B0E18] shrink-0 overflow-y-auto p-4 space-y-5"
          >
            {inspectorContent}
          </aside>

          {/* Mobile / Tablet Slide-over Properties Drawer */}
          {showMobileInspector && (
            <div className="lg:hidden fixed inset-0 z-40 flex justify-end bg-black/60" onClick={() => setShowMobileInspector(false)}>
              <div
                data-studio-inspector="true"
                className="w-72 max-w-[90vw] h-full bg-[#0B0E18] border-l border-white/[0.1] overflow-y-auto p-4 space-y-4"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between pb-2 border-b border-white/[0.08]">
                  <span className="font-display font-semibold text-sm text-white">Inspector</span>
                  <button onClick={() => setShowMobileInspector(false)} className="p-1 text-slate-400 hover:text-white cursor-pointer"><X className="w-4 h-4" /></button>
                </div>
                {inspectorContent}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Bottom Navigation & Zoom Bar */}
      {activeDoc && (
        <div className="h-10 px-4 border-t border-white/[0.07] bg-[#080B13] flex items-center justify-between gap-3 text-xs text-slate-400 shrink-0">
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              disabled={activePageIdx <= 0}
              onClick={() => store.setActivePage(activeDoc.pages[activePageIdx - 1].id)}
              className="p-1 rounded hover:bg-white/[0.08] disabled:opacity-30 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <input
              type="text"
              inputMode="numeric"
              aria-label="Jump to page"
              value={pageJumpDraft !== '' ? pageJumpDraft : String(activePageIdx + 1)}
              onChange={(e) => setPageJumpDraft(e.target.value.replace(/[^0-9]/g, ''))}
              onBlur={() => {
                const n = Number(pageJumpDraft);
                if (n >= 1 && n <= activeDoc.pages.length) store.setActivePage(activeDoc.pages[n - 1].id);
                setPageJumpDraft('');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  const n = Number(pageJumpDraft);
                  if (n >= 1 && n <= activeDoc.pages.length) store.setActivePage(activeDoc.pages[n - 1].id);
                  setPageJumpDraft('');
                  (e.target as HTMLInputElement).blur();
                }
              }}
              className="w-9 h-6 text-center rounded bg-white/[0.05] border border-white/[0.1] text-slate-200 tabular-nums focus:outline-none focus:border-[#7654F6]"
            />
            <span className="tabular-nums text-slate-500">/ {activeDoc.pages.length}</span>
            <button
              disabled={activePageIdx >= activeDoc.pages.length - 1}
              onClick={() => store.setActivePage(activeDoc.pages[activePageIdx + 1].id)}
              className="p-1 rounded hover:bg-white/[0.08] disabled:opacity-30 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            {activePage && (
              <button
                onClick={() => store.rotatePage(activePage.id, 90)}
                title="Rotate active page 90°"
                className="ml-1 p-1 rounded hover:bg-white/[0.08] text-slate-300 cursor-pointer"
              >
                <RotateCw className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="hidden lg:flex items-center gap-2 text-[11px] text-slate-500 truncate">
            <span>{toolHintForMode(store.toolMode)}</span>
            <span aria-hidden="true">·</span>
            <span>
              {store.autosaveStatus === 'saving' ? 'Saving...' : store.autosaveStatus === 'saved' ? 'Autosaved' : 'Active session'}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button onClick={fitToWidth} className="hidden sm:inline-flex px-2 py-0.5 rounded border border-white/[0.1] hover:bg-white/[0.08] text-[11px] text-slate-300 cursor-pointer">
              Fit
            </button>
            <button onClick={() => store.setZoom(store.zoom - 0.15)} className="p-1 rounded hover:bg-white/[0.08] cursor-pointer"><ZoomOut className="w-3.5 h-3.5" /></button>
            <select
              value={Math.round(store.zoom * 100)}
              onChange={(e) => store.setZoom(Number(e.target.value) / 100)}
              className="bg-[#111827] border border-white/[0.1] rounded px-1.5 py-0.5 text-xs tabular-nums text-slate-200"
            >
              {[25, 50, 75, 100, 125, 150, 200, 300, 400].map((pct) => (
                <option key={pct} value={pct}>{pct}%</option>
              ))}
            </select>
            <button onClick={() => store.setZoom(store.zoom + 0.15)} className="p-1 rounded hover:bg-white/[0.08] cursor-pointer"><ZoomIn className="w-3.5 h-3.5" /></button>
            <button
              onClick={() => {
                if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
                else document.documentElement.requestFullscreen().catch(() => {});
              }}
              title="Fullscreen"
              className="p-1 rounded hover:bg-white/[0.08] cursor-pointer"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {showSigModal && (
        <SignatureModal
          onClose={() => setShowSigModal(false)}
          onSelect={(dataUrl) => {
            store.setPendingSignature(dataUrl);
            store.setToolMode('signature');
            notify('Click anywhere on the PDF page to place your signature.');
          }}
        />
      )}

      {showWatermarkModal && activeDoc && (
        <PdfWatermarkModal
          open={showWatermarkModal}
          pageCount={activeDoc.pages.length}
          value={activeDoc.watermark}
          onChange={(next) => {
            store.updateDocOptions({ watermark: next });
            notify(next.enabled ? 'Watermark applied to document.' : 'Watermark removed.');
          }}
          onClose={() => setShowWatermarkModal(false)}
        />
      )}
    </div>
  );
}
