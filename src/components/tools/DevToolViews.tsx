import { useMemo, useState } from 'react';
import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { ArrowLeftRight, Bookmark, Download, Play, Search } from 'lucide-react';
import { api } from '../../lib/api';
import {
  HTTP_STATUS_CODES,
  binaryToText,
  computeLineDiff,
  decodeBase64,
  decodeJwt,
  downloadText,
  encodeBase64,
  escapeHtmlEntities,
  explainCron,
  formatCss,
  formatJsSimple,
  formatSql,
  formatXml,
  hexToRgb,
  hexToText,
  jsonToXml,
  jsonToYamlString,
  minifySql,
  rgbToHsl,
  textToBinary,
  textToHex,
  textToUnicode,
  unescapeHtmlEntities,
  unicodeToText,
  xmlToJson,
  yamlToJsonString,
} from '../../lib/devUtils';
import {
  WorkbenchAlert,
  WorkbenchCopyButton,
  WorkbenchEditorPane,
  wbBtnPrimaryCls,
  wbBtnSecondaryCls,
  wbInputCls,
  wbSegBtnCls,
  wbSegmentedCls,
  wbSelectCls,
  wbSelectSmCls,
} from './WorkbenchPrimitives';

export function CopyButton({ text, label = 'Copy' }: { text: string; label?: string }) {
  return <WorkbenchCopyButton text={text} label={label} />;
}

export function DevToolView({ toolId, onSaveProject }: { toolId: string; onSaveProject?: (title: string, data: string) => void }) {
  if (toolId === 'json-diff' || toolId === 'code-diff') {
    return <DiffTool isJson={toolId === 'json-diff'} />;
  }
  if (toolId === 'jwt-decoder') return <JwtTool />;
  if (toolId === 'regex-tester') return <RegexTool />;
  if (toolId === 'markdown-preview') return <MarkdownPreviewTool onSaveProject={onSaveProject} />;
  if (toolId === 'cron-helper') return <CronTool />;
  if (toolId === 'timestamp-converter') return <TimestampTool />;
  if (toolId === 'color-converter') return <ColorTool />;
  if (toolId === 'lorem-ipsum') return <LoremTool />;
  if (toolId === 'api-builder') return <ApiBuilderTool />;
  if (toolId === 'http-status-ref') return <HttpStatusTool />;

  return <TransformTool toolId={toolId} onSaveProject={onSaveProject} />;
}

function getTransformTag(toolId: string): { inTag: string; outTag: string; ext: string } {
  switch (toolId) {
    case 'json-formatter':
    case 'json-minifier':
      return { inTag: 'JSON', outTag: 'JSON', ext: 'json' };
    case 'json-to-xml':
      return { inTag: 'JSON', outTag: 'XML', ext: 'xml' };
    case 'xml-to-json':
      return { inTag: 'XML', outTag: 'JSON', ext: 'json' };
    case 'yaml-to-json':
      return { inTag: 'YAML', outTag: 'JSON', ext: 'json' };
    case 'json-to-yaml':
      return { inTag: 'JSON', outTag: 'YAML', ext: 'yaml' };
    case 'sql-formatter':
    case 'sql-minifier':
      return { inTag: 'SQL', outTag: 'SQL', ext: 'sql' };
    case 'xml-formatter':
      return { inTag: 'XML', outTag: 'XML', ext: 'xml' };
    case 'html-formatter':
      return { inTag: 'HTML', outTag: 'HTML', ext: 'html' };
    case 'css-formatter':
      return { inTag: 'CSS', outTag: 'CSS', ext: 'css' };
    case 'js-formatter':
      return { inTag: 'JS', outTag: 'JS', ext: 'js' };
    default:
      return { inTag: 'TEXT', outTag: 'OUTPUT', ext: 'txt' };
  }
}

