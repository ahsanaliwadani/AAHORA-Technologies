import { useEffect, useRef, useState } from 'react';
import { Camera, Download, Film, Grid, Upload } from 'lucide-react';
import { wbBtnPrimaryCls, wbBtnSecondaryCls, wbInputCls, wbSegBtnCls, wbSegmentedCls } from './WorkbenchPrimitives';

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

/* =====================================================================
 * MEME & QUOTE POSTER MAKER
 * ===================================================================== */

const POSTER_BACKDROPS = [
  { label: 'Obsidian', css: '#090811' },
  { label: 'Violet Glow', css: 'linear-gradient(135deg, #090811 0%, #31206B 55%, #7654F6 100%)' },
  { label: 'Sunset', css: 'linear-gradient(135deg, #1E132F 0%, #7654F6 52%, #F09BCB 100%)' },
  { label: 'Pure Light', css: '#F8F7FF' },
];

export function MemePosterStudio() {
  const [mode, setMode] = useState<'meme' | 'quote'>('meme');
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [backdropIdx, setBackdropIdx] = useState(1);
  const [topText, setTopText] = useState('WHEN YOUR CODE COMPILES');
  const [bottomText, setBottomText] = useState('ON THE VERY FIRST TRY');
  const [quoteText, setQuoteText] = useState('Simplicity is about subtracting the obvious and adding the meaningful.');
  const [quoteAuthor, setQuoteAuthor] = useState('— John Maeda');
  const [fontSize, setFontSize] = useState(46);
  const [textColor, setTextColor] = useState('#FFFFFF');
  const [strokeOn, setStrokeOn] = useState(true);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const handleUpload = (file: File | undefined) => {
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      const im = new Image();
      im.onload = () => setImg(im);
      im.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  };

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const W = img ? Math.min(1200, Math.max(720, img.naturalWidth)) : 1080;
    const H = img ? Math.round((W / img.naturalWidth) * img.naturalHeight) : mode === 'quote' ? 1080 : 810;
    c.width = W;
    c.height = H;
    const ctx = c.getContext('2d')!;

    if (img) {
      ctx.drawImage(img, 0, 0, W, H);
      if (mode === 'quote') {
        ctx.fillStyle = 'rgba(9, 8, 17, 0.56)';
        ctx.fillRect(0, 0, W, H);
      }
    } else {
      const bd = POSTER_BACKDROPS[backdropIdx];
      if (bd.css.startsWith('linear-gradient')) {
        const g = ctx.createLinearGradient(0, 0, W, H);
        if (backdropIdx === 1) {
          g.addColorStop(0, '#090811');
          g.addColorStop(0.55, '#31206B');
          g.addColorStop(1, '#7654F6');
        } else {
          g.addColorStop(0, '#1E132F');
          g.addColorStop(0.52, '#7654F6');
          g.addColorStop(1, '#F09BCB');
        }
        ctx.fillStyle = g;
      } else {
        ctx.fillStyle = bd.css;
      }
      ctx.fillRect(0, 0, W, H);
    }

    const wrap = (text: string, maxW: number): string[] => {
      const words = text.split(/\s+/).filter(Boolean);
      const lines: string[] = [];
      let cur = '';
      for (const w of words) {
        const test = cur ? `${cur} ${w}` : w;
        if (ctx.measureText(test).width <= maxW) cur = test;
        else {
          if (cur) lines.push(cur);
          cur = w;
        }
      }
      if (cur) lines.push(cur);
      return lines;
    };

    const scale = W / 900;
    const px = Math.round(fontSize * scale);
    ctx.textAlign = 'center';

    if (mode === 'meme') {
      ctx.font = `900 ${px}px Impact, "Arial Black", sans-serif`;
      ctx.fillStyle = textColor;
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = Math.max(4, px * 0.14);
      ctx.lineJoin = 'round';
      const drawMemeBlock = (raw: string, fromTop: boolean) => {
        const lines = wrap(raw.toUpperCase(), W - 80);
        lines.forEach((line, i) => {
          const y = fromTop ? 44 + (i + 1) * px * 1.08 : H - 40 - (lines.length - 1 - i) * px * 1.08;
          if (strokeOn) ctx.strokeText(line, W / 2, y);
          ctx.fillText(line, W / 2, y);
        });
      };
      if (topText.trim()) drawMemeBlock(topText, true);
      if (bottomText.trim()) drawMemeBlock(bottomText, false);
    } else {
      ctx.font = `700 ${Math.round(px * 0.96)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillStyle = textColor;
      const lines = wrap(quoteText.trim(), W - 160);
      const lh = Math.round(px * 1.32);
      const startY = H / 2 - ((lines.length - 1) * lh) / 2;
      lines.forEach((l, i) => ctx.fillText(l, W / 2, startY + i * lh));
      if (quoteAuthor.trim()) {
        ctx.font = `500 ${Math.round(px * 0.48)}px "DM Sans", sans-serif`;
        ctx.globalAlpha = 0.8;
        ctx.fillText(quoteAuthor.trim(), W / 2, startY + lines.length * lh + 26);
        ctx.globalAlpha = 1;
      }
    }
  }, [mode, img, backdropIdx, topText, bottomText, quoteText, quoteAuthor, fontSize, textColor, strokeOn]);

  const handleExport = () => {
    canvasRef.current?.toBlob((b) => b && triggerDownload(b, `aahora-${mode}-${Date.now()}.png`), 'image/png');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className={wbSegmentedCls}>
          <button type="button" onClick={() => setMode('meme')} className={wbSegBtnCls(mode === 'meme')}>
            Classic Meme
          </button>
          <button type="button" onClick={() => setMode('quote')} className={wbSegBtnCls(mode === 'quote')}>
            Quote Poster
          </button>
        </div>

        <div className="flex items-center gap-2">
          <label className={`${wbBtnSecondaryCls} cursor-pointer`}>
            <Upload className="w-3.5 h-3.5" /> {img ? 'Change Photo' : 'Upload Photo'}
            <input type="file" accept="image/*" className="sr-only" onChange={(e) => handleUpload(e.target.files?.[0])} />
          </label>
          <button type="button" onClick={handleExport} className={wbBtnPrimaryCls}>
            <Download className="w-4 h-4" /> Export PNG
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 rounded-2xl border border-[var(--aa-border)] bg-[var(--aa-bg-secondary)] p-4 flex items-center justify-center">
          <canvas ref={canvasRef} className="max-w-full max-h-[500px] w-auto h-auto rounded-xl shadow-xl" />
        </div>

        <div className="lg:col-span-5 rounded-2xl border border-[var(--aa-border)] bg-[var(--aa-surface)] p-5 space-y-4 text-xs">
          {mode === 'meme' ? (
            <>
              <div className="space-y-1.5">
                <label className="font-medium text-[var(--aa-text)]">Top Caption</label>
                <input className={`${wbInputCls} w-full`} value={topText} onChange={(e) => setTopText(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <label className="font-medium text-[var(--aa-text)]">Bottom Caption</label>
                <input className={`${wbInputCls} w-full`} value={bottomText} onChange={(e) => setBottomText(e.target.value)} />
              </div>
              <label className="flex items-center justify-between text-[var(--aa-text)] cursor-pointer">
                <span>Bold black text outline</span>
                <input type="checkbox" checked={strokeOn} onChange={(e) => setStrokeOn(e.target.checked)} className="w-4 h-4 accent-[#7654F6]" />
              </label>
            </>
          ) : (
            <>
              <div className="space-y-1.5">
                <label className="font-medium text-[var(--aa-text)]">Quote Text</label>
                <textarea className="aa-field w-full p-3 rounded-lg text-sm h-28 resize-y" value={quoteText} onChange={(e) => setQuoteText(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <label className="font-medium text-[var(--aa-text)]">Attribution</label>
                <input className={`${wbInputCls} w-full`} value={quoteAuthor} onChange={(e) => setQuoteAuthor(e.target.value)} />
              </div>
            </>
          )}

          {!img && (
            <div className="space-y-1.5 pt-2 border-t border-[var(--aa-border)]">
              <span className="font-medium text-[var(--aa-text)] block">Studio Backdrop</span>
              <div className="grid grid-cols-2 gap-1.5">
                {POSTER_BACKDROPS.map((b, i) => (
                  <button
                    key={b.label}
                    type="button"
                    onClick={() => {
                      setBackdropIdx(i);
                      if (i === 3 && textColor === '#FFFFFF') setTextColor('#0F0D1A');
                      else if (i !== 3 && textColor === '#0F0D1A') setTextColor('#FFFFFF');
                    }}
                    className={`px-3 py-1.5 rounded-lg border text-[11px] flex items-center gap-2 cursor-pointer ${
                      backdropIdx === i ? 'border-[var(--aa-primary)] bg-[var(--aa-primary)]/10 text-[var(--aa-text)] font-medium' : 'border-[var(--aa-border)] text-[var(--aa-muted)]'
                    }`}
                  >
                    <span className="w-3.5 h-3.5 rounded-full border border-white/20 shrink-0" style={{ background: b.css }} />
                    {b.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-1.5 pt-2 border-t border-[var(--aa-border)]">
            <div className="flex justify-between">
              <span className="text-[var(--aa-text)]">Font Size</span>
              <span className="font-mono text-[var(--aa-muted)]">{fontSize}px</span>
            </div>
            <input type="range" min={24} max={84} value={fontSize} onChange={(e) => setFontSize(Number(e.target.value))} className="w-full accent-[#7654F6]" />
          </div>

          <div className="flex items-center justify-between">
            <span className="text-[var(--aa-text)]">Text Color</span>
            <input type="color" value={textColor} onChange={(e) => setTextColor(e.target.value)} className="w-9 h-8 rounded bg-transparent cursor-pointer" />
          </div>

          {img && (
            <button type="button" onClick={() => setImg(null)} className={`${wbBtnSecondaryCls} w-full`}>
              Use Gradient Backdrop Instead
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/* =====================================================================
 * VIDEO FRAME & STORYBOARD EXTRACTOR
 * ===================================================================== */

export function VideoFrameExtractorStudio() {
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [stripCount, setStripCount] = useState(6);
  const [snapshotUrl, setSnapshotUrl] = useState<string | null>(null);
  const [stripUrl, setStripUrl] = useState<string | null>(null);
  const [buildingStrip, setBuildingStrip] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    return () => {
      if (videoUrl) URL.revokeObjectURL(videoUrl);
      if (snapshotUrl) URL.revokeObjectURL(snapshotUrl);
      if (stripUrl) URL.revokeObjectURL(stripUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleFile = (file: File | undefined) => {
    if (!file || !file.type.startsWith('video/')) return;
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    setVideoUrl(URL.createObjectURL(file));
    setSnapshotUrl(null);
    setStripUrl(null);
  };

  const captureCurrentFrame = () => {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return;
    const c = document.createElement('canvas');
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    c.getContext('2d')!.drawImage(v, 0, 0);
    c.toBlob((b) => {
      if (!b) return;
      if (snapshotUrl) URL.revokeObjectURL(snapshotUrl);
      setSnapshotUrl(URL.createObjectURL(b));
    }, 'image/png');
  };

  const generateStoryboardStrip = async () => {
    const v = videoRef.current;
    if (!v || !duration || !v.videoWidth) return;
    setBuildingStrip(true);
    try {
      const cols = Math.min(3, stripCount);
      const rows = Math.ceil(stripCount / cols);
      const tileW = 480;
      const tileH = Math.round((tileW / v.videoWidth) * v.videoHeight);
      const pad = 12;
      const canvas = document.createElement('canvas');
      canvas.width = cols * tileW + (cols + 1) * pad;
      canvas.height = rows * tileH + (rows + 1) * pad;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#090811';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      const originalTime = v.currentTime;
      for (let i = 0; i < stripCount; i += 1) {
        const t = ((i + 0.5) / stripCount) * duration;
        await new Promise<void>((res) => {
          const onSeek = () => {
            v.removeEventListener('seeked', onSeek);
            res();
          };
          v.addEventListener('seeked', onSeek);
          v.currentTime = t;
        });
        const col = i % cols;
        const row = Math.floor(i / cols);
        const x = pad + col * (tileW + pad);
        const y = pad + row * (tileH + pad);
        ctx.drawImage(v, x, y, tileW, tileH);
        ctx.fillStyle = 'rgba(0,0,0,0.68)';
        ctx.fillRect(x + 8, y + tileH - 28, 66, 20);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '600 12px monospace';
        ctx.fillText(`${t.toFixed(1)}s`, x + 15, y + tileH - 14);
      }
      v.currentTime = originalTime;
      canvas.toBlob((b) => {
        if (!b) return;
        if (stripUrl) URL.revokeObjectURL(stripUrl);
        setStripUrl(URL.createObjectURL(b));
      }, 'image/png');
    } finally {
      setBuildingStrip(false);
    }
  };

  return (
    <div className="space-y-6">
      {!videoUrl ? (
        <label className="flex flex-col items-center justify-center min-h-[300px] rounded-2xl border-2 border-dashed border-[var(--aa-border-strong)] bg-[var(--aa-bg-secondary)]/50 hover:border-[var(--aa-primary)] transition-colors cursor-pointer p-8 text-center gap-3">
          <div className="w-12 h-12 rounded-xl bg-[var(--aa-primary)]/12 text-[var(--aa-primary)] flex items-center justify-center">
            <Film className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <div className="text-sm font-semibold text-[var(--aa-text)]">Upload a local video file (MP4, WebM, MOV)</div>
            <div className="text-xs text-[var(--aa-muted)] max-w-md">
              Scrub precisely to grab crisp HD PNG snapshots or export a multi-frame storyboard sheet. Nothing leaves your device.
            </div>
          </div>
          <input type="file" accept="video/*" className="sr-only" onChange={(e) => handleFile(e.target.files?.[0])} />
        </label>
      ) : (
        <div className="space-y-5">
          <div className="rounded-2xl border border-[var(--aa-border)] bg-[#090811] p-4 space-y-4">
            <video
              ref={videoRef}
              src={videoUrl}
              controls
              onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
              onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime || 0)}
              className="w-full max-h-[420px] rounded-xl bg-black"
            />
            <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-300">
              <span className="font-mono">
                {currentTime.toFixed(2)}s / {duration.toFixed(2)}s
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={captureCurrentFrame} className={wbBtnPrimaryCls}>
                  <Camera className="w-4 h-4" /> Capture Frame PNG
                </button>
                <select
                  value={stripCount}
                  onChange={(e) => setStripCount(Number(e.target.value))}
                  className="h-9 px-2.5 rounded-lg bg-[#151222] border border-white/15 text-xs text-white"
                >
                  <option value={4}>4 Frames</option>
                  <option value={6}>6 Frames</option>
                  <option value={9}>9 Frames</option>
                </select>
                <button type="button" disabled={buildingStrip} onClick={generateStoryboardStrip} className={wbBtnSecondaryCls}>
                  <Grid className="w-3.5 h-3.5" /> {buildingStrip ? 'Generating...' : 'Build Storyboard'}
                </button>
                <label className={`${wbBtnSecondaryCls} cursor-pointer`}>
                  <Upload className="w-3.5 h-3.5" /> New Video
                  <input type="file" accept="video/*" className="sr-only" onChange={(e) => handleFile(e.target.files?.[0])} />
                </label>
              </div>
            </div>
          </div>

          {snapshotUrl && (
            <div className="rounded-2xl border border-[var(--aa-border)] bg-[var(--aa-surface)] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-[var(--aa-text)]">Captured HD Frame</h3>
                <a href={snapshotUrl} download={`frame-${currentTime.toFixed(1)}s.png`} className={wbBtnPrimaryCls}>
                  <Download className="w-3.5 h-3.5" /> Download PNG
                </a>
              </div>
              <img src={snapshotUrl} alt="Video frame snapshot" className="max-h-72 rounded-xl border border-[var(--aa-border)]" />
            </div>
          )}

          {stripUrl && (
            <div className="rounded-2xl border border-[var(--aa-border)] bg-[var(--aa-surface)] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-[var(--aa-text)]">Storyboard Contact Sheet</h3>
                <a href={stripUrl} download={`storyboard-${stripCount}frames.png`} className={wbBtnPrimaryCls}>
                  <Download className="w-3.5 h-3.5" /> Download Sheet PNG
                </a>
              </div>
              <img src={stripUrl} alt="Video storyboard strip" className="w-full rounded-xl border border-[var(--aa-border)]" />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
