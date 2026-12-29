import { useMemo, useState } from 'react';
import { Download, Search, Upload } from 'lucide-react';
import { api } from '../../lib/api';
import { downloadBlob, inspectIpAddress, parseUserAgent } from '../../lib/devUtils';
import { generateFaviconZip } from '../../lib/imageUtils';
import { CopyButton } from './DevToolViews';
import {
  WorkbenchAlert,
  WorkbenchEditorPane,
  wbBtnPrimaryCls,
  wbInputCls,
  wbSelectCls,
} from './WorkbenchPrimitives';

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
      <div className="aa-output-card rounded-2xl p-3 flex flex-wrap gap-2.5">
        <input
          value={domain}
          onChange={(e) => setDomain(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && run()}
          placeholder="example.com"
          className={`${wbInputCls} flex-1 min-w-[200px] font-mono`}
        />
        <select value={type} onChange={(e) => setType(e.target.value as typeof type)} className={`${wbSelectCls} font-mono font-semibold w-28`}>
          {['A', 'AAAA', 'MX', 'TXT', 'CNAME', 'NS'].map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
        <button type="button" onClick={run} disabled={loading} className={`${wbBtnPrimaryCls} px-5`}>
          <Search className="w-3.5 h-3.5" />
          {loading ? 'Querying...' : 'Lookup'}
        </button>
      </div>
      {error && <WorkbenchAlert tone="error">{error}</WorkbenchAlert>}
      {data && (
        <WorkbenchEditorPane
          label={`${data.domain} (${data.type})`}
          formatTag={`${data.durationMs} MS`}
          value={JSON.stringify(data.records, null, 2)}
          readOnly
          heightClass="h-72"
          downloadName={`dns-${data.domain}-${data.type}.json`}
        />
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
      <WorkbenchAlert tone="info">
        Fetches via server-side safe inspector with private/loopback IP blocking, redirect limits, and 256 KB max response cap.
      </WorkbenchAlert>
      <div className="aa-output-card rounded-2xl p-3 flex flex-wrap gap-2.5">
        <input
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && run()}
          placeholder="https://example.com"
          className={`${wbInputCls} flex-1 min-w-[240px] font-mono`}
        />
        <button type="button" onClick={run} disabled={loading} className={`${wbBtnPrimaryCls} px-5`}>
          <Search className="w-3.5 h-3.5" />
          {loading ? 'Inspecting...' : 'Inspect URL'}
        </button>
      </div>
      {error && <WorkbenchAlert tone="error">{error}</WorkbenchAlert>}

      {res && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              ['HTTP Status', String(res.status)],
              ['Response Time', `${res.durationMs} ms`],
              ['HTML Size', `${(res.byteLength / 1024).toFixed(1)} KB`],
              ['Word Count', String(res.seo.wordCount)],
            ].map(([label, val]) => (
              <div key={label} className="aa-output-card p-4 rounded-2xl">
                <div className="text-[11px] font-medium text-[var(--aa-muted)]">{label}</div>
                <div className="font-mono text-xl font-bold text-[var(--aa-text)] tabular-nums mt-1">{val}</div>
              </div>
            ))}
          </div>

          {mode === 'og-preview' && (
            <div className="aa-output-card max-w-lg rounded-2xl overflow-hidden">
              {res.seo.ogImage && (
                <img src={res.seo.ogImage} alt="Open Graph preview" loading="lazy" decoding="async" referrerPolicy="no-referrer" className="w-full h-48 object-cover bg-[var(--aa-bg-secondary)]" />
              )}
              <div className="p-4">
                <div className="text-xs font-mono text-[var(--aa-subtle)] truncate">{res.finalUrl}</div>
                <div className="font-display font-semibold text-base text-[var(--aa-text)] mt-1">{res.seo.ogTitle || res.seo.title || 'No title found'}</div>
                <div className="text-xs text-[var(--aa-muted)] mt-1 line-clamp-2">{res.seo.ogDescription || res.seo.description || 'No description found.'}</div>
              </div>
            </div>
          )}

          {mode !== 'http-header-checker' && (
            <div className="aa-output-card p-5 rounded-2xl space-y-2.5 text-xs">
              <div className="font-display font-semibold text-sm text-[var(--aa-text)] mb-2">SEO Metadata</div>
              <div className="grid gap-2 text-[var(--aa-muted)]">
                <div><strong className="text-[var(--aa-text)]">Title ({res.seo.title.length} chars):</strong> {res.seo.title || 'Missing'}</div>
                <div><strong className="text-[var(--aa-text)]">Description ({res.seo.description.length} chars):</strong> {res.seo.description || 'Missing'}</div>
                <div><strong className="text-[var(--aa-text)]">Canonical:</strong> <span className="font-mono text-[var(--aa-primary)]">{res.seo.canonical || 'Missing'}</span></div>
                <div><strong className="text-[var(--aa-text)]">Robots:</strong> {res.seo.robotsMeta || 'Default (index, follow)'}</div>
                <div><strong className="text-[var(--aa-text)]">H1 Headings:</strong> <span className="tabular-nums">{res.seo.h1Count}</span></div>
                <div><strong className="text-[var(--aa-text)]">Twitter Card:</strong> {res.seo.twitterCard || 'Not specified'}</div>
              </div>
            </div>
          )}

          {res.redirects.length > 0 && (
            <div className="aa-output-card p-4 rounded-2xl text-xs space-y-1.5">
              <div className="font-semibold text-[var(--aa-text)] mb-1">Redirect Chain</div>
              {res.redirects.map((hop, i) => (
                <div key={i} className="font-mono text-[var(--aa-muted)]">{hop.status} → {hop.url}</div>
              ))}
              <div className="font-mono text-emerald-600 dark:text-emerald-400">{res.status} → {res.finalUrl}</div>
            </div>
          )}

          <WorkbenchEditorPane label="Response Headers" formatTag={`${Object.keys(res.headers).length} HEADERS`} heightClass="max-h-96">
            <table className="w-full text-xs">
              <thead className="border-b border-[var(--aa-border)] text-left text-[var(--aa-muted)] bg-[var(--aa-bg-secondary)]">
                <tr><th className="py-2.5 px-4 font-semibold">Header</th><th className="py-2.5 px-4 font-semibold">Value</th></tr>
              </thead>
              <tbody className="divide-y divide-[var(--aa-border)]">
                {Object.entries(res.headers).map(([k, v]) => (
                  <tr key={k} className="hover:bg-[var(--aa-hover)]">
                    <td className="py-2 px-4 font-mono text-[var(--aa-primary)] whitespace-nowrap">{k}</td>
                    <td className="py-2 px-4 font-mono text-[var(--aa-text)] break-all">{v}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </WorkbenchEditorPane>
        </div>
      )}
    </div>
  );
}

function RobotsCheckerView() {
  const [content, setContent] = useState('User-agent: *\nAllow: /\nDisallow: /admin/\nDisallow: /api/\nSitemap: https://aahora.ahsanali.bond/sitemap.xml');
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
      <WorkbenchEditorPane
        label="robots.txt Content"
        formatTag="TEXT"
        value={content}
        onChange={setContent}
        heightClass="h-56"
        showLineNumbers
        downloadName="robots.txt"
      />
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        {[
          ['User-agents', analysis.agents],
          ['Allow rules', analysis.allows],
          ['Disallow rules', analysis.disallows],
          ['Sitemaps', analysis.sitemaps],
        ].map(([label, val]) => (
          <div key={String(label)} className="aa-output-card p-3.5 rounded-2xl">
            <div className="text-[var(--aa-muted)]">{label}</div>
            <div className="font-mono text-xl font-bold text-[var(--aa-text)] tabular-nums mt-0.5">{val}</div>
          </div>
        ))}
      </div>
      <WorkbenchAlert tone={analysis.issues.length ? 'warning' : 'success'}>
        {analysis.issues.length === 0 ? 'Valid robots.txt syntax.' : analysis.issues.map((i, idx) => <div key={idx}>{i}</div>)}
      </WorkbenchAlert>
    </div>
  );
}

