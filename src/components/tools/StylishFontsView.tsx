import { useMemo, useState } from 'react';
import { Check, Copy, Search, Sparkles } from 'lucide-react';
import { wbInputCls } from './WorkbenchPrimitives';

interface FontStyleDef {
  id: string;
  label: string;
  category: 'clean' | 'script' | 'decorative' | 'symbol';
  transform: (text: string) => string;
}

const UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const LOWER = 'abcdefghijklmnopqrstuvwxyz';
const DIGITS = '0123456789';

function mapChars(text: string, upperArr: string[], lowerArr: string[], digitArr?: string[]): string {
  return [...text]
    .map((ch) => {
      const u = UPPER.indexOf(ch);
      if (u !== -1 && upperArr[u]) return upperArr[u];
      const l = LOWER.indexOf(ch);
      if (l !== -1 && lowerArr[l]) return lowerArr[l];
      if (digitArr) {
        const d = DIGITS.indexOf(ch);
        if (d !== -1 && digitArr[d]) return digitArr[d];
      }
      return ch;
    })
    .join('');
}

function rangeChars(start: number, count: number): string[] {
  return Array.from({ length: count }, (_, i) => String.fromCodePoint(start + i));
}

const SMALL_CAPS_LOWER = [
  'ᴀ', 'ʙ', 'ᴄ', 'ᴅ', 'ᴇ', 'ꜰ', 'ɢ', 'ʜ', 'ɪ', 'ᴊ', 'ᴋ', 'ʟ', 'ᴍ',
  'ɴ', 'ᴏ', 'ᴘ', 'ǫ', 'ʀ', 's', 'ᴛ', 'ᴜ', 'ᴠ', 'ᴡ', 'x', 'ʏ', 'ᴢ',
];

const FLIP_MAP: Record<string, string> = {
  a: 'ɐ', b: 'q', c: 'ɔ', d: 'p', e: 'ǝ', f: 'ɟ', g: 'ƃ', h: 'ɥ', i: 'ı', j: 'ɾ', k: 'ʞ', l: 'ן', m: 'ɯ',
  n: 'u', o: 'o', p: 'd', q: 'b', r: 'ɹ', s: 's', t: 'ʇ', u: 'n', v: 'ʌ', w: 'ʍ', x: 'x', y: 'ʎ', z: 'z',
  A: '∀', B: '𐐒', C: 'Ɔ', D: 'ᗡ', E: 'Ǝ', F: 'Ⅎ', G: 'פ', H: 'H', I: 'I', J: 'ſ', K: 'ʞ', L: '˥', M: 'W',
  N: 'N', O: 'O', P: 'Ԁ', Q: 'Ό', R: 'ᴚ', S: 'S', T: '⊥', U: '∩', V: 'Λ', W: 'M', X: 'X', Y: '⅄', Z: 'Z',
};

const SCRIPT_UPPER = ['𝒜', 'ℬ', '𝒞', '𝒟', 'ℰ', 'ℱ', '𝒢', 'ℋ', 'ℐ', '𝒥', '𝒦', 'ℒ', 'ℳ', '𝒩', '𝒪', '𝒫', '𝒬', 'ℛ', '𝒮', '𝒯', '𝒰', '𝒱', '𝒲', '𝒳', '𝒴', '𝒵'];
const SCRIPT_LOWER = ['𝒶', '𝒷', '𝒸', '𝒹', 'ℯ', '𝒻', 'ℊ', '𝒽', '𝒾', '𝒿', '𝓀', '𝓁', '𝓂', '𝓃', 'ℴ', '𝓅', '𝓆', '𝓇', '𝓈', '𝓉', '𝓊', '𝓋', '𝓌', '𝓍', '𝓎', '𝓏'];
const FRAKTUR_UPPER = ['𝔄', '𝔅', 'ℭ', '𝔇', '𝔈', '𝔉', '𝔊', 'ℌ', 'ℑ', '𝔍', '𝔎', '𝔏', '𝔐', '𝔑', '𝔒', '𝔓', '𝔔', 'ℜ', '𝔖', '𝔗', '𝔘', '𝔙', '𝔚', '𝔛', '𝔜', 'ℨ'];
const DOUBLE_UPPER = ['𝔸', '𝔹', 'ℂ', '𝔻', '𝔼', '𝔽', '𝔾', 'ℍ', '𝕀', '𝕁', '𝕂', '𝕃', '𝕄', 'ℕ', '𝕆', 'ℙ', 'ℚ', 'ℝ', '𝕊', '𝕋', '𝕌', '𝕍', '𝕎', '𝕏', '𝕐', 'ℤ'];
const ITALIC_LOWER = ['𝑎', '𝑏', '𝑐', '𝑑', '𝑒', '𝑓', '𝑔', 'ℎ', '𝑖', '𝑗', '𝑘', '𝑙', '𝑚', '𝑛', '𝑜', '𝑝', '𝑞', '𝑟', '𝑠', '𝑡', '𝑢', '𝑣', '𝑤', '𝑥', '𝑦', '𝑧'];

