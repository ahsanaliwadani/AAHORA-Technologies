import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Copy, Star } from 'lucide-react';
import { TOOL_BY_ID, getCategoryMeta } from '../data/toolRegistry';
import { api } from '../lib/api';
import {
  applyPageSeo,
  BRAND_NAME,
  buildToolSeoContent,
  COMPANY_NAME,
  getCanonicalOrigin,
} from '../lib/seo';
import type { AppRoute, ToolOverrideConfig, UserProfile } from '../types/toolnova';
import { ToolIcon } from './ToolIcon';
import { DevToolView } from './tools/DevToolViews';
import { FileForgeToolView } from './tools/FileForgeViews';
import { ProductivityToolView } from './tools/ProductivityViews';
import { QrGeneratorToolView } from './tools/QrGeneratorViews';
import { SeoNetworkToolView } from './tools/SeoNetworkViews';
import { TextDataToolView } from './tools/TextDataViews';

interface ToolRunnerProps {
  toolId: string;
  user: UserProfile | null;
  favorites: string[];
  disabledTools: string[];
  toolOverrides?: Record<string, ToolOverrideConfig>;
  onToggleFavorite: (toolId: string) => void;
  onNavigate: (r: AppRoute) => void;
}

export function ToolRunner({
  toolId,
  user,
  favorites,
  disabledTools,
  toolOverrides = {},
  onToggleFavorite,
  onNavigate,
}: ToolRunnerProps) {
  const baseTool = TOOL_BY_ID[toolId];
  const ov = toolOverrides[toolId];
  const tool = baseTool
    ? {
        ...baseTool,
        category: ov?.category || baseTool.category,
        tier: ov?.tier || baseTool.tier,
        description: ov?.description || baseTool.description,
      }
    : undefined;
  const [savedToast, setSavedToast] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const seoContent = useMemo(() => (tool ? buildToolSeoContent(tool) : null), [tool]);

  useEffect(() => {
    if (!tool || !seoContent) {
      applyPageSeo({
        title: `Tool Not Found (404) | ${BRAND_NAME}`,
        description: `The requested tool could not be found on ${BRAND_NAME}.`,
        canonicalPath: `/tool/${toolId}`,
        noindex: true,
      });
      return;
    }

    const origin = getCanonicalOrigin();
    const cat = getCategoryMeta(tool.category);
    applyPageSeo({
      title: tool.seoTitle,
      description: tool.description,
      canonicalPath: `/tool/${tool.id}`,
      jsonLd: [
        {
          '@context': 'https://schema.org',
          '@type': 'SoftwareApplication',
          name: tool.name,
          description: tool.description,
          applicationCategory: 'UtilitiesApplication',
          operatingSystem: 'Web Browser',
          url: `${origin}/tool/${tool.id}`,
          publisher: { '@type': 'Organization', name: COMPANY_NAME },
          offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
        },
        {
          '@context': 'https://schema.org',
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: BRAND_NAME, item: `${origin}/` },
            { '@type': 'ListItem', position: 2, name: cat.name, item: `${origin}/tools/${cat.id}` },
            { '@type': 'ListItem', position: 3, name: tool.name, item: `${origin}/tool/${tool.id}` },
          ],
        },
        {
          '@context': 'https://schema.org',
          '@type': 'FAQPage',
          mainEntity: seoContent.faqs.map((f) => ({
            '@type': 'Question',
            name: f.q,
            acceptedAnswer: { '@type': 'Answer', text: f.a },
          })),
        },
      ],
    });

    api
      .logUsage({
        toolId: tool.id,
        toolName: tool.name,
        processing: tool.processing,
        durationMs: 0,
        status: 'ok',
      })
      .catch(() => {});
  }, [tool, toolId, seoContent]);

  if (!tool || !seoContent) {
    return (
      <div className="aa-card rounded-2xl p-12 text-center space-y-3">
        <div className="font-mono text-xs font-semibold text-[#A78BFA]">404</div>
        <h1 className="font-display text-2xl font-bold text-white">Tool not found</h1>
        <p className="text-sm text-slate-400">This tool link does not match any active {BRAND_NAME} utility.</p>
        <button
          onClick={() => onNavigate({ page: 'tools', category: 'all' })}
          className="mt-2 px-4 py-2 rounded-lg bg-[#7654F6] hover:bg-[#6442e8] text-white text-sm font-medium cursor-pointer transition-colors"
        >
          Browse All Tools
        </button>
      </div>
    );
  }

  if (disabledTools.includes(tool.id) || ov?.enabled === false || ov?.maintenance) {
    return (
      <div className="aa-card rounded-2xl p-12 text-center space-y-3">
        <h1 className="font-display text-xl font-bold text-white">
          {ov?.maintenance ? `${tool.name} is undergoing scheduled maintenance` : `${tool.name} is temporarily disabled`}
        </h1>
        <p className="text-sm text-slate-400 mt-2">
          {ov?.maintenance
            ? 'This utility will return shortly once updates complete.'
            : 'An administrator has paused this tool.'}
        </p>
      </div>
    );
  }

  const cat = getCategoryMeta(tool.category);
  const isFav = favorites.includes(tool.id);

  const handleSaveProject = async (title: string, data: string) => {
    if (!user) {
      onNavigate({ page: 'auth', mode: 'login' });
      return;
    }
    try {
      await api.saveProject({
        toolId: tool.id,
        title,
        category: tool.category,
        payloadSummary: data.slice(0, 120),
        data,
      });
      setSavedToast('Saved to your account projects.');
      setTimeout(() => setSavedToast(''), 2500);
    } catch (err) {
      setSavedToast(err instanceof Error ? err.message : 'Save failed.');
    }
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-white/[0.08]">
        <div>
          <button
            onClick={() => onNavigate({ page: 'tools', category: tool.category })}
            className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white mb-3 cursor-pointer transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            {cat.name}
          </button>
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-[#7654F6]/15 border border-[#7654F6]/30 flex items-center justify-center shrink-0">
              <ToolIcon name={tool.icon} className="w-5 h-5 text-[#A78BFA]" />
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">{tool.name}</h1>
          </div>
          <p className="mt-2.5 text-sm text-slate-400 max-w-2xl leading-relaxed">{seoContent.intro}</p>
          <div className="mt-2.5 text-xs text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>{tool.subcategory}</span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span className={tool.processing === 'browser' ? 'text-slate-300' : 'text-[#38BDF8]'}>
              {tool.processing === 'browser'
                ? 'Processes privately on your device'
                : tool.processing === 'server'
                  ? 'Uses secure server lookup'
                  : 'Hybrid processing'}
            </span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span className="uppercase">{tool.tier} tier</span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleCopyLink}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-white/[0.1] bg-white/[0.03] hover:bg-white/[0.07] text-xs font-medium text-slate-300 hover:text-white cursor-pointer transition-colors"
          >
            {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedLink ? 'Copied' : 'Copy link'}
          </button>
          <button
            onClick={() => onToggleFavorite(tool.id)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border text-xs font-medium shrink-0 cursor-pointer transition-colors ${
              isFav
                ? 'border-amber-400/50 bg-amber-400/12 text-amber-300'
                : 'border-white/[0.1] bg-white/[0.03] text-slate-300 hover:border-amber-400/50 hover:text-white'
            }`}
          >
            <Star className={`w-3.5 h-3.5 ${isFav ? 'fill-amber-400 text-amber-400' : ''}`} />
            {isFav ? 'Favorited' : 'Favorite'}
          </button>
        </div>
      </div>

      {savedToast && (
        <div className="p-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 text-emerald-300 text-xs">
          {savedToast}
        </div>
      )}

      {/* Real Tool Engine */}
      <div>
        {tool.category === 'developer' && <DevToolView toolId={tool.id} onSaveProject={handleSaveProject} />}
        {(tool.category === 'pdf' ||
          tool.category === 'image' ||
          ['txt-to-pdf', 'text-file-merger', 'file-size-converter', 'file-metadata-viewer'].includes(tool.id)) && (
          <FileForgeToolView toolId={tool.id} />
        )}
        {(tool.category === 'text' || tool.category === 'data' || tool.id === 'csv-to-json' || tool.id === 'json-to-csv') && (
          <TextDataToolView toolId={tool.id} />
        )}
        {tool.category === 'qr' && <QrGeneratorToolView toolId={tool.id} />}
        {(tool.category === 'seo' || tool.category === 'network') && <SeoNetworkToolView toolId={tool.id} />}
        {tool.category === 'productivity' && <ProductivityToolView toolId={tool.id} />}
      </div>

      {/* SEO Helpful Documentation, Specs, FAQs & Internal Links */}
      <section className="mt-10 pt-8 border-t border-white/[0.08] space-y-6 text-sm">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="aa-card rounded-2xl p-5">
            <h2 className="font-display font-semibold text-white mb-2.5">How to use {tool.name}</h2>
            <ol className="list-decimal pl-5 space-y-1.5 text-slate-400 text-xs leading-relaxed">
              {tool.howTo.map((step, idx) => (
                <li key={idx}>{step}</li>
              ))}
            </ol>
          </div>

          <div className="aa-card rounded-2xl p-5 space-y-3 text-xs text-slate-400 leading-relaxed">
            <div>
              <h2 className="font-display font-semibold text-sm text-white mb-2">Formats &amp; limits</h2>
              <p>
                <strong className="text-slate-200">Input:</strong> {seoContent.inputFormats}
              </p>
              <p className="mt-1.5">
                <strong className="text-slate-200">Output:</strong> {seoContent.outputFormats}
              </p>
            </div>
            <div>
              <strong className="text-slate-200">Limitations:</strong> {seoContent.limitations}
            </div>
          </div>

          <div className="aa-card rounded-2xl p-5 flex flex-col justify-between gap-3">
            <div>
              <h2 className="font-display font-semibold text-white mb-2">Privacy model</h2>
              <p className="text-xs text-slate-400 leading-relaxed">
                {tool.processing === 'browser'
                  ? 'This utility executes entirely in client-side JavaScript/WebAssembly. Your inputs, files, and results stay on your device and are not uploaded to our servers.'
                  : 'This utility sends only the requested external URL or domain to the AAHORA server with private/loopback IP blocking, request timeouts, and response size caps.'}
              </p>
            </div>
            <button
              onClick={() => onNavigate({ page: 'pdf-studio' })}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#A78BFA] hover:text-white cursor-pointer transition-colors"
            >
              Open AAHORA PDF Studio <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Visible FAQ matching FAQPage JSON-LD */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
          {seoContent.faqs.map((faq) => (
            <div key={faq.q} className="aa-card rounded-2xl p-5 space-y-1.5">
              <h3 className="font-display text-xs font-semibold text-white">{faq.q}</h3>
              <p className="text-xs text-slate-400 leading-relaxed">{faq.a}</p>
            </div>
          ))}
        </div>

        {/* Related tools for crawlable internal linking */}
        {seoContent.related.length > 0 && (
          <div className="pt-4">
            <h2 className="font-display font-semibold text-sm text-white mb-3">Related {BRAND_NAME} tools</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              {seoContent.related.map((rel) => (
                <button
                  key={rel.id}
                  onClick={() =>
                    onNavigate(rel.id === 'pdf-studio' ? { page: 'pdf-studio' } : { page: 'tool', toolId: rel.id })
                  }
                  className="group aa-card aa-card-interactive aa-card-rim text-left p-4 rounded-xl cursor-pointer flex items-start gap-3"
                >
                  <span className="w-8 h-8 rounded-lg bg-[#7654F6]/15 border border-[#7654F6]/25 flex items-center justify-center shrink-0">
                    <ToolIcon name={rel.icon} className="w-4 h-4 text-[#A78BFA]" />
                  </span>
                  <div className="min-w-0">
                    <div className="font-medium text-xs text-white group-hover:text-[#C4B5FD] truncate transition-colors">
                      {rel.name}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5 line-clamp-2">{rel.description}</div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
