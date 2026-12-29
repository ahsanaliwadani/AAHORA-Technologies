import { useMemo, useState } from 'react';
import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { Download, Search, Upload } from 'lucide-react';
import Papa from 'papaparse';
import { downloadText } from '../../lib/devUtils';
import {
  WorkbenchAlert,
  WorkbenchEditorPane,
  wbBtnSecondaryCls,
  wbInputSmCls,
} from './WorkbenchPrimitives';

export function TextDataToolView({ toolId }: { toolId: string }) {
  if (
    ['csv-to-json', 'json-to-csv', 'csv-viewer', 'csv-validator', 'csv-to-sql', 'column-extractor', 'json-table-viewer'].includes(toolId)
  ) {
    return <DataToolView toolId={toolId} />;
  }
  return <TextToolView toolId={toolId} />;
}

function TextToolView({ toolId }: { toolId: string }) {
  const [text, setText] = useState(
    'AAHORA gives engineers, analysts, and creators fast online tools.\nAAHORA gives engineers, analysts, and creators fast online tools.\nContact aahora@ahsanali.bond or visit https://aahora.ahsanali.bond for updates.'
  );
  const [findStr, setFindStr] = useState('AAHORA');
  const [replaceStr, setReplaceStr] = useState('Aahora');
  const [useRegex, setUseRegex] = useState(false);
  const [caseSensitive, setCaseSensitive] = useState(true);
  const [sortMode, setSortMode] = useState<'asc' | 'desc' | 'length' | 'reverse'>('asc');
  const [separator, setSeparator] = useState('-');
  const [extractMode, setExtractMode] = useState<'emails' | 'urls' | 'numbers' | 'hashtags'>('emails');

  const stats = useMemo(() => {
    const trimmed = text.trim();
    const words = trimmed ? trimmed.split(/\s+/).length : 0;
    const chars = text.length;
    const charsNoSpaces = text.replace(/\s/g, '').length;
    const sentences = trimmed ? trimmed.split(/[.!?]+/).filter((s) => s.trim()).length : 0;
    const lines = text ? text.split(/\r?\n/).length : 0;
    const paragraphs = trimmed ? trimmed.split(/\n\s*\n/).filter(Boolean).length : 0;
    const readMin = Math.max(1, Math.ceil(words / 225));
    return { words, chars, charsNoSpaces, sentences, lines, paragraphs, readMin };
  }, [text]);

  const toTitleCase = (s: string) => s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
  const toCamel = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-zA-Z0-9]+(.)/g, (_, c) => c.toUpperCase())
      .replace(/^[A-Z]/, (c) => c.toLowerCase());
  const toSnake = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  const toKebab = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

  const regexError = useMemo(() => {
    if (toolId !== 'find-replace' || !useRegex || !findStr) return '';
    try {
      new RegExp(findStr, caseSensitive ? 'g' : 'gi');
      return '';
    } catch (err) {
      return err instanceof Error ? err.message : 'Invalid regular expression.';
    }
  }, [toolId, useRegex, findStr, caseSensitive]);

  const computedOutput = useMemo(() => {
    if (toolId === 'duplicate-lines') {
      const lines = text.split(/\r?\n/);
      const seen = new Set<string>();
      const kept: string[] = [];
      for (const l of lines) {
        const key = caseSensitive ? l : l.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          kept.push(l);
        }
      }
      return kept.join('\n');
    }
    if (toolId === 'sort-lines') {
      const lines = text.split(/\r?\n/).filter((l) => l.length > 0);
      if (sortMode === 'asc') return [...lines].sort((a, b) => a.localeCompare(b)).join('\n');
      if (sortMode === 'desc') return [...lines].sort((a, b) => b.localeCompare(a)).join('\n');
      if (sortMode === 'length') return [...lines].sort((a, b) => a.length - b.length).join('\n');
      return [...lines].reverse().join('\n');
    }
    if (toolId === 'find-replace' && findStr) {
      try {
        const rx = useRegex
          ? new RegExp(findStr, caseSensitive ? 'g' : 'gi')
          : new RegExp(findStr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), caseSensitive ? 'g' : 'gi');
        return text.replace(rx, replaceStr);
      } catch {
        return text;
      }
    }
    if (toolId === 'markdown-to-html') {
      return DOMPurify.sanitize(marked.parse(text, { async: false }) as string);
    }
    if (toolId === 'html-to-markdown') {
      return text
        .replace(/<h1[^>]*>(.*?)<\/h1>/gi, '# $1\n\n')
        .replace(/<h2[^>]*>(.*?)<\/h2>/gi, '## $1\n\n')
        .replace(/<h3[^>]*>(.*?)<\/h3>/gi, '### $1\n\n')
        .replace(/<(strong|b)[^>]*>(.*?)<\/\1>/gi, '**$2**')
        .replace(/<(em|i)[^>]*>(.*?)<\/\1>/gi, '*$2*')
        .replace(/<a[^>]*href=["']([^"']*)["'][^>]*>(.*?)<\/a>/gi, '[$2]($1)')
        .replace(/<li[^>]*>(.*?)<\/li>/gi, '- $1\n')
        .replace(/<\/?(p|div|br)\s*\/?>/gi, '\n')
        .replace(/<[^>]+>/g, '')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
    }
    if (toolId === 'slug-generator') {
      return text
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9\s-]/g, '')
        .trim()
        .replace(/[\s_-]+/g, separator);
    }
    if (toolId === 'text-extractor') {
      const patterns = {
        emails: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g,
        urls: /https?:\/\/[^\s"'<>]+/g,
        numbers: /-?\d+(?:\.\d+)?/g,
        hashtags: /#[A-Za-z0-9_]+/g,
      };
      const matches = text.match(patterns[extractMode]) || [];
      return Array.from(new Set(matches)).join('\n');
    }
    if (toolId === 'text-reverser') {
      return Array.from(text).reverse().join('');
    }
    return '';
  }, [toolId, text, findStr, replaceStr, useRegex, caseSensitive, sortMode, separator, extractMode]);

  return (
    <div className="space-y-4">
      {toolId === 'word-counter' && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            ['Words', stats.words],
            ['Characters', stats.chars],
            ['No Spaces', stats.charsNoSpaces],
            ['Sentences', stats.sentences],
            ['Lines', stats.lines],
            ['Read Time', `${stats.readMin} min`],
          ].map(([label, val]) => (
            <div key={String(label)} className="aa-output-card p-4 rounded-2xl">
              <div className="text-[11px] font-medium text-[var(--aa-muted)]">{label}</div>
              <div className="font-display text-2xl font-bold text-[var(--aa-text)] tabular-nums mt-1">{val}</div>
            </div>
          ))}
        </div>
      )}

      {toolId === 'case-converter' && (
        <div className="aa-output-card rounded-2xl p-3 flex flex-wrap gap-2">
          <button type="button" onClick={() => setText(text.toUpperCase())} className={wbBtnSecondaryCls}>UPPERCASE</button>
          <button type="button" onClick={() => setText(text.toLowerCase())} className={wbBtnSecondaryCls}>lowercase</button>
          <button type="button" onClick={() => setText(toTitleCase(text))} className={wbBtnSecondaryCls}>Title Case</button>
          <button type="button" onClick={() => setText(toCamel(text))} className={wbBtnSecondaryCls}>camelCase</button>
          <button type="button" onClick={() => setText(toSnake(text))} className={wbBtnSecondaryCls}>snake_case</button>
          <button type="button" onClick={() => setText(toKebab(text))} className={wbBtnSecondaryCls}>kebab-case</button>
        </div>
      )}

      {toolId === 'text-cleaner' && (
        <div className="aa-output-card rounded-2xl p-3 flex flex-wrap gap-2">
          <button type="button" onClick={() => setText(text.replace(/[ \t]+/g, ' ').replace(/\n\s*\n/g, '\n').trim())} className={wbBtnSecondaryCls}>Trim Spaces &amp; Blank Lines</button>
          <button type="button" onClick={() => setText(text.replace(/\r?\n+/g, ' ').replace(/\s+/g, ' ').trim())} className={wbBtnSecondaryCls}>Collapse to Single Line</button>
          <button type="button" onClick={() => setText(text.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, ''))} className={wbBtnSecondaryCls}>Strip Control Chars</button>
        </div>
      )}

      {toolId === 'duplicate-lines' && (
        <div className="aa-output-card rounded-2xl px-4 py-3 inline-flex items-center">
          <label className="inline-flex items-center gap-2 text-xs text-[var(--aa-muted)] cursor-pointer">
            <input type="checkbox" checked={caseSensitive} onChange={(e) => setCaseSensitive(e.target.checked)} className="accent-[#7654F6]" />
            Case sensitive comparison
          </label>
        </div>
      )}

      {toolId === 'sort-lines' && (
        <div className="aa-output-card rounded-2xl p-3 flex flex-wrap gap-2">
          {(['asc', 'desc', 'length', 'reverse'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setSortMode(m)}
              className={`h-9 px-3.5 rounded-xl text-xs font-semibold border cursor-pointer transition-all ${
                sortMode === m
                  ? 'aa-btn-primary border-transparent'
                  : 'aa-btn-secondary'
              }`}
            >
              {m === 'asc' ? 'A → Z' : m === 'desc' ? 'Z → A' : m === 'length' ? 'By Length' : 'Reverse Order'}
            </button>
          ))}
        </div>
      )}

      {toolId === 'find-replace' && (
        <div className="space-y-3">
          <div className="aa-output-card rounded-2xl p-3 flex flex-wrap items-center gap-3">
            <input value={findStr} onChange={(e) => setFindStr(e.target.value)} placeholder="Find text or pattern..." className={`${wbInputSmCls} flex-1 min-w-[160px]`} />
            <input value={replaceStr} onChange={(e) => setReplaceStr(e.target.value)} placeholder="Replace with..." className={`${wbInputSmCls} flex-1 min-w-[160px]`} />
            <label className="inline-flex items-center gap-1.5 text-xs text-[var(--aa-muted)] cursor-pointer">
              <input type="checkbox" checked={useRegex} onChange={(e) => setUseRegex(e.target.checked)} className="accent-[#7654F6]" /> Regex
            </label>
            <label className="inline-flex items-center gap-1.5 text-xs text-[var(--aa-muted)] cursor-pointer">
              <input type="checkbox" checked={caseSensitive} onChange={(e) => setCaseSensitive(e.target.checked)} className="accent-[#7654F6]" /> Case sensitive
            </label>
          </div>
          {regexError && <WorkbenchAlert tone="error">{regexError}</WorkbenchAlert>}
        </div>
      )}

      {toolId === 'slug-generator' && (
        <div className="aa-output-card rounded-2xl p-3 inline-flex items-center gap-2 text-xs">
          <span className="text-[var(--aa-muted)] font-medium">Separator:</span>
          {['-', '_'].map((sep) => (
            <button
              key={sep}
              type="button"
              onClick={() => setSeparator(sep)}
              className={`h-8 w-10 rounded-lg font-mono font-semibold cursor-pointer ${
                separator === sep ? 'aa-btn-primary' : 'aa-btn-secondary'
              }`}
            >
              {sep}
            </button>
          ))}
        </div>
      )}

      {toolId === 'text-extractor' && (
        <div className="aa-output-card rounded-2xl p-3 flex flex-wrap gap-2">
          {(['emails', 'urls', 'numbers', 'hashtags'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setExtractMode(m)}
              className={`h-9 px-3.5 rounded-xl text-xs font-semibold capitalize cursor-pointer ${
                extractMode === m ? 'aa-btn-primary' : 'aa-btn-secondary'
              }`}
            >
              {m}
            </button>
          ))}
        </div>
      )}

      <div className={`grid grid-cols-1 ${computedOutput ? 'lg:grid-cols-2' : ''} gap-4`}>
        <WorkbenchEditorPane
          label="Input Text"
          formatTag="TEXT"
          value={text}
          onChange={setText}
          heightClass="h-80"
          showLineNumbers
          onClear={() => setText('')}
          placeholder="Type or paste your text here..."
        />
        {computedOutput !== '' && (
          <WorkbenchEditorPane
            label="Output Result"
            formatTag={toolId === 'markdown-to-html' ? 'HTML' : 'TEXT'}
            value={computedOutput}
            readOnly
            heightClass="h-80"
            showLineNumbers
            downloadName={`${toolId}.${toolId === 'markdown-to-html' ? 'html' : 'txt'}`}
          />
        )}
      </div>
    </div>
  );
}