const FONT_STYLES: FontStyleDef[] = [
  { id: 'bold-sans', label: 'Bold Sans', category: 'clean', transform: (t) => mapChars(t, rangeChars(0x1d5d4, 26), rangeChars(0x1d5ee, 26), rangeChars(0x1d7ec, 10)) },
  { id: 'bold-serif', label: 'Bold Serif', category: 'clean', transform: (t) => mapChars(t, rangeChars(0x1d400, 26), rangeChars(0x1d41a, 26), rangeChars(0x1d7ce, 10)) },
  { id: 'italic-sans', label: 'Italic Sans', category: 'clean', transform: (t) => mapChars(t, rangeChars(0x1d608, 26), rangeChars(0x1d622, 26)) },
  { id: 'bold-italic-sans', label: 'Bold Italic', category: 'clean', transform: (t) => mapChars(t, rangeChars(0x1d63c, 26), rangeChars(0x1d656, 26)) },
  { id: 'italic-serif', label: 'Classic Italic', category: 'clean', transform: (t) => mapChars(t, rangeChars(0x1d434, 26), ITALIC_LOWER) },
  { id: 'mono', label: 'Typewriter Mono', category: 'clean', transform: (t) => mapChars(t, rangeChars(0x1d670, 26), rangeChars(0x1d68a, 26), rangeChars(0x1d7f6, 10)) },
  { id: 'small-caps', label: 'Small Caps', category: 'clean', transform: (t) => mapChars(t, [...UPPER], SMALL_CAPS_LOWER) },
  { id: 'script', label: 'Cursive Script', category: 'script', transform: (t) => mapChars(t, SCRIPT_UPPER, SCRIPT_LOWER) },
  { id: 'bold-script', label: 'Bold Cursive', category: 'script', transform: (t) => mapChars(t, rangeChars(0x1d4d0, 26), rangeChars(0x1d4ea, 26)) },
  { id: 'fraktur', label: 'Gothic Fraktur', category: 'script', transform: (t) => mapChars(t, FRAKTUR_UPPER, rangeChars(0x1d51e, 26)) },
  { id: 'bold-fraktur', label: 'Bold Gothic', category: 'script', transform: (t) => mapChars(t, rangeChars(0x1d56c, 26), rangeChars(0x1d586, 26)) },
  { id: 'double-struck', label: 'Double Struck', category: 'decorative', transform: (t) => mapChars(t, DOUBLE_UPPER, rangeChars(0x1d552, 26), rangeChars(0x1d7d8, 10)) },
  { id: 'circled', label: 'Bubble Circled', category: 'decorative', transform: (t) => mapChars(t, rangeChars(0x24b6, 26), rangeChars(0x24d0, 26), ['⓪', ...rangeChars(0x2460, 9)]) },
  { id: 'filled-circle', label: 'Dark Bubble', category: 'decorative', transform: (t) => mapChars(t.toUpperCase(), rangeChars(0x1f150, 26), rangeChars(0x1f150, 26)) },
  { id: 'squared', label: 'Boxed Square', category: 'decorative', transform: (t) => mapChars(t.toUpperCase(), rangeChars(0x1f130, 26), rangeChars(0x1f130, 26)) },
  { id: 'dark-squared', label: 'Solid Boxed', category: 'decorative', transform: (t) => mapChars(t.toUpperCase(), rangeChars(0x1f170, 26), rangeChars(0x1f170, 26)) },
  { id: 'fullwidth', label: 'Aesthetic Wide', category: 'decorative', transform: (t) => [...t].map((c) => { const code = c.charCodeAt(0); return code >= 33 && code <= 126 ? String.fromCharCode(code + 0xfee0) : c === ' ' ? '　' : c; }).join('') },
  { id: 'spaced', label: 'Vaporwave Spaced', category: 'decorative', transform: (t) => [...t].join(' ') },
  { id: 'strikethrough', label: 'Strikethrough', category: 'symbol', transform: (t) => [...t].map((c) => (c === ' ' ? ' ' : c + '\u0336')).join('') },
  { id: 'underline', label: 'Underlined', category: 'symbol', transform: (t) => [...t].map((c) => (c === ' ' ? ' ' : c + '\u0332')).join('') },
  { id: 'sparkles', label: 'Sparkle Bio Frame', category: 'symbol', transform: (t) => `✦ ${mapChars(t, rangeChars(0x1d5d4, 26), rangeChars(0x1d5ee, 26))} ✦` },
  { id: 'brackets', label: 'Minimal Brackets', category: 'symbol', transform: (t) => `『 ${mapChars(t, [...UPPER], SMALL_CAPS_LOWER)} 』` },
  { id: 'upside-down', label: 'Upside Down', category: 'symbol', transform: (t) => [...t].reverse().map((c) => FLIP_MAP[c] || c).join('') },
  { id: 'arrows', label: 'Gaming Tag Style', category: 'symbol', transform: (t) => `꧁ ${mapChars(t, rangeChars(0x1d4d0, 26), rangeChars(0x1d4ea, 26))} ꧂` },
];

