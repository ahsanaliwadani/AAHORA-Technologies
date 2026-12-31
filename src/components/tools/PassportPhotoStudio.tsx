import { useEffect, useMemo, useRef, useState } from 'react';
import { PDFDocument } from 'pdf-lib';
import { Download, FileImage, Printer, RotateCcw, Upload, ZoomIn } from 'lucide-react';
import { wbBtnPrimaryCls, wbBtnSecondaryCls, wbSelectCls } from './WorkbenchPrimitives';

interface PhotoPreset {
  id: string;
  label: string;
  widthMm: number;
  heightMm: number;
  region: string;
}

const PHOTO_PRESETS: PhotoPreset[] = [
  { id: 'pk-passport', label: 'Pakistan Passport / CNIC (35 × 45 mm)', widthMm: 35, heightMm: 45, region: 'PK' },
  { id: 'us-passport', label: 'US Passport / Visa (51 × 51 mm / 2×2")', widthMm: 51, heightMm: 51, region: 'US' },
  { id: 'uk-eu', label: 'UK / Schengen / EU (35 × 45 mm)', widthMm: 35, heightMm: 45, region: 'EU' },
  { id: 'india', label: 'India Passport (35 × 45 mm)', widthMm: 35, heightMm: 45, region: 'IN' },
  { id: 'saudi-uae', label: 'Saudi / UAE Visa (40 × 60 mm)', widthMm: 40, heightMm: 60, region: 'GCC' },
  { id: 'canada', label: 'Canada Passport (50 × 70 mm)', widthMm: 50, heightMm: 70, region: 'CA' },
  { id: 'stamp', label: 'Mini Stamp Size (25 × 30 mm)', widthMm: 25, heightMm: 30, region: 'STD' },
];

interface SheetSize {
  id: string;
  label: string;
  widthMm: number;
  heightMm: number;
}

const SHEET_SIZES: SheetSize[] = [
  { id: '4x6', label: '4 × 6 in (102 × 152 mm)', widthMm: 101.6, heightMm: 152.4 },
  { id: '5x7', label: '5 × 7 in (127 × 178 mm)', widthMm: 127, heightMm: 177.8 },
  { id: 'a4', label: 'A4 Sheet (210 × 297 mm)', widthMm: 210, heightMm: 297 },
];

const BACKGROUNDS = [
  { label: 'White', value: '#FFFFFF' },
  { label: 'Light Blue', value: '#D8ECFA' },
  { label: 'Studio Blue', value: '#3B82F6' },
  { label: 'Light Gray', value: '#E5E7EB' },
  { label: 'Soft Cream', value: '#FAF7F2' },
];