function SitemapValidatorView() {
  const [xml, setXml] = useState('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>https://aahora.ahsanali.bond/</loc><lastmod>2026-12-01</lastmod></url>\n  <url><loc>https://aahora.ahsanali.bond/tools</loc><lastmod>2026-12-15</lastmod></url>\n</urlset>');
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
      <WorkbenchEditorPane
        label="Sitemap XML"
        formatTag="XML"
        value={xml}
        onChange={setXml}
        heightClass="h-52"
        showLineNumbers
        downloadName="sitemap.xml"
      />
      {!parsed.ok ? (
        <WorkbenchAlert tone="error">{parsed.error}</WorkbenchAlert>
      ) : (
        <WorkbenchEditorPane
          label="Extracted URLs"
          formatTag={`${parsed.urls.length} VALID`}
          heightClass="max-h-72"
        >
          <div className="divide-y divide-[var(--aa-border)] text-xs font-mono">
            {parsed.urls.map((u, i) => (
              <div key={i} className="px-4 py-2.5 flex justify-between gap-4 hover:bg-[var(--aa-hover)]">
                <span className="truncate text-[var(--aa-primary)]">{u.loc}</span>
                <span className="text-[var(--aa-subtle)] shrink-0 tabular-nums">{u.lastmod}</span>
              </div>
            ))}
          </div>
        </WorkbenchEditorPane>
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
      <WorkbenchEditorPane
        label="JSON-LD Structured Data"
        formatTag="JSON-LD"
        value={raw}
        onChange={setRaw}
        heightClass="h-64"
        showLineNumbers
        downloadName="schema.jsonld"
      />
      <WorkbenchAlert tone={check.ok && !check.notes.length ? 'success' : 'warning'}>
        {check.ok && !check.notes.length
          ? 'Valid JSON-LD structured data block with @context and @type.'
          : check.notes.map((n, i) => <div key={i}>{n}</div>)}
      </WorkbenchAlert>
    </div>
  );
}

function FaviconGenView() {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');

  const handleFile = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true);
    setDone(false);
    setError('');
    try {
      const zip = await generateFaviconZip(f);
      downloadBlob(zip, 'aahora-favicons.zip');
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate favicon package from this image.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <label className="aa-output-card flex flex-col items-center p-12 rounded-2xl border-dashed border-2 border-[var(--aa-border)] hover:border-[#7654F6]/65 cursor-pointer text-center transition-colors">
        <div className="w-12 h-12 rounded-2xl bg-[#7654F6]/15 border border-[#7654F6]/30 flex items-center justify-center mb-3">
          <Upload className="w-5 h-5 text-[var(--aa-primary)]" />
        </div>
        <span className="text-sm font-semibold text-[var(--aa-text)]">{busy ? 'Generating favicon ZIP...' : 'Upload a square logo (PNG, JPG, or SVG)'}</span>
        <span className="text-xs text-[var(--aa-muted)] mt-1">Creates 16, 32, 48, 180, 192, 512 PNGs + site.webmanifest</span>
        <input type="file" accept="image/*" onChange={(e) => handleFile(e.target.files?.[0])} className="hidden" />
      </label>
      {error && <WorkbenchAlert tone="error">{error}</WorkbenchAlert>}
      {done && (
        <WorkbenchAlert tone="success">
          <span className="inline-flex items-center gap-2">
            <Download className="w-4 h-4" /> Favicon pack downloaded as aahora-favicons.zip
          </span>
        </WorkbenchAlert>
      )}
    </div>
  );
}

