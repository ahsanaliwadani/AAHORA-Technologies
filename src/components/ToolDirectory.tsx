import { useMemo, useState } from 'react';
import { ArrowRight, History, Search, Star, X } from 'lucide-react';
import { TOOL_CATEGORIES, TOOL_REGISTRY } from '../data/toolRegistry';
import { getRecentToolIds } from '../lib/recentTools';
import { searchTools } from '../lib/toolSearch';
import type { AppRoute, ToolCategoryId, ToolOverrideConfig } from '../types/toolnova';
import { ToolIcon } from './ToolIcon';

interface ToolDirectoryProps {
  initialCategory?: ToolCategoryId | 'all';
  initialQuery?: string;
  disabledTools: string[];
  toolOverrides?: Record<string, ToolOverrideConfig>;
  favorites: string[];
  onToggleFavorite: (toolId: string) => void;
  onNavigate: (r: AppRoute) => void;
}

type SortOption = 'recommended' | 'az' | 'browser';

export function ToolDirectory({
  initialCategory = 'all',
  initialQuery = '',
  disabledTools,
  toolOverrides = {},
  favorites,
  onToggleFavorite,
  onNavigate,
}: ToolDirectoryProps) {
  const [category, setCategory] = useState<ToolCategoryId | 'all' | 'favorites' | 'recent'>(initialCategory);
  const [query, setQuery] = useState(initialQuery);
  const [processingFilter, setProcessingFilter] = useState<'all' | 'browser' | 'server'>('all');
  const [sortBy, setSortBy] = useState<SortOption>('recommended');

  const disabledSet = useMemo(() => {
    const set = new Set(disabledTools);
    for (const [id, ov] of Object.entries(toolOverrides)) {
      if (ov?.hidden || ov?.enabled === false) set.add(id);
    }
    return set;
  }, [disabledTools, toolOverrides]);
  const favSet = useMemo(() => new Set(favorites), [favorites]);
  const recentIds = useMemo(() => getRecentToolIds(), []);
  const recentSet = useMemo(() => new Set(recentIds), [recentIds]);

  const activeTools = useMemo(
    () =>
      TOOL_REGISTRY.filter((t) => !disabledSet.has(t.id)).map((t) => {
        const ov = toolOverrides[t.id];
        return ov
          ? {
              ...t,
              category: ov.category || t.category,
              tier: ov.tier || t.tier,
              description: ov.description || t.description,
            }
          : t;
      }),
    [disabledSet, toolOverrides]
  );

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const t of activeTools) counts[t.category] = (counts[t.category] || 0) + 1;
    return counts;
  }, [activeTools]);

  const activeRecentCount = useMemo(
    () => recentIds.filter((id) => activeTools.some((t) => t.id === id)).length,
    [recentIds, activeTools]
  );

  const filtered = useMemo(() => {
    const base = searchTools(query, { disabledIds: disabledSet })
      .map((r) => r.tool)
      .filter((t) => {
        if (category === 'favorites' && !favSet.has(t.id)) return false;
        if (category === 'recent' && !recentSet.has(t.id)) return false;
        if (
          category !== 'all' &&
          category !== 'favorites' &&
          category !== 'recent' &&
          t.category !== category
        ) {
          return false;
        }
        if (processingFilter === 'browser' && t.processing !== 'browser') return false;
        if (processingFilter === 'server' && t.processing === 'browser') return false;
        return true;
      });

    if (category === 'recent' && !query.trim() && sortBy === 'recommended') {
      const order = new Map(recentIds.map((id, idx) => [id, idx]));
      return [...base].sort((a, b) => (order.get(a.id) ?? 999) - (order.get(b.id) ?? 999));
    }

    if (sortBy === 'az') {
      return [...base].sort((a, b) => a.name.localeCompare(b.name));
    }
    if (sortBy === 'browser') {
      return [...base].sort((a, b) => {
        if (a.processing === 'browser' && b.processing !== 'browser') return -1;
        if (a.processing !== 'browser' && b.processing === 'browser') return 1;
        return a.name.localeCompare(b.name);
      });
    }
    return base;
  }, [category, query, processingFilter, sortBy, disabledSet, favSet, recentSet, recentIds]);

  const heading =
    category === 'all'
      ? 'All Tools'
      : category === 'favorites'
        ? 'Favorite Tools'
        : category === 'recent'
          ? 'Recently Opened'
          : TOOL_CATEGORIES.find((c) => c.id === category)?.name || 'Tools';

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">{heading}</h1>
          <p className="text-sm text-slate-400 mt-1 tabular-nums">
            Showing {filtered.length} of {activeTools.length} working tools ready to run.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="relative flex-1 min-w-[220px] sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Smart search (no exact words needed)..."
              className="aa-field w-full pl-9 pr-8 h-9 rounded-xl text-sm"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear filter"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="inline-flex p-0.5 rounded-xl bg-[#0D111E] border border-white/[0.08] text-xs">
            {(['all', 'browser', 'server'] as const).map((mode) => (
              <button
                key={mode}
                onClick={() => setProcessingFilter(mode)}
                className={`px-2.5 py-1.5 rounded-lg font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  processingFilter === mode
                    ? 'bg-[#7654F6] text-white shadow-sm'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {mode === 'all' ? 'All Modes' : mode === 'browser' ? 'Browser' : 'Server/Hybrid'}
              </button>
            ))}
          </div>

          <select
            aria-label="Sort tools"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortOption)}
            className="aa-select h-9 px-3 rounded-xl text-xs font-medium text-slate-200 cursor-pointer"
          >
            <option value="recommended">Sort: Recommended</option>
            <option value="az">Sort: Name (A–Z)</option>
            <option value="browser">Sort: Browser first</option>
          </select>
        </div>
      </div>

      {/* Category Filter Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-2">
        <button
          onClick={() => setCategory('all')}
          className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer tabular-nums ${
            category === 'all'
              ? 'bg-[#7654F6] text-white'
              : 'bg-[#0D111E] border border-white/[0.08] text-slate-300 hover:border-[#7654F6]/50 hover:text-white'
          }`}
        >
          All ({activeTools.length})
        </button>
        {activeRecentCount > 0 && (
          <button
            onClick={() => setCategory('recent')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer tabular-nums ${
              category === 'recent'
                ? 'bg-[#7654F6] text-white'
                : 'bg-[#0D111E] border border-white/[0.08] text-slate-300 hover:border-[#7654F6]/50 hover:text-white'
            }`}
          >
            <History className="w-3 h-3 text-[#38BDF8]" />
            Recent ({activeRecentCount})
          </button>
        )}
        <button
          onClick={() => setCategory('favorites')}
          className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer tabular-nums ${
            category === 'favorites'
              ? 'bg-[#7654F6] text-white'
              : 'bg-[#0D111E] border border-white/[0.08] text-slate-300 hover:border-[#7654F6]/50 hover:text-white'
          }`}
        >
          Favorites ({favorites.length})
        </button>
        {TOOL_CATEGORIES.map((cat) => (
          <button
            key={cat.id}
            onClick={() => setCategory(cat.id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer tabular-nums ${
              category === cat.id
                ? 'bg-[#7654F6] text-white'
                : 'bg-[#0D111E] border border-white/[0.08] text-slate-300 hover:border-[#7654F6]/50 hover:text-white'
            }`}
          >
            {cat.shortName} <span className="opacity-65 ml-0.5">{categoryCounts[cat.id] || 0}</span>
          </button>
        ))}
      </div>

      {/* Results Grid */}
      {filtered.length === 0 ? (
        <div className="aa-card rounded-2xl p-12 text-center">
          <div className="font-display text-base font-semibold text-white">No matching tools found</div>
          <p className="text-sm text-slate-400 mt-1.5">
            Try clearing your search filter or choosing another category.
          </p>
          <button
            onClick={() => {
              setQuery('');
              setCategory('all');
              setProcessingFilter('all');
              setSortBy('recommended');
            }}
            className="mt-5 px-4 py-2 rounded-lg text-xs font-semibold text-white bg-[#7654F6] hover:bg-[#6442e8] transition-colors cursor-pointer"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filtered.map((t, idx) => {
            const isFav = favSet.has(t.id);
            const isCyan = t.processing !== 'browser' || idx % 4 === 2;
            const iconBox = isCyan
              ? 'bg-[#38BDF8]/10 border-[#38BDF8]/25 text-[#38BDF8] group-hover:bg-[#38BDF8]/18 group-hover:border-[#38BDF8]/50'
              : 'bg-[#7654F6]/12 border-[#7654F6]/25 text-[#A78BFA] group-hover:bg-[#7654F6] group-hover:border-[#A78BFA]/60 group-hover:text-white';
            const openTool = () =>
              t.id === 'pdf-studio'
                ? onNavigate({ page: 'pdf-studio' })
                : onNavigate({ page: 'tool', toolId: t.id });

            return (
              <div
                key={t.id}
                className="group aa-card aa-card-interactive aa-card-rim rounded-2xl p-6 flex flex-col justify-between min-h-[208px]"
              >
                <div>
                  <div className="flex items-start justify-between gap-3 mb-4">
                    <button
                      type="button"
                      onClick={openTool}
                      className={`w-10 h-10 rounded-xl border flex items-center justify-center transition-all duration-200 cursor-pointer shrink-0 ${iconBox}`}
                      aria-label={`Open ${t.name}`}
                    >
                      <ToolIcon name={t.icon} className="w-5 h-5" />
                    </button>
                    <div className="flex items-center gap-2 pt-0.5">
                      <div className="text-[11px] font-medium text-slate-400 text-right leading-tight">
                        <span>{t.subcategory}</span>
                        <span aria-hidden="true" className="mx-1.5 text-slate-600">
                          ·
                        </span>
                        <span className={t.processing === 'browser' ? 'text-slate-300' : 'text-[#38BDF8]'}>
                          {t.processing === 'browser' ? 'Browser' : t.processing === 'server' ? 'Server' : 'Hybrid'}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onToggleFavorite(t.id)}
                        aria-label={isFav ? 'Remove from favorites' : 'Add to favorites'}
                        className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
                          isFav
                            ? 'text-amber-400 bg-amber-400/10 border-amber-400/30'
                            : 'text-slate-500 border-transparent hover:text-amber-400 hover:bg-white/[0.04]'
                        }`}
                      >
                        <Star className={`w-3.5 h-3.5 ${isFav ? 'fill-amber-400' : ''}`} />
                      </button>
                    </div>
                  </div>
                  <button type="button" onClick={openTool} className="text-left w-full cursor-pointer">
                    <h3 className="font-display text-[17px] font-semibold tracking-[-0.015em] text-white group-hover:text-[#C4B5FD] transition-colors">
                      {t.name}
                    </h3>
                    <p className="mt-2 text-sm text-slate-400 leading-relaxed line-clamp-2">
                      {toolOverrides[t.id]?.description || t.description}
                    </p>
                  </button>
                </div>

                <div className="mt-5 pt-4 border-t border-white/[0.06] flex items-center justify-between">
                  <span className="text-xs text-slate-500 capitalize">
                    {toolOverrides[t.id]?.maintenance
                      ? 'Maintenance'
                      : `${toolOverrides[t.id]?.tier || t.tier} tier${t.isNew ? ' · New' : ''}`}
                  </span>
                  <button
                    type="button"
                    onClick={openTool}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#A78BFA] group-hover:text-white transition-colors cursor-pointer"
                  >
                    Launch{' '}
                    <ArrowRight className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-1" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
