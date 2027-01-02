import { useMemo, useState } from 'react';
import {
  AlignLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  Download,
  Lock,
  PenTool,
  Search,
  ShieldCheck,
  Type,
} from 'lucide-react';
import heroSuiteImg from '../assets/images/hero_aahora_suite_1798379573784.jpg';
import devSuiteImg from '../assets/images/dev_tools_suite_1798379575541.jpg';
import { TOOL_BY_ID, TOOL_CATEGORIES, TOOL_REGISTRY } from '../data/toolRegistry';
import { getRecentToolIds } from '../lib/recentTools';
import { searchTools } from '../lib/toolSearch';
import type { AnnouncementItem, AppRoute, PlanDefinition, ToolDefinition } from '../types/toolnova';
import { BrandEmblem } from './BrandLogo';
import { navigateWithHref, safePublicHref, safePublicImage } from './SiteOverlays';
import { ToolIcon } from './ToolIcon';
import { Button, Tabs } from './ui';

interface HomeViewProps {
  onNavigate: (r: AppRoute) => void;
  plans: PlanDefinition[];
  disabledTools: string[];
  announcements: AnnouncementItem[];
}

const QUICK_WORKFLOWS = [
  { label: 'Remove Background', route: { page: 'tool', toolId: 'ai-background-remover' } as AppRoute },
  { label: 'Edit PDF', route: { page: 'pdf-studio' } as AppRoute },
  { label: 'Merge PDF', route: { page: 'tool', toolId: 'merge-pdf' } as AppRoute },
  { label: 'Compress Image', route: { page: 'tool', toolId: 'image-compressor' } as AppRoute },
  { label: 'JSON Formatter', route: { page: 'tool', toolId: 'json-formatter' } as AppRoute },
  { label: 'QR Generator', route: { page: 'tool', toolId: 'qr-generator' } as AppRoute },
];