function TransformTool({ toolId, onSaveProject }: { toolId: string; onSaveProject?: (title: string, data: string) => void }) {
  const defaultInput = useMemo(() => {
    switch (toolId) {
      case 'json-formatter':
      case 'json-minifier':
      case 'json-to-xml':
      case 'json-to-yaml':
        return '{\n  "platform": "AAHORA",\n  "version": 1,\n  "features": ["AAHORA PDF", "AAHORA Dev", "AAHORA Tools"],\n  "theme": "dark"\n}';
      case 'xml-to-json':
      case 'xml-formatter':
        return '<platform><name>AAHORA</name><modules><item>AAHORA PDF</item><item>AAHORA Tools</item></modules></platform>';
      case 'yaml-to-json':
        return 'platform: AAHORA\nversion: 1\nfeatures:\n  - aahora-pdf\n  - aahora-dev\n  - aahora-tools';
      case 'sql-formatter':
      case 'sql-minifier':
        return 'select u.id, u.email, p.name as plan_name from users u left join plans p on p.id = u.plan_id where u.active = true order by u.created_at desc limit 25;';
      case 'html-formatter':
        return '<div class="card"><h2>AAHORA</h2><p>Fast in-browser tools.</p><a href="/tools">Explore</a></div>';
      case 'css-formatter':
        return '.btn{background:#7654F6;color:#fff;padding:10px 18px;border-radius:8px;}.btn:hover{background:#6442e8;}';
      case 'js-formatter':
        return 'function greet(name) {\nconst msg = `Hello, ${name}`;\nif (name) {\nreturn msg;\n}\nreturn "Hello";\n}';
      case 'html-entities':
        return '<div class="hero">5 > 3 & "AAHORA"</div>';
      case 'url-encoder':
        return 'https://example.com/search?q=pdf studio&lang=en&category=tools';
      default:
        return 'Hello AAHORA — One Platform. Endless Possibilities.';
    }
  }, [toolId]);

  const tags = getTransformTag(toolId);
  const [input, setInput] = useState(defaultInput);
  const [output, setOutput] = useState('');
  const [error, setError] = useState('');
  const [mode, setMode] = useState<'encode' | 'decode'>('encode');
  const [dialect, setDialect] = useState<'sql' | 'postgresql' | 'mysql' | 'sqlite'>('postgresql');
  const [indent, setIndent] = useState(2);

  const run = (overrideMode?: 'encode' | 'decode') => {
    const activeMode = overrideMode || mode;
    setError('');
    try {
      let res = '';
      if (toolId === 'json-formatter') {
        res = JSON.stringify(JSON.parse(input), null, indent);
      } else if (toolId === 'json-minifier') {
        res = JSON.stringify(JSON.parse(input));
      } else if (toolId === 'json-to-xml') {
        res = '<?xml version="1.0" encoding="UTF-8"?>\n' + jsonToXml(JSON.parse(input), 'root');
      } else if (toolId === 'xml-to-json') {
        res = JSON.stringify(xmlToJson(input), null, indent);
      } else if (toolId === 'yaml-to-json') {
        res = yamlToJsonString(input);
      } else if (toolId === 'json-to-yaml') {
        res = jsonToYamlString(input);
      } else if (toolId === 'base64-encoder') {
        res = activeMode === 'encode' ? encodeBase64(input) : decodeBase64(input);
      } else if (toolId === 'url-encoder') {
        res = activeMode === 'encode' ? encodeURIComponent(input) : decodeURIComponent(input);
      } else if (toolId === 'html-entities') {
        res = activeMode === 'encode' ? escapeHtmlEntities(input) : unescapeHtmlEntities(input);
      } else if (toolId === 'unicode-converter') {
        res = activeMode === 'encode' ? textToUnicode(input) : unicodeToText(input);
      } else if (toolId === 'binary-converter') {
        res = activeMode === 'encode' ? textToBinary(input) : binaryToText(input);
      } else if (toolId === 'hex-converter') {
        res = activeMode === 'encode' ? textToHex(input) : hexToText(input);
      } else if (toolId === 'sql-formatter') {
        res = formatSql(input, dialect);
      } else if (toolId === 'sql-minifier') {
        res = minifySql(input);
      } else if (toolId === 'xml-formatter' || toolId === 'html-formatter') {
        res = formatXml(input, ' '.repeat(indent));
      } else if (toolId === 'css-formatter') {
        res = formatCss(input, activeMode === 'decode');
      } else if (toolId === 'js-formatter') {
        res = formatJsSimple(input);
      }
      setOutput(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process input.');
      setOutput('');
    }
  };

  const isToggleable = [
    'base64-encoder',
    'url-encoder',
    'html-entities',
    'unicode-converter',
    'binary-converter',
    'hex-converter',
    'css-formatter',
  ].includes(toolId);

  return (
    <div className="space-y-4">
      <div className="aa-output-card rounded-2xl p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {isToggleable && (
            <div className={wbSegmentedCls}>
              <button
                type="button"
                onClick={() => { setMode('encode'); run('encode'); }}
                className={wbSegBtnCls(mode === 'encode')}
              >
                {toolId === 'css-formatter' ? 'Format' : 'Encode'}
              </button>
              <button
                type="button"
                onClick={() => { setMode('decode'); run('decode'); }}
                className={wbSegBtnCls(mode === 'decode')}
              >
                {toolId === 'css-formatter' ? 'Minify' : 'Decode'}
              </button>
            </div>
          )}

          {['json-formatter', 'xml-to-json', 'xml-formatter', 'html-formatter'].includes(toolId) && (
            <select
              value={indent}
              onChange={(e) => setIndent(Number(e.target.value))}
              className={wbSelectSmCls}
            >
              <option value={2}>2 spaces</option>
              <option value={4}>4 spaces</option>
            </select>
          )}

          {toolId === 'sql-formatter' && (
            <select
              value={dialect}
              onChange={(e) => setDialect(e.target.value as typeof dialect)}
              className={wbSelectSmCls}
            >
              <option value="postgresql">PostgreSQL</option>
              <option value="mysql">MySQL</option>
              <option value="sqlite">SQLite</option>
              <option value="sql">Standard SQL</option>
            </select>
          )}

          <button type="button" onClick={() => run()} className={`${wbBtnPrimaryCls} h-9 px-4`}>
            <Play className="w-3.5 h-3.5" />
            Run Transform
          </button>

          {output && (
            <button
              type="button"
              onClick={() => { setInput(output); setOutput(''); setError(''); }}
              className={wbBtnSecondaryCls}
              title="Swap output back into input"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              Use Output
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          {output && onSaveProject && (
            <button
              type="button"
              onClick={() => onSaveProject(`${toolId} snapshot`, output)}
              className="aa-btn-secondary h-9 px-3 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 border-[#7654F6]/45 text-[var(--aa-primary)] cursor-pointer whitespace-nowrap"
            >
              <Bookmark className="w-3.5 h-3.5" />
              Save Snapshot
            </button>
          )}
        </div>
      </div>

      {error && <WorkbenchAlert tone="error">{error}</WorkbenchAlert>}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <WorkbenchEditorPane
          label="Input"
          formatTag={tags.inTag}
          value={input}
          onChange={setInput}
          heightClass="h-80"
          showLineNumbers
          placeholder="Paste or type your input here..."
          onClear={() => { setInput(''); setOutput(''); setError(''); }}
        />
        <WorkbenchEditorPane
          label="Output"
          formatTag={tags.outTag}
          value={output}
          readOnly
          heightClass="h-80"
          showLineNumbers
          downloadName={`${toolId}-output.${tags.ext}`}
          placeholder="Click Run Transform to generate formatted output..."
        />
      </div>
    </div>
  );
}

function JwtTool() {
  const [token, setToken] = useState(
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkFBSE9SQSBVc2VyIiwicm9sZSI6InBybyIsImlhdCI6MTUxNjIzOTAyMiwiZXhwIjoxOTk5OTk5OTk5fQ.signature_placeholder'
  );
  const parsed = useMemo(() => {
    try {
      return { ok: true as const, data: decodeJwt(token) };
    } catch (err) {
      return { ok: false as const, error: err instanceof Error ? err.message : 'Invalid token' };
    }
  }, [token]);

  return (
    <div className="space-y-4">
      <WorkbenchAlert tone="warning">
        Security notice: Decoding happens strictly inside your browser and does <strong>not</strong> verify the cryptographic signature. Never trust unverified JWT payloads for authorization.
      </WorkbenchAlert>

      <WorkbenchEditorPane
        label="Encoded JWT Token"
        formatTag="HS/RS"
        value={token}
        onChange={setToken}
        heightClass="h-28"
        placeholder="Paste header.payload.signature token..."
        onClear={() => setToken('')}
      />

      {!parsed.ok ? (
        <WorkbenchAlert tone="error">{parsed.error}</WorkbenchAlert>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <WorkbenchEditorPane
            label="Decoded Header"
            formatTag="JSON"
            value={JSON.stringify(parsed.data.header, null, 2)}
            readOnly
            heightClass="h-56"
          >
            <pre className="p-4 text-xs sm:text-[13px] leading-6 font-mono text-sky-700 dark:text-[#38BDF8] whitespace-pre-wrap">
              {JSON.stringify(parsed.data.header, null, 2)}
            </pre>
          </WorkbenchEditorPane>

          <WorkbenchEditorPane
            label="Decoded Payload"
            formatTag="JSON"
            value={JSON.stringify(parsed.data.payload, null, 2)}
            readOnly
            heightClass="h-56"
            headerExtra={<WorkbenchCopyButton text={JSON.stringify(parsed.data.payload, null, 2)} compact />}
          >
            <div className="p-4 space-y-3">
              <pre className="text-xs sm:text-[13px] leading-6 font-mono text-[var(--aa-primary)] whitespace-pre-wrap">
                {JSON.stringify(parsed.data.payload, null, 2)}
              </pre>
              {parsed.data.expInfo && (
                <div className="pt-2.5 border-t border-[var(--aa-border)] text-xs text-[var(--aa-muted)] font-mono">
                  Expiration (exp): {parsed.data.expInfo}
                </div>
              )}
            </div>
          </WorkbenchEditorPane>
        </div>
      )}
    </div>
  );
}

function DiffTool({ isJson }: { isJson: boolean }) {
  const [left, setLeft] = useState(
    isJson ? '{\n  "plan": "free",\n  "limit": 40,\n  "active": true\n}' : 'line one\nline two\nline three'
  );
  const [right, setRight] = useState(
    isJson ? '{\n  "plan": "pro",\n  "limit": 500,\n  "active": true,\n  "storageGb": 2\n}' : 'line one\nline TWO updated\nline three\nline four'
  );

  const computed = useMemo(() => {
    try {
      const a = isJson ? JSON.stringify(JSON.parse(left), null, 2) : left;
      const b = isJson ? JSON.stringify(JSON.parse(right), null, 2) : right;
      return { ok: true as const, parts: computeLineDiff(a, b) };
    } catch (err) {
      return { ok: false as const, error: err instanceof Error ? err.message : 'Invalid JSON', parts: [] };
    }
  }, [left, right, isJson]);

  const diffStats = useMemo(() => {
    let added = 0;
    let removed = 0;
    for (const p of computed.parts) {
      const lines = p.value.split('\n').filter(Boolean).length;
      if (p.added) added += lines;
      if (p.removed) removed += lines;
    }
    return { added, removed };
  }, [computed.parts]);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <WorkbenchEditorPane
          label="Original"
          formatTag={isJson ? 'JSON' : 'TEXT'}
          value={left}
          onChange={setLeft}
          heightClass="h-60"
          showLineNumbers
          onClear={() => setLeft('')}
        />
        <WorkbenchEditorPane
          label="Modified"
          formatTag={isJson ? 'JSON' : 'TEXT'}
          value={right}
          onChange={setRight}
          heightClass="h-60"
          showLineNumbers
          onClear={() => setRight('')}
        />
      </div>

      {!computed.ok && <WorkbenchAlert tone="error">{computed.error}</WorkbenchAlert>}

      <WorkbenchEditorPane
        label="Diff Comparison"
        formatTag="UNIFIED"
        heightClass="max-h-96"
        headerExtra={
          <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums">
            <span className="text-emerald-600 dark:text-emerald-400">+{diffStats.added}</span>
            <span className="text-rose-600 dark:text-red-400">-{diffStats.removed}</span>
          </div>
        }
      >
        <div className="p-3 font-mono text-xs sm:text-[13px] leading-6">
          {computed.parts.map((part, idx) => (
            <pre
              key={idx}
              className={`whitespace-pre-wrap px-2.5 py-0.5 rounded-md ${
                part.added
                  ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300'
                  : part.removed
                    ? 'bg-rose-500/15 text-rose-800 dark:text-red-300'
                    : 'text-[var(--aa-text)]'
              }`}
            >
              {part.value}
            </pre>
          ))}
        </div>
      </WorkbenchEditorPane>
    </div>
  );
}

