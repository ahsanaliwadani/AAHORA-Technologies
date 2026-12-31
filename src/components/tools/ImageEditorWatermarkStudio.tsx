import { useEffect, useRef, useState } from 'react';
import {
  Download,
  Eye,
  FlipHorizontal,
  FlipVertical,
  RotateCcw,
  RotateCw,
  Upload,
} from 'lucide-react';
import { wbBtnPrimaryCls, wbBtnSecondaryCls, wbInputCls, wbSelectCls } from './WorkbenchPrimitives';

interface FilterState {
  brightness: number;
  contrast: number;
  saturate: number;
  grayscale: number;
  sepia: number;
  hue: number;
  blur: number;
  vignette: number;
  rotate: number;
  flipX: boolean;
  flipY: boolean;
  overlayText: string;
  overlayColor: string;
  overlaySize: number;
}

const DEFAULT_FILTERS: FilterState = {
  brightness: 100,
  contrast: 100,
  saturate: 100,
  grayscale: 0,
  sepia: 0,
  hue: 0,
  blur: 0,
  vignette: 0,
  rotate: 0,
  flipX: false,
  flipY: false,
  overlayText: '',
  overlayColor: '#FFFFFF',
  overlaySize: 42,
};

const PRESETS: Array<{ label: string; patch: Partial<FilterState> }> = [
  { label: 'Original', patch: { brightness: 100, contrast: 100, saturate: 100, grayscale: 0, sepia: 0, hue: 0, blur: 0, vignette: 0 } },
  { label: 'Vivid', patch: { brightness: 105, contrast: 118, saturate: 138, grayscale: 0, sepia: 0, vignette: 10 } },
  { label: 'Noir B&W', patch: { brightness: 102, contrast: 132, saturate: 0, grayscale: 100, sepia: 0, vignette: 28 } },
  { label: 'Vintage', patch: { brightness: 104, contrast: 96, saturate: 82, sepia: 45, grayscale: 0, vignette: 22 } },
  { label: 'Crisp', patch: { brightness: 108, contrast: 122, saturate: 108, sepia: 0, grayscale: 0, blur: 0 } },
  { label: 'Cinema', patch: { brightness: 94, contrast: 125, saturate: 88, hue: -8, sepia: 12, vignette: 35 } },
  { label: 'Soft Fade', patch: { brightness: 112, contrast: 86, saturate: 78, sepia: 10, vignette: 10 } },
  { label: 'Warm Glow', patch: { brightness: 106, contrast: 105, saturate: 116, sepia: 24, hue: -5 } },
];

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