export function StylishFontsView() {
  const [text, setText] = useState('AAHORA Studio');
  const [category, setCategory] = useState<'all' | FontStyleDef['category']>('all');
  const [query, setQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    return FONT_STYLES.filter((f) => {
      if (category !== 'all' && f.category !== category) return false;
      if (q && !f.label.toLowerCase().includes(q)) return false;
      return true;
    }).map((f) => ({ ...f, output: f.transform(text || 'AAHORA Studio') }));
  }, [text, category, query]);

  const handleCopy = (id: string, value: string) => {
    navigator.clipboard
      .writeText(value)
      .then(() => {
        setCopiedId(id);
        setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1600);
      })
      .catch(() => {});
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-[var(--aa-border)] bg-[var(--aa-surface)] p-5 space-y-4">
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-[var(--aa-text)]">Type your name, bio, or gaming tag</label>
          <input
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Enter text to convert into stylish Unicode fonts..."
            className={`${wbInputCls} w-full text-base h-12`}
            maxLength={120}
          />
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5 text-xs">
            {([
              { id: 'all', label: `All (${FONT_STYLES.length})` },
              { id: 'clean', label: 'Clean' },
              { id: 'script', label: 'Cursive & Gothic' },
              { id: 'decorative', label: 'Bubbles & Boxed' },
              { id: 'symbol', label: 'Symbols' },
            ] as const).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCategory(tab.id)}
                className={`px-3 py-1.5 rounded-lg border cursor-pointer transition-colors ${
                  category === tab.id
                    ? 'border-[var(--aa-primary)] bg-[var(--aa-primary)]/12 text-[var(--aa-primary)] font-medium'
                    : 'border-[var(--aa-border)] text-[var(--aa-muted)] hover:text-[var(--aa-text)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-52">
            <Search className="w-3.5 h-3.5 text-[var(--aa-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter styles..."
              className={`${wbInputCls} w-full pl-8 h-9 text-xs`}
            />
          </div>
        </div>
      </div>

      {/* Results List */}
      <div className="divide-y divide-[var(--aa-border)] rounded-2xl border border-[var(--aa-border)] bg-[var(--aa-surface)] overflow-hidden">
        {items.length === 0 ? (
          <div className="p-8 text-center text-xs text-[var(--aa-muted)]">No font styles match your filter.</div>
        ) : (
          items.map((item) => {
            const copied = copiedId === item.id;
            return (
              <div
                key={item.id}
                className="flex items-center justify-between gap-4 px-5 py-4 hover:bg-[var(--aa-hover)] transition-colors"
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="text-[11px] font-medium text-[var(--aa-muted)] flex items-center gap-1.5">
                    <Sparkles className="w-3 h-3 text-[var(--aa-primary)] opacity-70" />
                    {item.label}
                  </div>
                  <div className="text-lg sm:text-xl text-[var(--aa-text)] break-all leading-relaxed select-all">
                    {item.output}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy(item.id, item.output)}
                  className={`h-9 px-3.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-all ${
                    copied
                      ? 'border-emerald-500/40 bg-emerald-500/12 text-emerald-600 dark:text-emerald-300'
                      : 'border-[var(--aa-border)] bg-[var(--aa-bg-secondary)] text-[var(--aa-text)] hover:border-[var(--aa-primary)]'
                  }`}
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