function RegexTool() {
  const [pattern, setPattern] = useState('\\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Z|a-z]{2,}\\b');
  const [flags, setFlags] = useState('g');
  const [text, setText] = useState('Contact aahora@ahsanali.bond or billing@example.org for enterprise licensing.');

  const result = useMemo(() => {
    try {
      const safeFlags = flags.includes('g') ? flags : `${flags}g`;
      const rx = new RegExp(pattern, safeFlags);
      const matches: Array<{ match: string; index: number; groups: string[] }> = [];
      let m: RegExpExecArray | null;
      let guard = 0;
      while ((m = rx.exec(text)) !== null && guard < 200) {
        guard += 1;
        matches.push({ match: m[0], index: m.index, groups: m.slice(1) });
        if (m[0].length === 0) rx.lastIndex += 1;
      }
      return { ok: true as const, matches };
    } catch (err) {
      return { ok: false as const, error: err instanceof Error ? err.message : 'Invalid regex' };
    }
  }, [pattern, flags, text]);

  return (
    <div className="space-y-4">
      <div className="aa-output-card rounded-2xl p-3 flex flex-wrap gap-2.5 items-center">
        <div className="flex-1 min-w-[220px] flex items-center gap-2 aa-field h-10 px-3 rounded-xl">
          <span className="font-mono text-[var(--aa-subtle)] select-none">/</span>
          <input
            value={pattern}
            onChange={(e) => setPattern(e.target.value)}
            placeholder="Regular expression pattern"
            className="flex-1 bg-transparent font-mono text-sm text-[var(--aa-text)] focus:outline-none"
          />
          <span className="font-mono text-[var(--aa-subtle)] select-none">/</span>
        </div>
        <input
          value={flags}
          onChange={(e) => setFlags(e.target.value.replace(/[^gimsuy]/g, ''))}
          placeholder="Flags"
          className={`${wbInputCls} w-28 font-mono`}
        />
      </div>

      <WorkbenchEditorPane
        label="Test String"
        formatTag="TEXT"
        value={text}
        onChange={setText}
        heightClass="h-44"
        onClear={() => setText('')}
      />

      {!result.ok ? (
        <WorkbenchAlert tone="error">{result.error}</WorkbenchAlert>
      ) : (
        <WorkbenchEditorPane
          label="Matches"
          formatTag={`${result.matches.length} FOUND`}
          heightClass="max-h-72"
        >
          {result.matches.length === 0 ? (
            <div className="p-6 text-sm text-[var(--aa-subtle)] text-center">No matches for this pattern.</div>
          ) : (
            <div className="divide-y divide-[var(--aa-border)] text-xs font-mono">
              {result.matches.map((m, i) => (
                <div key={i} className="px-4 py-2.5 flex items-center justify-between gap-4 hover:bg-[var(--aa-hover)]">
                  <span className="text-[var(--aa-primary)] font-medium break-all">{m.match}</span>
                  <span className="text-[var(--aa-subtle)] tabular-nums shrink-0">index {m.index}</span>
                </div>
              ))}
            </div>
          )}
        </WorkbenchEditorPane>
      )}
    </div>
  );
}