export function HomeView({ onNavigate, plans, disabledTools, announcements }: HomeViewProps) {
  const [search, setSearch] = useState('');
  const [billing, setBilling] = useState<'monthly' | 'annual'>('monthly');

  const disabledSet = useMemo(() => new Set(disabledTools), [disabledTools]);
  const activeTools = useMemo(
    () => TOOL_REGISTRY.filter((t) => !disabledSet.has(t.id)),
    [disabledSet],
  );

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const t of activeTools) counts[t.category] = (counts[t.category] || 0) + 1;
    return counts;
  }, [activeTools]);

  const recentTools = useMemo(
    () =>
      getRecentToolIds()
        .map((id) => TOOL_BY_ID[id])
        .filter((t): t is ToolDefinition => Boolean(t && !disabledSet.has(t.id)))
        .slice(0, 4),
    [disabledSet],
  );

  const searchMatches = useMemo(() => {
    const q = search.trim();
    if (!q) return [];
    return searchTools(q, { disabledIds: disabledSet }).slice(0, 7).map((r) => r.tool);
  }, [search, disabledSet]);

  const popularTools = useMemo(
    () => activeTools.filter((t) => t.popular).slice(0, 9),
    [activeTools],
  );

  const latestTools = useMemo(
    () => activeTools.filter((t) => t.isNew).slice(0, 3),
    [activeTools],
  );

  const highlightCard = useMemo(
    () => announcements.find((a) => a.active !== false && a.displayType === 'card'),
    [announcements],
  );

  return (
    <div className="overflow-x-clip">
      {highlightCard && (
        <div className="max-w-[1280px] mx-auto px-6 pt-6">
          <div className="aa-card rounded-2xl overflow-hidden flex flex-col md:flex-row items-stretch">
            {safePublicImage(highlightCard.imageUrl) && (
              <div className="md:w-64 h-44 md:h-auto shrink-0 bg-[var(--aa-bg-secondary)]">
                <img
                  src={safePublicImage(highlightCard.imageUrl)}
                  alt={highlightCard.title}
                  loading="lazy"
                  decoding="async"
                  className="w-full h-full object-cover"
                />
              </div>
            )}
            <div className="flex-1 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1.5 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  {highlightCard.badgeLabel && (
                    <span className="px-2 py-0.5 rounded-full bg-[#7654F6]/15 border border-[#7654F6]/30 text-[#A78BFA] text-[10px] font-bold uppercase tracking-wider">
                      {highlightCard.badgeLabel}
                    </span>
                  )}
                  <span className="font-display text-base font-bold text-[var(--aa-text)]">
                    {highlightCard.title}
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-[var(--aa-muted)] leading-relaxed max-w-2xl">
                  {highlightCard.body}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {highlightCard.ctaLabel && safePublicHref(highlightCard.ctaUrl) && (
                  <button
                    type="button"
                    onClick={() => navigateWithHref(highlightCard.ctaUrl, onNavigate)}
                    className="aa-btn-primary px-4 h-9 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {highlightCard.ctaLabel}
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
                {highlightCard.secondaryCtaLabel && safePublicHref(highlightCard.secondaryCtaUrl) && (
                  <button
                    type="button"
                    onClick={() => navigateWithHref(highlightCard.secondaryCtaUrl, onNavigate)}
                    className="aa-btn-secondary px-3.5 h-9 rounded-xl text-xs font-medium cursor-pointer"
                  >
                    {highlightCard.secondaryCtaLabel}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Hero Section — Open editorial canvas with restrained focal lighting */}
      <section className="relative">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[420px] bg-[radial-gradient(ellipse_55%_45%_at_50%_-10%,rgba(118,84,246,0.14),transparent_72%)] dark:bg-[radial-gradient(ellipse_60%_50%_at_50%_-10%,rgba(118,84,246,0.18),transparent_74%)]"
        />
        <div className="relative max-w-[1280px] mx-auto px-6 pt-16 pb-20 lg:pt-24 lg:pb-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-stretch">
            <div className="lg:col-span-7 flex flex-col justify-center">
              <h1 className="font-display text-[clamp(2.5rem,5vw,4.35rem)] font-bold leading-[1.03] tracking-[-0.03em] text-[var(--aa-text)]">
                One platform.{' '}
                <span className="bg-gradient-to-r from-[#7654F6] via-[#9B7CF8] to-[#F09BCB] bg-clip-text text-transparent">
                  Endless possibilities.
                </span>
              </h1>
              <p className="mt-6 text-base sm:text-lg text-[var(--aa-muted)] max-w-xl leading-relaxed">
                Edit PDFs, convert files and images, format developer code, and run SEO or network checks inside one fast, private workspace.
              </p>

              {/* Command Search */}
              <div className="mt-8 relative max-w-xl">
                <div
                  className="flex items-center gap-3 px-4 h-12.5 rounded-xl bg-[var(--aa-surface)] border border-[var(--aa-border-strong)] focus-within:border-[var(--aa-primary)] focus-within:ring-3 focus-within:ring-[var(--aa-focus-ring)] transition-all"
                  style={{ boxShadow: 'var(--aa-shadow-soft)' }}
                >
                  <Search className="w-4 h-4 text-[var(--aa-subtle)] shrink-0" />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        setSearch('');
                        return;
                      }
                      if (e.key === 'Enter' && search.trim()) {
                        if (searchMatches[0] && searchMatches.length === 1) {
                          const match = searchMatches[0];
                          setSearch('');
                          onNavigate(
                            match.id === 'pdf-studio'
                              ? { page: 'pdf-studio' }
                              : match.id === 'humanizer-studio'
                                ? { page: 'humanizer-studio' }
                                : { page: 'tool', toolId: match.id },
                          );
                        } else {
                          onNavigate({ page: 'tools', category: 'all', query: search.trim() });
                        }
                      }
                    }}
                    placeholder="Find a tool — edit PDF, merge, JSON, QR code..."
                    className="flex-1 bg-transparent text-sm text-[var(--aa-text)] placeholder:text-[var(--aa-subtle)] focus:outline-none"
                  />
                  {search && (
                    <button
                      type="button"
                      onClick={() => onNavigate({ page: 'tools', category: 'all', query: search.trim() })}
                      className="text-xs font-medium text-[var(--aa-primary)] hover:underline whitespace-nowrap cursor-pointer"
                    >
                      Search all
                    </button>
                  )}
                </div>

                {searchMatches.length > 0 && (
                  <div
                    className="aa-popover-in absolute left-0 right-0 top-14.5 z-30 rounded-xl border border-[var(--aa-border-strong)] bg-[var(--aa-surface)] overflow-hidden p-1.5"
                    style={{ boxShadow: 'var(--aa-shadow-float)' }}
                  >
                    {searchMatches.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => {
                          setSearch('');
                          if (t.id === 'pdf-studio') onNavigate({ page: 'pdf-studio' });
                          else if (t.id === 'humanizer-studio') onNavigate({ page: 'humanizer-studio' });
                          else onNavigate({ page: 'tool', toolId: t.id });
                        }}
                        className="w-full px-3 py-2.5 rounded-lg flex items-center justify-between gap-3 text-left hover:bg-[var(--aa-hover)] transition-colors cursor-pointer group"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-8 h-8 rounded-lg bg-[var(--aa-bg-secondary)] border border-[var(--aa-border)] flex items-center justify-center shrink-0">
                            <ToolIcon name={t.icon} className="w-4 h-4 text-[var(--aa-primary)]" />
                          </span>
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-[var(--aa-text)] truncate">
                              {t.name}
                            </div>
                            <div className="text-xs text-[var(--aa-muted)] truncate">
                              {t.subcategory} · {t.id === 'ai-background-remover' ? 'On-device' : t.processing === 'browser' ? 'In browser' : 'Server'}
                            </div>
                          </div>
                        </div>
                        <ArrowRight className="w-3.5 h-3.5 text-[var(--aa-subtle)] group-hover:text-[var(--aa-primary)] shrink-0 transition-colors" />
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <Button
                  variant="primary"
                  size="lg"
                  leftIcon={<PenTool className="w-4 h-4" />}
                  onClick={() => onNavigate({ page: 'pdf-studio' })}
                >
                  Launch PDF Studio
                </Button>
                <Button
                  variant="secondary"
                  size="lg"
                  rightIcon={<ArrowRight className="w-4 h-4" />}
                  onClick={() => onNavigate({ page: 'tools', category: 'all' })}
                >
                  Browse {activeTools.length} tools
                </Button>
              </div>

              <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[var(--aa-subtle)]">
                <span>Quick open:</span>
                {QUICK_WORKFLOWS.map((q) => (
                  <button
                    key={q.label}
                    type="button"
                    onClick={() => onNavigate(q.route)}
                    className="text-[var(--aa-muted)] hover:text-[var(--aa-text)] underline decoration-[var(--aa-border-strong)] underline-offset-4 cursor-pointer transition-colors"
                  >
                    {q.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="lg:col-span-5 flex">
              <div
                className="relative w-full rounded-2xl overflow-hidden border border-[var(--aa-border)] bg-[var(--aa-bg-secondary)] aspect-[4/3] lg:aspect-auto lg:min-h-[380px]"
                style={{ boxShadow: 'var(--aa-shadow-float)' }}
              >
                <img
                  src={heroSuiteImg}
                  alt="AAHORA unified document, image converter, and developer workspace"
                  loading="eager"
                  fetchPriority="high"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover object-top"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#090811]/90 via-[#090811]/30 to-transparent flex flex-col justify-end p-6">
                  <div className="text-xs font-medium text-[#A78BFA] mb-1">Browser-first architecture</div>
                  <div className="font-display text-base sm:text-lg font-semibold text-[#F8F7FF] leading-snug">
                    Your documents stay on your device — edit, convert, sign, and download without queues.
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Open Hairline Suite Index (replaces 10 repetitive bordered cards) */}
          <div className="mt-18 pt-10 border-t border-[var(--aa-border)]">
            <div className="flex flex-wrap items-baseline justify-between gap-2 mb-6">
              <h2 className="font-display text-base font-semibold text-[var(--aa-text)]">
                {TOOL_CATEGORIES.length} specialized suites
              </h2>
              <button
                type="button"
                onClick={() => onNavigate({ page: 'tools', category: 'all' })}
                className="text-xs font-medium text-[var(--aa-primary)] hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                Full directory <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 border-t border-[var(--aa-border)]">
              {TOOL_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => onNavigate({ page: 'tools', category: cat.id })}
                  className="group py-4 pr-4 border-b border-[var(--aa-border)] text-left flex items-center justify-between gap-3 hover:bg-[var(--aa-hover)] px-2 -mx-2 rounded-lg sm:rounded-none sm:mx-0 sm:px-3 transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <ToolIcon
                      name={cat.icon}
                      className="w-4 h-4 text-[var(--aa-subtle)] group-hover:text-[var(--aa-primary)] shrink-0 transition-colors"
                    />
                    <span className="text-sm font-medium text-[var(--aa-text)] truncate">
                      {cat.shortName}
                    </span>
                  </span>
                  <span className="text-xs font-mono tabular-nums text-[var(--aa-subtle)] shrink-0">
                    {categoryCounts[cat.id] || 0}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {recentTools.length > 0 && (
            <div className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
              <span className="text-[var(--aa-subtle)]">Recently opened:</span>
              {recentTools.map((rt) => (
                <button
                  key={rt.id}
                  type="button"
                  onClick={() =>
                    onNavigate(
                      rt.id === 'pdf-studio'
                        ? { page: 'pdf-studio' }
                        : rt.id === 'humanizer-studio'
                          ? { page: 'humanizer-studio' }
                          : { page: 'tool', toolId: rt.id },
                    )
                  }
                  className="inline-flex items-center gap-1.5 font-medium text-[var(--aa-muted)] hover:text-[var(--aa-primary)] cursor-pointer transition-colors"
                >
                  <ToolIcon name={rt.icon} className="w-3.5 h-3.5" />
                  <span>{rt.name}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Flagship PDF Studio Showcase */}
      <section className="border-y border-[var(--aa-border)] bg-[var(--aa-bg-secondary)]/60">
        <div className="max-w-[1280px] mx-auto px-6 py-24 grid grid-cols-1 lg:grid-cols-12 gap-14 items-center">
          <div className="lg:col-span-6">
            <button
              type="button"
              onClick={() => onNavigate({ page: 'pdf-studio' })}
              aria-label="Open AAHORA PDF Studio"
              className="group w-full text-left rounded-2xl overflow-hidden aspect-[16/10] flex flex-col border border-[var(--aa-border-strong)] bg-[#090811] cursor-pointer transition-transform duration-200 hover:-translate-y-0.5"
              style={{ boxShadow: 'var(--aa-shadow-float)' }}
            >
              <div className="h-9.5 px-4 border-b border-white/[0.08] bg-[#100D1C] flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <BrandEmblem className="w-4.5 h-4.5" alt="AAHORA PDF" />
                  <span className="text-[11px] font-medium text-[#F8F7FF] whitespace-nowrap">
                    PDF Studio
                  </span>
                  <span className="text-white/25 hidden sm:inline">·</span>
                  <span className="text-[11px] text-[#A7A2B8] truncate hidden sm:inline">
                    agreement-draft.pdf
                  </span>
                </div>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#7654F6] text-[10px] font-medium text-white shrink-0">
                  <Download className="w-3 h-3" /> Export
                </span>
              </div>

              <div className="flex-1 min-h-0 grid grid-cols-12 bg-[#090811]">
                <div className="col-span-2 border-r border-white/[0.06] p-2.5 hidden sm:flex flex-col gap-2 bg-[#0D0B17]">
                  {[1, 2, 3].map((pg) => (
                    <div
                      key={pg}
                      className={`rounded p-1 bg-white/95 flex flex-col gap-1 ${
                        pg === 1 ? 'ring-2 ring-[#7654F6]' : 'opacity-60'
                      }`}
                    >
                      <div className="h-1.5 w-2/3 rounded-sm bg-slate-300" />
                      <div className="h-1 w-full rounded-sm bg-slate-200" />
                      <div className="h-1 w-4/5 rounded-sm bg-slate-200" />
                      <div className="h-2.5 w-full rounded-sm bg-slate-100 mt-0.5" />
                    </div>
                  ))}
                </div>

                <div className="col-span-12 sm:col-span-7 p-4 sm:p-5 flex items-center justify-center">
                  <div className="w-full max-w-[265px] h-full bg-[#FAF9FD] rounded-md shadow-[0_18px_40px_rgba(0,0,0,0.65)] p-4 sm:p-5 flex flex-col justify-between text-[#0F0D1A]">
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200">
                        <span className="font-display text-[11px] font-semibold tracking-tight">
                          Service Agreement
                        </span>
                        <span className="font-mono text-[9px] text-slate-400">Page 1</span>
                      </div>
                      <div className="space-y-1.5">
                        <div className="h-1.5 w-11/12 rounded-full bg-slate-200" />
                        <div className="h-1.5 w-4/5 rounded-full bg-slate-200" />
                      </div>
                      <div className="px-2 py-1.5 rounded bg-[#7654F6]/10 ring-1 ring-[#7654F6] text-[10px] font-medium flex items-center justify-between">
                        <span>Payment terms: Net 30</span>
                        <span className="w-px h-3 bg-[#7654F6]" />
                      </div>
                      <div className="space-y-1.5 pt-0.5">
                        <div className="h-1.5 w-full rounded-full bg-slate-200" />
                        <div className="h-1.5 w-5/6 rounded-full bg-slate-200" />
                        <div className="h-1.5 w-2/3 rounded-full bg-slate-200" />
                      </div>
                    </div>

                    <div className="pt-3 border-t border-slate-200 flex items-end justify-between gap-2">
                      <div>
                        <div className="font-signature text-lg leading-none text-[#2B2259]">
                          Ahsan Ali
                        </div>
                        <div className="h-px w-20 bg-slate-300 mt-1" />
                      </div>
                      <span className="font-mono text-[8px] text-slate-400">Signed</span>
                    </div>
                  </div>
                </div>

                <div className="col-span-3 border-l border-white/[0.06] bg-[#0D0B17] p-3 hidden sm:flex flex-col justify-between text-[10px]">
                  <div className="space-y-3">
                    <div className="flex items-center gap-1.5 text-[#F8F7FF] font-medium">
                      <Type className="w-3 h-3 text-[#A78BFA]" /> Text
                    </div>
                    <div className="space-y-1">
                      <div className="text-[9px] text-[#78728E]">Typeface</div>
                      <div className="px-2 py-1 rounded bg-[#151222] border border-white/[0.08] text-[#F8F7FF]">
                        Helvetica
                      </div>
                    </div>
                    <div className="space-y-1">
                      <div className="text-[9px] text-[#78728E]">Size</div>
                      <div className="px-2 py-1 rounded bg-[#151222] border border-white/[0.08] font-mono text-[#F8F7FF] tabular-nums">
                        11.5 pt
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <div className="text-[9px] text-[#78728E]">Color</div>
                      <div className="flex items-center gap-1.5">
                        <span className="w-3.5 h-3.5 rounded-full bg-[#0F0D1A] ring-1 ring-[#A78BFA]" />
                        <span className="w-3.5 h-3.5 rounded-full bg-[#7654F6]" />
                        <span className="w-3.5 h-3.5 rounded-full bg-[#F09BCB]" />
                        <AlignLeft className="w-3 h-3 text-[#A7A2B8] ml-auto" />
                      </div>
                    </div>
                  </div>
                  <div className="text-[9px] font-medium text-[#A78BFA] group-hover:text-white transition-colors">
                    Open editor →
                  </div>
                </div>
              </div>
            </button>
          </div>

          <div className="lg:col-span-6">
            <div className="text-xs font-medium text-[var(--aa-primary)] mb-2.5">
              Flagship editor
            </div>
            <h2 className="font-display text-3xl sm:text-4xl font-semibold tracking-[-0.025em] text-[var(--aa-text)]">
              AAHORA PDF Studio
            </h2>
            <p className="mt-4 text-base text-[var(--aa-muted)] leading-relaxed max-w-lg">
              Click any text line in your PDF to update wording live with matched font, size, and color overlays. Sign documents, fill forms, reorder pages, and export clean PDFs right in the browser.
            </p>
            <ul className="mt-7 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-sm text-[var(--aa-text)]">
              {[
                'Live text cover & replacement',
                'Matched font family, size & color',
                'Draw, type, or upload signatures',
                'Drag-and-drop page reordering',
                'Fillable AcroForm fields',
                'Watermarks, page numbers & undo',
              ].map((feat) => (
                <li key={feat} className="flex items-center gap-2.5">
                  <Check className="w-4 h-4 text-[var(--aa-primary)] shrink-0" />
                  <span>{feat}</span>
                </li>
              ))}
            </ul>
            <div className="mt-9 flex flex-wrap gap-3">
              <Button variant="primary" size="md" onClick={() => onNavigate({ page: 'pdf-studio' })}>
                Open PDF Studio
              </Button>
              <Button
                variant="secondary"
                size="md"
                onClick={() => onNavigate({ page: 'tools', category: 'pdf' })}
              >
                PDF utilities
              </Button>
            </div>
          </div>
        </div>
      </section>

      {/* Popular Tools — Open hairline architectural grid (zero repetitive card boxes) */}
      <section className="max-w-[1280px] mx-auto px-6 py-24">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-12">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-[-0.025em] text-[var(--aa-text)]">
              Popular tools
            </h2>
            <p className="mt-2 text-sm sm:text-base text-[var(--aa-muted)]">
              Everyday utilities built for creators, students, developers, and teams.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate({ page: 'tools', category: 'all' })}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--aa-primary)] hover:underline whitespace-nowrap cursor-pointer"
          >
            View all tools
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 border-t border-[var(--aa-border)]">
          {popularTools.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() =>
                t.id === 'pdf-studio'
                  ? onNavigate({ page: 'pdf-studio' })
                  : t.id === 'humanizer-studio'
                    ? onNavigate({ page: 'humanizer-studio' })
                    : onNavigate({ page: 'tool', toolId: t.id })
              }
              className="group p-6 sm:p-7 border-b border-[var(--aa-border)] md:odd:border-r lg:odd:border-r-0 lg:[&:not(:nth-child(3n))]:border-r text-left flex flex-col justify-between min-h-[188px] hover:bg-[var(--aa-hover)] transition-colors cursor-pointer"
            >
              <div>
                <div className="flex items-center justify-between gap-3 mb-4">
                  <div className="w-9 h-9 rounded-lg bg-[var(--aa-bg-secondary)] border border-[var(--aa-border)] flex items-center justify-center text-[var(--aa-primary)] group-hover:bg-[var(--aa-primary)] group-hover:text-white group-hover:border-[var(--aa-primary)] transition-colors">
                    <ToolIcon name={t.icon} className="w-4.5 h-4.5" />
                  </div>
                  <ArrowUpRight className="w-4 h-4 text-[var(--aa-subtle)] opacity-0 -translate-y-0.5 group-hover:opacity-100 group-hover:translate-y-0 group-hover:text-[var(--aa-primary)] transition-all" />
                </div>
                <h3 className="font-display text-base font-semibold text-[var(--aa-text)]">
                  {t.name}
                </h3>
                <p className="mt-1.5 text-sm text-[var(--aa-muted)] leading-relaxed line-clamp-2">
                  {t.description}
                </p>
              </div>
              <div className="mt-5 flex items-center gap-2 text-xs text-[var(--aa-subtle)]">
                <span>{t.subcategory}</span>
                <span aria-hidden="true">·</span>
                <span>
                  {t.id === 'ai-background-remover' ? 'On-device' : t.processing === 'browser' ? 'In browser' : t.processing === 'server' ? 'Server' : 'Hybrid'}
                </span>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Developer & Creative Split */}
      <section className="border-y border-[var(--aa-border)] bg-[var(--aa-bg-secondary)]/60">
        <div className="max-w-[1280px] mx-auto px-6 py-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-14 items-center">
            <div className="lg:col-span-5">
              <div className="text-xs font-medium text-[var(--aa-primary)] mb-2.5">
                Unified suite
              </div>
              <h2 className="font-display text-3xl sm:text-4xl font-semibold tracking-[-0.025em] text-[var(--aa-text)]">
                Built for focused technical and creative work
              </h2>
              <p className="mt-4 text-base text-[var(--aa-muted)] leading-relaxed">
                Format JSON, SQL, and CSS, inspect DNS and SEO tags, resize and convert images, and generate styled QR codes without bouncing between single-purpose sites.
              </p>

              <div className="mt-8 border-t border-[var(--aa-border)] divide-y divide-[var(--aa-border)]">
                {latestTools.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() =>
                      t.id === 'pdf-studio'
                        ? onNavigate({ page: 'pdf-studio' })
                        : t.id === 'humanizer-studio'
                          ? onNavigate({ page: 'humanizer-studio' })
                          : onNavigate({ page: 'tool', toolId: t.id })
                    }
                    className="group w-full py-3.5 flex items-center justify-between gap-4 text-left hover:pl-1.5 transition-all cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <ToolIcon name={t.icon} className="w-4 h-4 text-[var(--aa-primary)] shrink-0" />
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-[var(--aa-text)] truncate">{t.name}</div>
                        <div className="text-xs text-[var(--aa-subtle)] truncate">{t.subcategory}</div>
                      </div>
                    </div>
                    <ArrowRight className="w-4 h-4 text-[var(--aa-subtle)] group-hover:text-[var(--aa-primary)] shrink-0 transition-colors" />
                  </button>
                ))}
              </div>
            </div>

            <div className="lg:col-span-7">
              <div
                className="rounded-2xl overflow-hidden border border-[var(--aa-border)] bg-[var(--aa-surface)] aspect-[16/10]"
                style={{ boxShadow: 'var(--aa-shadow-float)' }}
              >
                <img
                  src={devSuiteImg}
                  alt="AAHORA modular developer, document conversion, QR, and color tools"
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Design Principles — Open editorial 3-column strip (zero boxes) */}
      <section className="max-w-[1280px] mx-auto px-6 py-24">
        <div className="max-w-2xl mb-14">
          <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-[-0.025em] text-[var(--aa-text)]">
            Engineered around privacy, speed, and clarity
          </h2>
          <p className="mt-2.5 text-sm sm:text-base text-[var(--aa-muted)] leading-relaxed">
            Every workspace surface is designed to stay quiet, predictable, and focused on your output.
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-10 lg:gap-12">
          {[
            {
              index: '01',
              title: 'Private by design',
              body: 'Core PDF editing, image conversions, text utilities, and developer formatters execute directly inside your browser. Files stay on your device from start to download.',
            },
            {
              index: '02',
              title: 'Instant execution',
              body: 'Zero upload queues and zero desktop installers. Jump to any tool in milliseconds with fuzzy command search or keyboard shortcuts.',
            },
            {
              index: '03',
              title: 'Dual-theme precision',
              body: 'Switch seamlessly between a deep obsidian dark theme and a crisp daylight workspace built for desktop, tablet, and mobile screens.',
            },
          ].map((item) => (
            <div key={item.index} className="pt-6 border-t border-[var(--aa-border-strong)] space-y-3">
              <div className="font-mono text-xs text-[var(--aa-primary)] tabular-nums">
                {item.index}
              </div>
              <h3 className="font-display text-xl font-semibold text-[var(--aa-text)]">
                {item.title}
              </h3>
              <p className="text-sm text-[var(--aa-muted)] leading-relaxed">{item.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Pricing Summary */}
      <section className="border-t border-[var(--aa-border)] bg-[var(--aa-bg-secondary)]/55">
        <div className="max-w-[1280px] mx-auto px-6 py-24">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-5 mb-12">
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-[-0.025em] text-[var(--aa-text)]">
                Simple, transparent pricing
              </h2>
              <p className="mt-2 text-sm sm:text-base text-[var(--aa-muted)]">
                Start free. Upgrade when you need larger uploads, higher quotas, and batch exports.
              </p>
            </div>
            <Tabs
              variant="segmented"
              value={billing}
              onChange={(v) => setBilling(v as 'monthly' | 'annual')}
              ariaLabel="Billing interval"
              items={[
                { id: 'monthly', label: 'Monthly' },
                { id: 'annual', label: 'Annual · Save 17%' },
              ]}
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
            {plans.map((p) => {
              const price = billing === 'monthly' ? p.priceMonthly : Number((p.priceAnnual / 12).toFixed(2));
              const highlight = p.id === 'pro';
              return (
                <div
                  key={p.id}
                  className={`rounded-2xl p-7 sm:p-8 flex flex-col justify-between ${
                    highlight ? 'aa-card-featured' : 'aa-card'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-[var(--aa-muted)]">{p.audience}</span>
                      {highlight && (
                        <span className="font-medium text-[var(--aa-primary)]">Most popular</span>
                      )}
                    </div>
                    <h3 className="font-display text-2xl font-semibold text-[var(--aa-text)] mt-2">
                      {p.name}
                    </h3>
                    <div className="mt-5 flex items-baseline gap-1.5">
                      <span className="font-display text-4xl font-bold tabular-nums text-[var(--aa-text)] tracking-tight">
                        ${price.toFixed(price === 0 ? 0 : 2)}
                      </span>
                      <span className="text-xs text-[var(--aa-subtle)]">/ month</span>
                    </div>
                    <div className="mt-5 pt-4 border-t border-[var(--aa-border)] grid grid-cols-3 gap-2 text-xs tabular-nums">
                      <div>
                        <div className="font-semibold text-[var(--aa-text)] font-mono">
                          {p.dailyOperations}
                        </div>
                        <div className="text-[var(--aa-subtle)] mt-0.5">daily ops</div>
                      </div>
                      <div>
                        <div className="font-semibold text-[var(--aa-text)] font-mono">
                          {p.maxUploadMb} MB
                        </div>
                        <div className="text-[var(--aa-subtle)] mt-0.5">max file</div>
                      </div>
                      <div>
                        <div className="font-semibold text-[var(--aa-text)] font-mono">
                          {p.batchLimit}
                        </div>
                        <div className="text-[var(--aa-subtle)] mt-0.5">batch</div>
                      </div>
                    </div>
                    <ul className="mt-6 space-y-2.5 text-sm text-[var(--aa-muted)]">
                      {p.features.map((f) => (
                        <li key={f} className="flex items-start gap-2.5">
                          <Check className="w-4 h-4 text-[var(--aa-primary)] shrink-0 mt-0.5" />
                          <span>{f}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <Button
                    variant={highlight ? 'primary' : 'secondary'}
                    size="lg"
                    className="mt-8 w-full"
                    onClick={() => onNavigate({ page: 'pricing' })}
                  >
                    {p.id === 'free' ? 'Start free' : `Choose ${p.name}`}
                  </Button>
                </div>
              );
            })}
          </div>
          <div className="mt-8 flex items-center justify-center gap-2 text-xs text-[var(--aa-subtle)]">
            <ShieldCheck className="w-3.5 h-3.5 text-[var(--aa-primary)]" />
            <span>No card required for Free · Switch or cancel anytime</span>
            <Lock className="w-3 h-3 ml-1 opacity-70" />
          </div>
        </div>
      </section>
    </div>
  );
}
