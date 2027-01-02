import { TOOL_CATEGORIES, TOOL_REGISTRY } from '../data/toolRegistry.ts';
import type { SeoSettings, ToolDefinition } from '../types/toolnova.ts';

export const BRAND_NAME = 'AAHORA';
export const COMPANY_NAME = 'AAHORA Technologies';
export const FOUNDER_NAME = 'Ahsan Ali';
export const BRAND_TAGLINE = 'One Platform. Endless Possibilities.';
export const HOME_SEO_TITLE = 'AAHORA – Free Online PDF Editor, File Converter & Developer Tools';
export const HOME_SEO_DESCRIPTION =
  "Explore AAHORA's online PDF editor, file converters, image utilities and developer tools. Fast, easy-to-use digital tools in one platform.";

export interface PageSeoMeta {
  title: string;
  description: string;
  canonicalPath: string;
  noindex?: boolean;
  jsonLd?: Record<string, unknown>[];
}

export function getCanonicalOrigin(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }
  return 'https://aahora.ahsanali.bond';
}

export function buildOrganizationJsonLd(origin: string): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: COMPANY_NAME,
    alternateName: BRAND_NAME,
    url: origin,
    logo: `${origin}/assets/aahora-logo.png`,
    founder: {
      '@type': 'Person',
      name: FOUNDER_NAME,
    },
    slogan: BRAND_TAGLINE,
  };
}

export function buildWebsiteJsonLd(origin: string): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: BRAND_NAME,
    url: origin,
    description: HOME_SEO_DESCRIPTION,
    publisher: {
      '@type': 'Organization',
      name: COMPANY_NAME,
    },
    potentialAction: {
      '@type': 'SearchAction',
      target: `${origin}/#/tools?q={search_term_string}`,
      'query-input': 'required name=search_term_string',
    },
  };
}

export function buildToolSeoContent(tool: ToolDefinition): {
  intro: string;
  inputFormats: string;
  outputFormats: string;
  limitations: string;
  faqs: Array<{ q: string; a: string }>;
  related: ToolDefinition[];
} {
  const byCategory: Record<string, { inFmt: string; outFmt: string; limit: string }> = {
    pdf: {
      inFmt: 'PDF (.pdf), images (PNG/JPG) or plain text depending on tool',
      outFmt: 'Downloadable PDF (.pdf), PNG/JPG images, or ZIP archive',
      limit: 'Runs in browser memory; very large scanned PDFs (100+ MB) may perform slower on mobile devices.',
    },
    image: {
      inFmt: 'PNG, JPG/JPEG, WebP, and SVG (where supported)',
      outFmt: 'PNG, JPG/JPEG, WebP, PDF, or ZIP favicon pack',
      limit: 'Client-side canvas rendering respects browser memory limits and strips optional EXIF metadata on re-encode.',
    },
    developer: {
      inFmt: 'Plain text, JSON, XML, YAML, SQL, HTML, CSS, JavaScript, or Base64',
      outFmt: 'Formatted text, transformed code, decoded output, or downloadable file',
      limit:
        tool.processing === 'server'
          ? 'External requests run through server safeguards with private-IP blocking, 8s timeouts, and 256 KB response caps.'
          : 'JWT decoding inspects header and payload claims on your device without verifying cryptographic signatures.',
    },
    text: {
      inFmt: 'Plain text, Markdown, or HTML snippets',
      outFmt: 'Processed text, sanitized HTML, Markdown, or CSV/text download',
      limit: 'Regex patterns are evaluated directly in your browser; avoid catastrophic backtracking expressions on huge inputs.',
    },
    converter: {
      inFmt: 'PDF, images, CSV, JSON, plain text, or multiple text files',
      outFmt: 'Converted PDF, image, JSON, CSV, or combined text file',
      limit: 'Complex proprietary office documents with embedded macros require desktop office suites for lossless conversion.',
    },
    seo: {
      inFmt: 'Public HTTP/HTTPS URL, HTML/meta fields, robots rules, or JSON-LD',
      outFmt: 'Parsed report, meta HTML, XML sitemap, robots.txt, or ZIP icons',
      limit: 'Live website checks require publicly reachable sites and do not execute client-side JavaScript bundles.',
    },
    network: {
      inFmt: 'Public domain name, IPv4/IPv6 address, URL, or CIDR block',
      outFmt: 'Live DNS records, HTTP headers, redirect chain, or subnet table',
      limit: 'Internal, loopback, and private network addresses are blocked for security.',
    },
    data: {
      inFmt: 'CSV, TSV, or structured JSON arrays',
      outFmt: 'JSON, CSV, SQL INSERT statements, or interactive table view',
      limit: 'Very large datasets (50,000+ rows) may take a few seconds to render in the browser table.',
    },
    qr: {
      inFmt: 'URLs, plain text, WiFi credentials, vCard contacts, or uploaded QR image',
      outFmt: 'PNG or SVG QR/barcode download, decoded text, UUID, password, or hash',
      limit: 'Generated passwords and hashes use Web Crypto in your browser and are never logged or transmitted.',
    },
    productivity: {
      inFmt: 'Notes, tasks, dates, numbers, colors, URLs, or invoice line items',
      outFmt: 'Autosaved browser notes, Markdown checklist, calculated results, or printable invoice',
      limit: 'Notes and checklists persist in your current browser storage unless exported.',
    },
  };

  const spec = byCategory[tool.category] || byCategory.developer;
  const related = TOOL_REGISTRY.filter((t) => t.id !== tool.id && (t.category === tool.category || t.popular))
    .sort((a, b) => (a.category === tool.category ? -1 : 0) - (b.category === tool.category ? -1 : 0))
    .slice(0, 4);

  return {
    intro: `${tool.name} is part of ${BRAND_NAME} ${tool.category === 'pdf' ? 'PDF' : tool.category === 'developer' ? 'Dev' : 'Tools'}. ${tool.description}`,
    inputFormats: spec.inFmt,
    outputFormats: spec.outFmt,
    limitations: spec.limit,
    faqs: [
      {
        q: `Is ${tool.name} free to use on ${BRAND_NAME}?`,
        a: `Yes. ${tool.name} is available to use directly in your browser with no software installation required.`,
      },
      {
        q: `How does ${tool.name} handle my data privacy?`,
        a:
          tool.id === 'ai-background-remover'
            ? `${tool.name} keeps your images strictly on your device during cutout, refinement, and PNG export. Photos are never uploaded externally or shared with analytics systems.`
            : tool.processing === 'browser'
              ? `${tool.name} executes directly inside your browser. Your inputs and files stay on your device and are not uploaded to our servers.`
              : `${tool.name} sends only the specific URL or domain you submit through our server with strict private-network blocking and response caps.`,
      },
      {
        q: `Can I use ${tool.name} on mobile and tablet devices?`,
        a: `Yes. The ${tool.name} interface adapts cleanly across desktop, tablet, and mobile browsers with a focused dark mode workspace.`,
      },
    ],
    related,
  };
}

