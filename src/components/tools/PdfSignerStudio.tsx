import { useRef, useState } from 'react';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { ChevronLeft, ChevronRight, Download, Eraser, PenTool, Trash2, Type, Upload } from 'lucide-react';
import { downloadBlob } from '../../lib/devUtils';
import { base64ToBytes, renderPdfToImages } from '../../lib/pdfOperations';
import { wbBtnPrimaryCls, wbBtnSecondaryCls, wbInputCls, wbSegBtnCls, wbSegmentedCls } from './WorkbenchPrimitives';

interface PlacedSignature {
  id: string;
  pageNumber: number;
  dataUrl: string;
  xPct: number; // 0..1
  yPct: number; // 0..1
  wPct: number; // 0.1..0.6
  includeDate: boolean;
}

export function PdfSignerStudio() {
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [pdfBuf, setPdfBuf] = useState<ArrayBuffer | null>(null);
  const [pages, setPages] = useState<Array<{ pageNumber: number; dataUrl: string }>>([]);
  const [activePage, setActivePage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');

  // Signature creator
  const [sigMode, setSigMode] = useState<'type' | 'draw' | 'upload'>('type');
  const [typedName, setTypedName] = useState('Ahsan Ali');
  const [inkColor, setInkColor] = useState('#1D3557');
  const [includeDate, setIncludeDate] = useState(true);
  const [sigPreview, setSigPreview] = useState<string | null>(null);
  const [placements, setPlacements] = useState<PlacedSignature[]>([]);
  const [sigScalePct, setSigScalePct] = useState(24);

  const drawCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const stageRef = useRef<HTMLDivElement | null>(null);

  const handleUploadPdf = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    setLoading(true);
    try {
      const buf = await file.arrayBuffer();
      const imgs = await renderPdfToImages(buf, 'image/jpeg', 1.25);
      setPdfFile(file);
      setPdfBuf(buf);
      setPages(imgs.map((i) => ({ pageNumber: i.pageNumber, dataUrl: i.dataUrl })));
      setActivePage(1);
      setPlacements([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load PDF.');
    } finally {
      setLoading(false);
    }
  };

  const buildTypedSignaturePng = async (): Promise<string> => {
    try { await document.fonts.ready; } catch { /* ignore */ }
    const c = document.createElement('canvas');
    c.width = 640;
    c.height = 190;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = inkColor;
    ctx.font = '400 92px "Great Vibes", cursive';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText((typedName.trim() || 'Signature').slice(0, 48), 320, 98);
    return c.toDataURL('image/png');
  };

  const createAndUseSignature = async () => {
    let dataUrl: string | null = null;
    if (sigMode === 'type') {
      dataUrl = await buildTypedSignaturePng();
    } else if (sigMode === 'draw') {
      dataUrl = drawCanvasRef.current?.toDataURL('image/png') || null;
    } else {
      dataUrl = sigPreview;
    }
    if (!dataUrl) {
      setError('Create or upload a signature first.');
      return;
    }
    setSigPreview(dataUrl);
    setPlacements((prev) => [
      ...prev,
      {
        id: String(Date.now()),
        pageNumber: activePage,
        dataUrl,
        xPct: 0.56,
        yPct: 0.72,
        wPct: sigScalePct / 100,
        includeDate,
      },
    ]);
  };

  const handleDrawPointer = (e: React.PointerEvent<HTMLCanvasElement>, phase: 'down' | 'move' | 'up') => {
    const c = drawCanvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d')!;
    const rect = c.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * c.width;
    const y = ((e.clientY - rect.top) / rect.height) * c.height;
    if (phase === 'down') {
      drawingRef.current = true;
      ctx.strokeStyle = inkColor;
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(x, y);
    } else if (phase === 'move' && drawingRef.current) {
      ctx.lineTo(x, y);
      ctx.stroke();
    } else {
      drawingRef.current = false;
    }
  };

  const handleDragPlaced = (id: string, e: React.PointerEvent<HTMLDivElement>) => {
    const stage = stageRef.current;
    if (!stage) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const startX = e.clientX;
    const startY = e.clientY;
    const target = placements.find((p) => p.id === id);
    if (!target) return;
    const rect = stage.getBoundingClientRect();
    const origX = target.xPct;
    const origY = target.yPct;

    const onMove = (ev: PointerEvent) => {
      const dx = (ev.clientX - startX) / rect.width;
      const dy = (ev.clientY - startY) / rect.height;
      setPlacements((prev) =>
        prev.map((p) =>
          p.id === id
            ? {
                ...p,
                xPct: Math.max(0.02, Math.min(0.95 - p.wPct, origX + dx)),
                yPct: Math.max(0.02, Math.min(0.9, origY + dy)),
              }
            : p
        )
      );
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleExportSigned = async () => {
    if (!pdfBuf || !pdfFile || placements.length === 0) return;
    setExporting(true);
    setError('');
    try {
      const doc = await PDFDocument.load(pdfBuf.slice(0));
      const font = await doc.embedFont(StandardFonts.Helvetica);
      const pdfPages = doc.getPages();
      const dateStr = new Date().toISOString().slice(0, 10);

      for (const pl of placements) {
        const page = pdfPages[pl.pageNumber - 1];
        if (!page) continue;
        const { width, height } = page.getSize();
        const b64 = pl.dataUrl.split(',')[1];
        const img = await doc.embedPng(base64ToBytes(b64));
        const drawW = width * pl.wPct;
        const drawH = drawW * (img.height / img.width);
        const x = width * pl.xPct;
        const y = height - height * pl.yPct - drawH;
        page.drawImage(img, { x, y, width: drawW, height: drawH });
        if (pl.includeDate) {
          page.drawText(`Signed: ${dateStr}`, {
            x,
            y: Math.max(10, y - 12),
            size: 8.5,
            font,
            color: rgb(0.28, 0.3, 0.38),
          });
        }
      }

      const out = await doc.save({ useObjectStreams: true });
      downloadBlob(new Blob([out as BlobPart], { type: 'application/pdf' }), `signed-${pdfFile.name}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to export signed PDF.');
    } finally {
      setExporting(false);
    }
  };

  const curPage = pages[activePage - 1];
  const curPlacements = placements.filter((p) => p.pageNumber === activePage);

  return (
    <div className="space-y-6">
      {!pdfFile ? (
        <label className="flex flex-col items-center justify-center min-h-[300px] rounded-2xl border-2 border-dashed border-[var(--aa-border-strong)] bg-[var(--aa-bg-secondary)]/50 hover:border-[var(--aa-primary)] transition-colors cursor-pointer p-8 text-center gap-3">
          <div className="w-12 h-12 rounded-xl bg-[var(--aa-primary)]/12 text-[var(--aa-primary)] flex items-center justify-center">
            <PenTool className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <div className="text-sm font-semibold text-[var(--aa-text)]">
              {loading ? 'Loading PDF pages...' : 'Upload any PDF document to sign'}
            </div>
            <div className="text-xs text-[var(--aa-muted)] max-w-md">
              Create a cursive signature, draw with mouse/touch, or upload a transparent PNG — drag it onto any page and download instantly.
            </div>
          </div>
          <input type="file" accept="application/pdf,.pdf" className="sr-only" onChange={(e) => handleUploadPdf(e.target.files?.[0])} />
        </label>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Interactive Page Stage */}
          <div className="lg:col-span-8 space-y-3">
            <div className="flex items-center justify-between text-xs px-1">
              <span className="font-medium text-[var(--aa-text)] truncate">{pdfFile.name}</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={activePage <= 1}
                  onClick={() => setActivePage((p) => Math.max(1, p - 1))}
                  className="p-1 rounded border border-[var(--aa-border)] disabled:opacity-35 cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <span className="font-mono text-[var(--aa-muted)]">
                  {activePage} / {pages.length}
                </span>
                <button
                  type="button"
                  disabled={activePage >= pages.length}
                  onClick={() => setActivePage((p) => Math.min(pages.length, p + 1))}
                  className="p-1 rounded border border-[var(--aa-border)] disabled:opacity-35 cursor-pointer"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {curPage && (
              <div className="rounded-2xl border border-[var(--aa-border)] bg-[var(--aa-bg-secondary)] p-4 flex justify-center">
                <div ref={stageRef} className="relative w-fit max-w-full rounded-lg overflow-hidden shadow-xl bg-white select-none">
                  <img src={curPage.dataUrl} alt={`Page ${activePage}`} draggable={false} className="block max-h-[580px] w-auto h-auto pointer-events-none" />
                  {curPlacements.map((pl) => (
                    <div
                      key={pl.id}
                      onPointerDown={(e) => handleDragPlaced(pl.id, e)}
                      style={{
                        left: `${pl.xPct * 100}%`,
                        top: `${pl.yPct * 100}%`,
                        width: `${pl.wPct * 100}%`,
                      }}
                      className="absolute cursor-grab active:cursor-grabbing touch-none border-2 border-dashed border-[#7654F6] bg-[#7654F6]/5 rounded p-1 group"
                    >
                      <img src={pl.dataUrl} alt="Placed signature" draggable={false} className="w-full h-auto block pointer-events-none" />
                      {pl.includeDate && (
                        <div className="text-[9px] text-slate-600 font-sans mt-0.5 pointer-events-none">
                          Signed: {new Date().toISOString().slice(0, 10)}
                        </div>
                      )}
                      <button
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => setPlacements((prev) => prev.filter((x) => x.id !== pl.id))}
                        className="absolute -top-2.5 -right-2.5 w-5 h-5 rounded-full bg-rose-600 text-white flex items-center justify-center cursor-pointer shadow"
                      >
                        <Trash2 className="w-2.5 h-2.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className={`${wbBtnSecondaryCls} cursor-pointer`}>
                <Upload className="w-3.5 h-3.5" /> Replace PDF
                <input type="file" accept="application/pdf,.pdf" className="sr-only" onChange={(e) => handleUploadPdf(e.target.files?.[0])} />
              </label>
              <button
                type="button"
                disabled={exporting || placements.length === 0}
                onClick={handleExportSigned}
                className={wbBtnPrimaryCls}
              >
                <Download className="w-4 h-4" />
                {exporting ? 'Saving PDF...' : `Download Signed PDF (${placements.length})`}
              </button>
            </div>
          </div>

          {/* Signature Sidebar */}
          <div className="lg:col-span-4 rounded-2xl border border-[var(--aa-border)] bg-[var(--aa-surface)] p-5 space-y-4 text-xs">
            <h3 className="font-semibold text-[var(--aa-text)]">1. Create Your Signature</h3>
            <div className={wbSegmentedCls}>
              <button type="button" onClick={() => setSigMode('type')} className={`${wbSegBtnCls(sigMode === 'type')} inline-flex items-center gap-1`}>
                <Type className="w-3 h-3" /> Type
              </button>
              <button type="button" onClick={() => setSigMode('draw')} className={`${wbSegBtnCls(sigMode === 'draw')} inline-flex items-center gap-1`}>
                <PenTool className="w-3 h-3" /> Draw
              </button>
              <button type="button" onClick={() => setSigMode('upload')} className={`${wbSegBtnCls(sigMode === 'upload')} inline-flex items-center gap-1`}>
                <Upload className="w-3 h-3" /> Upload
              </button>
            </div>

            {sigMode === 'type' && (
              <div className="space-y-2.5">
                <input className={`${wbInputCls} w-full`} value={typedName} onChange={(e) => setTypedName(e.target.value)} placeholder="Type your name..." />
                <div className="h-24 rounded-xl border border-[var(--aa-border)] bg-white flex items-center justify-center px-3 overflow-hidden">
                  <span style={{ fontFamily: "'Great Vibes', cursive", color: inkColor }} className="text-4xl truncate">
                    {typedName || 'Your Name'}
                  </span>
                </div>
              </div>
            )}

            {sigMode === 'draw' && (
              <div className="space-y-2">
                <div className="relative rounded-xl border border-[var(--aa-border)] bg-white overflow-hidden">
                  <canvas
                    ref={drawCanvasRef}
                    width={520}
                    height={170}
                    onPointerDown={(e) => handleDrawPointer(e, 'down')}
                    onPointerMove={(e) => handleDrawPointer(e, 'move')}
                    onPointerUp={(e) => handleDrawPointer(e, 'up')}
                    onPointerLeave={(e) => handleDrawPointer(e, 'up')}
                    className="w-full h-32 touch-none cursor-crosshair block"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const c = drawCanvasRef.current;
                      c?.getContext('2d')?.clearRect(0, 0, c.width, c.height);
                    }}
                    className="absolute top-2 right-2 px-2 py-1 rounded bg-slate-100 text-slate-600 text-[10px] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Eraser className="w-3 h-3" /> Clear
                  </button>
                </div>
              </div>
            )}

            {sigMode === 'upload' && (
              <label className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-[var(--aa-border-strong)] p-5 cursor-pointer text-center gap-1.5">
                {sigPreview ? <img src={sigPreview} alt="Signature" className="max-h-16 object-contain" /> : <Upload className="w-5 h-5 text-[var(--aa-primary)]" />}
                <span className="text-[var(--aa-muted)]">Upload PNG signature</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg"
                  className="sr-only"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const r = new FileReader();
                    r.onload = () => typeof r.result === 'string' && setSigPreview(r.result);
                    r.readAsDataURL(f);
                  }}
                />
              </label>
            )}

            <div className="flex items-center justify-between">
              <span className="text-[var(--aa-muted)]">Ink Color</span>
              <input type="color" value={inkColor} onChange={(e) => setInkColor(e.target.value)} className="w-8 h-8 rounded bg-transparent cursor-pointer" />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between">
                <span className="text-[var(--aa-muted)]">Signature Width</span>
                <span className="font-mono text-[var(--aa-text)]">{sigScalePct}%</span>
              </div>
              <input type="range" min={12} max={48} value={sigScalePct} onChange={(e) => setSigScalePct(Number(e.target.value))} className="w-full accent-[#7654F6]" />
            </div>

            <label className="flex items-center justify-between text-[var(--aa-text)] cursor-pointer">
              <span>Stamp today&apos;s date beneath signature</span>
              <input type="checkbox" checked={includeDate} onChange={(e) => setIncludeDate(e.target.checked)} className="w-4 h-4 accent-[#7654F6]" />
            </label>

            <button type="button" onClick={createAndUseSignature} className={`${wbBtnPrimaryCls} w-full`}>
              Place Signature on Page {activePage}
            </button>

            <p className="text-[11px] text-[var(--aa-muted)] leading-relaxed">
              Tip: After placing, drag the signature box anywhere on the PDF page. You can add signatures across multiple pages.
            </p>
            {error && <div className="p-2.5 rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-500">{error}</div>}
          </div>
        </div>
      )}
    </div>
  );
}
