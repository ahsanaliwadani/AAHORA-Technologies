import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, Image as ImageIcon, Stamp, Trash2, Type, Upload } from 'lucide-react';
import { downloadBlob } from '../../lib/devUtils';
import {
  renderPdfToImages,
  shouldWatermarkPage,
  watermarkPdfAdvanced,
  type PdfWatermarkOptions,
} from '../../lib/pdfOperations';
import { wbBtnPrimaryCls, wbBtnSecondaryCls, wbInputCls, wbSegBtnCls, wbSegmentedCls, wbSelectCls } from './WorkbenchPrimitives';

const PRESETS = ['CONFIDENTIAL', 'DRAFT', 'SAMPLE', 'PAID', 'DO NOT COPY', 'APPROVED'];

const POSITIONS: Array<{ id: PdfWatermarkOptions['position']; label: string }> = [
  { id: 'center', label: 'Center' },
  { id: 'tiled', label: 'Tiled Grid' },
  { id: 'top-left', label: 'Top Left' },
  { id: 'top-right', label: 'Top Right' },
  { id: 'bottom-left', label: 'Bottom Left' },
  { id: 'bottom-right', label: 'Bottom Right' },
];

export function PdfWatermarkStudio() {
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [pdfBuffer, setPdfBuffer] = useState<ArrayBuffer | null>(null);
  const [pageThumbs, setPageThumbs] = useState<Array<{ pageNumber: number; dataUrl: string }>>([]);
  const [activeIdx, setActiveIdx] = useState(0);
  const [loadingPdf, setLoadingPdf] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const [opts, setOpts] = useState<PdfWatermarkOptions>({
    mode: 'text',
    text: 'CONFIDENTIAL',
    opacity: 0.25,
    fontSize: 52,
    color: '#7654F6',
    angle: 35,
    position: 'center',
    fontFamily: 'Helvetica',
    imageDataUrl: null,
    imageScale: 0.35,
    pageScope: 'all',
    pageRange: '',
    tileDensity: 3,
  });

  const patch = (p: Partial<PdfWatermarkOptions>) => setOpts((prev) => ({ ...prev, ...p }));

  const handlePdfUpload = async (file: File | undefined) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      setError('Please upload a valid PDF document.');
      return;
    }
    setError('');
    setSuccessMsg('');
    setLoadingPdf(true);
    try {
      const buf = await file.arrayBuffer();
      const rendered = await renderPdfToImages(buf, 'image/jpeg', 1.1);
      setPdfFile(file);
      setPdfBuffer(buf);
      setPageThumbs(rendered.map((r) => ({ pageNumber: r.pageNumber, dataUrl: r.dataUrl })));
      setActiveIdx(0);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to read this PDF.');
    } finally {
      setLoadingPdf(false);
    }
  };

  const handleImagePick = (file: File | undefined) => {
    if (!file || !file.type.startsWith('image/')) return;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const maxDim = 900;
      const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.naturalWidth * scale));
      c.height = Math.max(1, Math.round(img.naturalHeight * scale));
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      const dataUrl = c.toDataURL('image/png');
      URL.revokeObjectURL(url);
      patch({ mode: 'image', imageDataUrl: dataUrl });
    };
    img.onerror = () => URL.revokeObjectURL(url);
    img.src = url;
  };

  useEffect(() => {
    setSuccessMsg('');
  }, [opts.mode, opts.text, opts.position, opts.pageScope, opts.pageRange]);

  const handleExport = async () => {
    if (!pdfBuffer || !pdfFile) return;
    if (opts.mode === 'image' && !opts.imageDataUrl) {
      setError('Upload a watermark image first, or switch to Text mode.');
      return;
    }
    if (opts.mode === 'text' && !opts.text.trim()) {
      setError('Enter watermark text first.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      const bytes = await watermarkPdfAdvanced(pdfBuffer.slice(0), opts);
      downloadBlob(
        new Blob([bytes as BlobPart], { type: 'application/pdf' }),
        `watermarked-${pdfFile.name}`
      );
      const matchedCount = pageThumbs.filter((_, i) =>
        shouldWatermarkPage(i, pageThumbs.length, opts.pageScope, opts.pageRange)
      ).length;
      setSuccessMsg(`Stamped watermark on ${matchedCount} of ${pageThumbs.length} page(s) and downloaded PDF.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to apply watermark.');
    } finally {
      setBusy(false);
    }
  };

  const renderOverlayForPage = (idx: number, compact = false) => {
    if (!shouldWatermarkPage(idx, pageThumbs.length, opts.pageScope, opts.pageRange)) return null;
    const pos = opts.position || 'center';
    const rot = -(opts.angle ?? 35);
    const isImg = opts.mode === 'image' && Boolean(opts.imageDataUrl);
    if (!isImg && !opts.text.trim()) return null;
    const cols = Math.max(2, Math.min(4, Math.round(opts.tileDensity ?? 3)));
    const rows = Math.min(5, cols + 1);
    const scaleFactor = compact ? 0.16 : 0.72;

    const stamp = isImg ? (
      <img
        src={opts.imageDataUrl!}
        alt=""
        style={{
          width: pos === 'tiled' ? `${Math.min((opts.imageScale ?? 0.35) * 100, 28)}%` : `${(opts.imageScale ?? 0.35) * 100}%`,
          opacity: opts.opacity,
          transform: `rotate(${rot}deg)`,
        }}
        className="object-contain pointer-events-none select-none max-w-[92%]"
      />
    ) : (
      <span
        style={{
          color: opts.color,
          opacity: opts.opacity,
          fontSize: `${Math.max(compact ? 4 : 10, (pos === 'tiled' ? Math.min(opts.fontSize, 38) : opts.fontSize) * scaleFactor)}px`,
          fontFamily: opts.fontFamily === 'Times' ? 'Georgia, serif' : opts.fontFamily === 'Courier' ? 'monospace' : 'sans-serif',
          transform: `rotate(${rot}deg)`,
        }}
        className="font-bold whitespace-nowrap pointer-events-none select-none"
      >
        {opts.text}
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
              {stamp}
            </div>
          ))}
        </div>
      );
    }

    const alignCls =
      pos === 'top-left'
        ? 'items-start justify-start p-5'
        : pos === 'top-right'
          ? 'items-start justify-end p-5'
          : pos === 'bottom-left'
            ? 'items-end justify-start p-5'
            : pos === 'bottom-right'
              ? 'items-end justify-end p-5'
              : 'items-center justify-center';
    return <div className={`absolute inset-0 flex pointer-events-none overflow-hidden ${alignCls}`}>{stamp}</div>;
  };

  const activeThumb = pageThumbs[activeIdx];
  const targetedCount = pageThumbs.filter((_, i) =>
    shouldWatermarkPage(i, pageThumbs.length, opts.pageScope, opts.pageRange)
  ).length;

  return (
    <div className="space-y-6">
      {!pdfFile ? (
        <label className="flex flex-col items-center justify-center min-h-[300px] rounded-2xl border-2 border-dashed border-[var(--aa-border-strong)] bg-[var(--aa-bg-secondary)]/50 hover:border-[var(--aa-primary)] transition-colors cursor-pointer p-8 text-center gap-3">
          <div className="w-12 h-12 rounded-xl bg-[var(--aa-primary)]/12 text-[var(--aa-primary)] flex items-center justify-center">
            <Stamp className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <div className="text-sm font-semibold text-[var(--aa-text)]">
              {loadingPdf ? 'Rendering PDF pages...' : 'Drop or upload a PDF document to watermark'}
            </div>
            <div className="text-xs text-[var(--aa-muted)] max-w-md">
              Stamp customizable text or transparent logo watermarks onto all, odd, even, or specific pages — processed 100% locally in your browser.
            </div>
          </div>
          <input type="file" accept="application/pdf,.pdf" className="sr-only" onChange={(e) => handlePdfUpload(e.target.files?.[0])} />
        </label>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Preview Column */}
          <div className="lg:col-span-7 space-y-4">
            <div className="rounded-2xl border border-[var(--aa-border)] bg-[var(--aa-bg-secondary)] p-4 space-y-3">
              <div className="flex items-center justify-between text-xs gap-2">
                <div className="truncate font-medium text-[var(--aa-text)]">{pdfFile.name}</div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={activeIdx <= 0}
                    onClick={() => setActiveIdx((i) => Math.max(0, i - 1))}
                    className="p-1 rounded border border-[var(--aa-border)] disabled:opacity-35 cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <span className="font-mono text-[11px] text-[var(--aa-muted)]">
                    {activeIdx + 1} / {pageThumbs.length}
                  </span>
                  <button
                    type="button"
                    disabled={activeIdx >= pageThumbs.length - 1}
                    onClick={() => setActiveIdx((i) => Math.min(pageThumbs.length - 1, i + 1))}
                    className="p-1 rounded border border-[var(--aa-border)] disabled:opacity-35 cursor-pointer"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {activeThumb && (
                <div className="relative mx-auto w-fit max-w-full rounded-lg overflow-hidden shadow-xl bg-white border border-black/10">
                  <img src={activeThumb.dataUrl} alt={`Page ${activeThumb.pageNumber}`} className="block max-h-[520px] w-auto h-auto" />
                  {renderOverlayForPage(activeIdx, false)}
                </div>
              )}

              {pageThumbs.length > 1 && (
                <div className="flex gap-2 overflow-x-auto pt-1 pb-1">
                  {pageThumbs.map((t, i) => {
                    const marked = shouldWatermarkPage(i, pageThumbs.length, opts.pageScope, opts.pageRange);
                    return (
                      <button
                        key={t.pageNumber}
                        type="button"
                        onClick={() => setActiveIdx(i)}
                        className={`relative shrink-0 w-16 rounded-md overflow-hidden border-2 cursor-pointer transition-all ${
                          i === activeIdx ? 'border-[var(--aa-primary)]' : marked ? 'border-[var(--aa-primary)]/35' : 'border-transparent opacity-60'
                        }`}
                      >
                        <img src={t.dataUrl} alt={`Page ${t.pageNumber}`} className="w-full h-auto block bg-white" />
                        {renderOverlayForPage(i, true)}
                        <span className="absolute bottom-0.5 right-0.5 px-1 rounded bg-black/70 text-white font-mono text-[9px]">
                          {t.pageNumber}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className={`${wbBtnSecondaryCls} cursor-pointer`}>
                <Upload className="w-3.5 h-3.5" /> Replace PDF
                <input type="file" accept="application/pdf,.pdf" className="sr-only" onChange={(e) => handlePdfUpload(e.target.files?.[0])} />
              </label>
              <button type="button" onClick={handleExport} disabled={busy} className={wbBtnPrimaryCls}>
                <Download className="w-4 h-4" />
                {busy ? 'Stamping PDF...' : `Download Watermarked PDF (${targetedCount} pg)`}
              </button>
            </div>
          </div>

          {/* Controls Column */}
          <div className="lg:col-span-5 rounded-2xl border border-[var(--aa-border)] bg-[var(--aa-surface)] p-5 space-y-4 text-xs">
            <div className={wbSegmentedCls}>
              <button type="button" onClick={() => patch({ mode: 'text' })} className={`${wbSegBtnCls(opts.mode === 'text')} inline-flex items-center gap-1.5`}>
                <Type className="w-3.5 h-3.5" /> Text
              </button>
              <button type="button" onClick={() => patch({ mode: 'image' })} className={`${wbSegBtnCls(opts.mode === 'image')} inline-flex items-center gap-1.5`}>
                <ImageIcon className="w-3.5 h-3.5" /> Image / Logo
              </button>
            </div>

            {opts.mode === 'text' ? (
              <div className="space-y-2.5">
                <input
                  value={opts.text}
                  onChange={(e) => patch({ text: e.target.value })}
                  placeholder="Watermark text..."
                  className={`${wbInputCls} w-full`}
                />
                <div className="flex flex-wrap gap-1.5">
                  {PRESETS.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => patch({ text: p })}
                      className={`px-2 py-1 rounded border text-[10px] font-medium cursor-pointer ${
                        opts.text === p
                          ? 'border-[var(--aa-primary)] bg-[var(--aa-primary)]/12 text-[var(--aa-primary)]'
                          : 'border-[var(--aa-border)] text-[var(--aa-muted)] hover:text-[var(--aa-text)]'
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <select
                    value={opts.fontFamily || 'Helvetica'}
                    onChange={(e) => patch({ fontFamily: e.target.value as 'Helvetica' | 'Times' | 'Courier' })}
                    className={`${wbSelectCls} w-full`}
                  >
                    <option value="Helvetica">Helvetica Bold</option>
                    <option value="Times">Times Bold</option>
                    <option value="Courier">Courier Bold</option>
                  </select>
                  <div className="flex items-center gap-2 border border-[var(--aa-border)] rounded-lg px-2.5">
                    <input type="color" value={opts.color} onChange={(e) => patch({ color: e.target.value })} className="w-7 h-7 bg-transparent cursor-pointer" />
                    <span className="font-mono text-[11px] uppercase text-[var(--aa-muted)]">{opts.color}</span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <label className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-[var(--aa-border-strong)] hover:border-[var(--aa-primary)] p-5 cursor-pointer text-center gap-1.5">
                  {opts.imageDataUrl ? (
                    <img src={opts.imageDataUrl} alt="Watermark" className="max-h-20 object-contain" />
                  ) : (
                    <Upload className="w-5 h-5 text-[var(--aa-primary)]" />
                  )}
                  <span className="font-medium text-[var(--aa-text)]">
                    {opts.imageDataUrl ? 'Replace watermark logo' : 'Upload PNG, JPG, or WebP logo'}
                  </span>
                  <input type="file" accept="image/*" className="sr-only" onChange={(e) => handleImagePick(e.target.files?.[0])} />
                </label>
                {opts.imageDataUrl && (
                  <button type="button" onClick={() => patch({ imageDataUrl: null })} className="text-rose-500 inline-flex items-center gap-1 text-[11px] cursor-pointer">
                    <Trash2 className="w-3 h-3" /> Clear image
                  </button>
                )}
              </div>
            )}

            <div className="space-y-1.5 pt-2 border-t border-[var(--aa-border)]">
              <label className="font-medium text-[var(--aa-text)] block">Placement</label>
              <div className="grid grid-cols-3 gap-1.5">
                {POSITIONS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => patch({ position: p.id })}
                    className={`py-1.5 rounded-lg border text-[11px] font-medium cursor-pointer ${
                      opts.position === p.id
                        ? 'border-[var(--aa-primary)] bg-[var(--aa-primary)]/12 text-[var(--aa-primary)]'
                        : 'border-[var(--aa-border)] text-[var(--aa-muted)] hover:text-[var(--aa-text)]'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex justify-between">
                <span className="text-[var(--aa-text)]">{opts.mode === 'image' ? 'Image Scale' : 'Font Size'}</span>
                <span className="font-mono text-[var(--aa-muted)]">
                  {opts.mode === 'image' ? `${Math.round((opts.imageScale ?? 0.35) * 100)}%` : `${opts.fontSize}pt`}
                </span>
              </div>
              {opts.mode === 'image' ? (
                <input type="range" min={0.1} max={0.9} step={0.05} value={opts.imageScale ?? 0.35} onChange={(e) => patch({ imageScale: Number(e.target.value) })} className="w-full accent-[#7654F6]" />
              ) : (
                <input type="range" min={16} max={120} step={2} value={opts.fontSize} onChange={(e) => patch({ fontSize: Number(e.target.value) })} className="w-full accent-[#7654F6]" />
              )}
            </div>

            <div className="space-y-1">
              <div className="flex justify-between">
                <span className="text-[var(--aa-text)]">Opacity</span>
                <span className="font-mono text-[var(--aa-muted)]">{Math.round(opts.opacity * 100)}%</span>
              </div>
              <input type="range" min={0.05} max={1} step={0.05} value={opts.opacity} onChange={(e) => patch({ opacity: Number(e.target.value) })} className="w-full accent-[#7654F6]" />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between">
                <span className="text-[var(--aa-text)]">Rotation Angle</span>
                <span className="font-mono text-[var(--aa-muted)]">{opts.angle}°</span>
              </div>
              <input type="range" min={-90} max={90} step={5} value={opts.angle} onChange={(e) => patch({ angle: Number(e.target.value) })} className="w-full accent-[#7654F6]" />
            </div>

            {opts.position === 'tiled' && (
              <div className="space-y-1">
                <div className="flex justify-between">
                  <span className="text-[var(--aa-text)]">Tile Columns</span>
                  <span className="font-mono text-[var(--aa-muted)]">{opts.tileDensity ?? 3}</span>
                </div>
                <input type="range" min={2} max={4} step={1} value={opts.tileDensity ?? 3} onChange={(e) => patch({ tileDensity: Number(e.target.value) })} className="w-full accent-[#7654F6]" />
              </div>
            )}

            <div className="space-y-2 pt-2 border-t border-[var(--aa-border)]">
              <label className="font-medium text-[var(--aa-text)] block">Pages to Stamp</label>
              <select
                value={opts.pageScope || 'all'}
                onChange={(e) => patch({ pageScope: e.target.value as PdfWatermarkOptions['pageScope'] })}
                className={`${wbSelectCls} w-full`}
              >
                <option value="all">All Pages ({pageThumbs.length})</option>
                <option value="odd">Odd Pages Only</option>
                <option value="even">Even Pages Only</option>
                <option value="first">First Page Only</option>
                <option value="custom">Custom Page Range</option>
              </select>
              {opts.pageScope === 'custom' && (
                <input
                  value={opts.pageRange || ''}
                  onChange={(e) => patch({ pageRange: e.target.value })}
                  placeholder={`e.g. 1, 3-${Math.max(3, pageThumbs.length)}`}
                  className={`${wbInputCls} w-full font-mono text-xs`}
                />
              )}
            </div>

            {error && <div className="p-3 rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-500">{error}</div>}
            {successMsg && <div className="p-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300">{successMsg}</div>}
          </div>
        </div>
      )}
    </div>
  );
}