function MarkdownPreviewTool({ onSaveProject }: { onSaveProject?: (title: string, data: string) => void }) {
  const [md, setMd] = useState('# AAHORA Release Notes\n\nWrite **Markdown** on the left and preview formatted output on the right.\n\n- AAHORA PDF Studio\n- AAHORA Tools & Converters\n- AAHORA Dev Suite');
  const html = useMemo(() => {
    const raw = marked.parse(md, { async: false }) as string;
    return DOMPurify.sanitize(raw);
  }, [md]);

  return (
    <div className="space-y-4">
      <div className="aa-output-card rounded-2xl p-3 flex flex-wrap justify-end gap-2">
        <CopyButton text={html} label="Copy HTML" />
        <button type="button" onClick={() => downloadText(html, 'document.html', 'text/html')} className={wbBtnSecondaryCls}>
          <Download className="w-3.5 h-3.5" />
          Export HTML
        </button>
        {onSaveProject && (
          <button
            type="button"
            onClick={() => onSaveProject('Markdown Draft', md)}
            className="aa-btn-primary h-9 px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Bookmark className="w-3.5 h-3.5" />
            Save Draft
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <WorkbenchEditorPane
          label="Markdown Source"
          formatTag="MD"
          value={md}
          onChange={setMd}
          heightClass="h-[420px]"
          showLineNumbers
          onClear={() => setMd('')}
        />
        <WorkbenchEditorPane label="Live Preview" formatTag="HTML" heightClass="h-[420px]">
          <div className="p-5 tn-prose text-sm text-[var(--aa-text)]" dangerouslySetInnerHTML={{ __html: html }} />
        </WorkbenchEditorPane>
      </div>
    </div>
  );
}

function CronTool() {
  const [expr, setExpr] = useState('0 2 * * 1-5');
  const info = useMemo(() => explainCron(expr), [expr]);
  const presets = [
    { label: 'Every 5 min', val: '*/5 * * * *' },
    { label: 'Hourly', val: '0 * * * *' },
    { label: 'Daily 02:00', val: '0 2 * * *' },
    { label: 'Weekdays 09:00', val: '0 9 * * 1-5' },
    { label: 'Monthly 1st', val: '0 0 1 * *' },
  ];

  return (
    <div className="space-y-4">
      <div className="aa-output-card rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <input
            value={expr}
            onChange={(e) => setExpr(e.target.value)}
            className="aa-field w-full max-w-md h-12 px-4 rounded-xl font-mono text-lg tracking-wider"
          />
          <CopyButton text={expr} />
        </div>
        <div className="flex flex-wrap gap-2">
          {presets.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => setExpr(p.val)}
              className={wbBtnSecondaryCls}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div className="aa-output-card rounded-2xl p-5">
        <div className={`font-display text-base font-semibold ${info.valid ? 'text-[var(--aa-text)]' : 'text-rose-600 dark:text-red-400'}`}>
          {info.summary}
        </div>
        {info.parts.length > 0 && (
          <div className="mt-4 grid grid-cols-1 sm:grid-cols-5 gap-3">
            {info.parts.map((p) => (
              <div key={p.field} className="p-3.5 rounded-xl bg-[var(--aa-bg-secondary)] border border-[var(--aa-border)]">
                <div className="font-mono text-lg font-semibold text-[var(--aa-primary)] tabular-nums">{p.value}</div>
                <div className="text-xs font-medium text-[var(--aa-text)] mt-0.5">{p.field}</div>
                <div className="text-xs text-[var(--aa-muted)] mt-0.5">{p.note}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function TimestampTool() {
  const [tsInput, setTsInput] = useState(String(Math.floor(Date.now() / 1000)));
  const [dateInput, setDateInput] = useState(new Date().toISOString().slice(0, 16));

  const parsedTs = useMemo(() => {
    const n = Number(tsInput.trim());
    if (!Number.isFinite(n)) return null;
    const ms = Math.abs(n) > 1e12 ? n : n * 1000;
    const d = new Date(ms);
    if (Number.isNaN(d.getTime())) return null;
    return d;
  }, [tsInput]);

  const dateToUnix = useMemo(() => {
    const d = new Date(dateInput);
    return Number.isNaN(d.getTime()) ? null : d;
  }, [dateInput]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      <div className="aa-output-card rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-display font-semibold text-sm text-[var(--aa-text)]">Unix Timestamp → Date</h3>
          <button
            type="button"
            onClick={() => setTsInput(String(Math.floor(Date.now() / 1000)))}
            className="text-xs font-semibold text-[var(--aa-primary)] hover:underline cursor-pointer"
          >
            Use Now
          </button>
        </div>
        <input value={tsInput} onChange={(e) => setTsInput(e.target.value)} className={`${wbInputCls} w-full font-mono tabular-nums`} />
        {parsedTs ? (
          <div className="rounded-xl bg-[var(--aa-bg-secondary)] border border-[var(--aa-border)] divide-y divide-[var(--aa-border)] text-xs font-mono">
            {[
              ['ISO 8601', parsedTs.toISOString()],
              ['UTC', parsedTs.toUTCString()],
              ['Local Time', parsedTs.toLocaleString()],
              ['Milliseconds', String(parsedTs.getTime())],
            ].map(([k, v]) => (
              <div key={k} className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                <span className="text-[var(--aa-subtle)]">{k}</span>
                <span className="text-[var(--aa-text)] text-right break-all">{v}</span>
              </div>
            ))}
          </div>
        ) : (
          <WorkbenchAlert tone="error">Enter a valid Unix timestamp.</WorkbenchAlert>
        )}
      </div>

      <div className="aa-output-card rounded-2xl p-5 space-y-4">
        <h3 className="font-display font-semibold text-sm text-[var(--aa-text)]">Date → Unix Timestamp</h3>
        <input type="datetime-local" value={dateInput} onChange={(e) => setDateInput(e.target.value)} className={`${wbInputCls} w-full`} />
        {dateToUnix && (
          <div className="rounded-xl bg-[var(--aa-bg-secondary)] border border-[var(--aa-border)] divide-y divide-[var(--aa-border)] text-xs font-mono tabular-nums">
            <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
              <span className="text-[var(--aa-subtle)]">Seconds</span>
              <span className="text-[var(--aa-primary)] font-semibold">{Math.floor(dateToUnix.getTime() / 1000)}</span>
            </div>
            <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
              <span className="text-[var(--aa-subtle)]">Milliseconds</span>
              <span className="text-[var(--aa-text)]">{dateToUnix.getTime()}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function ColorTool() {
  const [hex, setHex] = useState('#7654F6');
  const rgb = hexToRgb(hex);
  const hsl = rgb ? rgbToHsl(rgb.r, rgb.g, rgb.b) : null;
  const lum = rgb ? (0.2126 * (rgb.r / 255) + 0.7152 * (rgb.g / 255) + 0.0722 * (rgb.b / 255)) : 0;
  const contrastWhite = ((1.05) / (lum + 0.05)).toFixed(2);
  const contrastDark = ((lum + 0.05) / 0.05).toFixed(2);

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
      <div className="aa-output-card rounded-2xl p-5 space-y-4">
        <div
          className="h-36 rounded-xl border border-[var(--aa-border)] shadow-inner"
          style={{ backgroundColor: rgb ? hex : '#7654F6' }}
        />
        <div className="flex items-center gap-3">
          <input
            type="color"
            value={rgb ? hex : '#7654F6'}
            onChange={(e) => setHex(e.target.value.toUpperCase())}
            className="h-10 w-14 rounded-xl cursor-pointer bg-transparent border border-[var(--aa-border)]"
          />
          <input value={hex} onChange={(e) => setHex(e.target.value)} className={`${wbInputCls} flex-1 font-mono`} />
        </div>
      </div>

      <div className="aa-output-card rounded-2xl p-5 space-y-3 text-sm">
        {rgb && hsl ? (
          <>
            {[
              ['HEX', hex.toUpperCase()],
              ['RGB', `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`],
              ['HSL', `hsl(${hsl.h}, ${hsl.s}%, ${hsl.l}%)`],
            ].map(([label, val]) => (
              <div key={label} className="flex items-center justify-between py-2.5 border-b border-[var(--aa-border)]">
                <span className="text-xs font-semibold text-[var(--aa-muted)]">{label}</span>
                <div className="flex items-center gap-2.5 font-mono text-xs text-[var(--aa-text)]">
                  {val}
                  <WorkbenchCopyButton text={val} compact />
                </div>
              </div>
            ))}
            <div className="pt-1 text-xs text-[var(--aa-muted)] tabular-nums">
              Contrast vs White: <strong className="text-[var(--aa-text)]">{contrastWhite}:1</strong> · vs Black: <strong className="text-[var(--aa-text)]">{contrastDark}:1</strong>
            </div>
          </>
        ) : (
          <WorkbenchAlert tone="error">Enter a valid 3 or 6 digit hex color.</WorkbenchAlert>
        )}
      </div>
    </div>
  );
}

function LoremTool() {
  const [count, setCount] = useState(3);
  const sentences = [
    'Modern engineering teams value predictable latency, clear architecture, and dependable browser utilities.',
    'In-browser document processing keeps sensitive agreements and source files under direct operator control.',
    'Fast, reliable tools and clean typography help teams complete everyday document workflows with ease.',
    'Structured workflows unite design precision, accessible typography, and measurable operational reliability.',
    'Careful validation prevents silent failures and keeps everyday file conversion straightforward for every user.',
  ];
  const output = useMemo(
    () =>
      Array.from({ length: Math.max(1, Math.min(20, count)) }, (_, i) =>
        [0, 1, 2].map((j) => sentences[(i + j) % sentences.length]).join(' ')
      ).join('\n\n'),
    [count]
  );

  return (
    <div className="space-y-4">
      <div className="aa-output-card rounded-2xl p-3 flex flex-wrap items-center gap-3">
        <label className="text-xs font-semibold text-[var(--aa-muted)]">Paragraphs</label>
        <input
          type="number"
          min={1}
          max={20}
          value={count}
          onChange={(e) => setCount(Number(e.target.value))}
          className={`${wbInputCls} w-24 tabular-nums`}
        />
        <CopyButton text={output} label="Copy All" />
      </div>
      <WorkbenchEditorPane
        label="Generated Copy"
        formatTag="TEXT"
        value={output}
        readOnly
        mono={false}
        heightClass="h-72"
        downloadName="placeholder-copy.txt"
      />
    </div>
  );
}

function ApiBuilderTool() {
  const [method, setMethod] = useState('GET');
  const [url, setUrl] = useState('https://httpbin.org/get');
  const [headersJson, setHeadersJson] = useState('{\n  "Accept": "application/json"\n}');
  const [body, setBody] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [resp, setResp] = useState<Awaited<ReturnType<typeof api.apiProxy>> | null>(null);

  const send = async () => {
    setError('');
    setLoading(true);
    setResp(null);
    try {
      const headers = headersJson.trim() ? JSON.parse(headersJson) : {};
      const res = await api.apiProxy({ url, method, headers, body: body || undefined });
      setResp(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <WorkbenchAlert tone="info">
        Server proxy mode: Requests route safely through the AAHORA backend with private/loopback IP blocking, 8s timeout, and 256 KB response limits.
      </WorkbenchAlert>

      <div className="aa-output-card rounded-2xl p-3 flex flex-wrap gap-2.5">
        <select value={method} onChange={(e) => setMethod(e.target.value)} className={`${wbSelectCls} font-mono font-semibold w-28`}>
          {['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD'].map((m) => (
            <option key={m} value={m}>{m}</option>
          ))}
        </select>
        <input
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://api.example.com/resource"
          className={`${wbInputCls} flex-1 min-w-[220px] font-mono`}
        />
        <button type="button" onClick={send} disabled={loading} className={`${wbBtnPrimaryCls} px-5`}>
          <Play className="w-3.5 h-3.5" />
          {loading ? 'Sending...' : 'Send Request'}
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <WorkbenchEditorPane
          label="Request Headers"
          formatTag="JSON"
          value={headersJson}
          onChange={setHeadersJson}
          heightClass="h-36"
        />
        <WorkbenchEditorPane
          label="Request Body"
          formatTag={method === 'GET' || method === 'HEAD' ? 'DISABLED' : 'RAW'}
          value={body}
          onChange={setBody}
          readOnly={method === 'GET' || method === 'HEAD'}
          heightClass="h-36"
          placeholder="JSON or text payload..."
        />
      </div>

      {error && <WorkbenchAlert tone="error">{error}</WorkbenchAlert>}

      {resp && (
        <WorkbenchEditorPane
          label={`Response · ${resp.status} ${resp.statusText}`}
          formatTag={`${resp.durationMs} MS · ${resp.byteLength} B`}
          value={resp.bodyText}
          readOnly
          heightClass="h-80"
          downloadName="api-response.txt"
        />
      )}
    </div>
  );
}

function HttpStatusTool() {
  const [query, setQuery] = useState('');
  const filtered = HTTP_STATUS_CODES.filter(
    (s) =>
      String(s.code).includes(query) ||
      s.name.toLowerCase().includes(query.toLowerCase()) ||
      s.desc.toLowerCase().includes(query.toLowerCase())
  );

  return (
    <div className="space-y-4">
      <div className="relative max-w-md">
        <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search status code or meaning (e.g. 429, timeout)..."
          className={`${wbInputCls} w-full pl-10`}
        />
      </div>

      <div className="aa-output-card rounded-2xl overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b border-[var(--aa-border)] text-xs text-[var(--aa-muted)] text-left bg-[var(--aa-bg-secondary)]">
            <tr>
              <th className="py-3 px-4 font-semibold">Code</th>
              <th className="py-3 px-4 font-semibold">Name</th>
              <th className="py-3 px-4 font-semibold">Class</th>
              <th className="py-3 px-4 font-semibold">Meaning</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--aa-border)]">
            {filtered.map((s) => (
              <tr key={s.code} className="hover:bg-[var(--aa-hover)] transition-colors">
                <td className="py-2.5 px-4 font-mono font-semibold tabular-nums text-[var(--aa-primary)]">{s.code}</td>
                <td className="py-2.5 px-4 font-medium text-[var(--aa-text)] whitespace-nowrap">{s.name}</td>
                <td className="py-2.5 px-4 text-xs text-[var(--aa-muted)] whitespace-nowrap">{s.group}</td>
                <td className="py-2.5 px-4 text-xs text-[var(--aa-muted)]">{s.desc}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
