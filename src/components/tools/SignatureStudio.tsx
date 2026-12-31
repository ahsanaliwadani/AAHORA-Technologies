import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Download, Eraser, PenTool, RotateCcw, Sparkles, Type, Undo2 } from 'lucide-react';
import { wbBtnPrimaryCls, wbBtnSecondaryCls, wbInputCls, wbSegBtnCls, wbSegmentedCls } from './WorkbenchPrimitives';

interface SignatureFont {
  id: string;
  label: string;
  family: string;
  weight: string;
  scale: number;
  slant: number;
}

const SIGNATURE_FONTS: SignatureFont[] = [
  { id: 'great-vibes', label: 'Executive Script', family: "'Great Vibes', cursive", weight: '400', scale: 1.15, slant: -4 },
  { id: 'allura', label: 'Refined Flow', family: "'Allura', cursive", weight: '400', scale: 1.12, slant: -3 },
  { id: 'alex-brush', label: 'Classic Brush', family: "'Alex Brush', cursive", weight: '400', scale: 1.08, slant: -2 },
  { id: 'dancing', label: 'Modern Ink', family: "'Dancing Script', cursive", weight: '600', scale: 0.96, slant: -5 },
  { id: 'sacramento', label: 'Minimalist Line', family: "'Sacramento', cursive", weight: '400', scale: 1.06, slant: -2 },
  { id: 'satisfy', label: 'Swift Pen', family: "'Satisfy', cursive", weight: '400', scale: 0.92, slant: -4 },
  { id: 'parisienne', label: 'Atelier Loop', family: "'Parisienne', cursive", weight: '400', scale: 0.98, slant: -3 },
  { id: 'kaushan', label: 'Bold Nib', family: "'Kaushan Script', cursive", weight: '400', scale: 0.88, slant: -6 },
  { id: 'caveat', label: 'Casual Hand', family: "'Caveat', cursive", weight: '600', scale: 1.04, slant: -4 },
  { id: 'pacifico', label: 'Signature Stamp', family: "'Pacifico', cursive", weight: '400', scale: 0.82, slant: -2 },
];

const INK_COLORS = [
  { label: 'Obsidian', value: '#0F0D1A' },
  { label: 'Fountain Blue', value: '#1D3557' },
  { label: 'Royal Violet', value: '#5B3DF5' },
  { label: 'Deep Teal', value: '#0F5257' },
  { label: 'Burgundy', value: '#7F1D1D' },
  { label: 'Pure White', value: '#FFFFFF' },
];

type Point = { x: number; y: number };
type Stroke = Point[];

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

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function strokeToSvgPath(stroke: Stroke): string {
  if (stroke.length === 0) return '';
  if (stroke.length === 1) {
    const p = stroke[0];
    return `M ${p.x.toFixed(1)} ${p.y.toFixed(1)} L ${(p.x + 0.5).toFixed(1)} ${(p.y + 0.5).toFixed(1)}`;
  }
  let d = `M ${stroke[0].x.toFixed(1)} ${stroke[0].y.toFixed(1)}`;
  for (let i = 1; i < stroke.length - 1; i++) {
    const xc = (stroke[i].x + stroke[i + 1].x) / 2;
    const yc = (stroke[i].y + stroke[i + 1].y) / 2;
    d += ` Q ${stroke[i].x.toFixed(1)} ${stroke[i].y.toFixed(1)} ${xc.toFixed(1)} ${yc.toFixed(1)}`;
  }
  const last = stroke[stroke.length - 1];
  d += ` L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`;
  return d;
}