const DPI = 300;
const MM_TO_PX = DPI / 25.4;

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function PassportPhotoStudio() {
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [loadedImg, setLoadedImg] = useState<HTMLImageElement | null>(null);
  const [presetId, setPresetId] = useState('pk-passport');
  const [sheetId, setSheetId] = useState('4x6');
  const [bgColor, setBgColor] = useState('#FFFFFF');
  const [zoom, setZoom] = useState(1.0);
  const [offsetX, setOffsetX] = useState(0);
  const [offsetY, setOffsetY] = useState(0);
  const [showCutLines, setShowCutLines] = useState(true);
  const [showGuides, setShowGuides] = useState(true);
  const [copiesCap, setCopiesCap] = useState<number>(0); // 0 = auto fill
  const [gapMm, setGapMm] = useState(3);
  const [exporting, setExporting] = useState(false);

  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; origX: number; origY: number }>({
    active: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
  });

  const preset = useMemo(() => PHOTO_PRESETS.find((p) => p.id === presetId) || PHOTO_PRESETS[0], [presetId]);
  const sheet = useMemo(() => SHEET_SIZES.find((s) => s.id === sheetId) || SHEET_SIZES[0], [sheetId]);

  useEffect(() => {
    return () => {
      if (imageUrl) URL.revokeObjectURL(imageUrl);
    };
  }, [imageUrl]);

  const handleFile = (file: File | undefined) => {
    if (!file || !file.type.startsWith('image/')) return;
    if (imageUrl) URL.revokeObjectURL(imageUrl);
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      setImageUrl(url);
      setLoadedImg(img);
      setZoom(1);
      setOffsetX(0);
      setOffsetY(0);
    };
    img.src = url;
  };

  // Compute grid fit for sheet
  const layout = useMemo(() => {
    const marginMm = 5;
    const usableW = sheet.widthMm - marginMm * 2;
    const usableH = sheet.heightMm - marginMm * 2;
    const cols = Math.max(1, Math.floor((usableW + gapMm) / (preset.widthMm + gapMm)));
    const rows = Math.max(1, Math.floor((usableH + gapMm) / (preset.heightMm + gapMm)));
    const maxCount = cols * rows;
    const count = copiesCap > 0 ? Math.min(copiesCap, maxCount) : maxCount;
    return { cols, rows, maxCount, count };
  }, [sheet, preset, gapMm, copiesCap]);

  // Draw single cropped photo to any canvas context
  const drawCroppedTile = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) => {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();

    ctx.fillStyle = bgColor;
    ctx.fillRect(x, y, w, h);

    if (loadedImg) {
      const imgRatio = loadedImg.naturalWidth / loadedImg.naturalHeight;
      const boxRatio = w / h;
      let drawW = w;
      let drawH = h;
      if (imgRatio > boxRatio) {
        drawH = h;
        drawW = h * imgRatio;
      } else {
        drawW = w;
        drawH = w / imgRatio;
      }
      drawW *= zoom;
      drawH *= zoom;
      const dx = x + (w - drawW) / 2 + (offsetX / 100) * w;
      const dy = y + (h - drawH) / 2 + (offsetY / 100) * h;
      ctx.drawImage(loadedImg, dx, dy, drawW, drawH);
    }
    ctx.restore();
  };

  // Render full 300-DPI sheet canvas
  const buildSheetCanvas = (dpiScale = 1): HTMLCanvasElement => {
    const factor = MM_TO_PX * dpiScale;
    const sheetW = Math.round(sheet.widthMm * factor);
    const sheetH = Math.round(sheet.heightMm * factor);
    const tileW = Math.round(preset.widthMm * factor);
    const tileH = Math.round(preset.heightMm * factor);
    const gap = Math.round(gapMm * factor);

    const canvas = document.createElement('canvas');
    canvas.width = sheetW;
    canvas.height = sheetH;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, sheetW, sheetH);

    const gridW = layout.cols * tileW + (layout.cols - 1) * gap;
    const activeRows = Math.ceil(layout.count / layout.cols);
    const gridH = activeRows * tileH + (activeRows - 1) * gap;
    const startX = Math.round((sheetW - gridW) / 2);
    const startY = Math.round((sheetH - gridH) / 2);

    let drawn = 0;
    for (let r = 0; r < activeRows; r++) {
      for (let c = 0; c < layout.cols; c++) {
        if (drawn >= layout.count) break;
        const tx = startX + c * (tileW + gap);
        const ty = startY + r * (tileH + gap);
        drawCroppedTile(ctx, tx, ty, tileW, tileH);

        if (showCutLines) {
          ctx.strokeStyle = 'rgba(80, 80, 100, 0.45)';
          ctx.lineWidth = Math.max(1, Math.round(1.5 * dpiScale));
          ctx.setLineDash([Math.round(8 * dpiScale), Math.round(6 * dpiScale)]);
          ctx.strokeRect(tx, ty, tileW, tileH);
          ctx.setLineDash([]);
        }
        drawn += 1;
      }
    }
    return canvas;
  };

  // Render crisp preview
  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const rendered = buildSheetCanvas(0.35);
    canvas.width = rendered.width;
    canvas.height = rendered.height;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(rendered, 0, 0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadedImg, preset, sheet, bgColor, zoom, offsetX, offsetY, showCutLines, gapMm, layout]);

  const handleExportSinglePng = () => {
    if (!loadedImg) return;
    const w = Math.round(preset.widthMm * MM_TO_PX);
    const h = Math.round(preset.heightMm * MM_TO_PX);
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    drawCroppedTile(c.getContext('2d')!, 0, 0, w, h);
    c.toBlob((b) => b && triggerDownload(b, `passport-${preset.id}.png`), 'image/png');
  };

  const handleExportSheetPng = () => {
    if (!loadedImg) return;
    setExporting(true);
    try {
      const c = buildSheetCanvas(1);
      c.toBlob((b) => {
        if (b) triggerDownload(b, `passport-sheet-${sheet.id}-${preset.id}.jpg`);
        setExporting(false);
      }, 'image/jpeg', 0.96);
    } catch {
      setExporting(false);
    }
  };

  const handleExportPdf = async () => {
    if (!loadedImg) return;
    setExporting(true);
    try {
      const c = buildSheetCanvas(1);
      const dataUrl = c.toDataURL('image/jpeg', 0.96);
      const jpgBytes = await fetch(dataUrl).then((r) => r.arrayBuffer());
      const doc = await PDFDocument.create();
      const mmToPt = 72 / 25.4;
      const pw = sheet.widthMm * mmToPt;
      const ph = sheet.heightMm * mmToPt;
      const page = doc.addPage([pw, ph]);
      const img = await doc.embedJpg(jpgBytes);
      page.drawImage(img, { x: 0, y: 0, width: pw, height: ph });
      const pdfBytes = await doc.save();
      triggerDownload(new Blob([pdfBytes as unknown as BlobPart], { type: 'application/pdf' }), `passport-sheet-${sheet.id}.pdf`);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Cropper & Sheet Preview */}
        <div className="lg:col-span-8 space-y-5">
          {!loadedImg ? (
            <label className="flex flex-col items-center justify-center min-h-[320px] rounded-2xl border-2 border-dashed border-[var(--aa-border-strong)] bg-[var(--aa-bg-secondary)]/50 hover:border-[var(--aa-primary)] transition-colors cursor-pointer p-8 text-center gap-3">
              <div className="w-12 h-12 rounded-xl bg-[var(--aa-primary)]/12 text-[var(--aa-primary)] flex items-center justify-center">
                <Upload className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <div className="text-sm font-semibold text-[var(--aa-text)]">Upload a portrait photo</div>
                <div className="text-xs text-[var(--aa-muted)] max-w-sm">
                  JPG, PNG, or WebP. Photos stay 100% on your device and are automatically cropped to exact millimeter print standards at 300 DPI.
                </div>
              </div>
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={(e) => handleFile(e.target.files?.[0])}
              />
            </label>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-start">
              {/* Interactive Single Frame Cropper */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[var(--aa-text)]">Drag to position photo</span>
                  <span className="font-mono text-[var(--aa-muted)]">
                    {preset.widthMm} × {preset.heightMm} mm
                  </span>
                </div>
                <div
                  className="relative rounded-xl overflow-hidden border border-[var(--aa-border)] mx-auto select-none cursor-grab active:cursor-grabbing touch-none shadow-sm"
                  style={{
                    aspectRatio: `${preset.widthMm} / ${preset.heightMm}`,
                    maxHeight: 330,
                    backgroundColor: bgColor,
                  }}
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    dragRef.current = {
                      active: true,
                      startX: e.clientX,
                      startY: e.clientY,
                      origX: offsetX,
                      origY: offsetY,
                    };
                  }}
                  onPointerMove={(e) => {
                    if (!dragRef.current.active) return;
                    const rect = e.currentTarget.getBoundingClientRect();
                    const dx = ((e.clientX - dragRef.current.startX) / rect.width) * 100;
                    const dy = ((e.clientY - dragRef.current.startY) / rect.height) * 100;
                    setOffsetX(Math.max(-60, Math.min(60, dragRef.current.origX + dx)));
                    setOffsetY(Math.max(-60, Math.min(60, dragRef.current.origY + dy)));
                  }}
                  onPointerUp={() => {
                    dragRef.current.active = false;
                  }}
                >
                  <img
                    src={imageUrl!}
                    alt="Passport portrait crop"
                    draggable={false}
                    className="absolute inset-0 w-full h-full object-cover pointer-events-none"
                    style={{
                      transform: `translate(${offsetX}%, ${offsetY}%) scale(${zoom})`,
                      transformOrigin: 'center center',
                    }}
                  />
                  {showGuides && (
                    <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 100 120" preserveAspectRatio="none">
                      <ellipse cx="50" cy="48" rx="28" ry="34" fill="none" stroke="rgba(118,84,246,0.75)" strokeWidth="1" strokeDasharray="3 3" />
                      <line x1="50" y1="0" x2="50" y2="120" stroke="rgba(118,84,246,0.35)" strokeWidth="0.6" />
                      <line x1="0" y1="42" x2="100" y2="42" stroke="rgba(118,84,246,0.35)" strokeWidth="0.6" />
                    </svg>
                  )}
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <ZoomIn className="w-3.5 h-3.5 text-[var(--aa-muted)] shrink-0" />
                  <input
                    type="range"
                    min={1}
                    max={2.8}
                    step={0.02}
                    value={zoom}
                    onChange={(e) => setZoom(Number(e.target.value))}
                    className="flex-1 accent-[#7654F6]"
                  />
                  <span className="font-mono text-[11px] text-[var(--aa-muted)] w-10 text-right">
                    {Math.round(zoom * 100)}%
                  </span>
                </div>
              </div>

              {/* Print Sheet Live Preview */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[var(--aa-text)]">Printable Sheet Preview</span>
                  <span className="font-mono text-[var(--aa-primary)]">{layout.count} copies</span>
                </div>
                <div className="rounded-xl border border-[var(--aa-border)] bg-[var(--aa-bg-secondary)] p-3 flex items-center justify-center min-h-[300px]">
                  <canvas
                    ref={previewCanvasRef}
                    className="max-w-full max-h-[310px] w-auto h-auto rounded shadow-md bg-white"
                  />
                </div>
              </div>
            </div>
          )}

          {loadedImg && (
            <div className="flex flex-wrap items-center gap-2.5 pt-2">
              <button type="button" onClick={handleExportPdf} disabled={exporting} className={wbBtnPrimaryCls}>
                <Printer className="w-4 h-4" /> Export Printable PDF
              </button>
              <button type="button" onClick={handleExportSheetPng} disabled={exporting} className={wbBtnSecondaryCls}>
                <Download className="w-3.5 h-3.5" /> Sheet JPG (300 DPI)
              </button>
              <button type="button" onClick={handleExportSinglePng} className={wbBtnSecondaryCls}>
                <FileImage className="w-3.5 h-3.5" /> Single PNG
              </button>
              <label className={`${wbBtnSecondaryCls} cursor-pointer`}>
                <Upload className="w-3.5 h-3.5" /> Replace Photo
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={(e) => handleFile(e.target.files?.[0])}
                />
              </label>
            </div>
          )}
        </div>

        {/* Settings Panel */}
        <div className="lg:col-span-4 rounded-2xl border border-[var(--aa-border)] bg-[var(--aa-surface)] p-5 space-y-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[var(--aa-text)]">Country / Document Size</label>
            <select value={presetId} onChange={(e) => setPresetId(e.target.value)} className={`${wbSelectCls} w-full`}>
              {PHOTO_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[var(--aa-text)]">Print Paper Size</label>
            <select value={sheetId} onChange={(e) => setSheetId(e.target.value)} className={`${wbSelectCls} w-full`}>
              {SHEET_SIZES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-xs">
              <span className="font-medium text-[var(--aa-text)]">Copies per Sheet</span>
              <span className="font-mono text-[var(--aa-muted)]">
                {copiesCap === 0 ? `Auto (${layout.maxCount})` : `${layout.count} of ${layout.maxCount}`}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={layout.maxCount}
              value={copiesCap}
              onChange={(e) => setCopiesCap(Number(e.target.value))}
              className="w-full accent-[#7654F6]"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-xs">
              <span className="font-medium text-[var(--aa-text)]">Spacing Between Photos</span>
              <span className="font-mono text-[var(--aa-muted)]">{gapMm} mm</span>
            </div>
            <input
              type="range"
              min={1}
              max={8}
              step={0.5}
              value={gapMm}
              onChange={(e) => setGapMm(Number(e.target.value))}
              className="w-full accent-[#7654F6]"
            />
          </div>

          <div className="space-y-2">
            <span className="block text-xs font-medium text-[var(--aa-text)]">Backdrop Tint</span>
            <div className="flex flex-wrap gap-2">
              {BACKGROUNDS.map((b) => (
                <button
                  key={b.value}
                  type="button"
                  title={b.label}
                  onClick={() => setBgColor(b.value)}
                  className={`w-7 h-7 rounded-full border-2 cursor-pointer transition-transform ${
                    bgColor === b.value ? 'border-[var(--aa-primary)] scale-110' : 'border-[var(--aa-border-strong)]'
                  }`}
                  style={{ backgroundColor: b.value }}
                />
              ))}
            </div>
            <p className="text-[11px] text-[var(--aa-muted)]">
              Tip: Remove a cluttered background first with AAHORA&apos;s AI Background Remover, then import the transparent PNG here.
            </p>
          </div>

          <div className="pt-2 border-t border-[var(--aa-border)] space-y-2.5 text-xs">
            <label className="flex items-center justify-between text-[var(--aa-text)] cursor-pointer">
              <span>Show dashed cut lines</span>
              <input
                type="checkbox"
                checked={showCutLines}
                onChange={(e) => setShowCutLines(e.target.checked)}
                className="w-4 h-4 accent-[#7654F6]"
              />
            </label>
            <label className="flex items-center justify-between text-[var(--aa-text)] cursor-pointer">
              <span>Show face alignment oval</span>
              <input
                type="checkbox"
                checked={showGuides}
                onChange={(e) => setShowGuides(e.target.checked)}
                className="w-4 h-4 accent-[#7654F6]"
              />
            </label>
          </div>

          <button
            type="button"
            onClick={() => {
              setZoom(1);
              setOffsetX(0);
              setOffsetY(0);
              setBgColor('#FFFFFF');
              setGapMm(3);
              setCopiesCap(0);
            }}
            className={`${wbBtnSecondaryCls} w-full`}
          >
            <RotateCcw className="w-3.5 h-3.5" /> Reset Position
          </button>
        </div>
      </div>
    </div>
  );
}
