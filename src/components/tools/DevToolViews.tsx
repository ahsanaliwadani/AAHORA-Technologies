import { useMemo, useState } from 'react';
import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { Check, Copy, Download, Play } from 'lucide-react';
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

export function CopyButton({ text, label = 'Copy' }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      onClick={() => {
        navigator.clipboard.writeText(text).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        });
      }}
      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
    >
      {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
      {copied ? 'Copied' : label}
    </button>
  );
}

const textareaCls =
  'w-full h-72 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] font-mono text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#7654F6] resize-y';

export function DevToolView({ toolId, onSaveProject }: { toolId: string; onSaveProject?: (title: string, data: string) => void }) {
  // === DIFF / JSON DIFF ===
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

  // Dual-pane transform tools
  return <TransformTool toolId={toolId} onSaveProject={onSaveProject} />;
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
        return 'Hello AAHORA — One Name. Endless Possibilities.';
    }
  }, [toolId]);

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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {isToggleable && (
            <div className="inline-flex p-0.5 rounded-lg bg-slate-200/70 dark:bg-[#111827] border border-slate-200 dark:border-slate-800 text-xs">
              <button
                onClick={() => { setMode('encode'); run('encode'); }}
                className={`px-3 py-1.5 rounded-md font-medium cursor-pointer ${mode === 'encode' ? 'bg-white dark:bg-[#7654F6] text-slate-900 dark:text-white' : 'text-slate-600 dark:text-slate-400'}`}
              >
                {toolId === 'css-formatter' ? 'Format' : 'Encode'}
              </button>
              <button
                onClick={() => { setMode('decode'); run('decode'); }}
                className={`px-3 py-1.5 rounded-md font-medium cursor-pointer ${mode === 'decode' ? 'bg-white dark:bg-[#7654F6] text-slate-900 dark:text-white' : 'text-slate-600 dark:text-slate-400'}`}
              >
                {toolId === 'css-formatter' ? 'Minify' : 'Decode'}
              </button>
            </div>
          )}

          {['json-formatter', 'xml-to-json', 'xml-formatter', 'html-formatter'].includes(toolId) && (
            <select
              value={indent}
              onChange={(e) => setIndent(Number(e.target.value))}
              className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-xs"
            >
              <option value={2}>2 spaces</option>
              <option value={4}>4 spaces</option>
            </select>
          )}

          {toolId === 'sql-formatter' && (
            <select
              value={dialect}
              onChange={(e) => setDialect(e.target.value as typeof dialect)}
              className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-xs"
            >
              <option value="postgresql">PostgreSQL</option>
              <option value="mysql">MySQL</option>
              <option value="sqlite">SQLite</option>
              <option value="sql">Standard SQL</option>
            </select>
          )}

          <button
            onClick={() => run()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#7654F6] hover:bg-[#6442e8] text-white text-xs font-medium cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            Run Transform
          </button>
          <button
            onClick={() => { setInput(''); setOutput(''); setError(''); }}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            Clear
          </button>
        </div>

        <div className="flex items-center gap-2">
          {output && <CopyButton text={output} />}
          {output && (
            <button
              onClick={() => downloadText(output, `${toolId}-output.txt`)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Download
            </button>
          )}
          {output && onSaveProject && (
            <button
              onClick={() => onSaveProject(`${toolId} snapshot`, output)}
              className="px-3 py-1.5 rounded-lg border border-[#7654F6]/50 text-[#7654F6] dark:text-[#A78BFA] text-xs font-medium cursor-pointer"
            >
              Save
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg border border-red-500/40 bg-red-500/10 text-red-600 dark:text-red-300 text-xs">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div>
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">Input</div>
          <textarea value={input} onChange={(e) => setInput(e.target.value)} className={textareaCls} spellCheck={false} />
        </div>
        <div>
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-1.5">
            <span className="font-medium">Output</span>
            <span className="tabular-nums">{output.length} chars · {new Blob([output]).size} bytes</span>
          </div>
          <textarea value={output} readOnly placeholder="Click Run Transform to generate output..." className={textareaCls} spellCheck={false} />
        </div>
      </div>
    </div>
  );
}

function JwtTool() {
  const [token, setToken] = useState(
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IlRPT0xOT1ZBIFVzZXIiLCJyb2xlIjoicHJvIiwiaWF0IjoxNTE2MjM5MDIyLCJleHAiOjE5OTk5OTk5OTl9.signature_placeholder'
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
      <div className="p-3 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200 text-xs">
        Security notice: Decoding happens strictly inside your browser and does <strong>not</strong> verify the cryptographic signature. Never trust unverified JWT payloads for authorization.
      </div>
      <div>
        <label className="text-xs font-medium text-slate-500 dark:text-slate-400 block mb-1.5">JWT Token</label>
        <textarea value={token} onChange={(e) => setToken(e.target.value)} className="w-full h-28 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] font-mono text-xs break-all" />
      </div>
      {!parsed.ok ? (
        <div className="p-3 rounded-lg border border-red-500/40 bg-red-500/10 text-red-600 dark:text-red-300 text-xs">{parsed.error}</div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18]">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">Header</span>
              <CopyButton text={JSON.stringify(parsed.data.header, null, 2)} />
            </div>
            <pre className="text-xs font-mono overflow-auto text-[#38BDF8]">{JSON.stringify(parsed.data.header, null, 2)}</pre>
          </div>
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18]">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">Payload</span>
              <CopyButton text={JSON.stringify(parsed.data.payload, null, 2)} />
            </div>
            <pre className="text-xs font-mono overflow-auto text-[#A78BFA]">{JSON.stringify(parsed.data.payload, null, 2)}</pre>
            {parsed.data.expInfo && (
              <div className="mt-3 pt-2 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                Expiration (exp): {parsed.data.expInfo}
              </div>
            )}
          </div>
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
  const [error, setError] = useState('');

  const parts = useMemo(() => {
    setError('');
    try {
      const a = isJson ? JSON.stringify(JSON.parse(left), null, 2) : left;
      const b = isJson ? JSON.stringify(JSON.parse(right), null, 2) : right;
      return computeLineDiff(a, b);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid JSON');
      return [];
    }
  }, [left, right, isJson]);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div>
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">Original</div>
          <textarea value={left} onChange={(e) => setLeft(e.target.value)} className="w-full h-56 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] font-mono text-xs" />
        </div>
        <div>
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">Modified</div>
          <textarea value={right} onChange={(e) => setRight(e.target.value)} className="w-full h-56 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] font-mono text-xs" />
        </div>
      </div>
      {error && <div className="text-xs text-red-500">{error}</div>}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] p-4 font-mono text-xs overflow-auto max-h-96">
        {parts.map((part, idx) => (
          <pre
            key={idx}
            className={`whitespace-pre-wrap px-2 py-0.5 ${
              part.added
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                : part.removed
                  ? 'bg-red-500/15 text-red-700 dark:text-red-300'
                  : 'text-slate-700 dark:text-slate-300'
            }`}
          >
            {part.value}
          </pre>
        ))}
      </div>
    </div>
  );
}

function RegexTool() {
  const [pattern, setPattern] = useState('\\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Z|a-z]{2,}\\b');
  const [flags, setFlags] = useState('g');
  const [text, setText] = useState('Contact support@aahora.app or billing@example.org for enterprise licensing.');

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
      <div className="flex flex-wrap gap-3">
        <input value={pattern} onChange={(e) => setPattern(e.target.value)} placeholder="Regular expression" className="flex-1 min-w-[220px] h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] font-mono text-sm" />
        <input value={flags} onChange={(e) => setFlags(e.target.value.replace(/[^gimsuy]/g, ''))} placeholder="Flags (g, i, m)" className="w-28 h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] font-mono text-sm" />
      </div>
      <textarea value={text} onChange={(e) => setText(e.target.value)} className="w-full h-40 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] font-mono text-sm" />
      {!result.ok ? (
        <div className="text-xs text-red-500">{result.error}</div>
      ) : (
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2 tabular-nums">
            {result.matches.length} match(es) found
          </div>
          {result.matches.length === 0 ? (
            <div className="text-sm text-slate-500">No matches for this pattern.</div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs font-mono">
              {result.matches.map((m, i) => (
                <div key={i} className="py-2 flex items-center justify-between gap-4">
                  <span className="text-[#7654F6] dark:text-[#A78BFA] font-medium">{m.match}</span>
                  <span className="text-slate-500 tabular-nums">index {m.index}</span>
                </div>
              ))}
            </div>
          )}
        </div>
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
    <div className="space-y-3">
      <div className="flex justify-end gap-2">
        <CopyButton text={html} label="Copy HTML" />
        <button onClick={() => downloadText(html, 'document.html', 'text/html')} className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium cursor-pointer">
          Export HTML
        </button>
        {onSaveProject && (
          <button onClick={() => onSaveProject('Markdown Draft', md)} className="px-3 py-1.5 rounded-lg border border-[#7654F6]/50 text-[#7654F6] dark:text-[#A78BFA] text-xs font-medium cursor-pointer">
            Save
          </button>
        )}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <textarea value={md} onChange={(e) => setMd(e.target.value)} className="w-full h-96 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] font-mono text-sm" />
        <div className="h-96 overflow-y-auto p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] tn-prose text-sm" dangerouslySetInnerHTML={{ __html: html }} />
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
      <input value={expr} onChange={(e) => setExpr(e.target.value)} className="w-full max-w-md h-12 px-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] font-mono text-lg tracking-wider" />
      <div className="flex flex-wrap gap-2">
        {presets.map((p) => (
          <button key={p.label} onClick={() => setExpr(p.val)} className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs hover:border-[#7654F6] cursor-pointer">
            {p.label}
          </button>
        ))}
      </div>
      <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]">
        <div className={`font-display text-base font-semibold ${info.valid ? 'text-slate-900 dark:text-white' : 'text-red-500'}`}>
          {info.summary}
        </div>
        {info.parts.length > 0 && (
          <div className="mt-4 grid grid-cols-1 sm:grid-cols-5 gap-3">
            {info.parts.map((p) => (
              <div key={p.field} className="p-3 rounded-lg bg-slate-50 dark:bg-[#0B0E18] border border-slate-200 dark:border-slate-800">
                <div className="font-mono text-lg font-semibold text-[#7654F6] dark:text-[#A78BFA]">{p.value}</div>
                <div className="text-xs font-medium text-slate-900 dark:text-white mt-0.5">{p.field}</div>
                <div className="text-xs text-slate-500 mt-0.5">{p.note}</div>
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
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-display font-semibold text-sm">Unix Timestamp → Date</h3>
          <button onClick={() => setTsInput(String(Math.floor(Date.now() / 1000)))} className="text-xs text-[#7654F6] dark:text-[#A78BFA] cursor-pointer">Use Now</button>
        </div>
        <input value={tsInput} onChange={(e) => setTsInput(e.target.value)} className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0E18] font-mono text-sm tabular-nums" />
        {parsedTs ? (
          <div className="space-y-1.5 text-xs font-mono text-slate-700 dark:text-slate-300">
            <div>ISO 8601: {parsedTs.toISOString()}</div>
            <div>UTC: {parsedTs.toUTCString()}</div>
            <div>Browser Time: {parsedTs.toLocaleString()}</div>
            <div>Milliseconds: {parsedTs.getTime()}</div>
          </div>
        ) : (
          <div className="text-xs text-red-500">Enter a valid Unix timestamp.</div>
        )}
      </div>

      <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-3">
        <h3 className="font-display font-semibold text-sm">Date → Unix Timestamp</h3>
        <input type="datetime-local" value={dateInput} onChange={(e) => setDateInput(e.target.value)} className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0E18] text-sm" />
        {dateToUnix && (
          <div className="space-y-1.5 text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300">
            <div>Seconds: {Math.floor(dateToUnix.getTime() / 1000)}</div>
            <div>Milliseconds: {dateToUnix.getTime()}</div>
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
    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
      <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-4">
        <div className="h-32 rounded-xl border border-slate-200 dark:border-slate-700" style={{ backgroundColor: rgb ? hex : '#7654F6' }} />
        <div className="flex items-center gap-3">
          <input type="color" value={rgb ? hex : '#7654F6'} onChange={(e) => setHex(e.target.value.toUpperCase())} className="h-10 w-14 rounded cursor-pointer bg-transparent" />
          <input value={hex} onChange={(e) => setHex(e.target.value)} className="flex-1 h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0E18] font-mono text-sm" />
        </div>
      </div>

      <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-3 text-sm">
        {rgb && hsl ? (
          <>
            <div className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-800">
              <span className="text-slate-500">HEX</span>
              <div className="flex items-center gap-2 font-mono">{hex.toUpperCase()} <CopyButton text={hex.toUpperCase()} /></div>
            </div>
            <div className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-800">
              <span className="text-slate-500">RGB</span>
              <div className="flex items-center gap-2 font-mono">rgb({rgb.r}, {rgb.g}, {rgb.b}) <CopyButton text={`rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`} /></div>
            </div>
            <div className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-800">
              <span className="text-slate-500">HSL</span>
              <div className="flex items-center gap-2 font-mono">hsl({hsl.h}, {hsl.s}%, {hsl.l}%) <CopyButton text={`hsl(${hsl.h}, ${hsl.s}%, ${hsl.l}%)`} /></div>
            </div>
            <div className="pt-2 text-xs text-slate-500 tabular-nums">
              Approx contrast vs White: {contrastWhite}:1 · vs Black: {contrastDark}:1
            </div>
          </>
        ) : (
          <div className="text-red-500 text-xs">Enter a valid 3 or 6 digit hex color.</div>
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
      <div className="flex items-center gap-3">
        <label className="text-xs font-medium text-slate-500">Paragraphs</label>
        <input type="number" min={1} max={20} value={count} onChange={(e) => setCount(Number(e.target.value))} className="w-20 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] text-sm tabular-nums" />
        <CopyButton text={output} />
      </div>
      <textarea readOnly value={output} className="w-full h-72 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] text-sm leading-relaxed" />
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
      <div className="p-3 rounded-lg border border-[#38BDF8]/30 bg-[#38BDF8]/10 text-xs text-slate-700 dark:text-slate-200">
        Server proxy mode: Requests are routed safely through the AAHORA backend with private/loopback IP blocking, 8s timeout, and 256 KB response limits.
      </div>
      <div className="flex flex-wrap gap-2">
        <select value={method} onChange={(e) => setMethod(e.target.value)} className="h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] font-mono text-sm">
          {['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD'].map((m) => (
            <option key={m} value={m}>{m}</option>
          ))}
        </select>
        <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://api.example.com/resource" className="flex-1 min-w-[240px] h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] font-mono text-sm" />
        <button onClick={send} disabled={loading} className="px-5 h-10 rounded-lg bg-[#7654F6] hover:bg-[#6442e8] text-white text-sm font-medium disabled:opacity-60 cursor-pointer">
          {loading ? 'Sending...' : 'Send Request'}
        </button>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div>
          <div className="text-xs font-medium text-slate-500 mb-1">Request Headers (JSON)</div>
          <textarea value={headersJson} onChange={(e) => setHeadersJson(e.target.value)} className="w-full h-32 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] font-mono text-xs" />
        </div>
        <div>
          <div className="text-xs font-medium text-slate-500 mb-1">Request Body</div>
          <textarea value={body} onChange={(e) => setBody(e.target.value)} disabled={method === 'GET' || method === 'HEAD'} placeholder="JSON or text payload..." className="w-full h-32 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] font-mono text-xs disabled:opacity-50" />
        </div>
      </div>
      {error && <div className="p-3 rounded-lg border border-red-500/40 bg-red-500/10 text-red-500 text-xs">{error}</div>}
      {resp && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
          <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums">
            <span>Status: <strong>{resp.status} {resp.statusText}</strong></span>
            <span className="text-slate-500">{resp.durationMs} ms · {resp.byteLength} bytes{resp.truncated ? ' (truncated)' : ''}</span>
          </div>
          <pre className="p-4 text-xs font-mono overflow-auto max-h-80">{resp.bodyText}</pre>
        </div>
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
      <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search status code or meaning (e.g. 429, redirect, timeout)..." className="w-full max-w-md h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] text-sm" />
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 text-left">
            <tr>
              <th className="py-3 px-4 font-medium">Code</th>
              <th className="py-3 px-4 font-medium">Name</th>
              <th className="py-3 px-4 font-medium">Class</th>
              <th className="py-3 px-4 font-medium">Meaning</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
            {filtered.map((s) => (
              <tr key={s.code} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                <td className="py-2.5 px-4 font-mono font-semibold tabular-nums text-[#7654F6] dark:text-[#A78BFA]">{s.code}</td>
                <td className="py-2.5 px-4 font-medium whitespace-nowrap">{s.name}</td>
                <td className="py-2.5 px-4 text-xs text-slate-500 whitespace-nowrap">{s.group}</td>
                <td className="py-2.5 px-4 text-xs text-slate-600 dark:text-slate-300">{s.desc}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