export function applyPageSeo(meta: PageSeoMeta) {
  if (typeof document === 'undefined') return;
  const origin = getCanonicalOrigin();
  const canonicalUrl = `${origin}${meta.canonicalPath}`;

  document.title = meta.title;

  const setMeta = (selector: string, attr: 'name' | 'property', key: string, content: string) => {
    let el = document.querySelector(selector) as HTMLMetaElement | null;
    if (!el) {
      el = document.createElement('meta');
      el.setAttribute(attr, key);
      document.head.appendChild(el);
    }
    el.setAttribute('content', content);
  };

  setMeta('meta[name="description"]', 'name', 'description', meta.description);
  setMeta('meta[name="robots"]', 'name', 'robots', meta.noindex ? 'noindex, nofollow' : 'index, follow');
  setMeta('meta[property="og:title"]', 'property', 'og:title', meta.title);
  setMeta('meta[property="og:description"]', 'property', 'og:description', meta.description);
  setMeta('meta[property="og:site_name"]', 'property', 'og:site_name', BRAND_NAME);
  setMeta('meta[property="og:url"]', 'property', 'og:url', canonicalUrl);
  setMeta('meta[property="og:image"]', 'property', 'og:image', `${origin}/og-preview.png`);
  setMeta('meta[name="twitter:title"]', 'name', 'twitter:title', meta.title);
  setMeta('meta[name="twitter:description"]', 'name', 'twitter:description', meta.description);
  setMeta('meta[name="twitter:image"]', 'name', 'twitter:image', `${origin}/og-preview.png`);

  let canonicalEl = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
  if (!canonicalEl) {
    canonicalEl = document.createElement('link');
    canonicalEl.setAttribute('rel', 'canonical');
    document.head.appendChild(canonicalEl);
  }
  canonicalEl.setAttribute('href', canonicalUrl);

  // Inject route-scoped JSON-LD cleanly
  document.querySelectorAll('script[data-aahora-seo-ld="true"]').forEach((n) => n.remove());
  const schemas = meta.jsonLd || [];
  for (const schema of schemas) {
    const script = document.createElement('script');
    script.type = 'application/ld+json';
    script.setAttribute('data-aahora-seo-ld', 'true');
    script.textContent = JSON.stringify(schema);
    document.head.appendChild(script);
  }
}

