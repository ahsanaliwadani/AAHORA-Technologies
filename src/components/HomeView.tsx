import { useMemo, useState } from 'react';
import {
  AlignLeft,
  ArrowRight,
  Check,
  Download,
  Layers,
  Lock,
  PenTool,
  Search,
  ShieldCheck,
  Sparkles,
  Type,
  Zap,
} from 'lucide-react';
import heroSuiteImg from '../assets/images/hero_aahora_suite_1798379573784.jpg';
import devSuiteImg from '../assets/images/dev_tools_suite_1798379575541.jpg';
import { TOOL_BY_ID, TOOL_CATEGORIES, TOOL_REGISTRY } from '../data/toolRegistry';
import { getRecentToolIds } from '../lib/recentTools';
import { searchTools } from '../lib/toolSearch';
import type { AnnouncementItem, AppRoute, PlanDefinition, ToolDefinition } from '../types/toolnova';
import { BrandEmblem } from './BrandLogo';
import { ToolIcon } from './ToolIcon';

interface HomeViewProps {
  onNavigate: (r: AppRoute) => void;
  plans: PlanDefinition[];
  disabledTools: string[];
  announcements: AnnouncementItem[];
}

const QUICK_WORKFLOWS = [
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
    [disabledSet]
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
    [disabledSet]
  );

  // Use fuzzy typo-tolerant ranking engine across names, synonyms, and tasks
  const searchMatches = useMemo(() => {
    const q = search.trim();
    if (!q) return [];
    return searchTools(q, { disabledIds: disabledSet }).slice(0, 8).map((r) => r.tool);
  }, [search, disabledSet]);

  const popularTools = useMemo(
    () => activeTools.filter((t) => t.popular).slice(0, 9),
    [activeTools]
  );

  const latestTools = useMemo(
    () => activeTools.filter((t) => t.isNew).slice(0, 4),
    [activeTools]
  );

  return (
    <div className="overflow-x-clip">
      {announcements[0] && (
        <div className="border-b border-white/[0.06] bg-[#0D101B]/90 backdrop-blur-sm">
          <div className="max-w-[1280px] mx-auto px-6 py-2.5 flex items-center justify-between gap-4 text-xs text-slate-300">
            <div className="truncate flex items-center gap-2">
              <Sparkles className="w-3.5 h-3.5 text-[#A78BFA] shrink-0" />
              <span className="font-semibold text-white">{announcements[0].title}</span>
              <span className="text-slate-500 hidden sm:inline">·</span>
              <span className="hidden sm:inline truncate text-slate-400">{announcements[0].body}</span>
            </div>
            <button
              onClick={() => onNavigate({ page: 'pdf-studio' })}
              className="text-[#A78BFA] hover:text-white font-medium whitespace-nowrap shrink-0 hover:underline cursor-pointer transition-colors"
            >
              Open Studio
            </button>
          </div>
        </div>
      )}

      {/* Hero Section */}
      <section className="relative">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 -top-24 h-[520px] bg-[radial-gradient(ellipse_65%_55%_at_50%_0%,rgba(118,84,246,0.22),transparent_72%)]"
        />
        <div className="relative max-w-[1280px] mx-auto px-6 pt-16 pb-20 lg:pt-24 lg:pb-28">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-14 items-center">
            <div className="lg:col-span-7 flex flex-col justify-center">
              <h1 className="font-display text-[clamp(2.5rem,4.9vw,4.25rem)] font-bold leading-[1.05] tracking-[-0.025em] text-[#F8FAFC]">
                One Name.{' '}
                <span className="bg-gradient-to-r from-[#7654F6] via-[#9D7CFA] to-[#38BDF8] bg-clip-text text-transparent">
                  Endless Possibilities.
                </span>
              </h1>
              <p className="mt-6 text-base sm:text-lg text-slate-300/95 max-w-xl leading-relaxed">
                AAHORA brings together AAHORA PDF, AAHORA Tools, and AAHORA Dev — edit documents, convert files and images, format code, and run SEO checks inside one fast, private workspace.
              </p>

              {/* Universal Fuzzy Search */}
              <div className="mt-9 relative max-w-xl">
                <div className="flex items-center gap-3 px-4 h-13 rounded-2xl bg-[#0D111E]/95 border border-white/[0.12] shadow-[0_14px_38px_rgba(0,0,0,0.45)] focus-within:border-[#7654F6] focus-within:ring-2 focus-within:ring-[#7654F6]/25 transition-all">
                  <Search className="w-4 h-4 text-slate-400 shrink-0" />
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
                          onNavigate(match.id === 'pdf-studio' ? { page: 'pdf-studio' } : { page: 'tool', toolId: match.id });
                        } else {
                          onNavigate({ page: 'tools', category: 'all', query: search.trim() });
                        }
                      }
                    }}
                    placeholder="What would you like to do? (Edit PDF, Merge, JSON, QR Code...)"
                    className="flex-1 bg-transparent text-sm text-white placeholder:text-slate-500 focus:outline-none"
                  />
                  {search && (
                    <button
                      onClick={() => onNavigate({ page: 'tools', category: 'all', query: search.trim() })}
                      className="text-xs font-semibold text-[#A78BFA] hover:text-white whitespace-nowrap cursor-pointer transition-colors"
                    >
                      Search all
                    </button>
                  )}
                </div>

                {searchMatches.length > 0 && (
                  <div className="absolute left-0 right-0 top-15 z-30 rounded-2xl border border-white/[0.1] bg-[#0C101E]/98 backdrop-blur-xl overflow-hidden shadow-[0_24px_60px_rgba(0,0,0,0.72)] p-1.5">
                    {searchMatches.map((t) => (
                      <button
                        key={t.id}
                        onClick={() => {
                          setSearch('');
                          if (t.id === 'pdf-studio') onNavigate({ page: 'pdf-studio' });
                          else onNavigate({ page: 'tool', toolId: t.id });
                        }}
                        className="w-full px-3.5 py-2.5 rounded-xl flex items-center justify-between gap-3 text-left hover:bg-[#7654F6]/15 transition-colors cursor-pointer group"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-8 h-8 rounded-lg bg-[#7654F6]/15 border border-[#7654F6]/25 flex items-center justify-center shrink-0">
                            <ToolIcon name={t.icon} className="w-4 h-4 text-[#A78BFA]" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-white group-hover:text-[#C4B5FD] truncate transition-colors">{t.name}</div>
                            <div className="text-xs text-slate-400 truncate">{t.subcategory} · {t.processing === 'browser' ? 'Browser' : 'Server'}</div>
                          </div>
                        </div>
                        <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-[#A78BFA] shrink-0 transition-colors" />
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="mt-8 flex flex-wrap items-center gap-3.5">
                <button
                  onClick={() => onNavigate({ page: 'pdf-studio' })}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-xl text-sm font-semibold text-white bg-[#7654F6] hover:bg-[#6442e8] shadow-[0_8px_28px_rgba(118,84,246,0.38)] transition-all cursor-pointer"
                >
                  <PenTool className="w-4 h-4" />
                  Launch PDF Studio
                </button>
                <button
                  onClick={() => onNavigate({ page: 'tools', category: 'all' })}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-xl text-sm font-semibold text-slate-100 bg-[#111827] border border-white/[0.12] hover:border-[#7654F6]/60 hover:bg-white/[0.06] transition-all cursor-pointer"
                >
                  Explore {activeTools.length} Tools
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-400">
                <span className="text-slate-500">Quick launch:</span>
                {QUICK_WORKFLOWS.map((q) => (
                  <button
                    key={q.label}
                    onClick={() => onNavigate(q.route)}
                    className="hover:text-[#C4B5FD] underline decoration-white/[0.15] underline-offset-4 cursor-pointer transition-colors"
                  >
                    {q.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="relative aa-card aa-card-rim rounded-3xl overflow-hidden bg-[#090B14] aspect-[4/3] lg:aspect-[5/4] shadow-[0_28px_80px_rgba(0,0,0,0.62)]">
                <img
                  src={heroSuiteImg}
                  alt="AAHORA unified document, image converter, and developer workspace"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover object-top"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#090B14] via-[#090B14]/35 to-transparent flex flex-col justify-end p-6 sm:p-7">
                  <div className="text-xs font-semibold text-[#38BDF8] mb-1.5">Built for speed &amp; privacy</div>
                  <div className="font-display text-lg sm:text-xl font-semibold text-white leading-snug">
                    Your documents stay yours — edit, convert, sign, and download instantly without queues.
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Interactive Suite Strip */}
          <div className="mt-16 pt-10 border-t border-white/[0.06]">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
              <h2 className="font-display text-sm font-semibold text-slate-200 tracking-tight">
                Explore {TOOL_CATEGORIES.length} Specialized Tool Suites
              </h2>
              <button
                onClick={() => onNavigate({ page: 'tools', category: 'all' })}
                className="text-xs text-[#A78BFA] hover:text-white inline-flex items-center gap-1 cursor-pointer"
              >
                Browse full directory <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
              {TOOL_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  onClick={() => onNavigate({ page: 'tools', category: cat.id })}
                  className="group aa-card aa-card-interactive aa-card-rim rounded-xl p-3.5 text-left flex items-center gap-3 cursor-pointer"
                >
                  <div className="w-9 h-9 rounded-lg bg-[#7654F6]/12 border border-[#7654F6]/25 text-[#A78BFA] group-hover:bg-[#7654F6] group-hover:text-white flex items-center justify-center shrink-0 transition-colors">
                    <ToolIcon name={cat.icon} className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white truncate group-hover:text-[#C4B5FD] transition-colors">
                      {cat.name}
                    </div>
                    <div className="text-[11px] text-slate-400 font-mono tabular-nums mt-0.5">
                      {categoryCounts[cat.id] || 0} tools
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>

          {recentTools.length > 0 && (
            <div className="mt-8 pt-6 border-t border-white/[0.05] flex flex-wrap items-center gap-3">
              <span className="text-xs font-medium text-slate-400">Jump back in:</span>
              {recentTools.map((rt) => (
                <button
                  key={rt.id}
                  onClick={() =>
                    onNavigate(rt.id === 'pdf-studio' ? { page: 'pdf-studio' } : { page: 'tool', toolId: rt.id })
                  }
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white/[0.04] border border-white/[0.08] hover:border-[#7654F6]/60 hover:bg-white/[0.07] text-xs font-medium text-slate-200 cursor-pointer transition-colors"
                >
                  <ToolIcon name={rt.icon} className="w-3.5 h-3.5 text-[#38BDF8]" />
                  <span>{rt.name}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Flagship PDF Studio Showcase */}
      <section className="border-y border-white/[0.06] bg-[#0D101B]">
        <div className="max-w-[1280px] mx-auto px-6 py-24 grid grid-cols-1 lg:grid-cols-12 gap-14 items-center">
          <div className="lg:col-span-6">
            <button
              type="button"
              onClick={() => onNavigate({ page: 'pdf-studio' })}
              aria-label="Open AAHORA PDF Studio"
              className="group w-full text-left aa-card aa-card-interactive aa-card-rim rounded-3xl overflow-hidden aspect-[16/10] flex flex-col bg-[#080B14] cursor-pointer"
            >
              {/* Mini Studio Top Bar */}
              <div className="h-10 px-4 border-b border-white/[0.08] bg-[#0C101C] flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <BrandEmblem className="w-5 h-5" alt="AAHORA PDF" />
                  <span className="text-[11px] font-semibold text-white whitespace-nowrap">AAHORA PDF</span>
                  <span className="text-slate-600 hidden sm:inline">·</span>
                  <span className="text-[11px] text-slate-400 truncate hidden sm:inline">agreement-draft.pdf</span>
                </div>
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#7654F6] text-[10px] font-semibold text-white shrink-0">
                  <Download className="w-3 h-3" /> Export
                </div>
              </div>

              {/* Studio Body */}
              <div className="flex-1 min-h-0 grid grid-cols-12 bg-[#070A12]">
                {/* Page Thumbnails */}
                <div className="col-span-2 border-r border-white/[0.06] p-2.5 hidden sm:flex flex-col gap-2 bg-[#0A0E19]">
                  {[1, 2, 3].map((pg) => (
                    <div
                      key={pg}
                      className={`rounded-md p-1 bg-white/[0.95] flex flex-col gap-1 transition-all ${
                        pg === 1 ? 'ring-2 ring-[#7654F6]' : 'opacity-65'
                      }`}
                    >
                      <div className="h-1.5 w-2/3 rounded-sm bg-slate-300" />
                      <div className="h-1 w-full rounded-sm bg-slate-200" />
                      <div className="h-1 w-4/5 rounded-sm bg-slate-200" />
                      <div className="h-2.5 w-full rounded-sm bg-slate-100 mt-0.5" />
                    </div>
                  ))}
                </div>

                {/* Live Page Canvas */}
                <div className="col-span-12 sm:col-span-7 p-4 sm:p-5 flex items-center justify-center bg-[radial-gradient(circle_at_50%_0%,rgba(118,84,246,0.12),transparent_65%)]">
                  <div className="w-full max-w-[270px] h-full bg-[#FAFBFD] rounded-lg shadow-[0_18px_40px_rgba(0,0,0,0.65)] p-4 sm:p-5 flex flex-col justify-between text-slate-900">
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200">
                        <span className="font-display text-[11px] font-bold tracking-tight text-slate-900">
                          Service Agreement
                        </span>
                        <span className="font-mono text-[9px] text-slate-400">Page 1</span>
                      </div>
                      <div className="space-y-1.5">
                        <div className="h-1.5 w-11/12 rounded-full bg-slate-200" />
                        <div className="h-1.5 w-4/5 rounded-full bg-slate-200" />
                      </div>
                      {/* Highlighted Editable Line */}
                      <div className="relative px-2 py-1.5 rounded bg-[#7654F6]/10 ring-1 ring-[#7654F6] text-[10px] font-medium text-slate-900 flex items-center justify-between">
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
                        <div className="font-signature text-lg leading-none text-[#2B2259]">Ahsan Ali</div>
                        <div className="h-px w-20 bg-slate-300 mt-1" />
                      </div>
                      <span className="font-mono text-[8px] text-slate-400">Signed</span>
                    </div>
                  </div>
                </div>

                {/* Compact Properties Inspector */}
                <div className="col-span-3 border-l border-white/[0.06] bg-[#0A0E19] p-3 hidden sm:flex flex-col justify-between text-[10px]">
                  <div className="space-y-3">
                    <div className="flex items-center gap-1.5 text-slate-300 font-semibold">
                      <Type className="w-3 h-3 text-[#A78BFA]" /> Text overlay
                    </div>
                    <div className="space-y-1">
                      <div className="text-[9px] text-slate-500">Font family</div>
                      <div className="px-2 py-1 rounded bg-white/[0.04] border border-white/[0.08] text-slate-200">
                        Helvetica
                      </div>
                    </div>
                    <div className="space-y-1">
                      <div className="text-[9px] text-slate-500">Size</div>
                      <div className="px-2 py-1 rounded bg-white/[0.04] border border-white/[0.08] font-mono text-slate-200 tabular-nums">
                        11.5 pt
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <div className="text-[9px] text-slate-500">Color &amp; align</div>
                      <div className="flex items-center gap-1.5">
                        <span className="w-3.5 h-3.5 rounded-full bg-slate-900 ring-1 ring-[#A78BFA]" />
                        <span className="w-3.5 h-3.5 rounded-full bg-[#7654F6]" />
                        <span className="w-3.5 h-3.5 rounded-full bg-[#38BDF8]" />
                        <AlignLeft className="w-3 h-3 text-slate-400 ml-auto" />
                      </div>
                    </div>
                  </div>
                  <div className="text-[9px] font-medium text-[#A78BFA] group-hover:text-white transition-colors">
                    Click to launch →
                  </div>
                </div>
              </div>
            </button>
          </div>
          <div className="lg:col-span-6">
            <p className="text-xs font-semibold text-[#38BDF8] mb-3 tracking-wide uppercase">AAHORA PDF</p>
            <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-[-0.02em] text-white">
              AAHORA PDF Studio
            </h2>
            <p className="mt-4 text-base text-slate-300 leading-relaxed">
              Click on text lines in your PDF to update wording live using matched font style, size, and color overlays. Add signatures, fill forms, annotate pages, reorder thumbnails, and export crisp PDFs.
            </p>
            <ul className="mt-7 grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-sm text-slate-200">
              {[
                'Live text cover & replacement overlays',
                'Matches font family, size & color',
                'Draw, type, or upload signatures',
                'Drag-and-drop page reordering',
                'Fillable text, checkbox & dropdown forms',
                'Watermarks, page numbers & undo history',
              ].map((feat) => (
                <li key={feat} className="flex items-start gap-2.5">
                  <span className="mt-0.5 w-4.5 h-4.5 rounded-full bg-[#7654F6]/20 flex items-center justify-center shrink-0">
                    <Check className="w-3 h-3 text-[#A78BFA]" />
                  </span>
                  <span>{feat}</span>
                </li>
              ))}
            </ul>
            <div className="mt-9 flex flex-wrap gap-3">
              <button
                onClick={() => onNavigate({ page: 'pdf-studio' })}
                className="px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-[#7654F6] hover:bg-[#6442e8] shadow-[0_8px_24px_rgba(118,84,246,0.35)] transition-all cursor-pointer"
              >
                Open PDF Studio
              </button>
              <button
                onClick={() => onNavigate({ page: 'tools', category: 'pdf' })}
                className="px-5 py-2.5 rounded-xl text-sm font-semibold text-slate-200 bg-white/[0.04] border border-white/[0.12] hover:bg-white/[0.08] hover:border-[#7654F6]/50 transition-all cursor-pointer"
              >
                Explore PDF Utilities
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Popular Tools Grid */}
      <section className="max-w-[1280px] mx-auto px-6 py-24">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-12">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-[-0.02em] text-white">
              Popular Tools
            </h2>
            <p className="mt-2 text-sm sm:text-base text-slate-400">
              Everyday utilities trusted by creators, students, developers, and growing teams.
            </p>
          </div>
          <button
            onClick={() => onNavigate({ page: 'tools', category: 'all' })}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#A78BFA] hover:text-white whitespace-nowrap cursor-pointer transition-colors"
          >
            View full directory
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {popularTools.map((t, idx) => {
            const isCyan = idx % 3 === 1;
            const iconBox = isCyan
              ? 'bg-[#38BDF8]/10 border-[#38BDF8]/25 text-[#38BDF8] group-hover:bg-[#38BDF8]/20 group-hover:border-[#38BDF8]/50'
              : 'bg-[#7654F6]/12 border-[#7654F6]/25 text-[#A78BFA] group-hover:bg-[#7654F6] group-hover:border-[#A78BFA]/60 group-hover:text-white';
            return (
              <button
                key={t.id}
                onClick={() =>
                  t.id === 'pdf-studio'
                    ? onNavigate({ page: 'pdf-studio' })
                    : onNavigate({ page: 'tool', toolId: t.id })
                }
                className="group aa-card aa-card-interactive aa-card-rim rounded-2xl p-6 text-left flex flex-col justify-between min-h-[212px] cursor-pointer"
              >
                <div>
                  <div className="flex items-start justify-between gap-3 mb-5">
                    <div className={`w-11 h-11 rounded-xl border flex items-center justify-center transition-all duration-200 ${iconBox}`}>
                      <ToolIcon name={t.icon} className="w-5 h-5" />
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400 pt-1">
                      <span>{t.subcategory}</span>
                      <span aria-hidden="true">·</span>
                      <span className={t.processing === 'browser' ? 'text-slate-300' : 'text-[#38BDF8]'}>
                        {t.processing === 'browser' ? 'Browser' : t.processing === 'server' ? 'Server' : 'Hybrid'}
                      </span>
                    </div>
                  </div>
                  <h3 className="font-display text-[17px] font-semibold tracking-[-0.015em] text-white group-hover:text-[#C4B5FD] transition-colors">
                    {t.name}
                  </h3>
                  <p className="mt-2 text-sm text-slate-400 leading-relaxed line-clamp-2">
                    {t.description}
                  </p>
                </div>
                <div className="mt-6 pt-4 border-t border-white/[0.06] flex items-center justify-between text-xs font-medium">
                  <span className="text-slate-500 capitalize">{t.tier} tier</span>
                  <span className="inline-flex items-center gap-1.5 text-[#A78BFA] group-hover:text-white transition-colors">
                    Open tool <ArrowRight className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-1" />
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Developer Workspace + Categories Split */}
      <section className="border-y border-white/[0.06] bg-[#0D101B]">
        <div className="max-w-[1280px] mx-auto px-6 py-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-14 items-center">
            <div className="lg:col-span-5">
              <p className="text-xs font-semibold text-[#A78BFA] mb-3 tracking-wide uppercase">All-in-One Suite</p>
              <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-[-0.02em] text-white">
                Built for daily creative and technical work
              </h2>
              <p className="mt-4 text-base text-slate-300 leading-relaxed">
                Format JSON, SQL, and CSS, decode tokens, compare files, resize and convert images, generate QR codes, and inspect website SEO or DNS records without switching tabs.
              </p>

              <div className="mt-8 grid grid-cols-2 gap-x-6 gap-y-3.5 text-sm">
                {TOOL_CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    onClick={() => onNavigate({ page: 'tools', category: cat.id })}
                    className="group flex items-center gap-2.5 text-left text-slate-300 hover:text-[#A78BFA] transition-colors cursor-pointer"
                  >
                    <ToolIcon name={cat.icon} className="w-4 h-4 shrink-0 text-slate-400 group-hover:text-[#A78BFA] transition-colors" />
                    <span className="truncate font-medium">{cat.name}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-5 items-stretch">
              <div className="aa-card aa-card-rim rounded-3xl overflow-hidden bg-[#090B14] sm:col-span-2 aspect-[16/9]">
                <img
                  src={devSuiteImg}
                  alt="AAHORA modular developer, document conversion, QR, and color tools"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              {latestTools.slice(0, 2).map((t) => (
                <button
                  key={t.id}
                  onClick={() =>
                    t.id === 'pdf-studio'
                      ? onNavigate({ page: 'pdf-studio' })
                      : onNavigate({ page: 'tool', toolId: t.id })
                  }
                  className="group aa-card aa-card-interactive aa-card-rim rounded-2xl p-5 text-left flex flex-col justify-between cursor-pointer"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <span className="text-[11px] font-semibold text-[#38BDF8]">Recently added</span>
                      <ToolIcon name={t.icon} className="w-4 h-4 text-slate-400 group-hover:text-[#A78BFA] transition-colors" />
                    </div>
                    <div className="font-display text-base font-semibold text-white group-hover:text-[#C4B5FD] transition-colors">
                      {t.name}
                    </div>
                    <div className="text-xs text-slate-400 mt-1.5 line-clamp-2 leading-relaxed">{t.description}</div>
                  </div>
                  <div className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-[#A78BFA] group-hover:text-white transition-colors">
                    Try it <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Customer Benefits Bento */}
      <section className="max-w-[1280px] mx-auto px-6 py-24">
        <div className="mb-10 max-w-2xl">
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-[-0.02em] text-white">
            Designed around privacy, clarity, and speed
          </h2>
          <p className="mt-2 text-sm sm:text-base text-slate-400">
            Every workspace surface is crafted to stay fast, predictable, and focused on your document or code.
          </p>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          <div className="lg:col-span-7 aa-card-featured aa-card-rim rounded-3xl p-8 flex flex-col justify-between gap-8">
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-4">
                <div className="w-12 h-12 rounded-2xl bg-[#7654F6]/15 border border-[#7654F6]/35 flex items-center justify-center">
                  <Lock className="w-5 h-5 text-[#C4B5FD]" />
                </div>
                <span className="font-mono text-xs text-slate-400 tabular-nums">01</span>
              </div>
              <h3 className="font-display text-2xl font-bold tracking-[-0.02em] text-white">
                Private by design
              </h3>
              <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-xl">
                Most AAHORA utilities — including PDF editing, image conversion, text transforms, and developer formatters — run directly inside your browser. Your files stay on your device from start to download.
              </p>
            </div>
            <div className="pt-5 border-t border-white/[0.08] grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
              <div>
                <div className="font-semibold text-white">In-browser processing</div>
                <div className="text-slate-400 mt-1">No unnecessary file uploads</div>
              </div>
              <div>
                <div className="font-semibold text-white">No forced watermarks</div>
                <div className="text-slate-400 mt-1">Clean exports ready to share</div>
              </div>
              <div>
                <div className="font-semibold text-white">Clear safeguards</div>
                <div className="text-slate-400 mt-1">Protected outbound lookups</div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 grid grid-cols-1 gap-5">
            <div className="aa-card aa-card-interactive aa-card-rim rounded-3xl p-7 flex flex-col justify-between gap-4">
              <div className="flex items-center justify-between gap-4">
                <div className="w-11 h-11 rounded-xl bg-[#38BDF8]/12 border border-[#38BDF8]/25 flex items-center justify-center">
                  <Zap className="w-5 h-5 text-[#38BDF8]" />
                </div>
                <span className="font-mono text-xs text-slate-500 tabular-nums">02</span>
              </div>
              <div>
                <h3 className="font-display text-xl font-semibold text-white">Instant results</h3>
                <p className="mt-1.5 text-sm text-slate-400 leading-relaxed">
                  No waiting lines and no software installs. Open any tool with one click or keyboard shortcut and finish in seconds.
                </p>
              </div>
            </div>

            <div className="aa-card aa-card-interactive aa-card-rim rounded-3xl p-7 flex flex-col justify-between gap-4">
              <div className="flex items-center justify-between gap-4">
                <div className="w-11 h-11 rounded-xl bg-[#A78BFA]/12 border border-[#A78BFA]/25 flex items-center justify-center">
                  <Layers className="w-5 h-5 text-[#A78BFA]" />
                </div>
                <span className="font-mono text-xs text-slate-500 tabular-nums">03</span>
              </div>
              <div>
                <h3 className="font-display text-xl font-semibold text-white">Ready on every screen</h3>
                <p className="mt-1.5 text-sm text-slate-400 leading-relaxed">
                  A crisp dark obsidian workspace built for desktop, tablet, and mobile browsers with fast navigation and fuzzy search.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Pricing Summary */}
      <section className="border-t border-white/[0.06] bg-[#0D101B]">
        <div className="max-w-[1280px] mx-auto px-6 py-24">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-12">
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-[-0.02em] text-white">
                Simple, transparent plans
              </h2>
              <p className="mt-2 text-sm sm:text-base text-slate-400">
                Start free anytime. Upgrade when you need higher daily limits, larger files, and batch exports.
              </p>
            </div>
            <div className="inline-flex items-center p-1 rounded-xl bg-[#090C16] border border-white/[0.08]">
              <button
                onClick={() => setBilling('monthly')}
                className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  billing === 'monthly' ? 'bg-[#7654F6] text-white shadow-sm' : 'text-slate-400 hover:text-white'
                }`}
              >
                Monthly
              </button>
              <button
                onClick={() => setBilling('annual')}
                className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  billing === 'annual' ? 'bg-[#7654F6] text-white shadow-sm' : 'text-slate-400 hover:text-white'
                }`}
              >
                Annual (Save 17%)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
            {plans.map((p) => {
              const price = billing === 'monthly' ? p.priceMonthly : Number((p.priceAnnual / 12).toFixed(2));
              const highlight = p.id === 'pro';
              return (
                <div
                  key={p.id}
                  className={`rounded-3xl p-7 sm:p-8 flex flex-col justify-between ${
                    highlight
                      ? 'aa-card-featured aa-card-rim'
                      : 'aa-card aa-card-interactive aa-card-rim'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-slate-400">{p.audience}</span>
                      {highlight && (
                        <span className="text-[11px] font-semibold text-[#C4B5FD]">Recommended</span>
                      )}
                    </div>
                    <h3 className="font-display text-2xl font-bold text-white mt-2">{p.name}</h3>
                    <div className="mt-5 flex items-baseline gap-1.5">
                      <span className="font-display text-4xl font-bold tabular-nums text-white tracking-tight">
                        ${price.toFixed(price === 0 ? 0 : 2)}
                      </span>
                      <span className="text-xs text-slate-400">/ month</span>
                    </div>
                    <div className="mt-5 pt-4 border-t border-white/[0.07] grid grid-cols-3 gap-2 text-xs tabular-nums">
                      <div>
                        <div className="font-semibold text-white font-mono">{p.dailyOperations}</div>
                        <div className="text-slate-500 mt-0.5">daily ops</div>
                      </div>
                      <div>
                        <div className="font-semibold text-white font-mono">{p.maxUploadMb} MB</div>
                        <div className="text-slate-500 mt-0.5">max file</div>
                      </div>
                      <div>
                        <div className="font-semibold text-white font-mono">{p.batchLimit}</div>
                        <div className="text-slate-500 mt-0.5">batch files</div>
                      </div>
                    </div>
                    <ul className="mt-6 space-y-3 text-sm text-slate-300">
                      {p.features.map((f) => (
                        <li key={f} className="flex items-start gap-2.5">
                          <span className="mt-0.5 w-4 h-4 rounded-full bg-[#7654F6]/15 flex items-center justify-center shrink-0">
                            <Check className="w-3 h-3 text-[#C4B5FD]" />
                          </span>
                          <span>{f}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <button
                    onClick={() => onNavigate({ page: 'pricing' })}
                    className={`mt-8 w-full py-3 rounded-xl text-sm font-semibold transition-all cursor-pointer ${
                      highlight
                        ? 'bg-[#7654F6] hover:bg-[#6442e8] text-white shadow-[0_10px_28px_rgba(118,84,246,0.35)]'
                        : 'bg-white/[0.05] border border-white/[0.12] text-slate-100 hover:bg-white/[0.1] hover:border-[#7654F6]/45'
                    }`}
                  >
                    {p.id === 'free' ? 'Start Free' : `Select ${p.name}`}
                  </button>
                </div>
              );
            })}
          </div>
          <div className="mt-8 flex items-center justify-center gap-2 text-xs text-slate-400">
            <ShieldCheck className="w-4 h-4 text-[#A78BFA]" />
            <span>No credit card required for Free · Cancel or switch plans anytime</span>
          </div>
        </div>
      </section>
    </div>
  );
}