export function SignatureStudio() {
  const [mode, setMode] = useState<'type' | 'draw'>('type');
  const [name, setName] = useState('Ahsan Ali');
  const [selectedFontId, setSelectedFontId] = useState(SIGNATURE_FONTS[0].id);
  const [inkColor, setInkColor] = useState('#0F0D1A');
  const [fontSize, setFontSize] = useState(86);
  const [slant, setSlant] = useState(0);
  const [addUnderline, setAddUnderline] = useState(true);
  const [addBg, setAddBg] = useState<'transparent' | 'white' | 'dark'>('transparent');
  const [penWidth, setPenWidth] = useState(3.2);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [activeStroke, setActiveStroke] = useState<Stroke | null>(null);
  const [copiedSvg, setCopiedSvg] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);

  const activeFont = useMemo(
    () => SIGNATURE_FONTS.find((f) => f.id === selectedFontId) || SIGNATURE_FONTS[0],
    [selectedFontId]
  );

  // Redraw freehand canvas cleanly with smooth quadratic curves
  const renderDrawCanvas = useCallback(
    (list: Stroke[], current: Stroke | null) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      if (addBg === 'white') {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      } else if (addBg === 'dark') {
        ctx.fillStyle = '#100D1C';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }

      const all = current ? [...list, current] : list;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = inkColor;
      ctx.lineWidth = penWidth;

      for (const stroke of all) {
        if (stroke.length === 0) continue;
        ctx.beginPath();
        ctx.moveTo(stroke[0].x, stroke[0].y);
        if (stroke.length === 1) {
          ctx.lineTo(stroke[0].x + 0.5, stroke[0].y + 0.5);
        } else {
          for (let i = 1; i < stroke.length - 1; i++) {
            const xc = (stroke[i].x + stroke[i + 1].x) / 2;
            const yc = (stroke[i].y + stroke[i + 1].y) / 2;
            ctx.quadraticCurveTo(stroke[i].x, stroke[i].y, xc, yc);
          }
          const last = stroke[stroke.length - 1];
          ctx.lineTo(last.x, last.y);
        }
        ctx.stroke();
      }
    },
    [addBg, inkColor, penWidth]
  );

  useEffect(() => {
    if (mode === 'draw') {
      renderDrawCanvas(strokes, activeStroke);
    }
  }, [mode, strokes, activeStroke, renderDrawCanvas]);

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>): Point => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    isDrawingRef.current = true;
    const pt = getCanvasPoint(e);
    setActiveStroke([pt]);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    const pt = getCanvasPoint(e);
    setActiveStroke((prev) => (prev ? [...prev, pt] : [pt]));
  };

  const handlePointerUp = () => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    setActiveStroke((curr) => {
      if (curr && curr.length > 0) {
        setStrokes((prev) => [...prev, curr]);
      }
      return null;
    });
  };

  const buildTypeSvg = useCallback(() => {
    const text = (name.trim() || 'Signature').slice(0, 64);
    const width = 900;
    const height = 300;
    const effSize = Math.round(fontSize * activeFont.scale);
    const totalSlant = activeFont.slant + slant;
    const bgRect =
      addBg === 'white'
        ? `<rect width="${width}" height="${height}" fill="#FFFFFF"/>`
        : addBg === 'dark'
          ? `<rect width="${width}" height="${height}" fill="#100D1C"/>`
          : '';
    const flourish = addUnderline
      ? `<path d="M 210 218 Q 450 198 690 212" stroke="${inkColor}" stroke-width="2.6" stroke-linecap="round" fill="none" opacity="0.82"/>`
      : '';
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
  ${bgRect}
  <text x="50%" y="56%" text-anchor="middle" dominant-baseline="middle"
    fill="${inkColor}" font-size="${effSize}" font-weight="${activeFont.weight}"
    style="font-family: ${activeFont.family.replace(/'/g, '&quot;')};"
    transform="skewX(${totalSlant}) translate(${Math.round(-totalSlant * 2.2)}, 0)">${escapeXml(text)}</text>
  ${flourish}
</svg>`;
  }, [name, fontSize, activeFont, slant, addBg, addUnderline, inkColor]);

  const buildDrawSvg = useCallback(() => {
    const width = 960;
    const height = 340;
    const bgRect =
      addBg === 'white'
        ? `<rect width="${width}" height="${height}" fill="#FFFFFF"/>`
        : addBg === 'dark'
          ? `<rect width="${width}" height="${height}" fill="#100D1C"/>`
          : '';
    const paths = strokes
      .map(
        (s) =>
          `<path d="${strokeToSvgPath(s)}" stroke="${inkColor}" stroke-width="${penWidth}" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`
      )
      .join('\n  ');
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
  ${bgRect}
  ${paths}
</svg>`;
  }, [strokes, addBg, inkColor, penWidth]);

  const handleDownloadPng = async () => {
    const slug = (name.trim() || 'signature').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    if (mode === 'draw') {
      const canvas = canvasRef.current;
      if (!canvas) return;
      canvas.toBlob((blob) => {
        if (blob) triggerDownload(blob, `${slug}-signature.png`);
      }, 'image/png');
      return;
    }

    // High-DPI canvas export using loaded Google Font
    try {
      await document.fonts.ready;
    } catch {
      // Ignore if fonts API unavailable
    }
    const scale = 2;
    const w = 960;
    const h = 320;
    const off = document.createElement('canvas');
    off.width = w * scale;
    off.height = h * scale;
    const ctx = off.getContext('2d');
    if (!ctx) return;
    ctx.scale(scale, scale);

    if (addBg === 'white') {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, w, h);
    } else if (addBg === 'dark') {
      ctx.fillStyle = '#100D1C';
      ctx.fillRect(0, 0, w, h);
    }

    const effSize = Math.round(fontSize * activeFont.scale * 1.12);
    const totalSlantRad = ((activeFont.slant + slant) * Math.PI) / 180;
    ctx.save();
    ctx.translate(w / 2, h / 2 - (addUnderline ? 10 : 0));
    ctx.transform(1, 0, Math.tan(totalSlantRad), 1, 0, 0);
    ctx.fillStyle = inkColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `${activeFont.weight} ${effSize}px ${activeFont.family}`;
    ctx.fillText((name.trim() || 'Signature').slice(0, 64), 0, 0);
    ctx.restore();

    if (addUnderline) {
      const metrics = ctx.measureText((name.trim() || 'Signature').slice(0, 64));
      const span = Math.min(Math.max(metrics.width * 0.85, 180), w - 160);
      ctx.beginPath();
      ctx.strokeStyle = inkColor;
      ctx.globalAlpha = 0.85;
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      ctx.moveTo(w / 2 - span / 2, h / 2 + effSize * 0.42);
      ctx.quadraticCurveTo(w / 2, h / 2 + effSize * 0.25, w / 2 + span / 2, h / 2 + effSize * 0.36);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    off.toBlob((blob) => {
      if (blob) triggerDownload(blob, `${slug}-signature.png`);
    }, 'image/png');
  };

  const handleDownloadSvg = () => {
    const slug = (name.trim() || 'signature').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const svg = mode === 'draw' ? buildDrawSvg() : buildTypeSvg();
    triggerDownload(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), `${slug}-signature.svg`);
  };

  const handleCopySvg = () => {
    const svg = mode === 'draw' ? buildDrawSvg() : buildTypeSvg();
    navigator.clipboard
      .writeText(svg)
      .then(() => {
        setCopiedSvg(true);
        setTimeout(() => setCopiedSvg(false), 1600);
      })
      .catch(() => {});
  };

  const previewBgClass =
    addBg === 'white'
      ? 'bg-white border-[var(--aa-border)]'
      : addBg === 'dark'
        ? 'bg-[#100D1C] border-[#7654F6]/30'
        : 'bg-[length:16px_16px] bg-[image:linear-gradient(45deg,rgba(120,120,140,0.08)_25%,transparent_25%),linear-gradient(-45deg,rgba(120,120,140,0.08)_25%,transparent_25%),linear-gradient(45deg,transparent_75%,rgba(120,120,140,0.08)_75%),linear-gradient(-45deg,transparent_75%,rgba(120,120,140,0.08)_75%)] bg-[position:0_0,0_8px,8px_-8px,-8px_0] border-[var(--aa-border)]';

  const hasDrawContent = strokes.length > 0;
  const effectiveInkOnLightCheck = addBg === 'dark' && inkColor === '#0F0D1A';

  return (
    <div className="space-y-6">
      {/* Mode Switch + Primary Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className={wbSegmentedCls}>
          <button
            type="button"
            onClick={() => setMode('type')}
            className={`${wbSegBtnCls(mode === 'type')} inline-flex items-center gap-1.5`}
          >
            <Type className="w-3.5 h-3.5" /> Type Signature
          </button>
          <button
            type="button"
            onClick={() => setMode('draw')}
            className={`${wbSegBtnCls(mode === 'draw')} inline-flex items-center gap-1.5`}
          >
            <PenTool className="w-3.5 h-3.5" /> Draw Signature
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={handleCopySvg} disabled={mode === 'draw' && !hasDrawContent} className={wbBtnSecondaryCls}>
            {copiedSvg ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedSvg ? 'SVG Copied' : 'Copy SVG'}
          </button>
          <button type="button" onClick={handleDownloadSvg} disabled={mode === 'draw' && !hasDrawContent} className={wbBtnSecondaryCls}>
            <Download className="w-3.5 h-3.5" /> SVG
          </button>
          <button type="button" onClick={handleDownloadPng} disabled={mode === 'draw' && !hasDrawContent} className={wbBtnPrimaryCls}>
            <Download className="w-3.5 h-3.5" /> Download PNG
          </button>
        </div>
      </div>

      {/* Main Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Live Preview / Draw Stage */}
        <div className="lg:col-span-8 space-y-4">
          <div className={`relative rounded-2xl border overflow-hidden transition-colors ${previewBgClass}`}>
            {mode === 'type' ? (
              <div className="min-h-[260px] sm:min-h-[300px] flex flex-col items-center justify-center px-6 py-10 select-none overflow-hidden">
                <div
                  className="text-center leading-tight whitespace-nowrap max-w-full overflow-hidden text-ellipsis transition-all duration-150"
                  style={{
                    fontFamily: activeFont.family,
                    fontWeight: activeFont.weight,
                    fontSize: `clamp(36px, 8vw, ${Math.round(fontSize * activeFont.scale)}px)`,
                    color: inkColor,
                    transform: `skewX(${activeFont.slant + slant}deg)`,
                  }}
                >
                  {name.trim() || 'Your Name'}
                </div>
                {addUnderline && (
                  <svg className="w-64 sm:w-80 h-6 -mt-1 opacity-85" viewBox="0 0 320 24" fill="none" aria-hidden="true">
                    <path
                      d="M12 16 Q160 2 308 13"
                      stroke={inkColor}
                      strokeWidth="2.4"
                      strokeLinecap="round"
                    />
                  </svg>
                )}
              </div>
            ) : (
              <div className="relative">
                <canvas
                  ref={canvasRef}
                  width={960}
                  height={340}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                  className="w-full h-[260px] sm:h-[310px] touch-none cursor-crosshair block"
                />
                {!hasDrawContent && !activeStroke && (
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-xs text-[var(--aa-muted)] gap-1.5">
                    <PenTool className="w-5 h-5 opacity-50" />
                    <span>Sign smoothly here with mouse, touch, or stylus</span>
                  </div>
                )}
                <div className="pointer-events-none absolute inset-x-10 bottom-12 border-b border-dashed border-[var(--aa-border-strong)] opacity-60" />
                <div className="absolute top-3 right-3 flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={strokes.length === 0}
                    onClick={() => setStrokes((s) => s.slice(0, -1))}
                    className="h-8 px-2.5 rounded-lg bg-[var(--aa-surface)]/90 border border-[var(--aa-border)] text-xs text-[var(--aa-text)] inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 backdrop-blur-sm"
                  >
                    <Undo2 className="w-3.5 h-3.5" /> Undo
                  </button>
                  <button
                    type="button"
                    disabled={strokes.length === 0}
                    onClick={() => {
                      setStrokes([]);
                      setActiveStroke(null);
                    }}
                    className="h-8 px-2.5 rounded-lg bg-[var(--aa-surface)]/90 border border-[var(--aa-border)] text-xs text-rose-500 inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 backdrop-blur-sm"
                  >
                    <Eraser className="w-3.5 h-3.5" /> Clear
                  </button>
                </div>
              </div>
            )}
          </div>

          {effectiveInkOnLightCheck && (
            <p className="text-xs text-amber-500">Tip: Switch ink to Pure White when exporting on a dark backdrop.</p>
          )}

          {/* Style Gallery (Type mode) */}
          {mode === 'type' && (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-xs font-medium text-[var(--aa-muted)]">
                <Sparkles className="w-3.5 h-3.5 text-[var(--aa-primary)]" />
                Choose from 10 handwritten signature styles
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {SIGNATURE_FONTS.map((f) => {
                  const selected = f.id === selectedFontId;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setSelectedFontId(f.id)}
                      className={`group rounded-xl border px-4 py-3 text-left transition-all cursor-pointer flex items-center justify-between gap-3 ${
                        selected
                          ? 'border-[var(--aa-primary)] bg-[var(--aa-primary)]/8'
                          : 'border-[var(--aa-border)] bg-[var(--aa-surface)] hover:border-[var(--aa-border-strong)]'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div
                          className="text-2xl sm:text-[28px] leading-snug truncate text-[var(--aa-text)]"
                          style={{ fontFamily: f.family, fontWeight: f.weight }}
                        >
                          {name.trim() || 'Ahsan Ali'}
                        </div>
                        <div className="text-[11px] text-[var(--aa-muted)] mt-0.5">{f.label}</div>
                      </div>
                      {selected && (
                        <span className="w-5 h-5 rounded-full bg-[var(--aa-primary)] text-white flex items-center justify-center shrink-0">
                          <Check className="w-3 h-3" />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Controls Sidebar */}
        <div className="lg:col-span-4 rounded-2xl border border-[var(--aa-border)] bg-[var(--aa-surface)] p-5 space-y-5">
          {mode === 'type' ? (
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[var(--aa-text)]">Full Name or Initials</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Type your name..."
                maxLength={64}
                className={`${wbInputCls} w-full`}
              />
            </div>
          ) : (
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[var(--aa-text)]">File Label</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Used for filename"
                maxLength={64}
                className={`${wbInputCls} w-full`}
              />
            </div>
          )}

          {/* Ink Color */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[var(--aa-text)]">Ink Color</span>
              <span className="font-mono text-[11px] text-[var(--aa-muted)] uppercase">{inkColor}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {INK_COLORS.map((c) => (
                <button
                  key={c.value}
                  type="button"
                  title={c.label}
                  onClick={() => {
                    setInkColor(c.value);
                    if (c.value === '#FFFFFF' && addBg === 'white') setAddBg('dark');
                  }}
                  className={`w-7 h-7 rounded-full border-2 cursor-pointer transition-transform ${
                    inkColor === c.value ? 'border-[var(--aa-primary)] scale-110' : 'border-[var(--aa-border-strong)]'
                  }`}
                  style={{ backgroundColor: c.value }}
                />
              ))}
              <label
                title="Custom ink color"
                className="w-7 h-7 rounded-full border border-dashed border-[var(--aa-border-strong)] flex items-center justify-center text-[11px] text-[var(--aa-muted)] cursor-pointer overflow-hidden"
              >
                +
                <input
                  type="color"
                  value={inkColor}
                  onChange={(e) => setInkColor(e.target.value)}
                  className="sr-only"
                />
              </label>
            </div>
          </div>

          {/* Sliders */}
          {mode === 'type' ? (
            <>
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="font-medium text-[var(--aa-text)]">Size</span>
                  <span className="font-mono text-[var(--aa-muted)]">{fontSize}px</span>
                </div>
                <input
                  type="range"
                  min={42}
                  max={120}
                  value={fontSize}
                  onChange={(e) => setFontSize(Number(e.target.value))}
                  className="w-full accent-[#7654F6]"
                />
              </div>
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="font-medium text-[var(--aa-text)]">Slant Angle</span>
                  <span className="font-mono text-[var(--aa-muted)]">{slant}°</span>
                </div>
                <input
                  type="range"
                  min={-15}
                  max={15}
                  value={slant}
                  onChange={(e) => setSlant(Number(e.target.value))}
                  className="w-full accent-[#7654F6]"
                />
              </div>
              <label className="flex items-center justify-between text-xs text-[var(--aa-text)] cursor-pointer pt-1">
                <span>Calligraphy underline flourish</span>
                <input
                  type="checkbox"
                  checked={addUnderline}
                  onChange={(e) => setAddUnderline(e.target.checked)}
                  className="w-4 h-4 accent-[#7654F6] rounded"
                />
              </label>
            </>
          ) : (
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="font-medium text-[var(--aa-text)]">Pen Thickness</span>
                <span className="font-mono text-[var(--aa-muted)]">{penWidth.toFixed(1)}px</span>
              </div>
              <input
                type="range"
                min={1.4}
                max={9}
                step={0.2}
                value={penWidth}
                onChange={(e) => setPenWidth(Number(e.target.value))}
                className="w-full accent-[#7654F6]"
              />
            </div>
          )}

          {/* Export Backdrop */}
          <div className="space-y-2 pt-2 border-t border-[var(--aa-border)]">
            <span className="block text-xs font-medium text-[var(--aa-text)]">Export Background</span>
            <div className="grid grid-cols-3 gap-1.5 text-xs">
              {(['transparent', 'white', 'dark'] as const).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setAddBg(opt)}
                  className={`py-1.5 rounded-lg border capitalize cursor-pointer transition-colors ${
                    addBg === opt
                      ? 'border-[var(--aa-primary)] bg-[var(--aa-primary)]/10 text-[var(--aa-primary)] font-medium'
                      : 'border-[var(--aa-border)] text-[var(--aa-muted)] hover:text-[var(--aa-text)]'
                  }`}
                >
                  {opt}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setInkColor('#0F0D1A');
              setFontSize(86);
              setSlant(0);
              setAddUnderline(true);
              setAddBg('transparent');
              setPenWidth(3.2);
            }}
            className={`${wbBtnSecondaryCls} w-full`}
          >
            <RotateCcw className="w-3.5 h-3.5" /> Reset Controls
          </button>
        </div>
      </div>
    </div>
  );
}
