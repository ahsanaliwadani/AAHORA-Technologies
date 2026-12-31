import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Pause, Play, Plus, RotateCcw, Sparkles, Square, Trash2, Volume2 } from 'lucide-react';
import { wbBtnPrimaryCls, wbBtnSecondaryCls, wbInputCls, wbSelectCls } from './WorkbenchPrimitives';

/* =====================================================================
 * AGE & BIRTHDAY CALCULATOR
 * ===================================================================== */

function getZodiac(month: number, day: number): string {
  const signs: Array<[number, number, string]> = [
    [1, 20, 'Capricorn'], [2, 19, 'Aquarius'], [3, 21, 'Pisces'], [4, 20, 'Aries'],
    [5, 21, 'Taurus'], [6, 21, 'Gemini'], [7, 23, 'Cancer'], [8, 23, 'Leo'],
    [9, 23, 'Virgo'], [10, 23, 'Libra'], [11, 22, 'Scorpio'], [12, 22, 'Sagittarius'],
  ];
  for (const [m, d, name] of signs) {
    if (month < m || (month === m && day < d)) return name;
  }
  return 'Capricorn';
}

export function AgeCalculatorStudio() {
  const [dob, setDob] = useState('2000-01-15');
  const [refDate, setRefDate] = useState(new Date().toISOString().slice(0, 10));

  const stats = useMemo(() => {
    const birth = new Date(`${dob}T00:00:00`);
    const ref = new Date(`${refDate}T00:00:00`);
    if (Number.isNaN(birth.getTime()) || Number.isNaN(ref.getTime()) || birth > ref) return null;

    let years = ref.getFullYear() - birth.getFullYear();
    let months = ref.getMonth() - birth.getMonth();
    let days = ref.getDate() - birth.getDate();
    if (days < 0) {
      months -= 1;
      const prevMonthDays = new Date(ref.getFullYear(), ref.getMonth(), 0).getDate();
      days += prevMonthDays;
    }
    if (months < 0) {
      years -= 1;
      months += 12;
    }

    const totalMs = ref.getTime() - birth.getTime();
    const totalDays = Math.floor(totalMs / 86400000);
    const totalWeeks = Math.floor(totalDays / 7);
    const totalHours = totalDays * 24;

    let nextBday = new Date(ref.getFullYear(), birth.getMonth(), birth.getDate());
    if (nextBday < ref) nextBday = new Date(ref.getFullYear() + 1, birth.getMonth(), birth.getDate());
    const daysUntilNext = Math.ceil((nextBday.getTime() - ref.getTime()) / 86400000);

    return {
      years,
      months,
      days,
      totalDays,
      totalWeeks,
      totalHours,
      daysUntilNext,
      dayBorn: birth.toLocaleDateString(undefined, { weekday: 'long' }),
      nextBdayWeekday: nextBday.toLocaleDateString(undefined, { weekday: 'long' }),
      zodiac: getZodiac(birth.getMonth() + 1, birth.getDate()),
    };
  }, [dob, refDate]);

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div className="rounded-2xl border border-[var(--aa-border)] bg-[var(--aa-surface)] p-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-[var(--aa-text)]">Date of Birth</label>
          <input type="date" value={dob} onChange={(e) => setDob(e.target.value)} className={`${wbInputCls} w-full`} />
        </div>
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-[var(--aa-text)]">Calculate Age As Of</label>
          <input type="date" value={refDate} onChange={(e) => setRefDate(e.target.value)} className={`${wbInputCls} w-full`} />
        </div>
      </div>

      {!stats ? (
        <div className="p-6 rounded-2xl border border-amber-500/30 bg-amber-500/10 text-xs text-amber-600 dark:text-amber-300 text-center">
          Please choose a valid birth date earlier than the target date.
        </div>
      ) : (
        <div className="space-y-5">
          <div className="rounded-3xl border border-[var(--aa-border)] bg-[var(--aa-surface)] p-8 text-center">
            <div className="text-xs uppercase tracking-widest text-[var(--aa-primary)] font-semibold mb-2">Exact Age</div>
            <div className="font-display text-3xl sm:text-5xl font-bold text-[var(--aa-text)] tabular-nums">
              {stats.years} <span className="text-lg font-medium text-[var(--aa-muted)]">yrs</span>{' '}
              {stats.months} <span className="text-lg font-medium text-[var(--aa-muted)]">mo</span>{' '}
              {stats.days} <span className="text-lg font-medium text-[var(--aa-muted)]">days</span>
            </div>
            <p className="text-xs text-[var(--aa-muted)] mt-3">
              Born on a <strong className="text-[var(--aa-text)]">{stats.dayBorn}</strong> · Zodiac:{' '}
              <strong className="text-[var(--aa-text)]">{stats.zodiac}</strong>
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
            {[
              { label: 'Next Birthday', val: `${stats.daysUntilNext} days`, sub: stats.nextBdayWeekday },
              { label: 'Total Days', val: stats.totalDays.toLocaleString(), sub: 'lived' },
              { label: 'Total Weeks', val: stats.totalWeeks.toLocaleString(), sub: 'elapsed' },
              { label: 'Total Hours', val: stats.totalHours.toLocaleString(), sub: 'approx.' },
            ].map((item) => (
              <div key={item.label} className="rounded-2xl border border-[var(--aa-border)] bg-[var(--aa-surface)] p-4">
                <div className="text-[11px] text-[var(--aa-muted)]">{item.label}</div>
                <div className="font-mono text-xl font-bold text-[var(--aa-text)] mt-1 tabular-nums">{item.val}</div>
                <div className="text-[10px] text-[var(--aa-subtle)] mt-0.5">{item.sub}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/* =====================================================================
 * TYPING SPEED TEST (WPM)
 * ===================================================================== */

const PASSAGES = [
  'Great software feels effortless because every small interaction has been thoughtfully refined. Speed, clarity, and reliability turn simple utilities into tools people love returning to every single day.',
  'Modern web applications process documents, photos, and code directly inside the browser. Local execution protects user privacy, eliminates server wait times, and delivers instant creative control across devices.',
  'Consistent typing rhythm matters more than rushing through a sentence. Focus on accuracy first, relax your wrists, and let your eyes read a few words ahead to build effortless momentum and higher scores.',
];

export function TypingTestStudio() {
  const [durationSec, setDurationSec] = useState(60);
  const [passageIdx, setPassageIdx] = useState(0);
  const [typed, setTyped] = useState('');
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [timeLeft, setTimeLeft] = useState(60);
  const [finished, setFinished] = useState(false);
  const [bestWpm, setBestWpm] = useState<number>(() => {
    try { return Number(localStorage.getItem('aahora_best_wpm') || 0); } catch { return 0; }
  });

  const target = PASSAGES[passageIdx];

  useEffect(() => {
    if (!startedAt || finished) return;
    const id = window.setInterval(() => {
      const elapsed = Math.floor((Date.now() - startedAt) / 1000);
      const remain = Math.max(0, durationSec - elapsed);
      setTimeLeft(remain);
      if (remain === 0) setFinished(true);
    }, 200);
    return () => window.clearInterval(id);
  }, [startedAt, finished, durationSec]);

  const metrics = useMemo(() => {
    const elapsedMin = startedAt ? Math.max(0.02, (Date.now() - startedAt) / 60000) : 0.02;
    let correct = 0;
    for (let i = 0; i < typed.length; i += 1) {
      if (typed[i] === target[i]) correct += 1;
    }
    const accuracy = typed.length ? Math.round((correct / typed.length) * 100) : 100;
    const wpm = startedAt ? Math.round(correct / 5 / elapsedMin) : 0;
    return { correct, accuracy, wpm };
  }, [typed, target, startedAt]);

  useEffect(() => {
    if (finished && metrics.wpm > bestWpm) {
      setBestWpm(metrics.wpm);
      try { localStorage.setItem('aahora_best_wpm', String(metrics.wpm)); } catch { /* ignore */ }
    }
  }, [finished, metrics.wpm, bestWpm]);

  const reset = (nextDuration = durationSec, nextPassage = passageIdx) => {
    setDurationSec(nextDuration);
    setPassageIdx(nextPassage);
    setTyped('');
    setStartedAt(null);
    setTimeLeft(nextDuration);
    setFinished(false);
  };

  return (
    <div className="space-y-5 max-w-4xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 text-xs">
          {[15, 30, 60, 120].map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => reset(s, passageIdx)}
              className={`px-3 py-1.5 rounded-lg border cursor-pointer ${
                durationSec === s ? 'border-[var(--aa-primary)] bg-[var(--aa-primary)]/12 text-[var(--aa-primary)] font-medium' : 'border-[var(--aa-border)] text-[var(--aa-muted)]'
              }`}
            >
              {s}s
            </button>
          ))}
        </div>

        <div className="flex items-center gap-4 text-xs font-mono">
          <span>WPM: <strong className="text-[var(--aa-primary)] text-sm">{metrics.wpm}</strong></span>
          <span>Acc: <strong className="text-emerald-500 text-sm">{metrics.accuracy}%</strong></span>
          <span>Time: <strong className="text-[var(--aa-text)] text-sm">{timeLeft}s</strong></span>
          {bestWpm > 0 && <span className="text-[var(--aa-muted)]">Best: {bestWpm}</span>}
        </div>
      </div>

      <div className="rounded-2xl border border-[var(--aa-border)] bg-[var(--aa-surface)] p-6 text-base sm:text-lg leading-relaxed font-mono select-none">
        {[...target].map((ch, i) => {
          const isTyped = i < typed.length;
          const correct = isTyped && typed[i] === ch;
          return (
            <span
              key={i}
              className={
                !isTyped
                  ? i === typed.length
                    ? 'bg-[var(--aa-primary)]/25 text-[var(--aa-text)] rounded-xs'
                    : 'text-[var(--aa-muted)]'
                  : correct
                    ? 'text-emerald-500'
                    : 'text-rose-500 bg-rose-500/15 rounded-xs'
              }
            >
              {ch}
            </span>
          );
        })}
      </div>

      <textarea
        disabled={finished}
        value={typed}
        onChange={(e) => {
          if (!startedAt) setStartedAt(Date.now());
          const val = e.target.value;
          setTyped(val);
          if (val.length >= target.length) setFinished(true);
        }}
        placeholder="Click here and start typing the passage above..."
        className="aa-field w-full h-28 p-4 rounded-2xl font-mono text-sm resize-none"
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <button type="button" onClick={() => reset(durationSec, (passageIdx + 1) % PASSAGES.length)} className={wbBtnSecondaryCls}>
          Next Passage
        </button>
        <button type="button" onClick={() => reset(durationSec, passageIdx)} className={wbBtnPrimaryCls}>
          <RotateCcw className="w-3.5 h-3.5" /> Restart Test
        </button>
      </div>
    </div>
  );
}

/* =====================================================================
 * SPIN WHEEL DECISION PICKER
 * ===================================================================== */

const WHEEL_COLORS = ['#7654F6', '#F09BCB', '#38BDF8', '#10B981', '#F59E0B', '#A78BFA', '#FB7185', '#14B8A6'];

export function SpinWheelStudio() {
  const [options, setOptions] = useState(['Pizza', 'Biryani', 'Burger', 'Sushi', 'Pasta', 'Tacos']);
  const [newOpt, setNewOpt] = useState('');
  const [spinning, setSpinning] = useState(false);
  const [angle, setAngle] = useState(0);
  const [winner, setWinner] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d')!;
    const cx = c.width / 2;
    const cy = c.height / 2;
    const r = cx - 14;
    ctx.clearRect(0, 0, c.width, c.height);

    const list = options.length ? options : ['Add options'];
    const slice = (Math.PI * 2) / list.length;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    list.forEach((label, i) => {
      const start = i * slice;
      const end = start + slice;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, r, start, end);
      ctx.closePath();
      ctx.fillStyle = WHEEL_COLORS[i % WHEEL_COLORS.length];
      ctx.fill();
      ctx.strokeStyle = '#090811';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.save();
      ctx.rotate(start + slice / 2);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 16px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(label.slice(0, 18), r - 18, 6);
      ctx.restore();
    });
    ctx.restore();

    // Center hub
    ctx.beginPath();
    ctx.arc(cx, cy, 24, 0, Math.PI * 2);
    ctx.fillStyle = '#090811';
    ctx.fill();
    ctx.strokeStyle = '#F8F7FF';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Top pointer
    ctx.beginPath();
    ctx.moveTo(cx - 14, 4);
    ctx.lineTo(cx + 14, 4);
    ctx.lineTo(cx, 28);
    ctx.closePath();
    ctx.fillStyle = '#F8F7FF';
    ctx.fill();
  }, [options, angle]);

  const spin = () => {
    if (spinning || options.length < 2) return;
    setSpinning(true);
    setWinner(null);
    const startAngle = angle;
    const totalDelta = Math.PI * 2 * (5 + Math.random() * 4) + Math.random() * Math.PI * 2;
    const duration = 3600;
    const startTs = performance.now();

    const frame = (now: number) => {
      const t = Math.min(1, (now - startTs) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const cur = startAngle + totalDelta * eased;
      setAngle(cur);
      if (t < 1) {
        requestAnimationFrame(frame);
      } else {
        setSpinning(false);
        const norm = (((-Math.PI / 2 - cur) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
        const idx = Math.floor(norm / ((Math.PI * 2) / options.length)) % options.length;
        setWinner(options[idx]);
      }
    };
    requestAnimationFrame(frame);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <div className="lg:col-span-7 flex flex-col items-center justify-center rounded-2xl border border-[var(--aa-border)] bg-[var(--aa-surface)] p-6 space-y-5">
        <canvas ref={canvasRef} width={380} height={380} className="max-w-full h-auto" />
        <button type="button" onClick={spin} disabled={spinning || options.length < 2} className={`${wbBtnPrimaryCls} px-8 h-11 text-sm`}>
          <Sparkles className="w-4 h-4" /> {spinning ? 'Spinning...' : 'Spin the Wheel'}
        </button>
        {winner && (
          <div className="px-5 py-3 rounded-xl border border-[#7654F6]/35 bg-[#7654F6]/12 text-center">
            <div className="text-[11px] uppercase tracking-wider text-[var(--aa-primary)] font-semibold">Winner</div>
            <div className="font-display text-2xl font-bold text-[var(--aa-text)] mt-0.5">{winner}</div>
          </div>
        )}
      </div>

      <div className="lg:col-span-5 rounded-2xl border border-[var(--aa-border)] bg-[var(--aa-surface)] p-5 space-y-4 text-xs">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!newOpt.trim()) return;
            setOptions((p) => [...p, newOpt.trim()]);
            setNewOpt('');
          }}
          className="flex gap-2"
        >
          <input className={`${wbInputCls} flex-1`} value={newOpt} onChange={(e) => setNewOpt(e.target.value)} placeholder="Add option..." />
          <button type="submit" className={wbBtnPrimaryCls}>
            <Plus className="w-4 h-4" />
          </button>
        </form>

        <div className="space-y-1.5 max-h-80 overflow-y-auto pr-1">
          {options.map((opt, i) => (
            <div key={`${opt}-${i}`} className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-[var(--aa-border)]">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: WHEEL_COLORS[i % WHEEL_COLORS.length] }} />
                <span className="truncate text-[var(--aa-text)]">{opt}</span>
              </div>
              <button
                type="button"
                onClick={() => setOptions((p) => p.filter((_, idx) => idx !== i))}
                className="text-[var(--aa-muted)] hover:text-rose-500 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* =====================================================================
 * WCAG COLOR CONTRAST & ACCESSIBILITY STUDIO
 * ===================================================================== */

function relLum(hex: string): number {
  const c = hex.replace('#', '');
  const full = c.length === 3 ? c.split('').map((x) => x + x).join('') : c;
  const rgb = [0, 2, 4].map((i) => {
    const v = parseInt(full.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}

export function ColorContrastStudio() {
  const [fg, setFg] = useState('#F8F7FF');
  const [bg, setBg] = useState('#090811');
  const [copied, setCopied] = useState(false);

  const ratio = useMemo(() => {
    const l1 = relLum(fg);
    const l2 = relLum(bg);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }, [fg, bg]);

  const checks = [
    { label: 'AA Normal Text (4.5:1)', pass: ratio >= 4.5 },
    { label: 'AAA Normal Text (7.0:1)', pass: ratio >= 7.0 },
    { label: 'AA Large Text (3.0:1)', pass: ratio >= 3.0 },
    { label: 'AAA Large Text (4.5:1)', pass: ratio >= 4.5 },
  ];

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {[
          { label: 'Foreground (Text)', value: fg, set: setFg },
          { label: 'Background', value: bg, set: setBg },
        ].map((item) => (
          <div key={item.label} className="rounded-2xl border border-[var(--aa-border)] bg-[var(--aa-surface)] p-4 flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-medium text-[var(--aa-text)]">{item.label}</div>
              <input
                value={item.value}
                onChange={(e) => item.set(e.target.value)}
                className="font-mono text-sm uppercase bg-transparent text-[var(--aa-muted)] outline-none mt-0.5 w-28"
              />
            </div>
            <input type="color" value={/^#[0-9a-fA-F]{6}$/.test(item.value) ? item.value : '#7654F6'} onChange={(e) => item.set(e.target.value)} className="w-12 h-10 rounded-lg cursor-pointer bg-transparent" />
          </div>
        ))}
      </div>

      <div className="rounded-2xl border border-[var(--aa-border)] p-8 sm:p-10 space-y-3" style={{ backgroundColor: bg, color: fg }}>
        <div className="font-display text-3xl sm:text-4xl font-bold">Accessible Typography Preview</div>
        <p className="text-sm leading-relaxed max-w-xl opacity-90">
          Good color contrast ensures every reader can scan interfaces comfortably on bright mobile screens, dim laptops, and high-DPI displays.
        </p>
        <div className="pt-2">
          <button type="button" onClick={() => { const t = fg; setFg(bg); setBg(t); }} className="px-4 py-2 rounded-lg text-xs font-semibold border border-current cursor-pointer">
            Swap Foreground &amp; Background
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-[var(--aa-border)] bg-[var(--aa-surface)] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
        <div>
          <div className="text-xs text-[var(--aa-muted)]">Contrast Ratio</div>
          <div className="font-display text-4xl font-bold text-[var(--aa-text)] tabular-nums">{ratio.toFixed(2)}:1</div>
        </div>
        <div className="grid grid-cols-2 gap-2.5 text-xs">
          {checks.map((c) => (
            <div
              key={c.label}
              className={`px-3 py-2 rounded-lg border font-medium ${
                c.pass ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300' : 'border-rose-500/30 bg-rose-500/10 text-rose-500'
              }`}
            >
              {c.pass ? 'PASS' : 'FAIL'} · {c.label}
            </div>
          ))}
        </div>
      </div>

      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => {
            navigator.clipboard.writeText(`color: ${fg}; background-color: ${bg};`).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1600);
            }).catch(() => {});
          }}
          className={wbBtnSecondaryCls}
        >
          {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
          {copied ? 'Copied CSS' : 'Copy CSS Pair'}
        </button>
      </div>
    </div>
  );
}

/* =====================================================================
 * TEXT TO SPEECH READER
 * ===================================================================== */

export function TextToSpeechStudio() {
  const [text, setText] = useState(
    'Welcome to AAHORA Technologies — One Platform. Endless Possibilities. Paste any article, note, or script here to listen right in your browser.'
  );
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [voiceName, setVoiceName] = useState('');
  const [rate, setRate] = useState(1);
  const [pitch, setPitch] = useState(1);
  const [speaking, setSpeaking] = useState(false);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const loadVoices = () => {
      const list = window.speechSynthesis?.getVoices() || [];
      setVoices(list);
      if (!voiceName && list.length) {
        const eng = list.find((v) => v.lang.startsWith('en')) || list[0];
        setVoiceName(eng.name);
      }
    };
    loadVoices();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.onvoiceschanged = loadVoices;
    }
    return () => {
      window.speechSynthesis?.cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const supported = typeof window !== 'undefined' && 'speechSynthesis' in window;

  const handlePlay = () => {
    if (!supported || !text.trim()) return;
    if (paused) {
      window.speechSynthesis.resume();
      setPaused(false);
      return;
    }
    window.speechSynthesis.cancel();
    const utt = new SpeechSynthesisUtterance(text);
    const v = voices.find((x) => x.name === voiceName);
    if (v) utt.voice = v;
    utt.rate = rate;
    utt.pitch = pitch;
    utt.onend = () => { setSpeaking(false); setPaused(false); };
    utt.onerror = () => { setSpeaking(false); setPaused(false); };
    window.speechSynthesis.speak(utt);
    setSpeaking(true);
    setPaused(false);
  };

  return (
    <div className="space-y-5 max-w-4xl mx-auto">
      {!supported && (
        <div className="p-4 rounded-xl border border-amber-500/30 bg-amber-500/10 text-xs text-amber-600 dark:text-amber-300">
          Your browser does not support Web Speech synthesis.
        </div>
      )}

      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Paste or type text to read aloud..."
        className="aa-field w-full h-48 p-5 rounded-2xl text-sm leading-relaxed resize-y"
      />

      <div className="rounded-2xl border border-[var(--aa-border)] bg-[var(--aa-surface)] p-5 grid grid-cols-1 md:grid-cols-3 gap-4 items-end text-xs">
        <div className="space-y-1.5">
          <label className="font-medium text-[var(--aa-text)]">Voice</label>
          <select value={voiceName} onChange={(e) => setVoiceName(e.target.value)} className={`${wbSelectCls} w-full`}>
            {voices.map((v) => (
              <option key={v.name} value={v.name}>
                {v.name} ({v.lang})
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <div className="flex justify-between">
            <span className="font-medium text-[var(--aa-text)]">Speed</span>
            <span className="font-mono text-[var(--aa-muted)]">{rate.toFixed(1)}×</span>
          </div>
          <input type="range" min={0.5} max={2} step={0.1} value={rate} onChange={(e) => setRate(Number(e.target.value))} className="w-full accent-[#7654F6]" />
        </div>
        <div className="space-y-1.5">
          <div className="flex justify-between">
            <span className="font-medium text-[var(--aa-text)]">Pitch</span>
            <span className="font-mono text-[var(--aa-muted)]">{pitch.toFixed(1)}</span>
          </div>
          <input type="range" min={0.5} max={1.8} step={0.1} value={pitch} onChange={(e) => setPitch(Number(e.target.value))} className="w-full accent-[#7654F6]" />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <button type="button" onClick={handlePlay} disabled={!supported || !text.trim()} className={wbBtnPrimaryCls}>
          {speaking && !paused ? <Volume2 className="w-4 h-4 animate-pulse" /> : <Play className="w-4 h-4" />}
          {paused ? 'Resume' : speaking ? 'Restart' : 'Read Aloud'}
        </button>
        {speaking && !paused && (
          <button
            type="button"
            onClick={() => {
              window.speechSynthesis.pause();
              setPaused(true);
            }}
            className={wbBtnSecondaryCls}
          >
            <Pause className="w-4 h-4" /> Pause
          </button>
        )}
        {speaking && (
          <button
            type="button"
            onClick={() => {
              window.speechSynthesis.cancel();
              setSpeaking(false);
              setPaused(false);
            }}
            className={wbBtnSecondaryCls}
          >
            <Square className="w-3.5 h-3.5 fill-current" /> Stop
          </button>
        )}
      </div>
    </div>
  );
}
