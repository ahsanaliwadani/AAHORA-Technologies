import { useMemo, useState } from 'react';
import { Download, Upload } from 'lucide-react';
import { api } from '../../lib/api';
import { downloadBlob, inspectIpAddress, parseUserAgent } from '../../lib/devUtils';
import { generateFaviconZip } from '../../lib/imageUtils';
import { CopyButton } from './DevToolViews';

export function SeoNetworkToolView({ toolId }: { toolId: string }) {
  if (toolId === 'dns-lookup') return <DnsLookupView />;
  if (toolId === 'meta-tag-analyzer' || toolId === 'http-header-checker' || toolId === 'og-preview') {
    return <HttpInspectorView mode={toolId} />;
  }
  if (toolId === 'robots-checker') return <RobotsCheckerView />;
  if (toolId === 'sitemap-validator') return <SitemapValidatorView />;
  if (toolId === 'structured-data-validator') return <JsonLdValidatorView />;
  if (toolId === 'favicon-generator') return <FaviconGenView />;
  if (toolId === 'ip-validator') return <IpValidatorView />;
  if (toolId === 'url-parser') return <UrlParserView />;
  return <UserAgentView />;
}

function DnsLookupView() {
  const [domain, setDomain] = useState('example.com');
  const [type, setType] = useState<'A' | 'AAAA' | 'MX' | 'TXT' | 'CNAME' | 'NS'>('A');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [data, setData] = useState<{ domain: string; type: string; durationMs: number; records: unknown } | null>(null);

  const run = async () => {
    setError('');
    setLoading(true);
    setData(null);
    try {
      const res = await api.dnsLookup(domain, type);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'DNS lookup failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <input value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="example.com" className="flex-1 min-w-[200px] h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] font-mono text-sm" />
        <select value={type} onChange={(e) => setType(e.target.value as typeof type)} className="h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] font-mono text-sm">
          {['A', 'AAAA', 'MX', 'TXT', 'CNAME', 'NS'].map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
        <button onClick={run} disabled={loading} className="px-5 h-10 rounded-lg bg-[#7654F6] text-white text-sm font-medium disabled:opacity-60 cursor-pointer">
          {loading ? 'Querying...' : 'Lookup'}
        </button>
      </div>
      {error && <div className="p-3 rounded-lg border border-red-500/40 bg-red-500/10 text-red-500 text-xs">{error}</div>}
      {data && (
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-2">
          <div className="text-xs text-slate-500 font-mono tabular-nums">{data.domain} ({data.type}) · {data.durationMs} ms</div>
          <pre className="p-3 rounded-lg bg-slate-50 dark:bg-[#0B0E18] font-mono text-xs overflow-auto">{JSON.stringify(data.records, null, 2)}</pre>
        </div>
      )}
    </div>
  );
}

function HttpInspectorView({ mode }: { mode: 'meta-tag-analyzer' | 'http-header-checker' | 'og-preview' }) {
  const [url, setUrl] = useState('https://example.com');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [res, setRes] = useState<Awaited<ReturnType<typeof api.httpInspect>> | null>(null);

  const run = async () => {
    setError('');
    setLoading(true);
    setRes(null);
    try {
      setRes(await api.httpInspect(url));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Inspection failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="p-3 rounded-lg border border-[#38BDF8]/30 bg-[#38BDF8]/10 text-xs text-slate-700 dark:text-slate-200">
        Fetches via server-side safe inspector with private/loopback IP blocking, redirect limits, and 256 KB max response cap.
      </div>
      <div className="flex flex-wrap gap-2">
        <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://example.com" className="flex-1 min-w-[240px] h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] font-mono text-sm" />
        <button onClick={run} disabled={loading} className="px-5 h-10 rounded-lg bg-[#7654F6] text-white text-sm font-medium disabled:opacity-60 cursor-pointer">
          {loading ? 'Inspecting...' : 'Inspect URL'}
        </button>
      </div>
      {error && <div className="p-3 rounded-lg border border-red-500/40 bg-red-500/10 text-red-500 text-xs">{error}</div>}

      {res && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]">
              <div className="text-xs text-slate-500">HTTP Status</div>
              <div className="font-mono text-xl font-bold tabular-nums">{res.status}</div>
            </div>
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]">
              <div className="text-xs text-slate-500">Response Time</div>
              <div className="font-mono text-xl font-bold tabular-nums">{res.durationMs} ms</div>
            </div>
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]">
              <div className="text-xs text-slate-500">HTML Size</div>
              <div className="font-mono text-xl font-bold tabular-nums">{(res.byteLength / 1024).toFixed(1)} KB</div>
            </div>
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]">
              <div className="text-xs text-slate-500">Word Count</div>
              <div className="font-mono text-xl font-bold tabular-nums">{res.seo.wordCount}</div>
            </div>
          </div>

          {mode === 'og-preview' && (
            <div className="max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
              {res.seo.ogImage && (
                <img src={res.seo.ogImage} alt="Open Graph preview" referrerPolicy="no-referrer" className="w-full h-48 object-cover bg-slate-200 dark:bg-slate-800" />
              )}
              <div className="p-4">
                <div className="text-xs text-slate-500 truncate">{res.finalUrl}</div>
                <div className="font-display font-semibold text-base mt-1">{res.seo.ogTitle || res.seo.title || 'No title found'}</div>
                <div className="text-xs text-slate-600 dark:text-slate-400 mt-1 line-clamp-2">{res.seo.ogDescription || res.seo.description || 'No description found.'}</div>
              </div>
            </div>
          )}

          {mode !== 'http-header-checker' && (
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-2 text-xs">
              <div className="font-semibold text-sm mb-2">SEO Metadata</div>
              <div><strong>Title ({res.seo.title.length} chars):</strong> {res.seo.title || 'Missing'}</div>
              <div><strong>Description ({res.seo.description.length} chars):</strong> {res.seo.description || 'Missing'}</div>
              <div><strong>Canonical:</strong> {res.seo.canonical || 'Missing'}</div>
              <div><strong>Robots:</strong> {res.seo.robotsMeta || 'Default (index, follow)'}</div>
              <div><strong>H1 Headings:</strong> {res.seo.h1Count}</div>
              <div><strong>Twitter Card:</strong> {res.seo.twitterCard || 'Not specified'}</div>
            </div>
          )}

          {res.redirects.length > 0 && (
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-xs space-y-1">
              <div className="font-semibold mb-1">Redirect Chain</div>
              {res.redirects.map((hop, i) => (
                <div key={i} className="font-mono">{hop.status} → {hop.url}</div>
              ))}
              <div className="font-mono text-emerald-600 dark:text-emerald-400">{res.status} → {res.finalUrl}</div>
            </div>
          )}

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-left text-slate-500">
                <tr><th className="py-2 px-4">Header</th><th className="py-2 px-4">Value</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {Object.entries(res.headers).map(([k, v]) => (
                  <tr key={k}><td className="py-2 px-4 font-mono text-[#7654F6] dark:text-[#A78BFA] whitespace-nowrap">{k}</td><td className="py-2 px-4 font-mono break-all">{v}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

function RobotsCheckerView() {
  const [content, setContent] = useState('User-agent: *\nAllow: /\nDisallow: /admin/\nDisallow: /api/\nSitemap: https://example.com/sitemap.xml');
  const analysis = useMemo(() => {
    const lines = content.split(/\r?\n/);
    const issues: string[] = [];
    let agents = 0, sitemaps = 0, allows = 0, disallows = 0;
    lines.forEach((raw, idx) => {
      const line = raw.split('#')[0].trim();
      if (!line) return;
      const colon = line.indexOf(':');
      if (colon === -1) {
        issues.push(`Line ${idx + 1}: Missing colon separator ("${line}")`);
        return;
      }
      const key = line.slice(0, colon).trim().toLowerCase();
      if (key === 'user-agent') agents += 1;
      else if (key === 'sitemap') sitemaps += 1;
      else if (key === 'allow') allows += 1;
      else if (key === 'disallow') disallows += 1;
      else if (!['crawl-delay', 'host'].includes(key)) {
        issues.push(`Line ${idx + 1}: Unknown directive "${key}"`);
      }
    });
    if (!agents) issues.push('Missing at least one User-agent directive.');
    return { agents, sitemaps, allows, disallows, issues };
  }, [content]);

  return (
    <div className="space-y-4">
      <textarea value={content} onChange={(e) => setContent(e.target.value)} className="w-full h-48 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] font-mono text-sm" />
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]">User-agents: <strong className="tabular-nums">{analysis.agents}</strong></div>
        <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]">Allow rules: <strong className="tabular-nums">{analysis.allows}</strong></div>
        <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]">Disallow rules: <strong className="tabular-nums">{analysis.disallows}</strong></div>
        <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]">Sitemaps: <strong className="tabular-nums">{analysis.sitemaps}</strong></div>
      </div>
      <div className={`p-4 rounded-xl border text-xs ${analysis.issues.length ? 'border-amber-500/40 bg-amber-500/10' : 'border-emerald-500/40 bg-emerald-500/10'}`}>
        {analysis.issues.length === 0 ? 'Valid robots.txt syntax.' : analysis.issues.map((i, idx) => <div key={idx}>{i}</div>)}
      </div>
    </div>
  );
}

function SitemapValidatorView() {
  const [xml, setXml] = useState('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>https://example.com/</loc><lastmod>2026-12-01</lastmod></url>\n  <url><loc>https://example.com/tools</loc><lastmod>2026-12-15</lastmod></url>\n</urlset>');
  const parsed = useMemo(() => {
    try {
      const doc = new DOMParser().parseFromString(xml, 'application/xml');
      const err = doc.querySelector('parsererror');
      if (err) return { ok: false as const, error: 'Malformed XML sitemap.' };
      const urls = Array.from(doc.querySelectorAll('url')).map((u) => ({
        loc: u.querySelector('loc')?.textContent || '',
        lastmod: u.querySelector('lastmod')?.textContent || '-',
      }));
      return { ok: true as const, urls };
    } catch {
      return { ok: false as const, error: 'Parse error.' };
    }
  }, [xml]);

  return (
    <div className="space-y-4">
      <textarea value={xml} onChange={(e) => setXml(e.target.value)} className="w-full h-44 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] font-mono text-xs" />
      {!parsed.ok ? (
        <div className="text-xs text-red-500">{parsed.error}</div>
      ) : (
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]">
          <div className="text-xs text-emerald-600 dark:text-emerald-400 font-medium mb-2 tabular-nums">Valid XML · {parsed.urls.length} URL(s)</div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs font-mono">
            {parsed.urls.map((u, i) => (
              <div key={i} className="py-1.5 flex justify-between gap-4"><span className="truncate">{u.loc}</span><span className="text-slate-500 shrink-0">{u.lastmod}</span></div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function JsonLdValidatorView() {
  const [raw, setRaw] = useState('{\n  "@context": "https://schema.org",\n  "@type": "SoftwareApplication",\n  "name": "AAHORA",\n  "applicationCategory": "UtilitiesApplication"\n}');
  const check = useMemo(() => {
    try {
      const obj = JSON.parse(raw);
      const notes: string[] = [];
      if (!obj['@context']) notes.push('Missing @context property (expected https://schema.org).');
      if (!obj['@type']) notes.push('Missing @type property.');
      return { ok: true, notes, obj };
    } catch (err) {
      return { ok: false, notes: [err instanceof Error ? err.message : 'Invalid JSON'] };
    }
  }, [raw]);

  return (
    <div className="space-y-4">
      <textarea value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full h-56 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] font-mono text-xs" />
      <div className={`p-4 rounded-xl border text-xs ${check.ok && !check.notes.length ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' : 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'}`}>
        {check.ok && !check.notes.length ? 'Valid JSON-LD structured data block with @context and @type.' : check.notes.map((n, i) => <div key={i}>{n}</div>)}
      </div>
    </div>
  );
}

function FaviconGenView() {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const handleFile = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true);
    setDone(false);
    try {
      const zip = await generateFaviconZip(f);
      downloadBlob(zip, 'aahora-favicons.zip');
      setDone(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <label className="flex flex-col items-center p-10 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] cursor-pointer text-center">
        <Upload className="w-6 h-6 text-[#7654F6] mb-2" />
        <span className="text-sm font-medium">{busy ? 'Generating favicon ZIP...' : 'Upload a square logo (PNG, JPG, or SVG)'}</span>
        <span className="text-xs text-slate-500 mt-1">Creates 16, 32, 48, 180, 192, 512 PNGs + site.webmanifest</span>
        <input type="file" accept="image/*" onChange={(e) => handleFile(e.target.files?.[0])} className="hidden" />
      </label>
      {done && (
        <div className="p-3 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs inline-flex items-center gap-2">
          <Download className="w-4 h-4" /> Favicon pack downloaded as aahora-favicons.zip
        </div>
      )}
    </div>
  );
}

function IpValidatorView() {
  const [ip, setIp] = useState('192.168.1.1');
  const info = useMemo(() => inspectIpAddress(ip), [ip]);
  return (
    <div className="space-y-4 max-w-lg">
      <input value={ip} onChange={(e) => setIp(e.target.value)} placeholder="Enter IPv4 or IPv6 address" className="w-full h-11 px-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] font-mono text-sm" />
      <div className={`p-4 rounded-xl border text-sm ${info.valid ? 'border-emerald-500/40 bg-emerald-500/10' : 'border-red-500/40 bg-red-500/10'}`}>
        {info.valid ? (
          <div className="space-y-1">
            <div className="font-semibold">Valid {info.version} address</div>
            <div className="text-xs text-slate-600 dark:text-slate-300">Scope: {info.scope}</div>
            <div className="text-xs font-mono">Normalized: {info.normalized}</div>
          </div>
        ) : (
          <div className="text-red-600 dark:text-red-300 text-xs">{info.error}</div>
        )}
      </div>
    </div>
  );
}

function UrlParserView() {
  const [urlStr, setUrlStr] = useState('https://aahora.app:443/tools/pdf-studio?mode=edit&zoom=125#page-2');
  const parsed = useMemo(() => {
    try {
      const u = new URL(urlStr);
      return { ok: true as const, u };
    } catch {
      return { ok: false as const };
    }
  }, [urlStr]);

  return (
    <div className="space-y-4">
      <input value={urlStr} onChange={(e) => setUrlStr(e.target.value)} className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] font-mono text-sm" />
      {parsed.ok ? (
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-2 text-xs font-mono">
          <div>Protocol: <strong>{parsed.u.protocol}</strong></div>
          <div>Origin: <strong>{parsed.u.origin}</strong></div>
          <div>Hostname: <strong>{parsed.u.hostname}</strong></div>
          <div>Port: <strong>{parsed.u.port || '(default)'}</strong></div>
          <div>Pathname: <strong>{parsed.u.pathname}</strong></div>
          <div>Hash: <strong>{parsed.u.hash || '(none)'}</strong></div>
          <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
            <div className="font-semibold mb-1">Query Parameters</div>
            {Array.from(parsed.u.searchParams.entries()).length === 0 ? (
              <div className="text-slate-500">No query parameters.</div>
            ) : (
              Array.from(parsed.u.searchParams.entries()).map(([k, v], i) => (
                <div key={i} className="flex justify-between py-0.5"><span className="text-[#7654F6] dark:text-[#A78BFA]">{k}</span><span>{v}</span></div>
              ))
            )}
          </div>
        </div>
      ) : (
        <div className="text-xs text-red-500">Enter a valid absolute URL including protocol (https://).</div>
      )}
    </div>
  );
}

function UserAgentView() {
  const [ua, setUa] = useState(typeof navigator !== 'undefined' ? navigator.userAgent : '');
  const info = useMemo(() => parseUserAgent(ua), [ua]);
  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <textarea value={ua} onChange={(e) => setUa(e.target.value)} className="flex-1 h-24 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] font-mono text-xs" />
        <CopyButton text={ua} />
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]"><div className="text-xs text-slate-500">Browser</div><div className="font-semibold mt-0.5">{info.browser}</div></div>
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]"><div className="text-xs text-slate-500">Operating System</div><div className="font-semibold mt-0.5">{info.os}</div></div>
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]"><div className="text-xs text-slate-500">Engine</div><div className="font-semibold mt-0.5">{info.engine}</div></div>
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]"><div className="text-xs text-slate-500">Device Class</div><div className="font-semibold mt-0.5">{info.device}</div></div>
      </div>
    </div>
  );
}
