import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import JSZip from 'jszip';
import {
  AlertCircle,
  Check,
  Download,
  Eraser,
  Eye,
  Hand,
  Image as ImageIcon,
  Layers,
  Loader2,
  Maximize2,
  Paintbrush,
  Palette,
  Plus,
  Redo2,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  SplitSquareHorizontal,
  Trash2,
  Undo2,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import sampleBotanicalUrl from '../../assets/images/bg_sample_botanical_1798458936591.jpg';
import samplePortraitUrl from '../../assets/images/bg_sample_portrait_1798458935423.jpg';
import sampleProductUrl from '../../assets/images/bg_sample_product_1798458936462.jpg';
import {
  buildRefinedAlpha,
  decodeImageFile,
  DEFAULT_ADJUSTMENTS,
  exportCanvasAsPngBlob,
  renderCutoutToCanvas,
  runAiSegmentation,
  type BgModelProfile,
  type BgStageProgress,
  type CutoutAdjustments,
  type DecodedSourceImage,
} from '../../lib/bgRemoverEngine';
import { downloadBlob, formatBytes } from '../../lib/devUtils';

type ViewMode = 'split' | 'cutout' | 'original' | 'matte';
type ToolMode = 'pan' | 'restore' | 'erase';
type CheckerStyle = 'dark' | 'light';

interface HistorySnapshot {
  adjustments: CutoutAdjustments;
  brushDelta: Int16Array | null;
}

interface StudioItem {
  id: string;
  name: string;
  fileSize: number;
  source: DecodedSourceImage;
  baseAlpha: Uint8ClampedArray | null;
  brushDelta: Int16Array | null;
  adjustments: CutoutAdjustments;
  history: HistorySnapshot[];
  historyIndex: number;
  status: 'queued' | 'processing' | 'ready' | 'cancelled' | 'error';
  progress: BgStageProgress | null;
  errorMessage?: string;
  modelProfile: BgModelProfile;
}

const SAMPLE_PHOTOS = [
  { id: 'sample-portrait', label: 'Portrait & Hair', url: samplePortraitUrl, fileName: 'portrait-sample.jpg' },
  { id: 'sample-product', label: 'Studio Product', url: sampleProductUrl, fileName: 'headphones-product.jpg' },
  { id: 'sample-botanical', label: 'Complex Edges', url: sampleBotanicalUrl, fileName: 'botanical-object.jpg' },
];

const COLOR_SWATCHES = [
  '#7654F6',
  '#A78BFA',
  '#F09BCB',
  '#0F172A',
  '#F8FAFC',
  '#E11D48',
  '#0D9488',
  '#F59E0B',
];

const ACCEPTED_MIME = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp']);
const ACCEPTED_EXT = /\.(png|jpe?g|webp)$/i;

function uid(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function cloneSnapshot(adj: CutoutAdjustments, delta: Int16Array | null): HistorySnapshot {
  return {
    adjustments: { ...adj },
    brushDelta: delta ? new Int16Array(delta) : null,
  };
}

function buildPreviewImage(
  source: DecodedSourceImage,
  baseAlpha: Uint8ClampedArray,
  brushDelta: Int16Array | null,
  maxEdge = 1100
): {
  previewSource: DecodedSourceImage;
  previewBaseAlpha: Uint8ClampedArray;
  previewBrushDelta: Int16Array | null;
} {
  const longest = Math.max(source.width, source.height);
  if (longest <= maxEdge) {
    return {
      previewSource: source,
      previewBaseAlpha: baseAlpha,
      previewBrushDelta: brushDelta,
    };
  }

  const scale = maxEdge / longest;
  const pw = Math.max(1, Math.round(source.width * scale));
  const ph = Math.max(1, Math.round(source.height * scale));

  // Downsample RGB source smoothly
  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = source.width;
  srcCanvas.height = source.height;
  srcCanvas.getContext('2d')!.putImageData(
    new ImageData(new Uint8ClampedArray(source.rgba), source.width, source.height),
    0,
    0
  );

  const dstCanvas = document.createElement('canvas');
  dstCanvas.width = pw;
  dstCanvas.height = ph;
  const dstCtx = dstCanvas.getContext('2d')!;
  dstCtx.imageSmoothingEnabled = true;
  dstCtx.imageSmoothingQuality = 'high';
  dstCtx.drawImage(srcCanvas, 0, 0, pw, ph);
  const previewRgba = dstCtx.getImageData(0, 0, pw, ph).data;

  // Downsample baseAlpha via nearest/bilinear lookup
  const previewBaseAlpha = new Uint8ClampedArray(pw * ph);
  const previewBrushDelta = brushDelta ? new Int16Array(pw * ph) : null;
  for (let y = 0; y < ph; y++) {
    const sy = Math.min(source.height - 1, Math.round((y / ph) * source.height));
    for (let x = 0; x < pw; x++) {
      const sx = Math.min(source.width - 1, Math.round((x / pw) * source.width));
      const sIdx = sy * source.width + sx;
      const dIdx = y * pw + x;
      previewBaseAlpha[dIdx] = baseAlpha[sIdx];
      if (previewBrushDelta && brushDelta) {
        previewBrushDelta[dIdx] = brushDelta[sIdx];
      }
    }
  }

  srcCanvas.width = 0;
  srcCanvas.height = 0;
  dstCanvas.width = 0;
  dstCanvas.height = 0;

  return {
    previewSource: {
      ...source,
      width: pw,
      height: ph,
      rgba: previewRgba,
    },
    previewBaseAlpha,
    previewBrushDelta,
  };
}

export function BackgroundRemoverStudio() {
  const [items, setItems] = useState<StudioItem[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [modelProfile, setModelProfile] = useState<BgModelProfile>('general');

  // Workspace view & interaction state
  const [viewMode, setViewMode] = useState<ViewMode>('split');
  const [toolMode, setToolMode] = useState<ToolMode>('pan');
  const [checkerStyle, setCheckerStyle] = useState<CheckerStyle>('dark');
  const [splitPct, setSplitPct] = useState(52);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [brushSize, setBrushSize] = useState(32);
  const [brushHardness, setBrushHardness] = useState(70);

  // Drag/upload & export state
  const [dropActive, setDropActive] = useState(false);
  const [uploadNotice, setUploadNotice] = useState('');
  const [exportingPng, setExportingPng] = useState(false);
  const [exportingZip, setExportingZip] = useState(false);
  const [downloadedFeedback, setDownloadedFeedback] = useState(false);

  // Custom background photo state
  const [customBgUrl, setCustomBgUrl] = useState<string | null>(null);
  const [customBgName, setCustomBgName] = useState('');
  const [customBgImgEl, setCustomBgImgEl] = useState<HTMLImageElement | null>(null);

  // Pointer & brush cursor refs
  const stageRef = useRef<HTMLDivElement | null>(null);
  const resultCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const bgFileInputRef = useRef<HTMLInputElement | null>(null);
  const activeAbortRef = useRef<AbortController | null>(null);
  const queueRunningRef = useRef(false);
  const draggingSplitRef = useRef(false);
  const panningRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const brushingRef = useRef<{ lastX: number; lastY: number } | null>(null);
  const brushWorkingDeltaRef = useRef<Int16Array | null>(null);
  const [brushCursor, setBrushCursor] = useState<{ x: number; y: number; visible: boolean }>({
    x: 0,
    y: 0,
    visible: false,
  });
  const [stageSize, setStageSize] = useState({ w: 800, h: 520 });

  const activeItem = useMemo(
    () => items.find((i) => i.id === activeId) || items[0] || null,
    [items, activeId]
  );

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const updateSize = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        setStageSize({ w: r.width, h: r.height });
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [Boolean(activeItem)]);

  useEffect(() => {
    const el = stageRef.current;
    if (!el || !activeItem) return;
    const onWheel = (e: globalThis.WheelEvent) => {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.14 : -0.14;
      setZoom((z) => Math.max(0.25, Math.min(4, Number((z + delta).toFixed(2)))));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [activeItem]);

  // Clean up object URL on custom bg change
  useEffect(() => {
    return () => {
      if (customBgUrl && customBgUrl.startsWith('blob:')) {
        URL.revokeObjectURL(customBgUrl);
      }
    };
  }, [customBgUrl]);

  // Process next queued item sequentially to guard memory
  const pumpQueue = useCallback(async (itemsSnapshot: StudioItem[]) => {
    if (queueRunningRef.current) return;
    const next = itemsSnapshot.find((it) => it.status === 'queued');
    if (!next) return;

    queueRunningRef.current = true;
    const controller = new AbortController();
    activeAbortRef.current = controller;

    setItems((prev) =>
      prev.map((it) =>
        it.id === next.id
          ? {
              ...it,
              status: 'processing',
              errorMessage: undefined,
              progress: { phase: 'preparing', progress: 4, message: 'Preparing AI cutout studio...' },
            }
          : it
      )
    );

    try {
      const alpha = await runAiSegmentation(
        next.source,
        next.modelProfile,
        (prog) => {
          setItems((prev) =>
            prev.map((it) => (it.id === next.id ? { ...it, progress: prog } : it))
          );
        },
        controller.signal
      );

      setItems((prev) =>
        prev.map((it) =>
          it.id === next.id
            ? {
                ...it,
                baseAlpha: alpha,
                status: 'ready',
                progress: null,
                errorMessage: undefined,
              }
            : it
        )
      );
    } catch (err) {
      const aborted =
        controller.signal.aborted || (err instanceof DOMException && err.name === 'AbortError');
      const msg = err instanceof Error ? err.message : 'Background removal could not complete.';
      setItems((prev) =>
        prev.map((it) =>
          it.id === next.id
            ? {
                ...it,
                status: aborted ? 'cancelled' : 'error',
                progress: null,
                errorMessage: aborted
                  ? 'Processing cancelled. Click Re-run Cutout anytime to resume.'
                  : msg,
              }
            : it
        )
      );
    } finally {
      activeAbortRef.current = null;
      queueRunningRef.current = false;
    }
  }, []);

  useEffect(() => {
    if (!queueRunningRef.current && items.some((it) => it.status === 'queued')) {
      void pumpQueue(items);
    }
  }, [items, pumpQueue]);

  // Add image files safely
  const ingestFiles = useCallback(
    async (fileList: File[]) => {
      setUploadNotice('');
      if (!fileList.length) return;

      const validFiles: File[] = [];
      const rejected: string[] = [];

      for (const f of fileList) {
        if (ACCEPTED_MIME.has(f.type.toLowerCase()) || ACCEPTED_EXT.test(f.name)) {
          if (f.size === 0) {
            rejected.push(`${f.name} (empty file)`);
          } else {
            validFiles.push(f);
          }
        } else {
          rejected.push(f.name);
        }
      }

      if (rejected.length) {
        setUploadNotice(
          `Skipped unsupported file${rejected.length > 1 ? 's' : ''}: ${rejected.slice(0, 3).join(', ')}. Supported formats: PNG, JPG, JPEG, WEBP.`
        );
      }

      if (!validFiles.length) return;

      // Safety cap for device memory in multi-image queue
      const remainingSlots = Math.max(0, 12 - items.length);
      const batch = validFiles.slice(0, remainingSlots);
      if (validFiles.length > remainingSlots) {
        setUploadNotice(
          `Added ${batch.length} image${batch.length === 1 ? '' : 's'}. Workspace supports up to 12 simultaneous images to protect device memory.`
        );
      }
      if (!batch.length) return;

      const decodedItems: StudioItem[] = [];
      for (const file of batch) {
        try {
          const decoded = await decodeImageFile(file);
          const initSnap = cloneSnapshot(DEFAULT_ADJUSTMENTS, null);
          decodedItems.push({
            id: uid(),
            name: file.name || 'image.png',
            fileSize: file.size,
            source: decoded,
            baseAlpha: null,
            brushDelta: null,
            adjustments: { ...DEFAULT_ADJUSTMENTS },
            history: [initSnap],
            historyIndex: 0,
            status: 'queued',
            progress: { phase: 'preparing', progress: 0, message: 'Waiting in queue...' },
            modelProfile,
          });
        } catch (err) {
          setUploadNotice(err instanceof Error ? err.message : `Could not open ${file.name}.`);
        }
      }

      if (!decodedItems.length) return;
      setItems((prev) => [...prev, ...decodedItems]);
      setActiveId((prevId) => prevId || decodedItems[0].id);
      if (decodedItems.length > 0 && items.length === 0) {
        setZoom(1);
        setPan({ x: 0, y: 0 });
      }
    },
    [items.length, modelProfile]
  );

  // Paste image support (Ctrl+V / Cmd+V)
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      const clipboardFiles = Array.from(e.clipboardData?.files || []);
      if (clipboardFiles.length) {
        e.preventDefault();
        void ingestFiles(clipboardFiles);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [ingestFiles]);

  // Sample photo loader
  const loadSamplePhoto = async (url: string, fileName: string) => {
    try {
      setUploadNotice('');
      const resp = await fetch(url);
      const blob = await resp.blob();
      const file = new File([blob], fileName, { type: blob.type || 'image/jpeg' });
      await ingestFiles([file]);
    } catch {
      setUploadNotice('Unable to load sample image.');
    }
  };

  // Update active item adjustments with history push
  const updateActiveAdjustments = useCallback(
    (patch: Partial<CutoutAdjustments>, recordHistory = true) => {
      if (!activeItem) return;
      setItems((prev) =>
        prev.map((it) => {
          if (it.id !== activeItem.id) return it;
          const nextAdj = { ...it.adjustments, ...patch };
          if (!recordHistory) {
            return { ...it, adjustments: nextAdj };
          }
          const baseHist = it.history.slice(0, it.historyIndex + 1);
          const nextHist = [...baseHist, cloneSnapshot(nextAdj, it.brushDelta)].slice(-20);
          return {
            ...it,
            adjustments: nextAdj,
            history: nextHist,
            historyIndex: nextHist.length - 1,
          };
        })
      );
    },
    [activeItem]
  );

  // Undo / Redo / Reset
  const canUndo = Boolean(activeItem && activeItem.historyIndex > 0);
  const canRedo = Boolean(activeItem && activeItem.historyIndex < activeItem.history.length - 1);

  const handleUndo = useCallback(() => {
    if (!activeItem || activeItem.historyIndex <= 0) return;
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== activeItem.id || it.historyIndex <= 0) return it;
        const idx = it.historyIndex - 1;
        const snap = it.history[idx];
        return {
          ...it,
          adjustments: { ...snap.adjustments },
          brushDelta: snap.brushDelta ? new Int16Array(snap.brushDelta) : null,
          historyIndex: idx,
        };
      })
    );
  }, [activeItem]);

  const handleRedo = useCallback(() => {
    if (!activeItem || activeItem.historyIndex >= activeItem.history.length - 1) return;
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== activeItem.id || it.historyIndex >= it.history.length - 1) return it;
        const idx = it.historyIndex + 1;
        const snap = it.history[idx];
        return {
          ...it,
          adjustments: { ...snap.adjustments },
          brushDelta: snap.brushDelta ? new Int16Array(snap.brushDelta) : null,
          historyIndex: idx,
        };
      })
    );
  }, [activeItem]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        if (e.shiftKey) {
          e.preventDefault();
          handleRedo();
        } else {
          e.preventDefault();
          handleUndo();
        }
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo]);

  const handleResetAdjustments = () => {
    if (!activeItem) return;
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== activeItem.id) return it;
        const baseHist = it.history.slice(0, it.historyIndex + 1);
        const snap = cloneSnapshot(DEFAULT_ADJUSTMENTS, null);
        const nextHist = [...baseHist, snap].slice(-20);
        return {
          ...it,
          adjustments: { ...DEFAULT_ADJUSTMENTS },
          brushDelta: null,
          history: nextHist,
          historyIndex: nextHist.length - 1,
        };
      })
    );
  };

  const handleCancelProcessing = () => {
    activeAbortRef.current?.abort();
    setItems((prev) =>
      prev.map((it) =>
        it.status === 'queued'
          ? { ...it, status: 'cancelled', progress: null, errorMessage: 'Cancelled.' }
          : it
      )
    );
  };

  const handleRerunItem = (itemId: string, overrideProfile?: BgModelProfile) => {
    const nextProf = overrideProfile || modelProfile;
    if (overrideProfile) setModelProfile(overrideProfile);
    setItems((prev) =>
      prev.map((it) =>
        it.id === itemId
          ? {
              ...it,
              modelProfile: nextProf,
              status: 'queued',
              errorMessage: undefined,
              progress: { phase: 'preparing', progress: 0, message: 'Queued for cutout...' },
            }
          : it
      )
    );
  };

  const handleRemoveItem = (itemId: string) => {
    setItems((prev) => {
      const next = prev.filter((it) => it.id !== itemId);
      if (activeId === itemId) {
        setActiveId(next[0]?.id || null);
      }
      return next;
    });
  };

  const handleClearWorkspace = () => {
    activeAbortRef.current?.abort();
    setItems([]);
    setActiveId(null);
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setUploadNotice('');
  };

  // Preview-resolution cache per active item to guarantee smooth 60fps slider & brush rendering
  const previewBundle = useMemo(() => {
    if (!activeItem || !activeItem.baseAlpha) return null;
    return buildPreviewImage(activeItem.source, activeItem.baseAlpha, activeItem.brushDelta, 1100);
  }, [activeItem?.id, activeItem?.source, activeItem?.baseAlpha, activeItem?.brushDelta]);

  // Render live processed canvas whenever adjustments, brush, viewMode, or custom bg changes
  useEffect(() => {
    const canvas = resultCanvasRef.current;
    if (!canvas || !activeItem || !activeItem.baseAlpha || !previewBundle) return;

    const refined = buildRefinedAlpha(
      previewBundle.previewBaseAlpha,
      previewBundle.previewSource.width,
      previewBundle.previewSource.height,
      activeItem.adjustments,
      previewBundle.previewBrushDelta
    );

    renderCutoutToCanvas(
      canvas,
      previewBundle.previewSource,
      refined,
      activeItem.adjustments,
      customBgImgEl,
      { matteOnly: viewMode === 'matte' }
    );
  }, [activeItem, previewBundle, customBgImgEl, viewMode]);

  // Handle custom background image upload
  const handleCustomBgUpload = async (file: File | undefined) => {
    if (!file) return;
    if (customBgUrl && customBgUrl.startsWith('blob:')) {
      URL.revokeObjectURL(customBgUrl);
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      setCustomBgImgEl(img);
      setCustomBgUrl(url);
      setCustomBgName(file.name);
      updateActiveAdjustments({ bgType: 'image' });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      setUploadNotice('Unable to load custom background image.');
    };
    img.src = url;
  };

  // Export single full-resolution PNG
  const handleDownloadPng = async () => {
    if (!activeItem || !activeItem.baseAlpha) return;
    setExportingPng(true);
    try {
      const offscreen = document.createElement('canvas');
      const refined = buildRefinedAlpha(
        activeItem.baseAlpha,
        activeItem.source.width,
        activeItem.source.height,
        activeItem.adjustments,
        activeItem.brushDelta
      );
      renderCutoutToCanvas(offscreen, activeItem.source, refined, activeItem.adjustments, customBgImgEl);
      const blob = await exportCanvasAsPngBlob(offscreen);
      offscreen.width = 0;
      offscreen.height = 0;
      const baseName = activeItem.name.replace(/\.[^.]+$/, '') || 'cutout';
      downloadBlob(blob, `${baseName}-aahora-cutout.png`);
      setDownloadedFeedback(true);
      window.setTimeout(() => setDownloadedFeedback(false), 2000);
    } catch (err) {
      setUploadNotice(err instanceof Error ? err.message : 'Failed to export PNG.');
    } finally {
      setExportingPng(false);
    }
  };

  // Export all ready images as ZIP
  const readyCount = useMemo(() => items.filter((it) => it.status === 'ready').length, [items]);
  const handleDownloadAllZip = async () => {
    const readyItems = items.filter((it) => it.status === 'ready' && it.baseAlpha);
    if (!readyItems.length) return;
    setExportingZip(true);
    try {
      const zip = new JSZip();
      for (const item of readyItems) {
        const offscreen = document.createElement('canvas');
        const refined = buildRefinedAlpha(
          item.baseAlpha!,
          item.source.width,
          item.source.height,
          item.adjustments,
          item.brushDelta
        );
        renderCutoutToCanvas(offscreen, item.source, refined, item.adjustments, customBgImgEl);
        const blob = await exportCanvasAsPngBlob(offscreen);
        offscreen.width = 0;
        offscreen.height = 0;
        const baseName = item.name.replace(/\.[^.]+$/, '') || item.id;
        zip.file(`${baseName}-cutout.png`, blob);
      }
      const zipBlob = await zip.generateAsync({ type: 'blob' });
      downloadBlob(zipBlob, `aahora-cutouts-${readyItems.length}.zip`);
    } catch (err) {
      setUploadNotice(err instanceof Error ? err.message : 'Failed to create ZIP archive.');
    } finally {
      setExportingZip(false);
    }
  };

  // Brush helper: paint onto source-resolution brushDelta & preview live
  const applyBrushStroke = useCallback(
    (clientX: number, clientY: number, prevClient?: { x: number; y: number }) => {
      if (!activeItem || !activeItem.baseAlpha || !resultCanvasRef.current) return;
      const canvasEl = resultCanvasRef.current;
      const rect = canvasEl.getBoundingClientRect();
      if (!rect.width || !rect.height) return;

      if (!brushWorkingDeltaRef.current) {
        brushWorkingDeltaRef.current = activeItem.brushDelta
          ? new Int16Array(activeItem.brushDelta)
          : new Int16Array(activeItem.source.width * activeItem.source.height);
      }

      const deltaBuf = brushWorkingDeltaRef.current;
      const w = activeItem.source.width;
      const h = activeItem.source.height;
      const toImgX = (cx: number) => ((cx - rect.left) / rect.width) * w;
      const toImgY = (cy: number) => ((cy - rect.top) / rect.height) * h;

      const x1 = toImgX(clientX);
      const y1 = toImgY(clientY);
      const x0 = prevClient ? toImgX(prevClient.x) : x1;
      const y0 = prevClient ? toImgY(prevClient.y) : y1;

      const radius = Math.max(2, ((brushSize / 2) / rect.width) * w);
      const hardness = brushHardness / 100;
      const sign = toolMode === 'restore' ? 1 : -1;

      const dist = Math.hypot(x1 - x0, y1 - y0);
      const steps = Math.max(1, Math.ceil(dist / Math.max(1, radius * 0.35)));

      for (let s = 0; s <= steps; s++) {
        const t = steps === 0 ? 0 : s / steps;
        const cx = x0 + (x1 - x0) * t;
        const cy = y0 + (y1 - y0) * t;
        const minX = Math.max(0, Math.floor(cx - radius));
        const maxX = Math.min(w - 1, Math.ceil(cx + radius));
        const minY = Math.max(0, Math.floor(cy - radius));
        const maxY = Math.min(h - 1, Math.ceil(cy + radius));

        for (let py = minY; py <= maxY; py++) {
          for (let px = minX; px <= maxX; px++) {
            const d = Math.hypot(px - cx, py - cy);
            if (d > radius) continue;
            const norm = d / radius;
            const falloff = norm <= hardness ? 1 : Math.max(0, 1 - (norm - hardness) / Math.max(0.01, 1 - hardness));
            const idx = py * w + px;
            const stepAmt = Math.round(255 * falloff * sign);
            const targetVal = sign > 0 ? Math.max(deltaBuf[idx], stepAmt) : Math.min(deltaBuf[idx], stepAmt);
            deltaBuf[idx] = Math.max(-255, Math.min(255, targetVal));
          }
        }
      }

      // Update live item brushDelta immediately for visual feedback
      setItems((prev) =>
        prev.map((it) =>
          it.id === activeItem.id ? { ...it, brushDelta: new Int16Array(deltaBuf) } : it
        )
      );
    },
    [activeItem, brushHardness, brushSize, toolMode]
  );

  // Stage pointer handlers (split slider, pan, or touch-up brush)
  const handleStagePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!activeItem) return;
    if (viewMode === 'split' && toolMode === 'pan' && activeItem.status === 'ready') {
      const target = e.target as HTMLElement;
      if (target.closest('[data-split-handle="true"]')) {
        draggingSplitRef.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
        return;
      }
    }

    if ((toolMode === 'restore' || toolMode === 'erase') && viewMode === 'cutout' && activeItem.status === 'ready') {
      brushingRef.current = { lastX: e.clientX, lastY: e.clientY };
      brushWorkingDeltaRef.current = activeItem.brushDelta
        ? new Int16Array(activeItem.brushDelta)
        : new Int16Array(activeItem.source.width * activeItem.source.height);
      applyBrushStroke(e.clientX, e.clientY);
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }

    if (toolMode === 'pan') {
      panningRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        origX: pan.x,
        origY: pan.y,
      };
      e.currentTarget.setPointerCapture(e.pointerId);
    }
  };

  const handleStagePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if ((toolMode === 'restore' || toolMode === 'erase') && viewMode === 'cutout' && stageRef.current) {
      const stageRect = stageRef.current.getBoundingClientRect();
      setBrushCursor({
        x: e.clientX - stageRect.left,
        y: e.clientY - stageRect.top,
        visible: true,
      });
    } else if (brushCursor.visible) {
      setBrushCursor((b) => ({ ...b, visible: false }));
    }

    if (draggingSplitRef.current && stageRef.current) {
      const rect = stageRef.current.getBoundingClientRect();
      const pct = Math.max(2, Math.min(98, ((e.clientX - rect.left) / rect.width) * 100));
      setSplitPct(pct);
      return;
    }

    if (brushingRef.current) {
      const prev = brushingRef.current;
      applyBrushStroke(e.clientX, e.clientY, { x: prev.lastX, y: prev.lastY });
      brushingRef.current = { lastX: e.clientX, lastY: e.clientY };
      return;
    }

    if (panningRef.current) {
      const dx = e.clientX - panningRef.current.startX;
      const dy = e.clientY - panningRef.current.startY;
      setPan({ x: panningRef.current.origX + dx, y: panningRef.current.origY + dy });
    }
  };

  const handleStagePointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (draggingSplitRef.current) draggingSplitRef.current = false;
    if (panningRef.current) panningRef.current = null;
    if (brushingRef.current && activeItem) {
      brushingRef.current = null;
      const committedDelta = brushWorkingDeltaRef.current
        ? new Int16Array(brushWorkingDeltaRef.current)
        : null;
      brushWorkingDeltaRef.current = null;
      setItems((prev) =>
        prev.map((it) => {
          if (it.id !== activeItem.id) return it;
          const baseHist = it.history.slice(0, it.historyIndex + 1);
          const nextHist = [...baseHist, cloneSnapshot(it.adjustments, committedDelta)].slice(-20);
          return {
            ...it,
            brushDelta: committedDelta,
            history: nextHist,
            historyIndex: nextHist.length - 1,
          };
        })
      );
    }
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if not captured
    }
  };

  const fittedFrameSize = useMemo(() => {
    if (!activeItem) return { w: 400, h: 300 };
    const padX = 40;
    const padY = 64;
    const availW = Math.max(160, stageSize.w - padX);
    const availH = Math.max(160, stageSize.h - padY);
    const scale = Math.min(availW / activeItem.source.width, availH / activeItem.source.height);
    return {
      w: Math.max(1, Math.round(activeItem.source.width * scale)),
      h: Math.max(1, Math.round(activeItem.source.height * scale)),
    };
  }, [activeItem, stageSize]);

  const handleDropZoneDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDropActive(false);
    const list = Array.from(e.dataTransfer.files || []);
    if (list.length) void ingestFiles(list);
  };

  const checkerBackgroundStyle = useMemo(() => {
    if (checkerStyle === 'light') {
      return {
        backgroundColor: '#F3F4F6',
        backgroundImage:
          'linear-gradient(45deg, #E5E7EB 25%, transparent 25%), linear-gradient(-45deg, #E5E7EB 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #E5E7EB 75%), linear-gradient(-45deg, transparent 75%, #E5E7EB 75%)',
        backgroundSize: '20px 20px',
        backgroundPosition: '0 0, 0 10px, 10px -10px, -10px 0px',
      };
    }
    return {
      backgroundColor: '#12101E',
      backgroundImage:
        'linear-gradient(45deg, #1B1730 25%, transparent 25%), linear-gradient(-45deg, #1B1730 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #1B1730 75%), linear-gradient(-45deg, transparent 75%, #1B1730 75%)',
      backgroundSize: '20px 20px',
      backgroundPosition: '0 0, 0 10px, 10px -10px, -10px 0px',
    };
  }, [checkerStyle]);

  return (
    <div
      className="space-y-4"
      onDragOver={(e) => {
        e.preventDefault();
        setDropActive(true);
      }}
      onDragLeave={() => setDropActive(false)}
      onDrop={handleDropZoneDrop}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
        multiple
        className="hidden"
        onChange={(e) => {
          const list = Array.from(e.target.files || []);
          e.target.value = '';
          if (list.length) void ingestFiles(list);
        }}
      />
      <input
        ref={bgFileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          void handleCustomBgUpload(file);
        }}
      />

      {uploadNotice && (
        <div className="flex items-start justify-between gap-3 px-4 py-3 rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-xs">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{uploadNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setUploadNotice('')}
            className="opacity-70 hover:opacity-100 cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* EMPTY UPLOAD WORKSPACE */}
      {!activeItem ? (
        <div
          className={`rounded-2xl border transition-colors ${
            dropActive
              ? 'border-[var(--aa-primary)] bg-[#7654F6]/[0.06]'
              : 'border-[var(--aa-border-strong)] bg-[var(--aa-surface)]'
          }`}
          style={{ boxShadow: 'var(--aa-shadow-soft)' }}
        >
          <div className="p-8 sm:p-14 flex flex-col items-center text-center">
            <div className="w-14 h-14 rounded-2xl bg-[#7654F6]/12 border border-[#7654F6]/25 flex items-center justify-center text-[var(--aa-primary)] mb-5">
              <Upload className="w-6 h-6" />
            </div>

            <h2 className="font-display text-xl sm:text-2xl font-semibold text-[var(--aa-text)]">
              Drop photos to remove backgrounds automatically
            </h2>
            <p className="mt-2 text-sm text-[var(--aa-muted)] max-w-lg leading-relaxed">
              Instant subject detection for portraits, products, and complex edges. Supports PNG, JPG, JPEG, and WEBP · Paste with Ctrl+V · Processed privately on your device.
            </p>

            {/* Precision profile selector */}
            <div className="mt-6 inline-flex items-center gap-1 p-1 rounded-xl bg-[var(--aa-bg-secondary)] border border-[var(--aa-border)] text-xs">
              <button
                type="button"
                onClick={() => setModelProfile('general')}
                className={`px-3.5 py-1.5 rounded-lg font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  modelProfile === 'general'
                    ? 'bg-[var(--aa-surface)] text-[var(--aa-text)] shadow-sm'
                    : 'text-[var(--aa-muted)] hover:text-[var(--aa-text)]'
                }`}
              >
                Studio Balanced (Products &amp; People)
              </button>
              <button
                type="button"
                onClick={() => setModelProfile('portrait')}
                className={`px-3.5 py-1.5 rounded-lg font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  modelProfile === 'portrait'
                    ? 'bg-[var(--aa-surface)] text-[var(--aa-text)] shadow-sm'
                    : 'text-[var(--aa-muted)] hover:text-[var(--aa-text)]'
                }`}
              >
                Portrait Express (Fast Hair Cutout)
              </button>
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="aa-btn-primary h-11 px-6 rounded-xl text-sm font-semibold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
              >
                <Upload className="w-4 h-4" />
                Select Images
              </button>
            </div>

            {/* Sample Photos Strip */}
            <div className="w-full max-w-2xl mt-10 pt-8 border-t border-[var(--aa-border)]">
              <div className="text-xs font-medium text-[var(--aa-muted)] mb-4">
                No image handy? Test AI subject detection with a studio sample
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                {SAMPLE_PHOTOS.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => void loadSamplePhoto(s.url, s.fileName)}
                    className="group flex items-center gap-3 p-2.5 rounded-xl border border-[var(--aa-border)] bg-[var(--aa-bg-secondary)]/60 hover:border-[var(--aa-primary)]/50 hover:bg-[var(--aa-hover)] text-left transition-all cursor-pointer"
                  >
                    <img
                      src={s.url}
                      alt={s.label}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="w-14 h-11 rounded-lg object-cover shrink-0 bg-[var(--aa-bg)]"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[var(--aa-text)] truncate group-hover:text-[var(--aa-primary)] transition-colors">
                        {s.label}
                      </div>
                      <div className="text-[11px] text-[var(--aa-subtle)]">Try sample</div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* ACTIVE IMAGE STUDIO WORKSPACE */
        <div className="rounded-2xl border border-[var(--aa-border-strong)] bg-[var(--aa-surface)] overflow-hidden" style={{ boxShadow: 'var(--aa-shadow-soft)' }}>
          {/* Top Studio Toolbar */}
          <div className="px-4 py-2.5 border-b border-[var(--aa-border)] bg-[var(--aa-bg-secondary)]/70 flex flex-wrap items-center justify-between gap-3">
            {/* Left Group: Upload & History */}
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="aa-btn-secondary h-8.5 px-3 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Photo
              </button>
              <button
                type="button"
                onClick={handleClearWorkspace}
                className="aa-btn-secondary h-8.5 px-3 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                title="Start fresh with new image"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                New Session
              </button>
              <div className="h-5 w-px bg-[var(--aa-border-strong)] mx-1 hidden sm:block" />
              <button
                type="button"
                onClick={handleUndo}
                disabled={!canUndo}
                title="Undo (Ctrl+Z)"
                className="h-8.5 w-8.5 rounded-lg inline-flex items-center justify-center border border-[var(--aa-border)] text-[var(--aa-text)] hover:bg-[var(--aa-hover)] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
              >
                <Undo2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleRedo}
                disabled={!canRedo}
                title="Redo (Ctrl+Shift+Z)"
                className="h-8.5 w-8.5 rounded-lg inline-flex items-center justify-center border border-[var(--aa-border)] text-[var(--aa-text)] hover:bg-[var(--aa-hover)] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
              >
                <Redo2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleResetAdjustments}
                title="Reset refinements & background"
                className="h-8.5 px-2.5 rounded-lg inline-flex items-center gap-1 border border-[var(--aa-border)] text-xs text-[var(--aa-muted)] hover:text-[var(--aa-text)] hover:bg-[var(--aa-hover)] cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3 h-3" />
                Reset
              </button>
            </div>

            {/* Center Group: View Modes */}
            <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[var(--aa-bg)] border border-[var(--aa-border)] text-xs">
              {(
                [
                  { id: 'split', label: 'Split', icon: SplitSquareHorizontal },
                  { id: 'cutout', label: 'Cutout', icon: Layers },
                  { id: 'original', label: 'Original', icon: Eye },
                  { id: 'matte', label: 'Matte', icon: SlidersHorizontal },
                ] as const
              ).map((m) => {
                const Icon = m.icon;
                const active = viewMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setViewMode(m.id);
                      if (m.id !== 'cutout' && toolMode !== 'pan') {
                        setToolMode('pan');
                      }
                    }}
                    className={`h-7 px-2.5 rounded-md inline-flex items-center gap-1.5 font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-[var(--aa-primary)] text-white'
                        : 'text-[var(--aa-muted)] hover:text-[var(--aa-text)]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">{m.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Right Group: Primary Download CTA */}
            <div className="flex items-center gap-2">
              {readyCount > 1 && (
                <button
                  type="button"
                  disabled={exportingZip}
                  onClick={() => void handleDownloadAllZip()}
                  className="aa-btn-secondary h-8.5 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  {exportingZip ? 'Zipping...' : `All (${readyCount}) ZIP`}
                </button>
              )}
              <button
                type="button"
                disabled={activeItem.status !== 'ready' || exportingPng}
                onClick={() => void handleDownloadPng()}
                className="aa-btn-primary h-8.5 px-4 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-50"
              >
                {downloadedFeedback ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    Downloaded
                  </>
                ) : (
                  <>
                    <Download className="w-3.5 h-3.5" />
                    {exportingPng ? 'Preparing...' : 'Download PNG'}
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Main Workspace Grid: Canvas + Inspector */}
          <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_340px]">
            {/* Left Canvas + Filmstrip */}
            <div className="flex flex-col min-w-0 border-b xl:border-b-0 xl:border-r border-[var(--aa-border)]">
              {/* Interactive Canvas Viewport */}
              <div
                ref={stageRef}
                onPointerDown={handleStagePointerDown}
                onPointerMove={handleStagePointerMove}
                onPointerUp={handleStagePointerUp}
                onPointerLeave={() => setBrushCursor((b) => ({ ...b, visible: false }))}
                className={`relative h-[440px] sm:h-[540px] overflow-hidden select-none ${
                  toolMode === 'pan'
                    ? 'cursor-grab active:cursor-grabbing'
                    : viewMode === 'cutout'
                      ? 'cursor-none'
                      : 'cursor-default'
                }`}
                style={{ backgroundColor: 'var(--aa-bg)' }}
              >
                {/* Layer 1: Original Source Photo (visible in Original and left side of Split) */}
                {(viewMode === 'original' || viewMode === 'split' || activeItem.status !== 'ready') && (
                  <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                    <div
                      className="transition-transform duration-75 will-change-transform shadow-2xl"
                      style={{
                        width: fittedFrameSize.w,
                        height: fittedFrameSize.h,
                        transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
                      }}
                    >
                      <img
                        src={activeItem.source.previewDataUrl}
                        alt={activeItem.name}
                        draggable={false}
                        className="w-full h-full object-contain block"
                      />
                    </div>
                  </div>
                )}

                {/* Layer 2: Processed Cutout / Matte (clipped cleanly to right side in Split mode) */}
                {activeItem.status === 'ready' && viewMode !== 'original' && (
                  <div
                    className="absolute inset-0 flex items-center justify-center pointer-events-none overflow-hidden"
                    style={{
                      ...(activeItem.adjustments.bgType === 'transparent' && viewMode !== 'matte'
                        ? checkerBackgroundStyle
                        : {}),
                      ...(viewMode === 'split'
                        ? { clipPath: `inset(0 0 0 ${splitPct}%)` }
                        : {}),
                    }}
                  >
                    <div
                      className="transition-transform duration-75 will-change-transform shadow-2xl"
                      style={{
                        width: fittedFrameSize.w,
                        height: fittedFrameSize.h,
                        transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
                      }}
                    >
                      <canvas
                        ref={resultCanvasRef}
                        className="w-full h-full block"
                      />
                    </div>
                  </div>
                )}

                {/* Before/After Vertical Divider Line & Handle (Split Mode) */}
                {activeItem.status === 'ready' && viewMode === 'split' && (
                  <>
                    <div
                      className="absolute top-0 bottom-0 w-px bg-white/90 shadow-[0_0_8px_rgba(0,0,0,0.6)] pointer-events-none"
                      style={{ left: `${splitPct}%` }}
                    />
                    <button
                      type="button"
                      data-split-handle="true"
                      aria-label="Drag comparison slider"
                      className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-[#090811]/90 border border-white/40 text-white shadow-xl flex items-center justify-center cursor-ew-resize hover:scale-105 transition-transform"
                      style={{ left: `${splitPct}%` }}
                    >
                      <SplitSquareHorizontal className="w-4 h-4 pointer-events-none" />
                    </button>
                    <div className="absolute top-3 left-3 px-2 py-0.5 rounded bg-black/60 text-white text-[11px] font-medium pointer-events-none backdrop-blur-sm">
                      Original
                    </div>
                    <div className="absolute top-3 right-3 px-2 py-0.5 rounded bg-[#7654F6]/85 text-white text-[11px] font-medium pointer-events-none backdrop-blur-sm">
                      Removed
                    </div>
                  </>
                )}

                {/* Touch-up Brush Cursor Ring */}
                {brushCursor.visible &&
                  viewMode === 'cutout' &&
                  (toolMode === 'restore' || toolMode === 'erase') && (
                    <div
                      aria-hidden="true"
                      className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 shadow-sm ${
                        toolMode === 'restore' ? 'border-emerald-400 bg-emerald-400/15' : 'border-rose-400 bg-rose-400/15'
                      }`}
                      style={{
                        left: brushCursor.x,
                        top: brushCursor.y,
                        width: brushSize * zoom,
                        height: brushSize * zoom,
                      }}
                    />
                  )}

                {/* Genuine Processing Overlay */}
                {(activeItem.status === 'processing' || activeItem.status === 'queued') && (
                  <div className="absolute inset-0 bg-[#090811]/72 backdrop-blur-sm flex items-center justify-center p-6">
                    <div className="w-full max-w-sm rounded-2xl border border-white/15 bg-[#151222]/95 p-6 text-center space-y-4 shadow-2xl">
                      <div className="w-11 h-11 mx-auto rounded-xl bg-[#7654F6]/20 border border-[#7654F6]/40 flex items-center justify-center text-[#A78BFA]">
                        <Loader2 className="w-5 h-5 animate-spin" />
                      </div>
                      <div className="space-y-1">
                        <div className="font-display text-sm font-semibold text-white">
                          {activeItem.progress?.message || 'Preparing cutout...'}
                        </div>
                        <div className="text-xs text-[#A7A2B8] tabular-nums">
                          {activeItem.progress?.progress ?? 0}% complete · Private on-device processing
                        </div>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-[#7654F6] to-[#F09BCB] transition-all duration-200"
                          style={{ width: `${Math.max(4, activeItem.progress?.progress ?? 4)}%` }}
                        />
                      </div>
                      <button
                        type="button"
                        onClick={handleCancelProcessing}
                        className="px-4 py-1.5 rounded-lg border border-white/15 text-xs font-medium text-[#F8F7FF] hover:bg-white/10 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                {/* Error / Cancelled Recovery Overlay */}
                {(activeItem.status === 'error' || activeItem.status === 'cancelled') && (
                  <div className="absolute inset-0 bg-[#090811]/78 backdrop-blur-sm flex items-center justify-center p-6">
                    <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#151222] p-6 text-center space-y-3 shadow-2xl">
                      <AlertCircle className="w-7 h-7 text-amber-400 mx-auto" />
                      <div className="font-display text-base font-semibold text-white">
                        {activeItem.status === 'cancelled' ? 'Processing cancelled' : 'Could not complete cutout'}
                      </div>
                      <p className="text-xs text-[#A7A2B8] leading-relaxed">
                        {activeItem.errorMessage || 'Please retry or switch to the lightweight Portrait Express model.'}
                      </p>
                      <div className="pt-2 flex flex-wrap items-center justify-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleRerunItem(activeItem.id)}
                          className="aa-btn-primary px-4 h-9 rounded-xl text-xs font-semibold cursor-pointer"
                        >
                          Retry Cutout
                        </button>
                        {activeItem.modelProfile !== 'portrait' && (
                          <button
                            type="button"
                            onClick={() => handleRerunItem(activeItem.id, 'portrait')}
                            className="px-4 h-9 rounded-xl border border-white/15 text-xs font-medium text-white hover:bg-white/10 cursor-pointer"
                          >
                            Switch to Portrait Express
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* Floating Bottom Canvas Controls (Zoom + Checkerboard + Interaction Tool) */}
                <div className="absolute bottom-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
                  {/* Interaction Mode */}
                  <div className="pointer-events-auto inline-flex items-center gap-1 p-1 rounded-xl bg-[#090811]/82 border border-white/12 backdrop-blur-md text-xs text-white">
                    <button
                      type="button"
                      onClick={() => setToolMode('pan')}
                      className={`h-7 px-2.5 rounded-lg inline-flex items-center gap-1 cursor-pointer ${
                        toolMode === 'pan' ? 'bg-[#7654F6] text-white' : 'text-white/75 hover:text-white'
                      }`}
                      title="Pan & Inspect"
                    >
                      <Hand className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Pan</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setViewMode('cutout');
                        setToolMode('restore');
                      }}
                      className={`h-7 px-2.5 rounded-lg inline-flex items-center gap-1 cursor-pointer ${
                        toolMode === 'restore' ? 'bg-emerald-600 text-white' : 'text-white/75 hover:text-white'
                      }`}
                      title="Restore foreground with brush"
                    >
                      <Paintbrush className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Restore</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setViewMode('cutout');
                        setToolMode('erase');
                      }}
                      className={`h-7 px-2.5 rounded-lg inline-flex items-center gap-1 cursor-pointer ${
                        toolMode === 'erase' ? 'bg-rose-600 text-white' : 'text-white/75 hover:text-white'
                      }`}
                      title="Erase unwanted areas with brush"
                    >
                      <Eraser className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Erase</span>
                    </button>
                  </div>

                  {/* Checkerboard + Zoom */}
                  <div className="pointer-events-auto flex items-center gap-2">
                    {activeItem.adjustments.bgType === 'transparent' && (
                      <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#090811]/82 border border-white/12 backdrop-blur-md text-[11px] text-white">
                        <button
                          type="button"
                          onClick={() => setCheckerStyle('dark')}
                          className={`px-2 py-1 rounded-lg cursor-pointer ${
                            checkerStyle === 'dark' ? 'bg-white/15 font-medium' : 'opacity-70 hover:opacity-100'
                          }`}
                        >
                          Dark Grid
                        </button>
                        <button
                          type="button"
                          onClick={() => setCheckerStyle('light')}
                          className={`px-2 py-1 rounded-lg cursor-pointer ${
                            checkerStyle === 'light' ? 'bg-white/15 font-medium' : 'opacity-70 hover:opacity-100'
                          }`}
                        >
                          Light Grid
                        </button>
                      </div>
                    )}

                    <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#090811]/82 border border-white/12 backdrop-blur-md text-xs text-white">
                      <button
                        type="button"
                        onClick={() => setZoom((z) => Math.max(0.25, Number((z - 0.25).toFixed(2))))}
                        className="w-7 h-7 rounded-lg inline-flex items-center justify-center hover:bg-white/10 cursor-pointer"
                        title="Zoom Out"
                      >
                        <ZoomOut className="w-3.5 h-3.5" />
                      </button>
                      <span className="px-1.5 font-mono text-[11px] tabular-nums min-w-[42px] text-center">
                        {Math.round(zoom * 100)}%
                      </span>
                      <button
                        type="button"
                        onClick={() => setZoom((z) => Math.min(4, Number((z + 0.25).toFixed(2))))}
                        className="w-7 h-7 rounded-lg inline-flex items-center justify-center hover:bg-white/10 cursor-pointer"
                        title="Zoom In"
                      >
                        <ZoomIn className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setZoom(1);
                          setPan({ x: 0, y: 0 });
                        }}
                        className="h-7 px-2 rounded-lg text-[11px] hover:bg-white/10 cursor-pointer inline-flex items-center gap-1"
                        title="Fit to Canvas"
                      >
                        <Maximize2 className="w-3 h-3" />
                        Fit
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Multi-Image Batch Filmstrip */}
              <div className="px-4 py-3 border-t border-[var(--aa-border)] bg-[var(--aa-bg-secondary)]/45 flex items-center gap-2.5 overflow-x-auto">
                {items.map((it) => {
                  const selected = it.id === activeItem.id;
                  return (
                    <div
                      key={it.id}
                      className={`group relative shrink-0 flex items-center gap-2.5 p-1.5 pr-7 rounded-xl border transition-all cursor-pointer ${
                        selected
                          ? 'border-[var(--aa-primary)] bg-[#7654F6]/10'
                          : 'border-[var(--aa-border)] bg-[var(--aa-surface)] hover:border-[var(--aa-border-strong)]'
                      }`}
                      onClick={() => {
                        setActiveId(it.id);
                        setZoom(1);
                        setPan({ x: 0, y: 0 });
                      }}
                    >
                      <div className="relative w-11 h-11 rounded-lg overflow-hidden bg-[var(--aa-bg)] shrink-0">
                        <img
                          src={it.source.previewDataUrl}
                          alt={it.name}
                          className="w-full h-full object-cover"
                        />
                        {it.status === 'processing' && (
                          <div className="absolute inset-0 bg-black/55 flex items-center justify-center">
                            <Loader2 className="w-4 h-4 text-white animate-spin" />
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 max-w-[120px] text-left">
                        <div className="text-xs font-medium text-[var(--aa-text)] truncate">{it.name}</div>
                        <div className="text-[10px] text-[var(--aa-muted)] tabular-nums">
                          {it.status === 'ready'
                            ? `${it.source.width}×${it.source.height}`
                            : it.status === 'processing'
                              ? `${it.progress?.progress ?? 0}%`
                              : it.status}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleRemoveItem(it.id);
                        }}
                        aria-label={`Remove ${it.name}`}
                        className="absolute top-1.5 right-1.5 p-1 rounded-md text-[var(--aa-subtle)] hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  );
                })}

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="shrink-0 h-14 px-4 rounded-xl border border-dashed border-[var(--aa-border-strong)] hover:border-[var(--aa-primary)] text-xs font-medium text-[var(--aa-muted)] hover:text-[var(--aa-primary)] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  Add More
                </button>
              </div>
            </div>

            {/* Right Studio Inspector Sidebar */}
            <aside className="p-5 space-y-6 bg-[var(--aa-surface)] overflow-y-auto max-h-[760px]">
              {/* 1. Background Replacement */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-xs font-semibold uppercase tracking-wider text-[var(--aa-muted)]">
                    Background Replacement
                  </h3>
                  <span className="text-[11px] font-mono text-[var(--aa-subtle)]">
                    {activeItem.adjustments.bgType}
                  </span>
                </div>

                <div className="grid grid-cols-5 gap-1.5">
                  {(
                    [
                      { id: 'transparent', label: 'None' },
                      { id: 'white', label: 'White' },
                      { id: 'black', label: 'Black' },
                      { id: 'color', label: 'Color' },
                      { id: 'image', label: 'Photo' },
                    ] as const
                  ).map((opt) => {
                    const active = activeItem.adjustments.bgType === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          if (opt.id === 'image' && !customBgImgEl) {
                            bgFileInputRef.current?.click();
                          } else {
                            updateActiveAdjustments({ bgType: opt.id });
                          }
                        }}
                        className={`h-9 rounded-lg text-[11px] font-medium border transition-all cursor-pointer flex flex-col items-center justify-center ${
                          active
                            ? 'border-[var(--aa-primary)] bg-[#7654F6]/14 text-[var(--aa-text)] font-semibold'
                            : 'border-[var(--aa-border)] text-[var(--aa-muted)] hover:text-[var(--aa-text)] hover:border-[var(--aa-border-strong)]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>

                {activeItem.adjustments.bgType === 'color' && (
                  <div className="pt-2 space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      {COLOR_SWATCHES.map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          onClick={() => updateActiveAdjustments({ bgColor: hex })}
                          className={`w-6.5 h-6.5 rounded-full border cursor-pointer transition-transform ${
                            activeItem.adjustments.bgColor.toLowerCase() === hex.toLowerCase()
                              ? 'scale-110 ring-2 ring-[var(--aa-primary)] ring-offset-2 ring-offset-[var(--aa-surface)]'
                              : 'border-white/20 hover:scale-105'
                          }`}
                          style={{ backgroundColor: hex }}
                          title={hex}
                        />
                      ))}
                    </div>
                    <div className="flex items-center gap-2">
                      <label className="relative flex items-center gap-2 px-2.5 h-9 rounded-lg border border-[var(--aa-border-strong)] bg-[var(--aa-bg-secondary)] cursor-pointer flex-1">
                        <Palette className="w-3.5 h-3.5 text-[var(--aa-muted)]" />
                        <input
                          type="color"
                          value={activeItem.adjustments.bgColor}
                          onChange={(e) => updateActiveAdjustments({ bgColor: e.target.value }, false)}
                          onBlur={(e) => updateActiveAdjustments({ bgColor: e.target.value }, true)}
                          className="w-5 h-5 rounded border-0 bg-transparent cursor-pointer p-0"
                        />
                        <span className="font-mono text-xs text-[var(--aa-text)] uppercase">
                          {activeItem.adjustments.bgColor}
                        </span>
                      </label>
                    </div>
                  </div>
                )}

                {activeItem.adjustments.bgType === 'image' && (
                  <div className="pt-2 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0 text-xs text-[var(--aa-muted)]">
                        <ImageIcon className="w-3.5 h-3.5 shrink-0 text-[var(--aa-primary)]" />
                        <span className="truncate">{customBgName || 'Custom backdrop'}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => bgFileInputRef.current?.click()}
                        className="text-xs font-medium text-[var(--aa-primary)] hover:underline cursor-pointer shrink-0"
                      >
                        Change
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      {(['cover', 'contain'] as const).map((fit) => (
                        <button
                          key={fit}
                          type="button"
                          onClick={() => updateActiveAdjustments({ bgImageFit: fit })}
                          className={`h-8 rounded-lg text-xs capitalize border cursor-pointer ${
                            activeItem.adjustments.bgImageFit === fit
                              ? 'border-[var(--aa-primary)] bg-[#7654F6]/12 text-[var(--aa-text)] font-medium'
                              : 'border-[var(--aa-border)] text-[var(--aa-muted)]'
                          }`}
                        >
                          {fit === 'cover' ? 'Fill Frame' : 'Fit Whole'}
                        </button>
                      ))}
                    </div>

                    <div>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="text-[var(--aa-muted)]">Backdrop Blur</span>
                        <span className="font-mono tabular-nums text-[var(--aa-text)]">
                          {activeItem.adjustments.bgImageBlur}px
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={24}
                        step={1}
                        value={activeItem.adjustments.bgImageBlur}
                        onChange={(e) =>
                          updateActiveAdjustments({ bgImageBlur: Number(e.target.value) }, false)
                        }
                        onPointerUp={(e) =>
                          updateActiveAdjustments(
                            { bgImageBlur: Number((e.target as HTMLInputElement).value) },
                            true
                          )
                        }
                        className="w-full accent-[#7654F6]"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="aa-divider" />

              {/* 2. Edge & Matte Refinement */}
              <div className="space-y-4">
                <h3 className="font-display text-xs font-semibold uppercase tracking-wider text-[var(--aa-muted)]">
                  Edge Refinement
                </h3>

                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-[var(--aa-muted)]">Edge Shift (Shrink / Expand)</span>
                    <span className="font-mono tabular-nums text-[var(--aa-text)]">
                      {activeItem.adjustments.edgeShift > 0
                        ? `+${activeItem.adjustments.edgeShift}`
                        : activeItem.adjustments.edgeShift}
                      px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-10}
                    max={10}
                    step={1}
                    value={activeItem.adjustments.edgeShift}
                    onChange={(e) =>
                      updateActiveAdjustments({ edgeShift: Number(e.target.value) }, false)
                    }
                    onPointerUp={(e) =>
                      updateActiveAdjustments(
                        { edgeShift: Number((e.target as HTMLInputElement).value) },
                        true
                      )
                    }
                    className="w-full accent-[#7654F6]"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-[var(--aa-muted)]">Soft Edge Smoothing</span>
                    <span className="font-mono tabular-nums text-[var(--aa-text)]">
                      {activeItem.adjustments.edgeSmooth}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={10}
                    step={1}
                    value={activeItem.adjustments.edgeSmooth}
                    onChange={(e) =>
                      updateActiveAdjustments({ edgeSmooth: Number(e.target.value) }, false)
                    }
                    onPointerUp={(e) =>
                      updateActiveAdjustments(
                        { edgeSmooth: Number((e.target as HTMLInputElement).value) },
                        true
                      )
                    }
                    className="w-full accent-[#7654F6]"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-[var(--aa-muted)]">Feather Falloff</span>
                    <span className="font-mono tabular-nums text-[var(--aa-text)]">
                      {activeItem.adjustments.feather}px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={24}
                    step={1}
                    value={activeItem.adjustments.feather}
                    onChange={(e) =>
                      updateActiveAdjustments({ feather: Number(e.target.value) }, false)
                    }
                    onPointerUp={(e) =>
                      updateActiveAdjustments(
                        { feather: Number((e.target as HTMLInputElement).value) },
                        true
                      )
                    }
                    className="w-full accent-[#7654F6]"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-[var(--aa-muted)]">Edge Fringe Cleanup</span>
                    <span className="font-mono tabular-nums text-[var(--aa-text)]">
                      {activeItem.adjustments.edgeCleanup}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={95}
                    step={5}
                    value={activeItem.adjustments.edgeCleanup}
                    onChange={(e) =>
                      updateActiveAdjustments({ edgeCleanup: Number(e.target.value) }, false)
                    }
                    onPointerUp={(e) =>
                      updateActiveAdjustments(
                        { edgeCleanup: Number((e.target as HTMLInputElement).value) },
                        true
                      )
                    }
                    className="w-full accent-[#7654F6]"
                  />
                </div>

                <label className="flex items-center justify-between gap-3 pt-1 cursor-pointer">
                  <div>
                    <div className="text-xs font-medium text-[var(--aa-text)]">
                      Decontaminate Edge Colors
                    </div>
                    <div className="text-[11px] text-[var(--aa-subtle)]">
                      Removes background color spill on hair &amp; borders
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={activeItem.adjustments.decontaminate}
                    onChange={(e) =>
                      updateActiveAdjustments({ decontaminate: e.target.checked }, true)
                    }
                    className="w-4 h-4 accent-[#7654F6] cursor-pointer"
                  />
                </label>
              </div>

              {/* 3. Touch-Up Brush Settings (Always active when editing cutout) */}
              <div className="aa-divider" />
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-xs font-semibold uppercase tracking-wider text-[var(--aa-muted)]">
                    Manual Touch-Up Brush
                  </h3>
                  {activeItem.brushDelta && (
                    <button
                      type="button"
                      onClick={() => {
                        setItems((prev) =>
                          prev.map((it) => {
                            if (it.id !== activeItem.id) return it;
                            const baseHist = it.history.slice(0, it.historyIndex + 1);
                            const snap = cloneSnapshot(it.adjustments, null);
                            const nextHist = [...baseHist, snap].slice(-20);
                            return {
                              ...it,
                              brushDelta: null,
                              history: nextHist,
                              historyIndex: nextHist.length - 1,
                            };
                          })
                        );
                      }}
                      className="text-[11px] text-[var(--aa-primary)] hover:underline cursor-pointer"
                    >
                      Clear Brush
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="text-[var(--aa-muted)]">Size</span>
                      <span className="font-mono tabular-nums">{brushSize}px</span>
                    </div>
                    <input
                      type="range"
                      min={8}
                      max={96}
                      step={2}
                      value={brushSize}
                      onChange={(e) => setBrushSize(Number(e.target.value))}
                      className="w-full accent-[#7654F6]"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="text-[var(--aa-muted)]">Hardness</span>
                      <span className="font-mono tabular-nums">{brushHardness}%</span>
                    </div>
                    <input
                      type="range"
                      min={10}
                      max={100}
                      step={5}
                      value={brushHardness}
                      onChange={(e) => setBrushHardness(Number(e.target.value))}
                      className="w-full accent-[#7654F6]"
                    />
                  </div>
                </div>
              </div>

              <div className="aa-divider" />

              {/* 4. AI Model Switch & Metadata */}
              <div className="space-y-3">
                <div className="text-xs font-medium text-[var(--aa-muted)]">Detection Profile</div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleRerunItem(activeItem.id, 'general')}
                    className={`h-8 rounded-lg text-xs border cursor-pointer ${
                      activeItem.modelProfile === 'general'
                        ? 'border-[var(--aa-primary)] bg-[#7654F6]/12 text-[var(--aa-text)] font-medium'
                        : 'border-[var(--aa-border)] text-[var(--aa-muted)] hover:text-[var(--aa-text)]'
                    }`}
                  >
                    Studio Balanced
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRerunItem(activeItem.id, 'portrait')}
                    className={`h-8 rounded-lg text-xs border cursor-pointer ${
                      activeItem.modelProfile === 'portrait'
                        ? 'border-[var(--aa-primary)] bg-[#7654F6]/12 text-[var(--aa-text)] font-medium'
                        : 'border-[var(--aa-border)] text-[var(--aa-muted)] hover:text-[var(--aa-text)]'
                    }`}
                  >
                    Portrait Express
                  </button>
                </div>

                <div className="pt-1 space-y-1.5 text-xs tabular-nums">
                  <div className="flex justify-between">
                    <span className="text-[var(--aa-subtle)]">Output Dimensions</span>
                    <span className="font-mono text-[var(--aa-text)]">
                      {activeItem.source.width} × {activeItem.source.height} px
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--aa-subtle)]">Source Weight</span>
                    <span className="font-mono text-[var(--aa-text)]">{formatBytes(activeItem.fileSize)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--aa-subtle)]">Export Format</span>
                    <span className="font-mono text-[var(--aa-text)]">
                      PNG {activeItem.adjustments.bgType === 'transparent' ? '(Alpha)' : '(RGB)'}
                    </span>
                  </div>
                  {activeItem.source.wasDownscaledForMemory && (
                    <div className="text-[11px] text-amber-500/90 pt-0.5">
                      Optimized from {activeItem.source.originalWidth}×{activeItem.source.originalHeight}px for smooth device performance.
                    </div>
                  )}
                </div>

                <div className="pt-2 flex flex-col gap-2">
                  <button
                    type="button"
                    disabled={activeItem.status !== 'ready' || exportingPng}
                    onClick={() => void handleDownloadPng()}
                    className="aa-btn-primary w-full h-10 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    <Download className="w-4 h-4" />
                    {exportingPng ? 'Rendering PNG...' : 'Download Full-Res PNG'}
                  </button>
                  <button
                    type="button"
                    disabled={activeItem.status === 'processing'}
                    onClick={() => handleRerunItem(activeItem.id)}
                    className="aa-btn-secondary w-full h-9 rounded-xl text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Re-run Subject Cutout
                  </button>
                </div>
              </div>
            </aside>
          </div>
        </div>
      )}
    </div>
  );
}