function DataToolView({ toolId }: { toolId: string }) {
  const sampleCsv = 'id,name,email,plan,monthly_usd\n1,Ayesha Khan,ayesha@example.com,pro,4.99\n2,Bilal Ahmed,bilal@example.com,free,0\n3,Sara Malik,sara@example.com,business,9.99\n2,Bilal Ahmed,bilal@example.com,free,0';
  const sampleJson = JSON.stringify(
    [
      { id: 1, name: 'Ayesha Khan', plan: 'pro', monthly_usd: 4.99 },
      { id: 2, name: 'Bilal Ahmed', plan: 'business', monthly_usd: 9.99 },
    ],
    null,
    2
  );

  const [input, setInput] = useState(toolId === 'json-to-csv' || toolId === 'json-table-viewer' ? sampleJson : sampleCsv);
  const [tableName, setTableName] = useState('users');
  const [selectedCols, setSelectedCols] = useState<string[]>([]);
  const [filterText, setFilterText] = useState('');

  const handleUpload = async (f: File | undefined) => {
    if (!f) return;
    setInput(await f.text());
    setSelectedCols([]);
  };

  const parsedCsv = useMemo(() => {
    if (toolId === 'json-to-csv' || toolId === 'json-table-viewer') return null;
    return Papa.parse<Record<string, string>>(input.trim(), { header: true, skipEmptyLines: true });
  }, [input, toolId]);

  const parsedJson = useMemo(() => {
    if (toolId !== 'json-to-csv' && toolId !== 'json-table-viewer') return null;
    try {
      const val = JSON.parse(input);
      return Array.isArray(val) ? val : [val];
    } catch {
      return null;
    }
  }, [input, toolId]);

  const headers = useMemo(() => {
    if (parsedCsv?.meta.fields) return parsedCsv.meta.fields;
    if (parsedJson?.length && typeof parsedJson[0] === 'object' && parsedJson[0]) {
      return Object.keys(parsedJson[0] as Record<string, unknown>);
    }
    return [];
  }, [parsedCsv, parsedJson]);

  const rows = useMemo(() => {
    const raw = (parsedCsv?.data || parsedJson || []) as Array<Record<string, unknown>>;
    if (!filterText.trim()) return raw;
    const q = filterText.toLowerCase();
    return raw.filter((r) => Object.values(r).some((v) => String(v ?? '').toLowerCase().includes(q)));
  }, [parsedCsv, parsedJson, filterText]);

  const convertedOutput = useMemo(() => {
    if (toolId === 'csv-to-json' && parsedCsv) {
      return JSON.stringify(parsedCsv.data, null, 2);
    }
    if (toolId === 'json-to-csv' && parsedJson) {
      return Papa.unparse(parsedJson);
    }
    if (toolId === 'csv-to-sql' && parsedCsv) {
      const cols = parsedCsv.meta.fields || [];
      const safeIdent = (id: string) => `"${id.replace(/"/g, '""')}"`;
      const targetTable = safeIdent(tableName.trim() || 'data_rows');
      const quotedCols = cols.map(safeIdent).join(', ');
      return parsedCsv.data
        .map((row) => {
          const vals = cols.map((c) => {
            const v = row[c] ?? '';
            if (/^-?\d+(\.\d+)?$/.test(String(v))) return String(v);
            return `'${String(v).replace(/'/g, "''")}'`;
          });
          return `INSERT INTO ${targetTable} (${quotedCols}) VALUES (${vals.join(', ')});`;
        })
        .join('\n');
    }
    if (toolId === 'column-extractor' && parsedCsv) {
      const active = selectedCols.length ? selectedCols : headers;
      const narrowed = parsedCsv.data.map((r) => Object.fromEntries(active.map((c) => [c, r[c]])));
      return Papa.unparse(narrowed);
    }
    return '';
  }, [toolId, parsedCsv, parsedJson, tableName, selectedCols, headers]);

  const validationIssues = useMemo(() => {
    if (toolId !== 'csv-validator' || !parsedCsv) return [];
    const seen = new Set<string>();
    const dupes: number[] = [];
    parsedCsv.data.forEach((r, idx) => {
      const key = JSON.stringify(r);
      if (seen.has(key)) dupes.push(idx + 2);
      seen.add(key);
    });
    const issues: string[] = [];
    parsedCsv.errors.forEach((e) => issues.push(`Row ${(e.row ?? 0) + 1}: ${e.message}`));
    if (dupes.length) issues.push(`Duplicate rows detected at line(s): ${dupes.join(', ')}`);
    return issues;
  }, [toolId, parsedCsv]);

  const outExt = toolId === 'csv-to-json' ? 'json' : toolId === 'csv-to-sql' ? 'sql' : 'csv';

  return (
    <div className="space-y-4">
      <div className="aa-output-card rounded-2xl p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <label className={`${wbBtnSecondaryCls} cursor-pointer`}>
            <Upload className="w-3.5 h-3.5 text-[#A78BFA]" />
            Upload {toolId.startsWith('json') ? 'JSON' : 'CSV'} File
            <input type="file" accept=".csv,.json,.txt" onChange={(e) => handleUpload(e.target.files?.[0])} className="hidden" />
          </label>

          {toolId === 'csv-to-sql' && (
            <input
              value={tableName}
              onChange={(e) => setTableName(e.target.value.replace(/[^a-zA-Z0-9_]/g, ''))}
              placeholder="Table name"
              className={`${wbInputSmCls} font-mono w-40`}
            />
          )}

          {(toolId === 'csv-viewer' || toolId === 'json-table-viewer') && (
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                placeholder="Filter rows..."
                className={`${wbInputSmCls} pl-8 w-48`}
              />
            </div>
          )}
        </div>

        {convertedOutput && (
          <button
            type="button"
            onClick={() => downloadText(convertedOutput, `aahora-${toolId}.${outExt}`)}
            className="aa-btn-primary h-9 px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export .{outExt.toUpperCase()}
          </button>
        )}
      </div>

      {toolId === 'column-extractor' && headers.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {headers.map((h) => {
            const active = selectedCols.includes(h);
            return (
              <button
                key={h}
                type="button"
                onClick={() =>
                  setSelectedCols((prev) => (prev.includes(h) ? prev.filter((c) => c !== h) : [...prev, h]))
                }
                className={`h-8 px-3 rounded-lg text-xs font-mono cursor-pointer transition-all ${
                  active ? 'aa-btn-primary' : 'aa-btn-secondary'
                }`}
              >
                {h}
              </button>
            );
          })}
        </div>
      )}

      <div className={`grid grid-cols-1 ${convertedOutput ? 'lg:grid-cols-2' : ''} gap-4`}>
        <WorkbenchEditorPane
          label="Source Data"
          formatTag={toolId.startsWith('json') ? 'JSON' : 'CSV'}
          value={input}
          onChange={setInput}
          heightClass="h-64"
          showLineNumbers
          onClear={() => setInput('')}
        />
        {convertedOutput && (
          <WorkbenchEditorPane
            label="Converted Output"
            formatTag={outExt.toUpperCase()}
            value={convertedOutput}
            readOnly
            heightClass="h-64"
            showLineNumbers
            downloadName={`aahora-${toolId}.${outExt}`}
          />
        )}
      </div>

      {toolId === 'csv-validator' && (
        <WorkbenchAlert tone={validationIssues.length ? 'warning' : 'success'}>
          {validationIssues.length === 0 ? (
            'No syntax or duplicate row issues found.'
          ) : (
            <ul className="list-disc pl-4 space-y-1">
              {validationIssues.map((iss, i) => <li key={i}>{iss}</li>)}
            </ul>
          )}
        </WorkbenchAlert>
      )}

      {(toolId === 'csv-viewer' || toolId === 'json-table-viewer' || toolId === 'csv-validator') && headers.length > 0 && (
        <WorkbenchEditorPane
          label="Table Preview"
          formatTag={`${rows.length} ROWS`}
          heightClass="max-h-96"
        >
          <table className="w-full text-xs">
            <thead className="border-b border-[var(--aa-border)] text-left text-[var(--aa-muted)] bg-[var(--aa-bg-secondary)] sticky top-0">
              <tr>
                {headers.map((h) => (
                  <th key={h} className="py-2.5 px-3.5 font-semibold whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--aa-border)]">
              {rows.slice(0, 100).map((row, rIdx) => (
                <tr key={rIdx} className="hover:bg-[var(--aa-hover)]">
                  {headers.map((h) => (
                    <td key={h} className="py-2 px-3.5 whitespace-nowrap font-mono tabular-nums text-[var(--aa-text)]">
                      {String(row[h] ?? '')}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </WorkbenchEditorPane>
      )}
    </div>
  );
}
