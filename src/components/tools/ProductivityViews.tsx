import { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { downloadText, hexToRgb, hslToHex, rgbToHsl } from '../../lib/devUtils';
import { CopyButton } from './DevToolViews';

export function ProductivityToolView({ toolId }: { toolId: string }) {
  if (toolId === 'notes-workspace') return <NotesView />;
  if (toolId === 'checklist-maker') return <ChecklistView />;
  if (toolId === 'timezone-converter') return <TimezoneView />;
  if (toolId === 'date-calculator') return <DateCalcView />;
  if (toolId === 'percentage-calculator') return <PercentView />;
  if (toolId === 'unit-converter') return <UnitView />;
  if (toolId === 'color-palette') return <PaletteView />;
  if (toolId === 'utm-builder') return <UtmView />;
  return <InvoiceView />;
}

function NotesView() {
  const [note, setNote] = useState(() => localStorage.getItem('tn-scratch-note') || '# Workspace Notes\n\nSaved automatically in browser storage.');
  useEffect(() => { localStorage.setItem('tn-scratch-note', note); }, [note]);
  return (
    <div className="space-y-3">
      <div className="flex justify-between items-center text-xs text-slate-500">
        <span>Autosaved in browser</span>
        <div className="flex gap-2">
          <CopyButton text={note} />
          <button onClick={() => downloadText(note, 'aahora-notes.md')} className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer">Export .md</button>
        </div>
      </div>
      <textarea value={note} onChange={(e) => setNote(e.target.value)} className="w-full h-96 p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] text-sm leading-relaxed" />
    </div>
  );
}

function ChecklistView() {
  const [items, setItems] = useState<Array<{ id: string; text: string; done: boolean }>>(() => {
    try { return JSON.parse(localStorage.getItem('tn-checklist') || '[]'); } catch { return []; }
  });
  const [draft, setDraft] = useState('');

  useEffect(() => { localStorage.setItem('tn-checklist', JSON.stringify(items)); }, [items]);

  const add = () => {
    if (!draft.trim()) return;
    setItems((p) => [...p, { id: crypto.randomUUID(), text: draft.trim(), done: false }]);
    setDraft('');
  };

  const mdList = items.map((i) => `- [${i.done ? 'x' : ' '}] ${i.text}`).join('\n');

  return (
    <div className="space-y-4 max-w-xl">
      <div className="flex gap-2">
        <input value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} placeholder="Add task item..." className="flex-1 h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] text-sm" />
        <button onClick={add} className="inline-flex items-center gap-1 px-4 h-10 rounded-lg bg-[#7654F6] text-white text-sm font-medium cursor-pointer"><Plus className="w-4 h-4" /> Add</button>
      </div>
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] divide-y divide-slate-100 dark:divide-slate-800">
        {items.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">No items yet. Add your first task above.</div>
        ) : (
          items.map((item) => (
            <div key={item.id} className="px-4 py-2.5 flex items-center justify-between gap-3">
              <label className="flex items-center gap-3 flex-1 cursor-pointer">
                <input type="checkbox" checked={item.done} onChange={() => setItems((p) => p.map((x) => x.id === item.id ? { ...x, done: !x.done } : x))} />
                <span className={`text-sm ${item.done ? 'line-through text-slate-400' : ''}`}>{item.text}</span>
              </label>
              <button onClick={() => setItems((p) => p.filter((x) => x.id !== item.id))} className="text-red-500 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
            </div>
          ))
        )}
      </div>
      {items.length > 0 && <CopyButton text={mdList} label="Copy Markdown Checklist" />}
    </div>
  );
}

function TimezoneView() {
  const [dateTime, setDateTime] = useState(() => new Date().toISOString().slice(0, 16));
  const zones = ['UTC', 'Asia/Karachi', 'Asia/Dubai', 'Europe/London', 'Europe/Berlin', 'America/New_York', 'America/Los_Angeles', 'Asia/Tokyo'];
  const baseDate = new Date(dateTime);
  const valid = !Number.isNaN(baseDate.getTime());

  return (
    <div className="space-y-4">
      <input type="datetime-local" value={dateTime} onChange={(e) => setDateTime(e.target.value)} className="h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] text-sm" />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {zones.map((tz) => (
          <div key={tz} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]">
            <div className="text-xs text-slate-500">{tz}</div>
            <div className="font-mono text-sm font-semibold tabular-nums mt-1">
              {valid
                ? new Intl.DateTimeFormat('en-GB', {
                    timeZone: tz,
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  }).format(baseDate)
                : '-'}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function DateCalcView() {
  const [start, setStart] = useState('2026-01-01');
  const [end, setEnd] = useState('2026-12-27');
  const diffDays = useMemo(() => {
    const a = new Date(start);
    const b = new Date(end);
    return Math.round((b.getTime() - a.getTime()) / (1000 * 60 * 60 * 24));
  }, [start, end]);

  return (
    <div className="space-y-4 max-w-lg">
      <div className="grid grid-cols-2 gap-3">
        <div><label className="text-xs text-slate-500 block mb-1">Start Date</label><input type="date" value={start} onChange={(e) => setStart(e.target.value)} className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] text-sm" /></div>
        <div><label className="text-xs text-slate-500 block mb-1">End Date</label><input type="date" value={end} onChange={(e) => setEnd(e.target.value)} className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] text-sm" /></div>
      </div>
      <div className="grid grid-cols-3 gap-3">
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]"><div className="text-xs text-slate-500">Days</div><div className="font-display text-2xl font-bold tabular-nums">{Math.abs(diffDays)}</div></div>
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]"><div className="text-xs text-slate-500">Weeks</div><div className="font-display text-2xl font-bold tabular-nums">{(Math.abs(diffDays) / 7).toFixed(1)}</div></div>
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]"><div className="text-xs text-slate-500">Months</div><div className="font-display text-2xl font-bold tabular-nums">{(Math.abs(diffDays) / 30.4375).toFixed(1)}</div></div>
      </div>
    </div>
  );
}

