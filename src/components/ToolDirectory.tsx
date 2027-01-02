import { useMemo, useState } from 'react';
import { ArrowRight, History, Search, Star, X } from 'lucide-react';
import { TOOL_CATEGORIES, TOOL_REGISTRY } from '../data/toolRegistry';
import { getRecentToolIds } from '../lib/recentTools';
import { searchTools } from '../lib/toolSearch';
import type { AppRoute, ToolCategoryId, ToolOverrideConfig } from '../types/toolnova';
import { ToolIcon } from './ToolIcon';
import { Button, SelectMenu, Tabs, type TabOption } from './ui';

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
    [disabledSet, toolOverrides],
  );

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const t of activeTools) counts[t.category] = (counts[t.category] || 0) + 1;
    return counts;
  }, [activeTools]);

  const activeRecentCount = useMemo(
    () => recentIds.filter((id) => activeTools.some((t) => t.id === id)).length,
    [recentIds, activeTools],
  );

  const categoryTabs = useMemo<TabOption<ToolCategoryId | 'all' | 'favorites' | 'recent'>[]>(() => {
    const list: TabOption<ToolCategoryId | 'all' | 'favorites' | 'recent'>[] = [
      { id: 'all', label: 'All', count: activeTools.length },
    ];
    if (activeRecentCount > 0) {
      list.push({
        id: 'recent',
        label: 'Recent',
        count: activeRecentCount,
        icon: <History className="w-3.5 h-3.5" />,
      });
    }
    list.push({ id: 'favorites', label: 'Favorites', count: favorites.length });
    for (const cat of TOOL_CATEGORIES) {
      list.push({ id: cat.id, label: cat.shortName, count: categoryCounts[cat.id] || 0 });
    }
    return list;
  }, [activeTools.length, activeRecentCount, favorites.length, categoryCounts]);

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
      ? 'All tools'
      : category === 'favorites'
        ? 'Favorites'
        : category === 'recent'
          ? 'Recently opened'
          : TOOL_CATEGORIES.find((c) => c.id === category)?.name || 'Tools';

  return (
    <div className="space-y-6 aa-animate-in">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--aa-text)]">
            {heading}
          </h1>
          <p className="text-sm text-[var(--aa-muted)] mt-1 tabular-nums">
            {filtered.length} of {activeTools.length} utilities ready to run
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="relative flex-1 min-w-[220px] sm:w-64">
            <Search className="w-4 h-4 text-[var(--aa-subtle)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter tools..."
              className="aa-field w-full pl-9 pr-8 h-10 rounded-lg text-sm"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear filter"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded text-[var(--aa-subtle)] hover:text-[var(--aa-text)] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <Tabs
            variant="segmented"
            value={processingFilter}
            onChange={(v) => setProcessingFilter(v as 'all' | 'browser' | 'server')}
            ariaLabel="Processing mode filter"
            items={[
              { id: 'all', label: 'All' },
              { id: 'browser', label: 'Browser' },
              { id: 'server', label: 'Server' },
            ]}
          />

          <SelectMenu<SortOption>
            value={sortBy}
            onChange={setSortBy}
            align="right"
            ariaLabel="Sort tools"
            className="w-44"
            options={[
              { value: 'recommended', label: 'Recommended', description: 'Most useful first' },
              { value: 'az', label: 'Name (A–Z)', description: 'Alphabetical order' },
              { value: 'browser', label: 'Browser first', description: 'Private local tools' },
            ]}
          />
        </div>
      </div>

      {/* Minimal Scrollable Underline Category Tabs */}
      <Tabs
        variant="underline"
        value={category}
        onChange={setCategory}
        items={categoryTabs}
        ariaLabel="Tool categories"
      />

      {/* Open Hairline Directory Grid */}
      {filtered.length === 0 ? (
        <div className="py-20 text-center space-y-3 border border-[var(--aa-border)] rounded-2xl bg-[var(--aa-surface)]">
          <div className="font-display text-base font-semibold text-[var(--aa-text)]">
            No matching tools found
          </div>
          <p className="text-sm text-[var(--aa-muted)]">
            Try clearing your search query or choosing another category.
          </p>
          <div className="pt-2">
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                setQuery('');
                setCategory('all');
                setProcessingFilter('all');
                setSortBy('recommended');
              }}
            >
              Reset filters
            </Button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 border-t border-[var(--aa-border)]">
          {filtered.map((t) => {
            const isFav = favSet.has(t.id);
            const openTool = () =>
              t.id === 'pdf-studio'
                ? onNavigate({ page: 'pdf-studio' })
                : t.id === 'humanizer-studio'
                  ? onNavigate({ page: 'humanizer-studio' })
                  : onNavigate({ page: 'tool', toolId: t.id });

            return (
              <div
                key={t.id}
                className="group p-5 sm:p-6 border-b border-[var(--aa-border)] md:odd:border-r xl:odd:border-r-0 xl:[&:not(:nth-child(3n))]:border-r flex flex-col justify-between min-h-[184px] hover:bg-[var(--aa-hover)] transition-colors"
              >
                <div>
                  <div className="flex items-start justify-between gap-3 mb-4">
                    <button
                      type="button"
                      onClick={openTool}
                      className="w-9 h-9 rounded-lg bg-[var(--aa-bg-secondary)] border border-[var(--aa-border)] flex items-center justify-center text-[var(--aa-primary)] group-hover:bg-[var(--aa-primary)] group-hover:text-white group-hover:border-[var(--aa-primary)] transition-colors cursor-pointer shrink-0"
                      aria-label={`Open ${t.name}`}
                    >
                      <ToolIcon name={t.icon} className="w-4.5 h-4.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleFavorite(t.id)}
                      aria-label={isFav ? 'Remove from favorites' : 'Add to favorites'}
                      className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                        isFav
                          ? 'text-amber-500 bg-amber-500/10'
                          : 'text-[var(--aa-subtle)] hover:text-amber-500 hover:bg-[var(--aa-hover)]'
                      }`}
                    >
                      <Star className={`w-3.5 h-3.5 ${isFav ? 'fill-amber-500' : ''}`} />
                    </button>
                  </div>
                  <button type="button" onClick={openTool} className="text-left w-full cursor-pointer">
                    <h3 className="font-display text-base font-semibold text-[var(--aa-text)]">
                      {t.name}
                    </h3>
                    <p className="mt-1.5 text-sm text-[var(--aa-muted)] leading-relaxed line-clamp-2">
                      {toolOverrides[t.id]?.description || t.description}
                    </p>
                  </button>
                </div>

                <div className="mt-5 flex items-center justify-between text-xs">
                  <span className="text-[var(--aa-subtle)]">
                    {t.subcategory} ·{' '}
                    {toolOverrides[t.id]?.maintenance
                      ? 'Maintenance'
                      : t.id === 'ai-background-remover'
                        ? 'On-device'
                        : t.processing === 'browser'
                          ? 'In browser'
                          : t.processing === 'server'
                            ? 'Server'
                            : 'Hybrid'}
                  </span>
                  <button
                    type="button"
                    onClick={openTool}
                    className="inline-flex items-center gap-1 font-medium text-[var(--aa-primary)] cursor-pointer opacity-80 group-hover:opacity-100 transition-opacity"
                  >
                    Open
                    <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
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