function IpValidatorView() {
  const [ip, setIp] = useState('192.168.1.1');
  const info = useMemo(() => inspectIpAddress(ip), [ip]);
  return (
    <div className="space-y-4 max-w-lg">
      <div className="aa-output-card rounded-2xl p-3">
        <input value={ip} onChange={(e) => setIp(e.target.value)} placeholder="Enter IPv4 or IPv6 address" className={`${wbInputCls} w-full font-mono`} />
      </div>
      <WorkbenchAlert tone={info.valid ? 'success' : 'error'}>
        {info.valid ? (
          <div className="space-y-1 text-sm">
            <div className="font-semibold">Valid {info.version} address</div>
            <div className="text-xs">Scope: {info.scope}</div>
            <div className="text-xs font-mono">Normalized: {info.normalized}</div>
          </div>
        ) : (
          <span>{info.error}</span>
        )}
      </WorkbenchAlert>
    </div>
  );
}

function UrlParserView() {
  const [urlStr, setUrlStr] = useState('https://aahora.ahsanali.bond:443/tools/pdf-studio?mode=edit&zoom=125#page-2');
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
      <div className="aa-output-card rounded-2xl p-3">
        <input value={urlStr} onChange={(e) => setUrlStr(e.target.value)} className={`${wbInputCls} w-full font-mono`} />
      </div>
      {parsed.ok ? (
        <div className="aa-output-card rounded-2xl p-5 space-y-2.5 text-xs font-mono">
          {[
            ['Protocol', parsed.u.protocol],
            ['Origin', parsed.u.origin],
            ['Hostname', parsed.u.hostname],
            ['Port', parsed.u.port || '(default)'],
            ['Pathname', parsed.u.pathname],
            ['Hash', parsed.u.hash || '(none)'],
          ].map(([k, v]) => (
            <div key={k} className="flex items-center justify-between gap-4 py-1.5 border-b border-[var(--aa-border)]">
              <span className="text-[var(--aa-muted)]">{k}</span>
              <span className="text-[var(--aa-text)] break-all text-right">{v}</span>
            </div>
          ))}
          <div className="pt-2">
            <div className="font-semibold text-[var(--aa-text)] mb-2">Query Parameters</div>
            {Array.from(parsed.u.searchParams.entries()).length === 0 ? (
              <div className="text-[var(--aa-subtle)]">No query parameters.</div>
            ) : (
              Array.from(parsed.u.searchParams.entries()).map(([k, v], i) => (
                <div key={i} className="flex justify-between py-1"><span className="text-[var(--aa-primary)]">{k}</span><span className="text-[var(--aa-text)]">{v}</span></div>
              ))
            )}
          </div>
        </div>
      ) : (
        <WorkbenchAlert tone="error">Enter a valid absolute URL including protocol (https://).</WorkbenchAlert>
      )}
    </div>
  );
}

function UserAgentView() {
  const [ua, setUa] = useState(typeof navigator !== 'undefined' ? navigator.userAgent : '');
  const info = useMemo(() => parseUserAgent(ua), [ua]);
  return (
    <div className="space-y-4">
      <WorkbenchEditorPane
        label="User-Agent String"
        formatTag="UA"
        value={ua}
        onChange={setUa}
        heightClass="h-28"
        onClear={() => setUa('')}
        headerExtra={<CopyButton text={ua} label="Copy" />}
      />
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
        {[
          ['Browser', info.browser],
          ['Operating System', info.os],
          ['Engine', info.engine],
          ['Device Class', info.device],
        ].map(([k, v]) => (
          <div key={k} className="aa-output-card p-4 rounded-2xl">
            <div className="text-[11px] font-medium text-[var(--aa-muted)]">{k}</div>
            <div className="font-semibold text-[var(--aa-text)] mt-1">{v}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