export function generateSitemapXml(baseUrl: string, seoSettings?: Partial<SeoSettings>): string {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const today = new Date().toISOString().slice(0, 10);

  const staticPaths = [
    { path: '/', priority: '1.0', changefreq: 'weekly' },
    { path: '/tools', priority: '0.9', changefreq: 'weekly' },
    { path: '/pdf-studio', priority: '0.95', changefreq: 'weekly' },
    { path: '/pricing', priority: '0.8', changefreq: 'monthly' },
    { path: '/help', priority: '0.7', changefreq: 'monthly' },
    { path: '/contact', priority: '0.6', changefreq: 'monthly' },
    { path: '/privacy', priority: '0.4', changefreq: 'yearly' },
    { path: '/terms', priority: '0.4', changefreq: 'yearly' },
    { path: '/cookies', priority: '0.4', changefreq: 'yearly' },
  ];

  const categoryEntries = TOOL_CATEGORIES.map((c) => ({
    path: `/tools/${c.id}`,
    priority: '0.8',
    changefreq: 'weekly',
  }));

  const toolEntries = TOOL_REGISTRY.filter((t) => t.id !== 'pdf-studio').map((t) => ({
    path: `/tool/${t.id}`,
    priority: t.popular ? '0.85' : '0.7',
    changefreq: 'monthly',
  }));

  const knownPaths = new Set([...staticPaths, ...categoryEntries, ...toolEntries].map((e) => e.path));
  const customEntries = (seoSettings?.customPages || [])
    .filter((p) => !p.noindex && p.path.startsWith('/') && !p.path.startsWith('/admin') && !p.path.startsWith('/dashboard') && !knownPaths.has(p.path))
    .map((p) => ({ path: p.path, priority: '0.6', changefreq: 'monthly' }));

  const all = [...staticPaths, ...categoryEntries, ...toolEntries, ...customEntries];
  const urls = all
    .map(
      (entry) =>
        `  <url>\n    <loc>${cleanBase}${entry.path}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>${entry.changefreq}</changefreq>\n    <priority>${entry.priority}</priority>\n  </url>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

export function generateRobotsTxt(baseUrl: string, seoSettings?: Partial<SeoSettings>): string {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const extra = (seoSettings?.robotsExtraRules || '').trim();
  return [
    'User-agent: *',
    'Allow: /',
    'Disallow: /api/',
    'Disallow: /admin',
    'Disallow: /dashboard',
    ...(extra ? ['', extra] : []),
    '',
    `Sitemap: ${cleanBase}/sitemap.xml`,
    '',
  ].join('\n');
}

const KNOWN_STATIC_SPA_PATHS = new Set([
  '/',
  '/tools',
  '/pdf-studio',
  '/humanizer-studio',
  '/pricing',
  '/help',
  '/contact',
  '/privacy',
  '/terms',
  '/cookies',
  '/login',
  '/register',
  '/forgot-password',
  '/dashboard',
  '/admin',
  '/deploy',
]);

const KNOWN_CATEGORY_IDS = new Set<string>(TOOL_CATEGORIES.map((c) => c.id));
const KNOWN_TOOL_IDS = new Set<string>(TOOL_REGISTRY.map((t) => t.id));

export function isKnownSpaRoute(
  rawPathname: string,
  customPages: Array<{ path: string }> = [],
  options?: { allowDefaultAdmin?: boolean; secretAdminSlug?: string }
): boolean {
  const normalized = (rawPathname || '/').split('?')[0].split('#')[0].replace(/\/+$/, '') || '/';
  if (normalized === '/admin' || normalized.startsWith('/admin/')) {
    return options?.allowDefaultAdmin !== false;
  }
  if (options?.secretAdminSlug) {
    const slug = options.secretAdminSlug.replace(/^\/+|\/+$/g, '');
    if (slug && (normalized === `/${slug}` || normalized.startsWith(`/${slug}/`))) {
      return true;
    }
  }
  if (KNOWN_STATIC_SPA_PATHS.has(normalized)) return true;
  if (normalized.startsWith('/dashboard/')) return true;

  if (normalized.startsWith('/tools/')) {
    const cat = normalized.slice('/tools/'.length);
    return KNOWN_CATEGORY_IDS.has(cat);
  }
  if (normalized.startsWith('/tool/')) {
    const id = normalized.slice('/tool/'.length);
    return KNOWN_TOOL_IDS.has(id);
  }

  return customPages.some((p) => {
    const cp = (p.path || '').trim().replace(/\/+$/, '') || '/';
    return cp === normalized;
  });
}

