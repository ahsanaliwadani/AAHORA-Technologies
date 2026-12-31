import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight, Check, PartyPopper, Rocket, Sparkles, X } from 'lucide-react';
import { BrandEmblem } from './BrandLogo';

type ParticleShape = 'rect' | 'ribbon' | 'circle' | 'diamond' | 'star';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  rotation: number;
  vRot: number;
  tilt: number;
  vTilt: number;
  alpha: number;
  decay: number;
  gravity: number;
  drag: number;
  shape: ParticleShape;
  swayAmp: number;
  swayFreq: number;
  age: number;
}

const CELEBRATION_COLORS = [
  '#7654F6', // AAHORA primary violet
  '#A78BFA', // AAHORA soft lavender
  '#F09BCB', // AAHORA signature rose
  '#F8F7FF', // luminous white
  '#38BDF8', // bright sky
  '#FBBF24', // celebration gold
  '#34D399', // fresh emerald
];

const SHAPES: ParticleShape[] = ['rect', 'rect', 'ribbon', 'ribbon', 'circle', 'diamond', 'star'];

function rand(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function drawStar(ctx: CanvasRenderingContext2D, r: number) {
  const spikes = 4;
  const inner = r * 0.42;
  ctx.beginPath();
  for (let i = 0; i < spikes * 2; i += 1) {
    const rad = i % 2 === 0 ? r : inner;
    const angle = (i * Math.PI) / spikes;
    const px = Math.cos(angle) * rad;
    const py = Math.sin(angle) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
}

export interface LaunchCelebrationProps {
  open: boolean;
  previewMode?: boolean;
  onEnter: () => void;
  onExploreTools?: () => void;
  onClose?: () => void;
  siteTitle?: string;
}

export function LaunchCelebration({
  open,
  previewMode = false,
  onEnter,
  onExploreTools,
  onClose,
  siteTitle = 'AAHORA',
}: LaunchCelebrationProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const particlesRef = useRef<Particle[]>([]);
  const rafRef = useRef<number | null>(null);
  const timersRef = useRef<number[]>([]);
  const [burstCount, setBurstCount] = useState(0);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  const clearScheduledTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  }, []);

  const spawnBurst = useCallback(
    (
      originXRatio: number,
      originYRatio: number,
      count: number,
      angleCenterDeg: number,
      spreadDeg: number,
      minSpeed: number,
      maxSpeed: number
    ) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const w = window.innerWidth;
      const h = window.innerHeight;
      const ox = w * originXRatio;
      const oy = h * originYRatio;

      for (let i = 0; i < count; i += 1) {
        const angle = ((angleCenterDeg + rand(-spreadDeg / 2, spreadDeg / 2)) * Math.PI) / 180;
        const speed = rand(minSpeed, maxSpeed);
        const shape = SHAPES[Math.floor(Math.random() * SHAPES.length)];
        particlesRef.current.push({
          x: ox + rand(-14, 14),
          y: oy + rand(-10, 10),
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          size: shape === 'ribbon' ? rand(9, 15) : rand(5, 10),
          color: CELEBRATION_COLORS[Math.floor(Math.random() * CELEBRATION_COLORS.length)],
          rotation: rand(0, Math.PI * 2),
          vRot: rand(-0.16, 0.16),
          tilt: rand(0, Math.PI * 2),
          vTilt: rand(0.05, 0.16),
          alpha: 1,
          decay: rand(0.0022, 0.0046),
          gravity: rand(0.14, 0.24),
          drag: rand(0.985, 0.992),
          shape,
          swayAmp: rand(0.25, 1.05),
          swayFreq: rand(0.035, 0.075),
          age: 0,
        });
      }
    },
    []
  );

  const spawnTopCascade = useCallback((count: number) => {
    const w = window.innerWidth;
    for (let i = 0; i < count; i += 1) {
      const shape = SHAPES[Math.floor(Math.random() * SHAPES.length)];
      particlesRef.current.push({
        x: rand(0, w),
        y: rand(-40, -10),
        vx: rand(-1.4, 1.4),
        vy: rand(1.8, 4.4),
        size: shape === 'ribbon' ? rand(8, 14) : rand(4.5, 9),
        color: CELEBRATION_COLORS[Math.floor(Math.random() * CELEBRATION_COLORS.length)],
        rotation: rand(0, Math.PI * 2),
        vRot: rand(-0.12, 0.12),
        tilt: rand(0, Math.PI * 2),
        vTilt: rand(0.04, 0.13),
        alpha: 0.96,
        decay: rand(0.0018, 0.0036),
        gravity: rand(0.06, 0.11),
        drag: 0.994,
        shape,
        swayAmp: rand(0.4, 1.3),
        swayFreq: rand(0.03, 0.07),
        age: rand(0, 60),
      });
    }
  }, []);

  const ensureLoop = useCallback(() => {
    if (rafRef.current !== null || reducedMotion) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const tick = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = window.innerWidth;
      const h = window.innerHeight;
      if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
        canvas.width = Math.floor(w * dpr);
        canvas.height = Math.floor(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const list = particlesRef.current;
      let writeIdx = 0;

      for (let i = 0; i < list.length; i += 1) {
        const p = list[i];
        p.age += 1;
        p.vx *= p.drag;
        p.vy = p.vy * p.drag + p.gravity;
        p.x += p.vx + Math.sin(p.age * p.swayFreq) * p.swayAmp;
        p.y += p.vy;
        p.rotation += p.vRot;
        p.tilt += p.vTilt;
        p.alpha -= p.decay;

        if (p.alpha <= 0.02 || p.y > h + 60) continue;

        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, p.alpha));
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        const flip = Math.max(0.22, Math.abs(Math.cos(p.tilt)));
        ctx.scale(1, flip);
        ctx.fillStyle = p.color;

        if (p.shape === 'rect') {
          ctx.fillRect(-p.size * 0.55, -p.size * 0.34, p.size * 1.1, p.size * 0.68);
        } else if (p.shape === 'ribbon') {
          ctx.fillRect(-p.size * 0.72, -p.size * 0.2, p.size * 1.44, p.size * 0.4);
        } else if (p.shape === 'circle') {
          ctx.beginPath();
          ctx.arc(0, 0, p.size * 0.42, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.shape === 'diamond') {
          ctx.beginPath();
          ctx.moveTo(0, -p.size * 0.6);
          ctx.lineTo(p.size * 0.45, 0);
          ctx.lineTo(0, p.size * 0.6);
          ctx.lineTo(-p.size * 0.45, 0);
          ctx.closePath();
          ctx.fill();
        } else {
          drawStar(ctx, p.size * 0.62);
        }
        ctx.restore();

        list[writeIdx] = p;
        writeIdx += 1;
      }
      list.length = writeIdx;

      if (list.length > 0) {
        rafRef.current = window.requestAnimationFrame(tick);
      } else {
        ctx.clearRect(0, 0, w, h);
        rafRef.current = null;
      }
    };

    rafRef.current = window.requestAnimationFrame(tick);
  }, [reducedMotion]);

  const fireGrandFinale = useCallback(() => {
    if (reducedMotion) return;
    clearScheduledTimers();
    setBurstCount((n) => n + 1);

    // Wave 1: Grand dual side cannons
    spawnBurst(0.06, 0.88, 65, -58, 42, 11, 19);
    spawnBurst(0.94, 0.88, 65, -122, 42, 11, 19);
    ensureLoop();

    // Wave 2: Center starburst fountain
    timersRef.current.push(
      window.setTimeout(() => {
        spawnBurst(0.5, 0.34, 72, -90, 360, 4, 13);
        ensureLoop();
      }, 360)
    );

    // Wave 3: Elevated cross cannons
    timersRef.current.push(
      window.setTimeout(() => {
        spawnBurst(0.18, 0.68, 48, -48, 38, 10, 17);
        spawnBurst(0.82, 0.68, 48, -132, 38, 10, 17);
        ensureLoop();
      }, 920)
    );

    // Wave 4: Shimmer cascade from the sky
    timersRef.current.push(
      window.setTimeout(() => {
        spawnTopCascade(68);
        ensureLoop();
      }, 1480)
    );

    timersRef.current.push(
      window.setTimeout(() => {
        spawnTopCascade(44);
        ensureLoop();
      }, 2400)
    );
  }, [clearScheduledTimers, ensureLoop, reducedMotion, spawnBurst, spawnTopCascade]);

  useEffect(() => {
    if (!open) {
      clearScheduledTimers();
      particlesRef.current = [];
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      return;
    }

    fireGrandFinale();

    return () => {
      clearScheduledTimers();
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [open, fireGrandFinale, clearScheduledTimers]);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        (onClose || onEnter)();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose, onEnter]);

  if (!open) return null;

  const unlockedHighlights = [
    { title: 'PDF Studio', detail: 'Edit, merge & export' },
    { title: 'Local AI Tools', detail: 'Private on-device editing' },
    { title: '120+ Utilities', detail: 'All unlocked & ready' },
  ];

  const celebrationContent = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${siteTitle} is officially live`}
      className="fixed inset-0 z-[220] flex items-center justify-center px-4 sm:px-6 py-8 overflow-y-auto"
    >
      {/* Atmospheric Celebratory Backdrop */}
      <div
        aria-hidden="true"
        className="fixed inset-0 bg-[#FAF9FD]/88 dark:bg-[#090811]/90 backdrop-blur-lg"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            'radial-gradient(ellipse 68% 54% at 50% 0%, rgba(118,84,246,0.34), transparent 64%), radial-gradient(ellipse 52% 42% at 15% 88%, rgba(240,155,203,0.22), transparent 68%), radial-gradient(ellipse 46% 38% at 88% 82%, rgba(56,189,248,0.16), transparent 68%)',
        }}
      />

      {/* Full-Screen Confetti Canvas */}
      {!reducedMotion && (
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 w-full h-full z-20"
        />
      )}

      {/* Celebratory Reveal Card */}
      <div className="relative z-10 w-full max-w-2xl rounded-3xl border border-black/[0.08] dark:border-white/[0.12] bg-white/85 dark:bg-[#100D1C]/88 shadow-[0_36px_96px_-28px_rgba(118,84,246,0.48)] px-6 sm:px-11 py-9 sm:py-12 text-center aa-popover-in">
        {/* Close Button */}
        <button
          type="button"
          onClick={onClose || onEnter}
          aria-label="Close launch celebration"
          className="absolute top-4 right-4 w-9 h-9 rounded-full inline-flex items-center justify-center text-[#5A5470] hover:text-[#0F0D1A] dark:text-[#A7A2B8] dark:hover:text-[#F8F7FF] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        {previewMode && (
          <div className="mb-4 text-[11px] font-medium text-[#5B3FE0] dark:text-[#A78BFA]">
            Celebration Preview — visitors see this automatically at 00:00:00
          </div>
        )}

        {/* Borderless Centered Brand Emblem */}
        <div className="mb-6 flex items-center justify-center">
          <BrandEmblem className="w-20 h-20 sm:w-24 sm:h-24" alt={`${siteTitle} logo`} />
        </div>

        {/* Eyebrow */}
        <div className="inline-flex items-center gap-1.5 text-xs sm:text-[13px] font-semibold tracking-wide text-[#5B3FE0] dark:text-[#A78BFA] mb-3">
          <Sparkles className="w-3.5 h-3.5 text-[#F09BCB]" />
          <span>Now Live Worldwide</span>
          <Sparkles className="w-3.5 h-3.5 text-[#F09BCB]" />
        </div>

        {/* Display Headline */}
        <h2
          className="font-display font-bold tracking-tight text-[#0F0D1A] dark:text-[#F8F7FF] leading-[1.08]"
          style={{ fontSize: 'clamp(1.95rem, 4.8vw, 3.35rem)', textWrap: 'balance' }}
        >
          {siteTitle} is officially live.
        </h2>

        {/* Warm Supporting Copy */}
        <p className="mt-4 text-sm sm:text-base text-[#56506B] dark:text-[#B6B0CE] leading-relaxed max-w-lg mx-auto">
          The countdown has reached zero — thank you for waiting with us. Every tool, workspace, and
          studio feature is now unlocked and ready to use.
        </p>

        {/* Clean Unboxed Unlocked Summary */}
        <div className="mt-8 py-5 border-y border-black/[0.08] dark:border-white/[0.1] grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-6">
          {unlockedHighlights.map((item) => (
            <div key={item.title} className="space-y-1">
              <div className="inline-flex items-center justify-center gap-1.5 font-display text-sm font-semibold text-[#0F0D1A] dark:text-[#F8F7FF]">
                <Check className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-400 shrink-0" />
                {item.title}
              </div>
              <div className="text-xs text-[#6B6482] dark:text-[#968FB3]">{item.detail}</div>
            </div>
          ))}
        </div>

        {/* Primary Actions */}
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onEnter}
            className="h-11 px-7 rounded-xl bg-[#7654F6] hover:bg-[#6542EE] active:bg-[#5B38E2] text-white text-sm font-semibold inline-flex items-center gap-2 shadow-[0_14px_32px_-12px_rgba(118,84,246,0.75)] transition-colors cursor-pointer"
          >
            <Rocket className="w-4 h-4" />
            Enter {siteTitle}
          </button>

          {onExploreTools && (
            <button
              type="button"
              onClick={onExploreTools}
              className="h-11 px-6 rounded-xl border border-black/[0.12] dark:border-white/[0.14] bg-white/70 dark:bg-white/[0.04] hover:bg-white dark:hover:bg-white/[0.09] text-[#0F0D1A] dark:text-[#F8F7FF] text-sm font-medium inline-flex items-center gap-2 transition-colors cursor-pointer"
            >
              Explore All Tools
              <ArrowRight className="w-4 h-4 text-[#7654F6] dark:text-[#A78BFA]" />
            </button>
          )}
        </div>

        {/* Replay Confetti Button */}
        {!reducedMotion && (
          <div className="mt-5">
            <button
              type="button"
              onClick={fireGrandFinale}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6B6482] hover:text-[#5B3FE0] dark:text-[#968FB3] dark:hover:text-[#C4B5FD] transition-colors cursor-pointer"
            >
              <PartyPopper className="w-3.5 h-3.5" />
              {burstCount > 1 ? 'Launch More Confetti' : 'Celebrate Again'}
            </button>
          </div>
        )}
      </div>
    </div>
  );

  if (typeof document !== 'undefined') {
    return createPortal(celebrationContent, document.body);
  }
  return celebrationContent;
}