function PercentView() {
  const [a, setA] = useState(15);
  const [b, setB] = useState(240);
  const [from, setFrom] = useState(100);
  const [to, setTo] = useState(135);
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
      <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-3">
        <h3 className="font-display text-sm font-semibold">What is X% of Y?</h3>
        <div className="flex gap-2 items-center">
          <input type="number" value={a} onChange={(e) => setA(Number(e.target.value))} className="w-24 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0E18] text-sm tabular-nums" />
          <span className="text-xs text-slate-500">% of</span>
          <input type="number" value={b} onChange={(e) => setB(Number(e.target.value))} className="w-28 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0E18] text-sm tabular-nums" />
        </div>
        <div className="font-display text-3xl font-bold tabular-nums text-[#7654F6] dark:text-[#A78BFA]">{((a / 100) * b).toFixed(2)}</div>
      </div>

      <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-3">
        <h3 className="font-display text-sm font-semibold">Percentage Change</h3>
        <div className="flex gap-2 items-center">
          <input type="number" value={from} onChange={(e) => setFrom(Number(e.target.value))} className="w-24 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0E18] text-sm tabular-nums" />
          <span className="text-xs text-slate-500">→</span>
          <input type="number" value={to} onChange={(e) => setTo(Number(e.target.value))} className="w-24 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0E18] text-sm tabular-nums" />
        </div>
        <div className="font-display text-3xl font-bold tabular-nums text-[#38BDF8]">{from ? `${(((to - from) / Math.abs(from)) * 100).toFixed(2)}%` : '-'}</div>
      </div>
    </div>
  );
}

function UnitView() {
  const [group, setGroup] = useState<'length' | 'weight' | 'temp'>('length');
  const [val, setVal] = useState(10);
  const lengthUnits: Record<string, number> = { m: 1, km: 1000, cm: 0.01, mm: 0.001, in: 0.0254, ft: 0.3048, mi: 1609.344 };
  const weightUnits: Record<string, number> = { kg: 1, g: 0.001, mg: 1e-6, lb: 0.453592, oz: 0.0283495 };
  const [unit, setUnit] = useState('km');

  const activeMap = group === 'length' ? lengthUnits : weightUnits;
  const base = val * (activeMap[unit] || 1);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {(['length', 'weight', 'temp'] as const).map((g) => (
          <button key={g} onClick={() => { setGroup(g); setUnit(g === 'length' ? 'km' : g === 'weight' ? 'kg' : 'C'); }} className={`px-3 py-1.5 rounded-lg text-xs border capitalize cursor-pointer ${group === g ? 'bg-[#7654F6] text-white border-[#7654F6]' : 'border-slate-200 dark:border-slate-800'}`}>{g}</button>
        ))}
      </div>
      <div className="flex gap-3">
        <input type="number" value={val} onChange={(e) => setVal(Number(e.target.value))} className="w-36 h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] font-mono text-sm tabular-nums" />
        <select value={unit} onChange={(e) => setUnit(e.target.value)} className="h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-sm">
          {group === 'temp' ? ['C', 'F', 'K'].map((u) => <option key={u} value={u}>°{u}</option>) : Object.keys(activeMap).map((u) => <option key={u} value={u}>{u}</option>)}
        </select>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {group === 'temp'
          ? (() => {
              const c = unit === 'C' ? val : unit === 'F' ? ((val - 32) * 5) / 9 : val - 273.15;
              return [
                ['Celsius', `${c.toFixed(2)} °C`],
                ['Fahrenheit', `${((c * 9) / 5 + 32).toFixed(2)} °F`],
                ['Kelvin', `${(c + 273.15).toFixed(2)} K`],
              ].map(([k, v]) => (
                <div key={k} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]"><div className="text-xs text-slate-500">{k}</div><div className="font-mono font-semibold tabular-nums mt-0.5">{v}</div></div>
              ));
            })()
          : Object.entries(activeMap).map(([k, mult]) => (
              <div key={k} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]"><div className="text-xs text-slate-500">{k}</div><div className="font-mono font-semibold tabular-nums mt-0.5">{(base / mult).toLocaleString(undefined, { maximumFractionDigits: 4 })}</div></div>
            ))}
      </div>
    </div>
  );
}

