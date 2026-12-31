import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Download, Pause, Play, Plus, RotateCcw, Trash2, Volume2, VolumeX } from 'lucide-react';
import { wbBtnPrimaryCls, wbBtnSecondaryCls, wbInputCls, wbSegBtnCls, wbSegmentedCls } from './WorkbenchPrimitives';

/* =====================================================================
 * EMI & LOAN CALCULATOR
 * ===================================================================== */

export function EmiCalculatorStudio() {
  const [principal, setPrincipal] = useState(2500000);
  const [rateAnnual, setRateAnnual] = useState(14.5);
  const [months, setMonths] = useState(36);
  const [currency, setCurrency] = useState('PKR ');
  const [showFullSchedule, setShowFullSchedule] = useState(false);

  const result = useMemo(() => {
    const P = Math.max(0, Number(principal) || 0);
    const r = Math.max(0, Number(rateAnnual) || 0) / 12 / 100;
    const n = Math.max(1, Math.round(Number(months) || 1));

    const emi = r === 0 ? P / n : (P * r * Math.pow(1 + r, n)) / (Math.pow(1 + r, n) - 1);
    const totalPayment = emi * n;
    const totalInterest = Math.max(0, totalPayment - P);
    const principalPct = totalPayment > 0 ? (P / totalPayment) * 100 : 100;

    let balance = P;
    const schedule: Array<{ month: number; payment: number; principal: number; interest: number; balance: number }> = [];
    for (let m = 1; m <= n; m++) {
      const interest = balance * r;
      const princ = Math.min(balance, emi - interest);
      balance = Math.max(0, balance - princ);
      schedule.push({ month: m, payment: emi, principal: princ, interest, balance });
    }
    return { emi, totalPayment, totalInterest, principalPct, schedule };
  }, [principal, rateAnnual, months]);

  const fmt = (n: number) => `${currency}${Math.round(n).toLocaleString()}`;

  const exportCsv = () => {
    const rows = ['Month,Payment,Principal,Interest,Remaining Balance'];
    for (const r of result.schedule) {
      rows.push(`${r.month},${r.payment.toFixed(2)},${r.principal.toFixed(2)},${r.interest.toFixed(2)},${r.balance.toFixed(2)}`);
    }
    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'emi-amortization-schedule.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const visibleRows = showFullSchedule ? result.schedule : result.schedule.slice(0, 12);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 rounded-2xl border border-[var(--aa-border)] bg-[var(--aa-surface)] p-5 space-y-5">
          <div className="flex flex-wrap gap-1.5">
            {[
              { label: 'Auto 3Y', p: 2500000, r: 14.5, m: 36 },
              { label: 'Home 10Y', p: 10000000, r: 12.5, m: 120 },
              { label: 'Personal 2Y', p: 500000, r: 18, m: 24 },
            ].map((pr) => (
              <button
                key={pr.label}
                type="button"
                onClick={() => { setPrincipal(pr.p); setRateAnnual(pr.r); setMonths(pr.m); }}
                className="px-2.5 py-1 rounded-md border border-[var(--aa-border)] text-[11px] text-[var(--aa-muted)] hover:text-[var(--aa-text)] hover:border-[var(--aa-primary)] cursor-pointer"
              >
                {pr.label}
              </button>
            ))}
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-xs">
              <label className="font-medium text-[var(--aa-text)]">Loan Amount</label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className="bg-transparent text-[11px] text-[var(--aa-primary)] font-mono outline-none cursor-pointer"
              >
                <option value="PKR ">PKR</option>
                <option value="$">USD</option>
                <option value="€">EUR</option>
                <option value="£">GBP</option>
                <option value="AED ">AED</option>
              </select>
            </div>
            <input type="number" min={0} className={`${wbInputCls} w-full font-mono`} value={principal} onChange={(e) => setPrincipal(Number(e.target.value))} />
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-xs">
              <span className="font-medium text-[var(--aa-text)]">Annual Interest Rate</span>
              <span className="font-mono text-[var(--aa-primary)]">{rateAnnual}%</span>
            </div>
            <input type="range" min={0} max={40} step={0.25} value={rateAnnual} onChange={(e) => setRateAnnual(Number(e.target.value))} className="w-full accent-[#7654F6]" />
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-xs">
              <span className="font-medium text-[var(--aa-text)]">Loan Tenure</span>
              <span className="font-mono text-[var(--aa-primary)]">
                {months} mo ({(months / 12).toFixed(1)} yr)
              </span>
            </div>
            <input type="range" min={3} max={360} step={1} value={months} onChange={(e) => setMonths(Number(e.target.value))} className="w-full accent-[#7654F6]" />
          </div>
        </div>

        <div className="lg:col-span-7 space-y-5">
          <div className="rounded-2xl border border-[var(--aa-border)] bg-[var(--aa-surface)] p-6 space-y-5">
            <div>
              <div className="text-xs text-[var(--aa-muted)]">Estimated Monthly Payment (EMI)</div>
              <div className="font-display text-3xl sm:text-4xl font-bold text-[var(--aa-text)] mt-1 tabular-nums">
                {fmt(result.emi)}
              </div>
            </div>

            <div className="space-y-2">
              <div className="h-3 rounded-full overflow-hidden flex bg-[var(--aa-bg-secondary)]">
                <div className="h-full bg-[#7654F6]" style={{ width: `${result.principalPct}%` }} />
                <div className="h-full bg-[#F09BCB]" style={{ width: `${100 - result.principalPct}%` }} />
              </div>
              <div className="flex flex-wrap justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 text-[var(--aa-text)]">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#7654F6]" /> Principal: <strong>{fmt(principal)}</strong> ({result.principalPct.toFixed(1)}%)
                </span>
                <span className="inline-flex items-center gap-1.5 text-[var(--aa-text)]">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#F09BCB]" /> Total Interest: <strong>{fmt(result.totalInterest)}</strong>
                </span>
              </div>
            </div>

            <div className="pt-4 border-t border-[var(--aa-border)] flex flex-wrap justify-between items-center gap-3 text-xs">
              <div>
                <span className="text-[var(--aa-muted)]">Total Payable: </span>
                <strong className="font-mono text-[var(--aa-text)]">{fmt(result.totalPayment)}</strong>
              </div>
              <button type="button" onClick={exportCsv} className={wbBtnSecondaryCls}>
                <Download className="w-3.5 h-3.5" /> Export Schedule CSV
              </button>
            </div>
          </div>

          {/* Amortization Table */}
          <div className="rounded-2xl border border-[var(--aa-border)] bg-[var(--aa-surface)] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-[var(--aa-bg-secondary)] text-[var(--aa-muted)]">
                  <tr>
                    <th className="py-2.5 px-4 font-medium">Month</th>
                    <th className="py-2.5 px-3 text-right font-medium">Payment</th>
                    <th className="py-2.5 px-3 text-right font-medium">Principal</th>
                    <th className="py-2.5 px-3 text-right font-medium">Interest</th>
                    <th className="py-2.5 px-4 text-right font-medium">Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--aa-border)] font-mono tabular-nums">
                  {visibleRows.map((row) => (
                    <tr key={row.month} className="hover:bg-[var(--aa-hover)]">
                      <td className="py-2 px-4">{row.month}</td>
                      <td className="py-2 px-3 text-right">{fmt(row.payment)}</td>
                      <td className="py-2 px-3 text-right text-[#7654F6] dark:text-[#A78BFA]">{fmt(row.principal)}</td>
                      <td className="py-2 px-3 text-right text-[#F09BCB]">{fmt(row.interest)}</td>
                      <td className="py-2 px-4 text-right">{fmt(row.balance)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {result.schedule.length > 12 && (
              <div className="p-3 text-center border-t border-[var(--aa-border)]">
                <button
                  type="button"
                  onClick={() => setShowFullSchedule((s) => !s)}
                  className="text-xs font-medium text-[var(--aa-primary)] hover:underline cursor-pointer"
                >
                  {showFullSchedule ? 'Show first 12 months' : `Show all ${result.schedule.length} months`}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/* =====================================================================
 * CSS SHADOW & GRADIENT STUDIO
 * ===================================================================== */

interface Stop {
  id: string;
  color: string;
  pos: number;
}

export function CssGradientShadowStudio() {
  const [tab, setTab] = useState<'gradient' | 'shadow'>('gradient');
  const [gType, setGType] = useState<'linear' | 'radial' | 'conic'>('linear');
  const [angle, setAngle] = useState(135);
  const [stops, setStops] = useState<Stop[]>([
    { id: '1', color: '#7654F6', pos: 0 },
    { id: '2', color: '#A78BFA', pos: 52 },
    { id: '3', color: '#F09BCB', pos: 100 },
  ]);

  const [sx, setSx] = useState(0);
  const [sy, setSy] = useState(20);
  const [blur, setBlur] = useState(48);
  const [spread, setSpread] = useState(-10);
  const [sAlpha, setSAlpha] = useState(32);
  const [sColor, setSColor] = useState('#7654F6');
  const [inset, setInset] = useState(false);
  const [copied, setCopied] = useState(false);

  const cssGradient = useMemo(() => {
    const ordered = [...stops].sort((a, b) => a.pos - b.pos);
    const stopStr = ordered.map((s) => `${s.color} ${s.pos}%`).join(', ');
    if (gType === 'radial') return `radial-gradient(circle at center, ${stopStr})`;
    if (gType === 'conic') return `conic-gradient(from ${angle}deg at center, ${stopStr})`;
    return `linear-gradient(${angle}deg, ${stopStr})`;
  }, [gType, angle, stops]);

  const cssShadow = useMemo(() => {
    const r = parseInt(sColor.slice(1, 3), 16) || 0;
    const g = parseInt(sColor.slice(3, 5), 16) || 0;
    const b = parseInt(sColor.slice(5, 7), 16) || 0;
    const alpha = (sAlpha / 100).toFixed(2);
    return `${inset ? 'inset ' : ''}${sx}px ${sy}px ${blur}px ${spread}px rgba(${r}, ${g}, ${b}, ${alpha})`;
  }, [sx, sy, blur, spread, sAlpha, sColor, inset]);

  const snippet = tab === 'gradient' ? `background: ${cssGradient};` : `box-shadow: ${cssShadow};`;

  const handleCopy = () => {
    navigator.clipboard.writeText(snippet).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    }).catch(() => {});
  };

  return (
    <div className="space-y-6">
      <div className={wbSegmentedCls}>
        <button type="button" onClick={() => setTab('gradient')} className={wbSegBtnCls(tab === 'gradient')}>
          Gradient Studio
        </button>
        <button type="button" onClick={() => setTab('shadow')} className={wbSegBtnCls(tab === 'shadow')}>
          Box Shadow Studio
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-4">
          <div className="rounded-2xl border border-[var(--aa-border)] bg-[var(--aa-bg-secondary)] p-8 sm:p-12 flex items-center justify-center min-h-[320px]">
            {tab === 'gradient' ? (
              <div className="w-full h-56 sm:h-64 rounded-2xl border border-white/10 shadow-xl" style={{ background: cssGradient }} />
            ) : (
              <div
                className="w-56 h-40 rounded-2xl bg-[var(--aa-surface)] border border-[var(--aa-border)] flex items-center justify-center text-xs font-medium text-[var(--aa-muted)]"
                style={{ boxShadow: cssShadow }}
              >
                Live Shadow Preview
              </div>
            )}
          </div>

          <div className="rounded-xl border border-[var(--aa-border)] bg-[var(--aa-surface)] p-4 flex items-center justify-between gap-3">
            <code className="font-mono text-xs text-[var(--aa-text)] break-all">{snippet}</code>
            <button type="button" onClick={handleCopy} className={wbBtnPrimaryCls}>
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy CSS'}
            </button>
          </div>
        </div>

        <div className="lg:col-span-5 rounded-2xl border border-[var(--aa-border)] bg-[var(--aa-surface)] p-5 space-y-4">
          {tab === 'gradient' ? (
            <>
              <div className="grid grid-cols-3 gap-1.5 text-xs">
                {(['linear', 'radial', 'conic'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setGType(t)}
                    className={`py-1.5 rounded-lg border capitalize cursor-pointer ${
                      gType === t
                        ? 'border-[var(--aa-primary)] bg-[var(--aa-primary)]/10 text-[var(--aa-primary)] font-medium'
                        : 'border-[var(--aa-border)] text-[var(--aa-muted)]'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>

              {gType !== 'radial' && (
                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-[var(--aa-text)]">Angle</span>
                    <span className="font-mono text-[11px] text-[var(--aa-muted)]">{angle}°</span>
                  </div>
                  <input type="range" min={0} max={360} value={angle} onChange={(e) => setAngle(Number(e.target.value))} className="w-full accent-[#7654F6]" />
                </div>
              )}

              <div className="space-y-2.5 pt-2 border-t border-[var(--aa-border)]">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[var(--aa-text)]">Color Stops</span>
                  <button
                    type="button"
                    disabled={stops.length >= 6}
                    onClick={() => setStops((p) => [...p, { id: String(Date.now()), color: '#38BDF8', pos: 75 }])}
                    className="text-xs text-[var(--aa-primary)] inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add
                  </button>
                </div>
                {stops.map((s) => (
                  <div key={s.id} className="flex items-center gap-2.5">
                    <input
                      type="color"
                      value={s.color}
                      onChange={(e) => setStops((p) => p.map((x) => (x.id === s.id ? { ...x, color: e.target.value } : x)))}
                      className="w-8 h-8 rounded border border-[var(--aa-border)] bg-transparent cursor-pointer"
                    />
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={s.pos}
                      onChange={(e) => setStops((p) => p.map((x) => (x.id === s.id ? { ...x, pos: Number(e.target.value) } : x)))}
                      className="flex-1 accent-[#7654F6]"
                    />
                    <span className="font-mono text-[11px] text-[var(--aa-muted)] w-9 text-right">{s.pos}%</span>
                    <button
                      type="button"
                      disabled={stops.length <= 2}
                      onClick={() => setStops((p) => p.filter((x) => x.id !== s.id))}
                      className="text-[var(--aa-muted)] hover:text-rose-500 disabled:opacity-30 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <>
              {[
                { label: 'Horizontal Offset', val: sx, set: setSx, min: -60, max: 60 },
                { label: 'Vertical Offset', val: sy, set: setSy, min: -60, max: 60 },
                { label: 'Blur Radius', val: blur, set: setBlur, min: 0, max: 120 },
                { label: 'Spread Radius', val: spread, set: setSpread, min: -40, max: 60 },
                { label: 'Opacity (%)', val: sAlpha, set: setSAlpha, min: 0, max: 100 },
              ].map((ctrl) => (
                <div key={ctrl.label} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-[var(--aa-text)]">{ctrl.label}</span>
                    <span className="font-mono text-[11px] text-[var(--aa-muted)]">{ctrl.val}</span>
                  </div>
                  <input type="range" min={ctrl.min} max={ctrl.max} value={ctrl.val} onChange={(e) => ctrl.set(Number(e.target.value))} className="w-full accent-[#7654F6]" />
                </div>
              ))}
              <div className="flex items-center justify-between pt-2 border-t border-[var(--aa-border)] text-xs">
                <label className="inline-flex items-center gap-2 cursor-pointer text-[var(--aa-text)]">
                  <input type="checkbox" checked={inset} onChange={(e) => setInset(e.target.checked)} className="w-4 h-4 accent-[#7654F6]" />
                  Inset Shadow
                </label>
                <input type="color" value={sColor} onChange={(e) => setSColor(e.target.value)} className="w-8 h-8 rounded border border-[var(--aa-border)] bg-transparent cursor-pointer" />
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/* =====================================================================
 * POMODORO FOCUS TIMER + AMBIENT NOISE
 * ===================================================================== */

type Phase = 'work' | 'short' | 'long';

export function PomodoroTimerStudio() {
  const [durations, setDurations] = useState({ work: 25, short: 5, long: 15 });
  const [phase, setPhase] = useState<Phase>('work');
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [running, setRunning] = useState(false);
  const [completed, setCompleted] = useState(0);
  const [noise, setNoise] = useState<'off' | 'white' | 'pink' | 'brown'>('off');

  const audioCtxRef = useRef<AudioContext | null>(null);
  const noiseNodeRef = useRef<AudioBufferSourceNode | null>(null);

  const playChime = () => {
    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new Ctx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(660, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.18);
      gain.gain.setValueAtTime(0.15, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.7);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.72);
    } catch {
      // Ignore audio errors
    }
  };

  // Ambient focus noise synthesizer
  useEffect(() => {
    if (noiseNodeRef.current) {
      try { noiseNodeRef.current.stop(); } catch { /* ignore */ }
      noiseNodeRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (noise === 'off') return;

    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new Ctx();
      audioCtxRef.current = ctx;
      const bufferSize = ctx.sampleRate * 2;
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const output = buffer.getChannelData(0);
      let lastOut = 0;
      let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        if (noise === 'white') {
          output[i] = white * 0.25;
        } else if (noise === 'brown') {
          lastOut = (lastOut + 0.02 * white) / 1.02;
          output[i] = lastOut * 2.2;
        } else {
          b0 = 0.99765 * b0 + white * 0.099046;
          b1 = 0.963 * b1 + white * 0.2965164;
          b2 = 0.57 * b2 + white * 1.0526913;
          output[i] = (b0 + b1 + b2 + white * 0.1848) * 0.05;
        }
      }
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      const gain = ctx.createGain();
      gain.gain.value = 0.22;
      src.connect(gain);
      gain.connect(ctx.destination);
      src.start();
      noiseNodeRef.current = src;
    } catch {
      // Ignore audio errors
    }

    return () => {
      if (noiseNodeRef.current) {
        try { noiseNodeRef.current.stop(); } catch { /* ignore */ }
      }
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => {});
      }
    };
  }, [noise]);

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          playChime();
          setRunning(false);
          if (phase === 'work') {
            setCompleted((c) => c + 1);
            setPhase('short');
            return durations.short * 60;
          }
          setPhase('work');
          return durations.work * 60;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [running, phase, durations]);

  const totalSec = durations[phase] * 60;
  const pct = Math.max(0, Math.min(100, ((totalSec - secondsLeft) / totalSec) * 100));
  const r = 104;
  const circ = 2 * Math.PI * r;
  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const ss = String(secondsLeft % 60).padStart(2, '0');

  const switchPhase = (p: Phase) => {
    setRunning(false);
    setPhase(p);
    setSecondsLeft(durations[p] * 60);
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div className="rounded-3xl border border-[var(--aa-border)] bg-[var(--aa-surface)] p-8 text-center space-y-6">
        <div className="inline-flex p-1 rounded-xl bg-[var(--aa-bg-secondary)] border border-[var(--aa-border)] text-xs">
          {([
            { id: 'work', label: 'Focus' },
            { id: 'short', label: 'Short Break' },
            { id: 'long', label: 'Long Break' },
          ] as const).map((t) => (
            <button key={t.id} type="button" onClick={() => switchPhase(t.id)} className={wbSegBtnCls(phase === t.id)}>
              {t.label}
            </button>
          ))}
        </div>

        {/* SVG Progress Ring */}
        <div className="relative w-60 h-60 mx-auto flex items-center justify-center">
          <svg className="w-full h-full -rotate-90" viewBox="0 0 240 240">
            <circle cx="120" cy="120" r={r} fill="none" stroke="var(--aa-border)" strokeWidth="10" />
            <circle
              cx="120"
              cy="120"
              r={r}
              fill="none"
              stroke={phase === 'work' ? '#7654F6' : '#10B981'}
              strokeWidth="10"
              strokeLinecap="round"
              strokeDasharray={circ}
              strokeDashoffset={circ * (1 - pct / 100)}
              className="transition-all duration-500"
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <div className="font-mono text-5xl font-bold tracking-tight text-[var(--aa-text)] tabular-nums">
              {mm}:{ss}
            </div>
            <div className="text-xs text-[var(--aa-muted)] mt-1 capitalize">
              {phase === 'work' ? 'Deep Focus' : phase === 'short' ? 'Short Break' : 'Long Break'} · #{completed + 1}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-center gap-3">
          <button type="button" onClick={() => setRunning((x) => !x)} className={`${wbBtnPrimaryCls} px-7 h-11 text-sm`}>
            {running ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            {running ? 'Pause' : 'Start Focus'}
          </button>
          <button
            type="button"
            onClick={() => { setRunning(false); setSecondsLeft(durations[phase] * 60); }}
            className={`${wbBtnSecondaryCls} h-11 px-4`}
          >
            <RotateCcw className="w-4 h-4" /> Reset
          </button>
        </div>

        {/* Durations & Noise */}
        <div className="pt-5 border-t border-[var(--aa-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs">
          <div className="flex items-center justify-center gap-3">
            {(['work', 'short', 'long'] as const).map((k) => (
              <label key={k} className="flex items-center gap-1.5 text-[var(--aa-muted)]">
                <span className="capitalize">{k}:</span>
                <input
                  type="number"
                  min={1}
                  max={90}
                  value={durations[k]}
                  onChange={(e) => {
                    const v = Math.max(1, Math.min(90, Number(e.target.value) || 1));
                    setDurations((d) => ({ ...d, [k]: v }));
                    if (k === phase && !running) setSecondsLeft(v * 60);
                  }}
                  className="w-12 h-7 px-1.5 rounded border border-[var(--aa-border)] bg-[var(--aa-bg-secondary)] text-[var(--aa-text)] font-mono text-center"
                />
              </label>
            ))}
          </div>

          <div className="flex items-center justify-center gap-1.5">
            {noise === 'off' ? <VolumeX className="w-3.5 h-3.5 text-[var(--aa-muted)]" /> : <Volume2 className="w-3.5 h-3.5 text-[var(--aa-primary)]" />}
            {(['off', 'white', 'pink', 'brown'] as const).map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setNoise(n)}
                className={`px-2 py-1 rounded border capitalize cursor-pointer text-[11px] ${
                  noise === n
                    ? 'border-[var(--aa-primary)] bg-[var(--aa-primary)]/10 text-[var(--aa-primary)] font-medium'
                    : 'border-[var(--aa-border)] text-[var(--aa-muted)]'
                }`}
              >
                {n}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="text-center text-xs text-[var(--aa-muted)]">
        Completed focus sessions this visit: <strong className="text-[var(--aa-text)] font-mono">{completed}</strong>
      </div>
    </div>
  );
}
