import { useRef, useState } from 'react';
import { Trash2, Upload, X } from 'lucide-react';
import { useStudioStore } from '../../lib/studioStore';

interface SignatureModalProps {
  onClose: () => void;
  onSelect: (dataUrl: string) => void;
}

export function SignatureModal({ onClose, onSelect }: SignatureModalProps) {
  const [tab, setTab] = useState<'draw' | 'type' | 'upload' | 'saved'>('draw');
  const [typedName, setTypedName] = useState('');
  const [inkColor, setInkColor] = useState('#0F172A');
  const [label, setLabel] = useState('My Signature');
  const [isDrawing, setIsDrawing] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const { savedSignatures, saveSignature, deleteSignature } = useStudioStore();

  const startDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    const rect = canvas.getBoundingClientRect();
    const ctx = canvas.getContext('2d')!;
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(((e.clientX - rect.left) / rect.width) * canvas.width, ((e.clientY - rect.top) / rect.height) * canvas.height);
    setIsDrawing(true);
  };

  const moveDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const ctx = canvas.getContext('2d')!;
    ctx.lineTo(((e.clientX - rect.left) / rect.width) * canvas.width, ((e.clientY - rect.top) / rect.height) * canvas.height);
    ctx.stroke();
  };

  const endDraw = (e?: React.PointerEvent<HTMLCanvasElement>) => {
    if (e && canvasRef.current?.hasPointerCapture?.(e.pointerId)) {
      canvasRef.current.releasePointerCapture(e.pointerId);
    }
    setIsDrawing(false);
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.getContext('2d')!.clearRect(0, 0, canvas.width, canvas.height);
  };

  const buildTypedDataUrl = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 480;
    canvas.height = 140;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = inkColor;
    ctx.font = '600 58px "Caveat", cursive, Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(typedName.trim() || 'Signature', 240, 74);
    return canvas.toDataURL('image/png');
  };

  const useCurrent = async (shouldSave: boolean) => {
    let dataUrl = '';
    if (tab === 'draw' && canvasRef.current) {
      dataUrl = canvasRef.current.toDataURL('image/png');
    } else if (tab === 'type') {
      if (!typedName.trim()) return;
      dataUrl = buildTypedDataUrl();
    }
    if (!dataUrl) return;
    if (shouldSave) await saveSignature(label.trim() || typedName.trim() || 'Signature', dataUrl);
    onSelect(dataUrl);
    onClose();
  };

  const handleUpload = (f: File | undefined) => {
    if (!f) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result);
      await saveSignature(f.name.replace(/\.[^.]+$/, ''), dataUrl);
      onSelect(dataUrl);
      onClose();
    };
    reader.readAsDataURL(f);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg aa-card aa-card-rim rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between">
          <div>
            <h2 className="font-display font-bold text-base text-white">Place Signature</h2>
            <p className="text-xs text-slate-400 mt-0.5">Visual image signature saved locally — not a PKI-certified certificate.</p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.08] cursor-pointer"><X className="w-4 h-4" /></button>
        </div>

        <div className="px-5 pt-4 flex gap-1.5 border-b border-white/[0.08] pb-3">
          {(['draw', 'type', 'upload', 'saved'] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize cursor-pointer transition-colors ${
                tab === t ? 'bg-[#7654F6] text-white' : 'text-slate-400 hover:text-white hover:bg-white/[0.06]'
              }`}
            >
              {t === 'saved' ? `Saved (${savedSignatures.length})` : t}
            </button>
          ))}
        </div>

        <div className="p-5 space-y-4">
          {(tab === 'draw' || tab === 'type') && (
            <div className="flex items-center justify-between gap-3 text-xs">
              <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Signature label" className="aa-input flex-1 h-9 px-3 rounded-lg" />
              <div className="flex items-center gap-1.5">
                {['#0F172A', '#1E3A8A', '#7654F6'].map((c) => (
                  <button
                    key={c}
                    onClick={() => setInkColor(c)}
                    className={`w-6 h-6 rounded-full border-2 cursor-pointer ${inkColor === c ? 'border-[#38BDF8]' : 'border-white/20'}`}
                    style={{ backgroundColor: c }}
                    aria-label={`Ink color ${c}`}
                  />
                ))}
              </div>
            </div>
          )}

          {tab === 'draw' && (
            <div className="space-y-2.5">
              <canvas
                ref={canvasRef}
                width={480}
                height={170}
                onPointerDown={startDraw}
                onPointerMove={moveDraw}
                onPointerUp={endDraw}
                onPointerCancel={endDraw}
                className="w-full h-40 rounded-xl border border-slate-700 bg-white touch-none cursor-crosshair"
              />
              <div className="flex justify-between items-center">
                <button onClick={clearCanvas} className="text-xs text-slate-400 hover:text-white cursor-pointer">Clear canvas</button>
                <div className="flex gap-2">
                  <button onClick={() => useCurrent(false)} className="px-3 py-1.5 rounded-lg border border-white/[0.12] text-slate-200 hover:bg-white/[0.06] text-xs font-medium cursor-pointer">Use Once</button>
                  <button onClick={() => useCurrent(true)} className="px-4 py-1.5 rounded-lg bg-[#7654F6] hover:bg-[#6442e8] text-white text-xs font-semibold cursor-pointer">Save &amp; Place</button>
                </div>
              </div>
            </div>
          )}

          {tab === 'type' && (
            <div className="space-y-3">
              <input value={typedName} onChange={(e) => setTypedName(e.target.value)} className="aa-input w-full h-10 px-3 rounded-lg text-sm" placeholder="Type your full name" />
              <div className="h-28 rounded-xl border border-slate-700 bg-white flex items-center justify-center">
                <span className="font-signature text-5xl" style={{ color: inkColor }}>{typedName.trim() || 'Your Signature'}</span>
              </div>
              <div className="flex justify-end gap-2">
                <button disabled={!typedName.trim()} onClick={() => useCurrent(false)} className="px-3 py-1.5 rounded-lg border border-white/[0.12] text-slate-200 hover:bg-white/[0.06] disabled:opacity-40 text-xs font-medium cursor-pointer">Use Once</button>
                <button disabled={!typedName.trim()} onClick={() => useCurrent(true)} className="px-4 py-1.5 rounded-lg bg-[#7654F6] hover:bg-[#6442e8] disabled:opacity-40 text-white text-xs font-semibold cursor-pointer">Save &amp; Place</button>
              </div>
            </div>
          )}

          {tab === 'upload' && (
            <label className="flex flex-col items-center p-8 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 cursor-pointer">
              <Upload className="w-6 h-6 text-[#7654F6] mb-2" />
              <span className="text-sm font-medium">Upload transparent PNG or JPG signature</span>
              <input type="file" accept="image/png,image/jpeg" onChange={(e) => handleUpload(e.target.files?.[0])} className="hidden" />
            </label>
          )}

          {tab === 'saved' && (
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {savedSignatures.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">No saved signatures yet.</div>
              ) : (
                savedSignatures.map((sig) => (
                  <div key={sig.id} className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-3 bg-white dark:bg-[#0B0E18]">
                    <button
                      onClick={() => { onSelect(sig.dataUrl); onClose(); }}
                      className="flex items-center gap-3 flex-1 text-left cursor-pointer"
                    >
                      <img src={sig.dataUrl} alt={sig.label} className="h-10 w-24 object-contain bg-white rounded border border-slate-200" />
                      <span className="text-xs font-medium">{sig.label}</span>
                    </button>
                    <button onClick={() => deleteSignature(sig.id)} className="p-1.5 text-red-500 hover:bg-red-500/10 rounded cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