function PaletteView() {
  const [seed, setSeed] = useState('#7654F6');
  const rgb = hexToRgb(seed) || { r: 118, g: 84, b: 246 };
  const hsl = rgbToHsl(rgb.r, rgb.g, rgb.b);
  const swatches = [
    { label: 'Darker', hex: hslToHex(hsl.h, hsl.s, Math.max(15, hsl.l - 22)) },
    { label: 'Base', hex: seed.toUpperCase() },
    { label: 'Analogous -30°', hex: hslToHex(hsl.h - 30, hsl.s, hsl.l) },
    { label: 'Analogous +30°', hex: hslToHex(hsl.h + 30, hsl.s, hsl.l) },
    { label: 'Complementary', hex: hslToHex(hsl.h + 180, hsl.s, hsl.l) },
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <input type="color" value={seed} onChange={(e) => setSeed(e.target.value)} className="h-10 w-14 rounded cursor-pointer" />
        <input value={seed} onChange={(e) => setSeed(e.target.value)} className="w-36 h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] font-mono text-sm" />
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {swatches.map((sw) => (
          <div key={sw.label} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
            <div className="h-24" style={{ backgroundColor: sw.hex }} />
            <div className="p-3 space-y-1.5">
              <div className="text-xs text-slate-500">{sw.label}</div>
              <div className="flex items-center justify-between"><span className="font-mono text-xs">{sw.hex}</span></div>
              <CopyButton text={sw.hex} label="Copy" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function UtmView() {
  const [base, setBase] = useState('https://aahora.app/pdf-studio');
  const [source, setSource] = useState('newsletter');
  const [medium, setMedium] = useState('email');
  const [campaign, setCampaign] = useState('launch_2026');
  const [content, setContent] = useState('');

  const built = useMemo(() => {
    try {
      const u = new URL(base);
      if (source) u.searchParams.set('utm_source', source);
      if (medium) u.searchParams.set('utm_medium', medium);
      if (campaign) u.searchParams.set('utm_campaign', campaign);
      if (content) u.searchParams.set('utm_content', content);
      return u.toString();
    } catch {
      return '';
    }
  }, [base, source, medium, campaign, content]);

  return (
    <div className="space-y-4 max-w-2xl">
      <input value={base} onChange={(e) => setBase(e.target.value)} placeholder="Website URL" className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] text-sm" />
      <div className="grid sm:grid-cols-2 gap-3">
        <input value={source} onChange={(e) => setSource(e.target.value)} placeholder="utm_source" className="h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] text-sm" />
        <input value={medium} onChange={(e) => setMedium(e.target.value)} placeholder="utm_medium" className="h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] text-sm" />
        <input value={campaign} onChange={(e) => setCampaign(e.target.value)} placeholder="utm_campaign" className="h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] text-sm" />
        <input value={content} onChange={(e) => setContent(e.target.value)} placeholder="utm_content (optional)" className="h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] text-sm" />
      </div>
      {built && (
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] flex items-center justify-between gap-3">
          <span className="font-mono text-xs break-all">{built}</span>
          <CopyButton text={built} />
        </div>
      )}
    </div>
  );
}

function InvoiceView() {
  const [prefix, setPrefix] = useState('TN-2026');
  const [startNum, setStartNum] = useState(1001);
  const [count, setCount] = useState(10);
  const [pad, setPad] = useState(4);
  const list = Array.from({ length: Math.max(1, Math.min(50, count)) }, (_, i) => `${prefix}-${String(startNum + i).padStart(pad, '0')}`);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3">
        <input value={prefix} onChange={(e) => setPrefix(e.target.value)} placeholder="Prefix" className="w-36 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] font-mono text-sm" />
        <input type="number" value={startNum} onChange={(e) => setStartNum(Number(e.target.value))} placeholder="Start #" className="w-28 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] font-mono text-sm" />
        <input type="number" min={1} max={50} value={count} onChange={(e) => setCount(Number(e.target.value))} className="w-24 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] font-mono text-sm" />
        <input type="number" min={2} max={8} value={pad} onChange={(e) => setPad(Number(e.target.value))} className="w-24 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] font-mono text-sm" />
        <CopyButton text={list.join('\n')} label="Copy List" />
      </div>
      <textarea readOnly value={list.join('\n')} className="w-full h-56 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] font-mono text-sm tabular-nums" />
    </div>
  );
}
