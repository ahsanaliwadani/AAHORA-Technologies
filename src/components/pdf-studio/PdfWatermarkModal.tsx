import { useEffect, useState } from 'react';
import { Image as ImageIcon, Stamp, Trash2, Type, Upload, X } from 'lucide-react';
import type { StudioDocument } from '../../types/toolnova';

const TEXT_PRESETS = ['CONFIDENTIAL', 'DRAFT', 'SAMPLE', 'PAID', 'DO NOT COPY', 'APPROVED', 'INTERNAL USE'];

const POSITIONS: Array<{ id: NonNullable<StudioDocument['watermark']['position']>; label: string }> = [
  { id: 'center', label: 'Center' },
  { id: 'tiled', label: 'Tiled Grid' },
  { id: 'top-left', label: 'Top Left' },
  { id: 'top-right', label: 'Top Right' },
  { id: 'bottom-left', label: 'Bottom Left' },
  { id: 'bottom-right', label: 'Bottom Right' },
];

interface PdfWatermarkModalProps {
  open: boolean;
  pageCount: number;
  value: StudioDocument['watermark'];
  onChange: (next: StudioDocument['watermark']) => void;
  onClose: () => void;
}

export function PdfWatermarkModal({ open, pageCount, value, onChange, onClose }: PdfWatermarkModalProps) {
  const [draft, setDraft] = useState<StudioDocument['watermark']>(value);

  useEffect(() => {
    if (open) {
      setDraft({
        enabled: true,
        mode: value.mode || 'text',
        text: value.text || 'CONFIDENTIAL',
        opacity: value.opacity ?? 0.25,
        color: value.color || '#7654F6',
        fontSize: value.fontSize || 48,
        fontFamily: value.fontFamily || 'Helvetica',
        angle: value.angle ?? 35,
        position: value.position || 'center',
        imageDataUrl: value.imageDataUrl || null,
        imageScale: value.imageScale ?? 0.35,
        pageScope: value.pageScope || 'all',
        pageRange: value.pageRange || '',
        tileDensity: value.tileDensity ?? 3,
      });
    }
  }, [open, value]);

  if (!open) return null;

  const patch = (p: Partial<StudioDocument['watermark']>) => setDraft((prev) => ({ ...prev, ...p }));

  const handleImagePick = (file: File | undefined) => {
    if (!file || !file.type.startsWith('image/')) return;
    // Normalize non-PNG/JPG (like WebP) to PNG via canvas so pdf-lib always embeds cleanly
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

  const apply = () => {
    onChange({ ...draft, enabled: true });
    onClose();
  };

  const remove = () => {
    onChange({ ...draft, enabled: false });
    onClose();
  };

  const renderPreviewOverlay = () => {
    const pos = draft.position || 'center';
    const rot = -(draft.angle ?? 35); // CSS positive rotates CW, pdf-lib positive rotates CCW
    const op = draft.opacity ?? 0.25;
    const isImg = draft.mode === 'image' && Boolean(draft.imageDataUrl);
    const cols = Math.max(2, Math.min(4, Math.round(draft.tileDensity ?? 3)));
    const rows = Math.min(5, cols + 1);

    const node = isImg ? (
      <img
        src={draft.imageDataUrl!}
        alt="Watermark preview"
        style={{
          width: pos === 'tiled' ? `${Math.min((draft.imageScale ?? 0.35) * 100, 28)}%` : `${(draft.imageScale ?? 0.35) * 100}%`,
          transform: `rotate(${rot}deg)`,
          opacity: op,
        }}
        className="object-contain pointer-events-none select-none max-w-[92%]"
      />
    ) : (
      <span
        style={{
          color: draft.color || '#7654F6',
          opacity: op,
          fontSize: pos === 'tiled' ? `${Math.min(draft.fontSize || 48, 28) * 0.42}px` : `${Math.max(10, (draft.fontSize || 48) * 0.42)}px`,
          fontFamily:
            draft.fontFamily === 'Times' ? 'Georgia, serif' : draft.fontFamily === 'Courier' ? 'monospace' : 'sans-serif',
          transform: `rotate(${rot}deg)`,
        }}
        className="font-bold whitespace-nowrap pointer-events-none select-none"
      >
        {draft.text || 'CONFIDENTIAL'}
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
              {node}
            </div>
          ))}
        </div>
      );
    }

    const alignCls =
      pos === 'top-left'
        ? 'items-start justify-start p-4'
        : pos === 'top-right'
          ? 'items-start justify-end p-4'
          : pos === 'bottom-left'
            ? 'items-end justify-start p-4'
            : pos === 'bottom-right'
              ? 'items-end justify-end p-4'
              : 'items-center justify-center';

    return <div className={`absolute inset-0 flex pointer-events-none overflow-hidden ${alignCls}`}>{node}</div>;
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-2xl border border-white/[0.12] bg-[#0D101B] text-[#F8FAFC] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-white/[0.08] flex items-center justify-between bg-[#080B13]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#7654F6]/20 border border-[#7654F6]/35 flex items-center justify-center text-[#A78BFA]">
              <Stamp className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-display text-sm font-semibold text-white">Document Watermark Studio</h2>
              <p className="text-[11px] text-slate-400">
                Stamp customizable text or logo watermarks across {pageCount} page{pageCount === 1 ? '' : 's'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.07] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto grid grid-cols-1 md:grid-cols-12 gap-5 p-5">
          {/* Controls */}
          <div className="md:col-span-7 space-y-4 text-xs">
            {/* Mode Switch */}
            <div className="inline-flex p-1 rounded-lg bg-[#080B13] border border-white/[0.09]">
              <button
                type="button"
                onClick={() => patch({ mode: 'text' })}
                className={`px-3 py-1.5 rounded-md font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  (draft.mode || 'text') === 'text' ? 'bg-[#7654F6] text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                <Type className="w-3.5 h-3.5" /> Text Watermark
              </button>
              <button
                type="button"
                onClick={() => patch({ mode: 'image' })}
                className={`px-3 py-1.5 rounded-md font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  draft.mode === 'image' ? 'bg-[#7654F6] text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                <ImageIcon className="w-3.5 h-3.5" /> Image / Logo
              </button>
            </div>

            {(draft.mode || 'text') === 'text' ? (
              <div className="space-y-2.5">
                <div>
                  <label className="text-slate-400 block mb-1">Watermark Text</label>
                  <input
                    value={draft.text}
                    onChange={(e) => patch({ text: e.target.value })}
                    placeholder="e.g. CONFIDENTIAL"
                    className="aa-input w-full h-9 px-3 rounded-lg text-sm"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {TEXT_PRESETS.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => patch({ text: p })}
                      className={`px-2 py-1 rounded border text-[10px] font-medium cursor-pointer transition-colors ${
                        draft.text === p
                          ? 'border-[#7654F6] bg-[#7654F6]/20 text-[#C4B5FD]'
                          : 'border-white/[0.1] text-slate-400 hover:text-white'
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className="text-slate-400 block mb-1">Font Style</label>
                    <select
                      value={draft.fontFamily || 'Helvetica'}
                      onChange={(e) => patch({ fontFamily: e.target.value as 'Helvetica' | 'Times' | 'Courier' })}
                      className="aa-input w-full h-9 px-2.5 rounded-lg"
                    >
                      <option value="Helvetica">Helvetica Bold</option>
                      <option value="Times">Times Bold</option>
                      <option value="Courier">Courier Bold</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-slate-400 block mb-1">Ink Color</label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={draft.color || '#7654F6'}
                        onChange={(e) => patch({ color: e.target.value })}
                        className="h-9 w-12 rounded cursor-pointer bg-transparent border border-white/[0.12]"
                      />
                      <span className="font-mono text-[11px] text-slate-300 uppercase">{draft.color}</span>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                <label className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-white/[0.14] hover:border-[#7654F6] bg-[#080B13]/60 p-5 cursor-pointer text-center gap-2 transition-colors">
                  {draft.imageDataUrl ? (
                    <img src={draft.imageDataUrl} alt="Logo" className="max-h-20 object-contain rounded" />
                  ) : (
                    <Upload className="w-5 h-5 text-[#A78BFA]" />
                  )}
                  <span className="text-xs text-slate-200 font-medium">
                    {draft.imageDataUrl ? 'Click to replace watermark image' : 'Upload PNG, JPG, or WebP logo'}
                  </span>
                  <span className="text-[11px] text-slate-500">Transparent PNGs work best for crisp logos</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={(e) => handleImagePick(e.target.files?.[0])}
                  />
                </label>
                {draft.imageDataUrl && (
                  <button
                    type="button"
                    onClick={() => patch({ imageDataUrl: null })}
                    className="text-[11px] text-rose-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" /> Remove uploaded image
                  </button>
                )}
              </div>
            )}

            {/* Placement */}
            <div className="space-y-1.5 pt-2 border-t border-white/[0.08]">
              <label className="text-slate-400 block">Placement</label>
              <div className="grid grid-cols-3 gap-1.5">
                {POSITIONS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => patch({ position: p.id })}
                    className={`py-1.5 rounded-lg border text-[11px] font-medium cursor-pointer transition-colors ${
                      (draft.position || 'center') === p.id
                        ? 'border-[#7654F6] bg-[#7654F6]/20 text-white'
                        : 'border-white/[0.1] text-slate-400 hover:text-white'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Sliders */}
            <div className="grid grid-cols-2 gap-4">
              <div>
                <div className="flex justify-between mb-1">
                  <span className="text-slate-400">{draft.mode === 'image' ? 'Image Scale' : 'Font Size'}</span>
                  <span className="font-mono text-slate-200">
                    {draft.mode === 'image' ? `${Math.round((draft.imageScale ?? 0.35) * 100)}%` : `${draft.fontSize}pt`}
                  </span>
                </div>
                {draft.mode === 'image' ? (
                  <input
                    type="range"
                    min={0.1}
                    max={0.9}
                    step={0.05}
                    value={draft.imageScale ?? 0.35}
                    onChange={(e) => patch({ imageScale: Number(e.target.value) })}
                    className="w-full accent-[#7654F6]"
                  />
                ) : (
                  <input
                    type="range"
                    min={16}
                    max={120}
                    step={2}
                    value={draft.fontSize || 48}
                    onChange={(e) => patch({ fontSize: Number(e.target.value) })}
                    className="w-full accent-[#7654F6]"
                  />
                )}
              </div>

              <div>
                <div className="flex justify-between mb-1">
                  <span className="text-slate-400">Opacity</span>
                  <span className="font-mono text-slate-200">{Math.round((draft.opacity ?? 0.25) * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.05}
                  max={1}
                  step={0.05}
                  value={draft.opacity ?? 0.25}
                  onChange={(e) => patch({ opacity: Number(e.target.value) })}
                  className="w-full accent-[#7654F6]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <div className="flex justify-between mb-1">
                  <span className="text-slate-400">Rotation</span>
                  <span className="font-mono text-slate-200">{draft.angle ?? 35}°</span>
                </div>
                <input
                  type="range"
                  min={-90}
                  max={90}
                  step={5}
                  value={draft.angle ?? 35}
                  onChange={(e) => patch({ angle: Number(e.target.value) })}
                  className="w-full accent-[#7654F6]"
                />
                <div className="flex gap-1.5 mt-1.5">
                  {[-45, 0, 35, 45].map((ang) => (
                    <button
                      key={ang}
                      type="button"
                      onClick={() => patch({ angle: ang })}
                      className="px-2 py-0.5 rounded border border-white/[0.1] text-[10px] text-slate-400 hover:text-white cursor-pointer"
                    >
                      {ang}°
                    </button>
                  ))}
                </div>
              </div>

              {draft.position === 'tiled' && (
                <div>
                  <div className="flex justify-between mb-1">
                    <span className="text-slate-400">Grid Density</span>
                    <span className="font-mono text-slate-200">{draft.tileDensity ?? 3} cols</span>
                  </div>
                  <input
                    type="range"
                    min={2}
                    max={4}
                    step={1}
                    value={draft.tileDensity ?? 3}
                    onChange={(e) => patch({ tileDensity: Number(e.target.value) })}
                    className="w-full accent-[#7654F6]"
                  />
                </div>
              )}
            </div>

            {/* Page Scope */}
            <div className="space-y-2 pt-2 border-t border-white/[0.08]">
              <label className="text-slate-400 block">Apply To Pages</label>
              <div className="flex flex-wrap gap-1.5">
                {([
                  { id: 'all', label: 'All Pages' },
                  { id: 'odd', label: 'Odd' },
                  { id: 'even', label: 'Even' },
                  { id: 'first', label: 'First Page' },
                  { id: 'custom', label: 'Custom Range' },
                ] as const).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => patch({ pageScope: s.id })}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium cursor-pointer transition-colors ${
                      (draft.pageScope || 'all') === s.id
                        ? 'border-[#7654F6] bg-[#7654F6]/20 text-white'
                        : 'border-white/[0.1] text-slate-400 hover:text-white'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
              {draft.pageScope === 'custom' && (
                <input
                  value={draft.pageRange || ''}
                  onChange={(e) => patch({ pageRange: e.target.value })}
                  placeholder={`e.g. 1, 3-${Math.max(3, pageCount)}`}
                  className="aa-input w-full h-9 px-3 rounded-lg font-mono text-xs"
                />
              )}
            </div>
          </div>

          {/* Live Miniature Preview */}
          <div className="md:col-span-5 flex flex-col items-center justify-center rounded-xl border border-white/[0.08] bg-[#080B13] p-5 gap-3">
            <span className="text-[11px] font-medium text-slate-400 uppercase tracking-wider">Live Page Preview</span>
            <div className="relative w-full max-w-[240px] aspect-[210/297] rounded-lg bg-white text-[#111827] shadow-2xl overflow-hidden p-5">
              {/* Mock document lines for realistic watermark contrast preview */}
              <div className="space-y-2.5 opacity-25 pointer-events-none">
                <div className="h-3.5 w-2/3 bg-slate-800 rounded" />
                <div className="h-2 w-1/2 bg-slate-500 rounded" />
                <div className="pt-3 space-y-1.5">
                  <div className="h-1.5 w-full bg-slate-400 rounded" />
                  <div className="h-1.5 w-11/12 bg-slate-400 rounded" />
                  <div className="h-1.5 w-4/5 bg-slate-400 rounded" />
                  <div className="h-1.5 w-full bg-slate-400 rounded" />
                </div>
                <div className="pt-4 space-y-1.5">
                  <div className="h-1.5 w-full bg-slate-400 rounded" />
                  <div className="h-1.5 w-5/6 bg-slate-400 rounded" />
                  <div className="h-1.5 w-2/3 bg-slate-400 rounded" />
                </div>
              </div>
              {renderPreviewOverlay()}
            </div>
            <p className="text-[11px] text-slate-500 text-center">
              Preview updates live on the PDF Studio canvas and bakes into every targeted page on export.
            </p>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-white/[0.08] bg-[#080B13] flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={remove}
            className="px-3 py-1.5 rounded-lg text-xs text-rose-400 hover:bg-rose-500/10 cursor-pointer"
          >
            Remove Watermark
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-lg border border-white/[0.12] text-xs text-slate-300 hover:bg-white/[0.06] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={apply}
              className="px-4 py-1.5 rounded-lg bg-[#7654F6] hover:bg-[#6442e8] text-white text-xs font-semibold cursor-pointer"
            >
              Apply to Document
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
