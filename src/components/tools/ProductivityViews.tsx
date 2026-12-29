import { useEffect, useMemo, useState } from 'react';
import { Download, Plus, Trash2 } from 'lucide-react';
import { downloadText, hexToRgb, hslToHex, rgbToHsl } from '../../lib/devUtils';
import { CopyButton } from './DevToolViews';
import {
  WorkbenchCopyButton,
  WorkbenchEditorPane,
  wbBtnPrimaryCls,
  wbBtnSecondaryCls,
  wbInputCls,
  wbSelectCls,
} from './WorkbenchPrimitives';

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
      <WorkbenchEditorPane
        label="Scratchpad Notes"
        formatTag="AUTOSAVED"
        value={note}
        onChange={setNote}
        mono={false}
        heightClass="h-[420px]"
        downloadName="aahora-notes.md"
        headerExtra={
          <button
            type="button"
            onClick={() => downloadText(note, 'aahora-notes.md')}
            className="aa-btn-secondary h-7 px-2.5 rounded-lg text-[11px] inline-flex items-center gap-1 cursor-pointer"
          >
            <Download className="w-3 h-3" /> .md
          </button>
        }
      />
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
      <div className="aa-output-card rounded-2xl p-3 flex gap-2.5">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && add()}
          placeholder="Add task item..."
          className={`${wbInputCls} flex-1`}
        />
        <button type="button" onClick={add} className={`${wbBtnPrimaryCls} px-4`}>
          <Plus className="w-4 h-4" /> Add
        </button>
      </div>
      <div className="aa-output-card rounded-2xl divide-y divide-[var(--aa-border)] overflow-hidden">
        {items.length === 0 ? (
          <div className="p-8 text-center text-xs text-[var(--aa-subtle)]">No items yet. Add your first task above.</div>
        ) : (
          items.map((item) => (
            <div key={item.id} className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-[var(--aa-hover)]">
              <label className="flex items-center gap-3 flex-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={item.done}
                  onChange={() => setItems((p) => p.map((x) => x.id === item.id ? { ...x, done: !x.done } : x))}
                  className="accent-[#7654F6] w-4 h-4"
                />
                <span className={`text-sm ${item.done ? 'line-through text-[var(--aa-subtle)]' : 'text-[var(--aa-text)]'}`}>{item.text}</span>
              </label>
              <button
                type="button"
                onClick={() => setItems((p) => p.filter((x) => x.id !== item.id))}
                className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/15 cursor-pointer transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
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
      <div className="aa-output-card rounded-2xl p-3 inline-flex">
        <input type="datetime-local" value={dateTime} onChange={(e) => setDateTime(e.target.value)} className={wbInputCls} />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {zones.map((tz) => (
          <div key={tz} className="aa-output-card p-4 rounded-2xl">
            <div className="text-[11px] font-medium text-[var(--aa-muted)]">{tz}</div>
            <div className="font-mono text-sm font-semibold text-[var(--aa-text)] tabular-nums mt-1">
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
    if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return null;
    return Math.round((b.getTime() - a.getTime()) / (1000 * 60 * 60 * 24));
  }, [start, end]);

  return (
    <div className="space-y-4 max-w-lg">
      <div className="aa-output-card rounded-2xl p-4 grid grid-cols-2 gap-3">
        <div>
          <label className="text-xs font-medium text-[var(--aa-muted)] block mb-1.5">Start Date</label>
          <input type="date" value={start} onChange={(e) => setStart(e.target.value)} className={`${wbInputCls} w-full`} />
        </div>
        <div>
          <label className="text-xs font-medium text-[var(--aa-muted)] block mb-1.5">End Date</label>
          <input type="date" value={end} onChange={(e) => setEnd(e.target.value)} className={`${wbInputCls} w-full`} />
        </div>
      </div>
      <div className="grid grid-cols-3 gap-3">
        {[
          ['Days', diffDays === null ? '-' : Math.abs(diffDays)],
          ['Weeks', diffDays === null ? '-' : (Math.abs(diffDays) / 7).toFixed(1)],
          ['Months', diffDays === null ? '-' : (Math.abs(diffDays) / 30.4375).toFixed(1)],
        ].map(([k, v]) => (
          <div key={String(k)} className="aa-output-card p-4 rounded-2xl">
            <div className="text-[11px] font-medium text-[var(--aa-muted)]">{k}</div>
            <div className="font-display text-2xl font-bold text-[var(--aa-text)] tabular-nums mt-1">{v}</div>
          </div>
        ))}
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
    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
      <div className="aa-output-card p-5 rounded-2xl space-y-4">
        <h3 className="font-display text-sm font-semibold text-[var(--aa-text)]">What is X% of Y?</h3>
        <div className="flex flex-wrap gap-2.5 items-center">
          <input type="number" value={a} onChange={(e) => setA(Number(e.target.value))} className={`${wbInputCls} w-24 tabular-nums font-mono`} />
          <span className="text-xs text-[var(--aa-muted)]">% of</span>
          <input type="number" value={b} onChange={(e) => setB(Number(e.target.value))} className={`${wbInputCls} w-28 tabular-nums font-mono`} />
        </div>
        <div className="font-display text-4xl font-bold tabular-nums text-[var(--aa-primary)]">{((a / 100) * b).toFixed(2)}</div>
      </div>

      <div className="aa-output-card p-5 rounded-2xl space-y-4">
        <h3 className="font-display text-sm font-semibold text-[var(--aa-text)]">Percentage Change</h3>
        <div className="flex flex-wrap gap-2.5 items-center">
          <input type="number" value={from} onChange={(e) => setFrom(Number(e.target.value))} className={`${wbInputCls} w-24 tabular-nums font-mono`} />
          <span className="text-xs text-[var(--aa-muted)]">→</span>
          <input type="number" value={to} onChange={(e) => setTo(Number(e.target.value))} className={`${wbInputCls} w-24 tabular-nums font-mono`} />
        </div>
        <div className="font-display text-4xl font-bold tabular-nums text-sky-700 dark:text-[#38BDF8]">{from ? `${(((to - from) / Math.abs(from)) * 100).toFixed(2)}%` : '-'}</div>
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
      <div className="aa-output-card rounded-2xl p-3 flex flex-wrap items-center gap-3">
        <div className="flex flex-wrap gap-2">
          {(['length', 'weight', 'temp'] as const).map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => { setGroup(g); setUnit(g === 'length' ? 'km' : g === 'weight' ? 'kg' : 'C'); }}
              className={`h-9 px-3.5 rounded-xl text-xs font-semibold capitalize cursor-pointer ${
                group === g ? 'aa-btn-primary' : 'aa-btn-secondary'
              }`}
            >
              {g}
            </button>
          ))}
        </div>
        <input type="number" value={val} onChange={(e) => setVal(Number(e.target.value))} className={`${wbInputCls} w-32 font-mono tabular-nums`} />
        <select value={unit} onChange={(e) => setUnit(e.target.value)} className={wbSelectCls}>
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
                <div key={k} className="aa-output-card p-4 rounded-2xl">
                  <div className="text-[11px] text-[var(--aa-muted)]">{k}</div>
                  <div className="font-mono font-semibold text-[var(--aa-text)] tabular-nums mt-1">{v}</div>
                </div>
              ));
            })()
          : Object.entries(activeMap).map(([k, mult]) => (
              <div key={k} className="aa-output-card p-4 rounded-2xl">
                <div className="text-[11px] text-[var(--aa-muted)]">{k}</div>
                <div className="font-mono font-semibold text-[var(--aa-text)] tabular-nums mt-1">{(base / mult).toLocaleString(undefined, { maximumFractionDigits: 4 })}</div>
              </div>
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
      <div className="aa-output-card rounded-2xl p-3 inline-flex items-center gap-3">
        <input type="color" value={seed} onChange={(e) => setSeed(e.target.value)} className="h-10 w-14 rounded-xl cursor-pointer bg-transparent border border-[var(--aa-border)]" />
        <input value={seed} onChange={(e) => setSeed(e.target.value)} className={`${wbInputCls} w-36 font-mono`} />
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {swatches.map((sw) => (
          <div key={sw.label} className="aa-output-card rounded-2xl overflow-hidden">
            <div className="h-24" style={{ backgroundColor: sw.hex }} />
            <div className="p-3 space-y-2">
              <div className="text-[11px] text-[var(--aa-muted)]">{sw.label}</div>
              <div className="font-mono text-xs text-[var(--aa-text)] font-semibold">{sw.hex}</div>
              <WorkbenchCopyButton text={sw.hex} label="Copy" compact />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function UtmView() {
  const [base, setBase] = useState('https://aahora.ahsanali.bond/pdf-studio');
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
      <div className="aa-output-card rounded-2xl p-4 space-y-3">
        <input value={base} onChange={(e) => setBase(e.target.value)} placeholder="Website URL" className={`${wbInputCls} w-full font-mono`} />
        <div className="grid sm:grid-cols-2 gap-3">
          <input value={source} onChange={(e) => setSource(e.target.value)} placeholder="utm_source" className={wbInputCls} />
          <input value={medium} onChange={(e) => setMedium(e.target.value)} placeholder="utm_medium" className={wbInputCls} />
          <input value={campaign} onChange={(e) => setCampaign(e.target.value)} placeholder="utm_campaign" className={wbInputCls} />
          <input value={content} onChange={(e) => setContent(e.target.value)} placeholder="utm_content (optional)" className={wbInputCls} />
        </div>
      </div>
      {built && (
        <WorkbenchEditorPane label="Generated Campaign URL" formatTag="UTM" value={built} readOnly heightClass="h-24" />
      )}
    </div>
  );
}

function InvoiceView() {
  const [prefix, setPrefix] = useState('AA-2026');
  const [startNum, setStartNum] = useState(1001);
  const [count, setCount] = useState(10);
  const [pad, setPad] = useState(4);
  const list = Array.from({ length: Math.max(1, Math.min(50, count)) }, (_, i) => `${prefix}-${String(startNum + i).padStart(pad, '0')}`);

  return (
    <div className="space-y-4">
      <div className="aa-output-card rounded-2xl p-3 flex flex-wrap gap-2.5 items-center">
        <input value={prefix} onChange={(e) => setPrefix(e.target.value)} placeholder="Prefix" className={`${wbInputCls} w-36 font-mono`} />
        <input type="number" value={startNum} onChange={(e) => setStartNum(Number(e.target.value))} placeholder="Start #" className={`${wbInputCls} w-28 font-mono tabular-nums`} />
        <input type="number" min={1} max={50} value={count} onChange={(e) => setCount(Number(e.target.value))} className={`${wbInputCls} w-24 font-mono tabular-nums`} />
        <input type="number" min={2} max={8} value={pad} onChange={(e) => setPad(Number(e.target.value))} className={`${wbInputCls} w-24 font-mono tabular-nums`} />
        <button type="button" onClick={() => downloadText(list.join('\n'), 'invoice-numbers.txt')} className={wbBtnSecondaryCls}>
          <Download className="w-3.5 h-3.5" /> Export
        </button>
      </div>
      <WorkbenchEditorPane
        label="Generated Sequence"
        formatTag={`${list.length} IDS`}
        value={list.join('\n')}
        readOnly
        heightClass="h-64"
        showLineNumbers
        downloadName="invoice-numbers.txt"
      />
    </div>
  );
}