export function ImageEditorStudio() {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [fileName, setFileName] = useState('photo');
  const [filters, setFilters] = useState<FilterState>(DEFAULT_FILTERS);
  const [format, setFormat] = useState<'image/png' | 'image/jpeg' | 'image/webp'>('image/png');
  const [quality, setQuality] = useState(92);
  const [showOriginal, setShowOriginal] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const handleFile = (file: File | undefined) => {
    if (!file || !file.type.startsWith('image/')) return;
    setFileName(file.name.replace(/\.[^.]+$/, '') || 'photo');
    const reader = new FileReader();
    reader.onload = () => {
      const im = new Image();
      im.onload = () => {
        setImg(im);
        setFilters(DEFAULT_FILTERS);
      };
      im.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  };

  const drawToCanvas = (canvas: HTMLCanvasElement, source: HTMLImageElement, f: FilterState, originalOnly = false) => {
    const rad = ((originalOnly ? 0 : f.rotate) * Math.PI) / 180;
    const swap = !originalOnly && (f.rotate === 90 || f.rotate === 270);
    const outW = swap ? source.naturalHeight : source.naturalWidth;
    const outH = swap ? source.naturalWidth : source.naturalHeight;
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, outW, outH);

    ctx.save();
    ctx.translate(outW / 2, outH / 2);
    if (!originalOnly) {
      ctx.rotate(rad);
      ctx.scale(f.flipX ? -1 : 1, f.flipY ? -1 : 1);
      ctx.filter = `brightness(${f.brightness}%) contrast(${f.contrast}%) saturate(${f.saturate}%) grayscale(${f.grayscale}%) sepia(${f.sepia}%) hue-rotate(${f.hue}deg) blur(${f.blur}px)`;
    }
    ctx.drawImage(source, -source.naturalWidth / 2, -source.naturalHeight / 2);
    ctx.restore();

    if (!originalOnly && f.vignette > 0) {
      const grad = ctx.createRadialGradient(
        outW / 2,
        outH / 2,
        Math.min(outW, outH) * 0.25,
        outW / 2,
        outH / 2,
        Math.max(outW, outH) * 0.72
      );
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, `rgba(0,0,0,${(f.vignette / 100) * 0.85})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, outW, outH);
    }

    if (!originalOnly && f.overlayText.trim()) {
      const scale = Math.max(1, outW / 900);
      const px = Math.round(f.overlaySize * scale);
      ctx.font = `700 ${px}px "Plus Jakarta Sans", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.lineWidth = Math.max(3, px * 0.12);
      ctx.strokeStyle = 'rgba(0,0,0,0.65)';
      ctx.fillStyle = f.overlayColor;
      const text = f.overlayText.trim();
      ctx.strokeText(text, outW / 2, outH - Math.round(px * 0.7));
      ctx.fillText(text, outW / 2, outH - Math.round(px * 0.7));
    }
  };

  useEffect(() => {
    if (!img || !canvasRef.current) return;
    drawToCanvas(canvasRef.current, img, filters, showOriginal);
  }, [img, filters, showOriginal]);

  const handleExport = () => {
    if (!img) return;
    const off = document.createElement('canvas');
    drawToCanvas(off, img, filters, false);
    const ext = format === 'image/png' ? 'png' : format === 'image/webp' ? 'webp' : 'jpg';
    off.toBlob(
      (b) => b && triggerDownload(b, `${fileName}-edited.${ext}`),
      format,
      format === 'image/png' ? undefined : quality / 100
    );
  };

  const patch = (p: Partial<FilterState>) => setFilters((prev) => ({ ...prev, ...p }));

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 space-y-4">
          {!img ? (
            <label className="flex flex-col items-center justify-center min-h-[360px] rounded-2xl border-2 border-dashed border-[var(--aa-border-strong)] bg-[var(--aa-bg-secondary)]/50 hover:border-[var(--aa-primary)] transition-colors cursor-pointer p-8 text-center gap-3">
              <div className="w-12 h-12 rounded-xl bg-[var(--aa-primary)]/12 text-[var(--aa-primary)] flex items-center justify-center">
                <Upload className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <div className="text-sm font-semibold text-[var(--aa-text)]">Drop or upload a photo to edit</div>
                <div className="text-xs text-[var(--aa-muted)] max-w-sm">
                  Adjust exposure, color, filters, vignette, rotation, and text overlays privately inside your browser.
                </div>
              </div>
              <input type="file" accept="image/*" className="sr-only" onChange={(e) => handleFile(e.target.files?.[0])} />
            </label>
          ) : (
            <>
              <div className="relative rounded-2xl border border-[var(--aa-border)] bg-[var(--aa-bg-secondary)] p-4 flex items-center justify-center min-h-[360px] max-h-[560px] overflow-hidden">
                <canvas ref={canvasRef} className="max-w-full max-h-[500px] w-auto h-auto rounded-lg shadow-lg" />
                {showOriginal && (
                  <span className="absolute top-3 left-3 px-2.5 py-1 rounded-md bg-black/70 text-white text-[11px] font-medium">
                    Original
                  </span>
                )}
              </div>

              {/* Filter Presets */}
              <div className="flex flex-wrap gap-1.5">
                {PRESETS.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => patch(p.patch)}
                    className="px-3 py-1.5 rounded-lg border border-[var(--aa-border)] bg-[var(--aa-surface)] hover:border-[var(--aa-primary)] text-xs text-[var(--aa-text)] cursor-pointer transition-colors"
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              {/* Quick Action Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button type="button" onClick={() => patch({ rotate: (filters.rotate + 90) % 360 })} className={wbBtnSecondaryCls}>
                    <RotateCw className="w-3.5 h-3.5" /> Rotate
                  </button>
                  <button type="button" onClick={() => patch({ flipX: !filters.flipX })} className={wbBtnSecondaryCls}>
                    <FlipHorizontal className="w-3.5 h-3.5" /> Flip H
                  </button>
                  <button type="button" onClick={() => patch({ flipY: !filters.flipY })} className={wbBtnSecondaryCls}>
                    <FlipVertical className="w-3.5 h-3.5" /> Flip V
                  </button>
                  <button
                    type="button"
                    onPointerDown={() => setShowOriginal(true)}
                    onPointerUp={() => setShowOriginal(false)}
                    onPointerLeave={() => setShowOriginal(false)}
                    className={wbBtnSecondaryCls}
                  >
                    <Eye className="w-3.5 h-3.5" /> Hold Original
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <label className={`${wbBtnSecondaryCls} cursor-pointer`}>
                    <Upload className="w-3.5 h-3.5" /> Replace
                    <input type="file" accept="image/*" className="sr-only" onChange={(e) => handleFile(e.target.files?.[0])} />
                  </label>
                  <button type="button" onClick={handleExport} className={wbBtnPrimaryCls}>
                    <Download className="w-3.5 h-3.5" /> Export Image
                  </button>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Sliders Panel */}
        <div className="lg:col-span-4 rounded-2xl border border-[var(--aa-border)] bg-[var(--aa-surface)] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-[var(--aa-text)] uppercase tracking-wider">Adjustments</h3>
            <button
              type="button"
              onClick={() => setFilters(DEFAULT_FILTERS)}
              className="text-[11px] text-[var(--aa-primary)] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" /> Reset
            </button>
          </div>

          {[
            { key: 'brightness' as const, label: 'Brightness', min: 20, max: 200, unit: '%' },
            { key: 'contrast' as const, label: 'Contrast', min: 20, max: 200, unit: '%' },
            { key: 'saturate' as const, label: 'Saturation', min: 0, max: 220, unit: '%' },
            { key: 'hue' as const, label: 'Hue Shift', min: -180, max: 180, unit: '°' },
            { key: 'grayscale' as const, label: 'Grayscale', min: 0, max: 100, unit: '%' },
            { key: 'sepia' as const, label: 'Sepia / Warmth', min: 0, max: 100, unit: '%' },
            { key: 'blur' as const, label: 'Blur', min: 0, max: 16, unit: 'px' },
            { key: 'vignette' as const, label: 'Vignette', min: 0, max: 100, unit: '%' },
          ].map((s) => (
            <div key={s.key} className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-[var(--aa-text)]">{s.label}</span>
                <span className="font-mono text-[11px] text-[var(--aa-muted)]">
                  {filters[s.key]}
                  {s.unit}
                </span>
              </div>
              <input
                type="range"
                min={s.min}
                max={s.max}
                value={filters[s.key]}
                onChange={(e) => patch({ [s.key]: Number(e.target.value) })}
                className="w-full accent-[#7654F6]"
              />
            </div>
          ))}

          <div className="pt-3 border-t border-[var(--aa-border)] space-y-2.5">
            <label className="block text-xs font-medium text-[var(--aa-text)]">Caption / Text Overlay</label>
            <input
              className={`${wbInputCls} w-full`}
              placeholder="Optional caption text..."
              value={filters.overlayText}
              onChange={(e) => patch({ overlayText: e.target.value })}
            />
            <div className="flex items-center gap-3">
              <input
                type="color"
                value={filters.overlayColor}
                onChange={(e) => patch({ overlayColor: e.target.value })}
                className="w-9 h-9 rounded-lg border border-[var(--aa-border)] bg-transparent cursor-pointer"
              />
              <input
                type="range"
                min={18}
                max={96}
                value={filters.overlaySize}
                onChange={(e) => patch({ overlaySize: Number(e.target.value) })}
                className="flex-1 accent-[#7654F6]"
              />
              <span className="font-mono text-[11px] text-[var(--aa-muted)]">{filters.overlaySize}px</span>
            </div>
          </div>

          <div className="pt-3 border-t border-[var(--aa-border)] grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label className="text-[11px] text-[var(--aa-muted)]">Format</label>
              <select
                value={format}
                onChange={(e) => setFormat(e.target.value as 'image/png' | 'image/jpeg' | 'image/webp')}
                className={`${wbSelectCls} w-full`}
              >
                <option value="image/png">PNG</option>
                <option value="image/jpeg">JPG</option>
                <option value="image/webp">WebP</option>
              </select>
            </div>
            {format !== 'image/png' && (
              <div className="space-y-1">
                <label className="text-[11px] text-[var(--aa-muted)]">Quality ({quality}%)</label>
                <input
                  type="range"
                  min={40}
                  max={100}
                  value={quality}
                  onChange={(e) => setQuality(Number(e.target.value))}
                  className="w-full accent-[#7654F6] mt-2.5"
                />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

type WatermarkPos = 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left' | 'center' | 'tiled';

export function ImageWatermarkStudio() {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [logoImg, setLogoImg] = useState<HTMLImageElement | null>(null);
  const [fileName, setFileName] = useState('photo');
  const [text, setText] = useState('© AAHORA Technologies');
  const [color, setColor] = useState('#FFFFFF');
  const [opacity, setOpacity] = useState(55);
  const [sizePct, setSizePct] = useState(5);
  const [angle, setAngle] = useState(-28);
  const [position, setPosition] = useState<WatermarkPos>('tiled');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const loadImageFile = (file: File | undefined, cb: (im: HTMLImageElement, name: string) => void) => {
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      const im = new Image();
      im.onload = () => cb(im, file.name.replace(/\.[^.]+$/, '') || 'photo');
      im.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  };

  useEffect(() => {
    if (!img || !canvasRef.current) return;
    const canvas = canvasRef.current;
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0);

    const w = canvas.width;
    const h = canvas.height;
    const fontPx = Math.max(16, Math.round((Math.min(w, h) * sizePct) / 100));
    const pad = Math.round(Math.min(w, h) * 0.04);

    ctx.save();
    ctx.globalAlpha = opacity / 100;
    ctx.fillStyle = color;
    ctx.font = `700 ${fontPx}px "Plus Jakarta Sans", sans-serif`;

    const drawStamp = (cx: number, cy: number, rotDeg: number) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate((rotDeg * Math.PI) / 180);
      if (logoImg) {
        const lh = fontPx * 2;
        const lw = lh * (logoImg.naturalWidth / logoImg.naturalHeight);
        ctx.drawImage(logoImg, -lw / 2, -lh / 2, lw, lh);
      } else {
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.shadowColor = 'rgba(0,0,0,0.35)';
        ctx.shadowBlur = Math.max(2, fontPx * 0.12);
        ctx.fillText(text || 'WATERMARK', 0, 0);
      }
      ctx.restore();
    };

    if (position === 'tiled') {
      const stepX = Math.max(fontPx * 8, w / 3.2);
      const stepY = Math.max(fontPx * 4.5, h / 3.2);
      for (let y = stepY * 0.4; y < h + stepY; y += stepY) {
        for (let x = stepX * 0.3; x < w + stepX; x += stepX) {
          drawStamp(x, y, angle);
        }
      }
    } else if (position === 'center') {
      drawStamp(w / 2, h / 2, angle);
    } else {
      const approxW = logoImg
        ? fontPx * 2 * (logoImg.naturalWidth / logoImg.naturalHeight)
        : ctx.measureText(text || 'WATERMARK').width;
      const approxH = logoImg ? fontPx * 2 : fontPx;
      const x = position.includes('right') ? w - pad - approxW / 2 : pad + approxW / 2;
      const y = position.includes('bottom') ? h - pad - approxH / 2 : pad + approxH / 2;
      drawStamp(x, y, 0);
    }

    ctx.restore();
  }, [img, logoImg, text, color, opacity, sizePct, angle, position]);

  const handleDownload = () => {
    if (!canvasRef.current) return;
    canvasRef.current.toBlob((b) => b && triggerDownload(b, `${fileName}-watermarked.png`), 'image/png');
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <div className="lg:col-span-8 space-y-4">
        {!img ? (
          <label className="flex flex-col items-center justify-center min-h-[340px] rounded-2xl border-2 border-dashed border-[var(--aa-border-strong)] bg-[var(--aa-bg-secondary)]/50 hover:border-[var(--aa-primary)] transition-colors cursor-pointer p-8 text-center gap-3">
            <div className="w-12 h-12 rounded-xl bg-[var(--aa-primary)]/12 text-[var(--aa-primary)] flex items-center justify-center">
              <Upload className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <div className="text-sm font-semibold text-[var(--aa-text)]">Upload an image to watermark</div>
              <div className="text-xs text-[var(--aa-muted)] max-w-sm">
                Protect photos and designs with crisp text or PNG logo stamps. Processed 100% locally.
              </div>
            </div>
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={(e) => loadImageFile(e.target.files?.[0], (im, n) => { setImg(im); setFileName(n); })}
            />
          </label>
        ) : (
          <>
            <div className="rounded-2xl border border-[var(--aa-border)] bg-[var(--aa-bg-secondary)] p-4 flex items-center justify-center min-h-[340px] overflow-hidden">
              <canvas ref={canvasRef} className="max-w-full max-h-[500px] w-auto h-auto rounded-lg shadow-lg" />
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <label className={`${wbBtnSecondaryCls} cursor-pointer`}>
                <Upload className="w-3.5 h-3.5" /> Change Image
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={(e) => loadImageFile(e.target.files?.[0], (im, n) => { setImg(im); setFileName(n); })}
                />
              </label>
              <button type="button" onClick={handleDownload} className={wbBtnPrimaryCls}>
                <Download className="w-3.5 h-3.5" /> Download Watermarked PNG
              </button>
            </div>
          </>
        )}
      </div>

      <div className="lg:col-span-4 rounded-2xl border border-[var(--aa-border)] bg-[var(--aa-surface)] p-5 space-y-4">
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-[var(--aa-text)]">Watermark Text</label>
          <input
            className={`${wbInputCls} w-full`}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="© Your Brand"
          />
        </div>

        <div className="flex items-center gap-2">
          <label className={`${wbBtnSecondaryCls} flex-1 justify-center cursor-pointer`}>
            <Upload className="w-3.5 h-3.5" /> {logoImg ? 'Change Logo' : 'Use Logo Instead'}
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={(e) => loadImageFile(e.target.files?.[0], (im) => setLogoImg(im))}
            />
          </label>
          {logoImg && (
            <button type="button" onClick={() => setLogoImg(null)} className={wbBtnSecondaryCls}>
              Text
            </button>
          )}
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-medium text-[var(--aa-text)]">Placement</label>
          <select value={position} onChange={(e) => setPosition(e.target.value as WatermarkPos)} className={`${wbSelectCls} w-full`}>
            <option value="tiled">Diagonal Tiled Pattern</option>
            <option value="center">Center</option>
            <option value="bottom-right">Bottom Right</option>
            <option value="bottom-left">Bottom Left</option>
            <option value="top-right">Top Right</option>
            <option value="top-left">Top Left</option>
          </select>
        </div>

        <div className="space-y-1">
          <div className="flex justify-between text-xs">
            <span className="text-[var(--aa-text)]">Opacity</span>
            <span className="font-mono text-[11px] text-[var(--aa-muted)]">{opacity}%</span>
          </div>
          <input type="range" min={10} max={100} value={opacity} onChange={(e) => setOpacity(Number(e.target.value))} className="w-full accent-[#7654F6]" />
        </div>

        <div className="space-y-1">
          <div className="flex justify-between text-xs">
            <span className="text-[var(--aa-text)]">Size</span>
            <span className="font-mono text-[11px] text-[var(--aa-muted)]">{sizePct}%</span>
          </div>
          <input type="range" min={2} max={14} step={0.5} value={sizePct} onChange={(e) => setSizePct(Number(e.target.value))} className="w-full accent-[#7654F6]" />
        </div>

        {(position === 'tiled' || position === 'center') && (
          <div className="space-y-1">
            <div className="flex justify-between text-xs">
              <span className="text-[var(--aa-text)]">Rotation Angle</span>
              <span className="font-mono text-[11px] text-[var(--aa-muted)]">{angle}°</span>
            </div>
            <input type="range" min={-90} max={90} value={angle} onChange={(e) => setAngle(Number(e.target.value))} className="w-full accent-[#7654F6]" />
          </div>
        )}

        {!logoImg && (
          <div className="flex items-center justify-between pt-2 border-t border-[var(--aa-border)]">
            <span className="text-xs font-medium text-[var(--aa-text)]">Text Color</span>
            <div className="flex items-center gap-2">
              <span className="font-mono text-[11px] text-[var(--aa-muted)] uppercase">{color}</span>
              <input
                type="color"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                className="w-8 h-8 rounded border border-[var(--aa-border)] bg-transparent cursor-pointer"
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
