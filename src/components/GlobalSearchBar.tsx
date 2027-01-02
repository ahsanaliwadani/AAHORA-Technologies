import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Clock, History, Search, X } from 'lucide-react';
import { getCategoryMeta, TOOL_BY_ID } from '../data/toolRegistry';
import { getRecentToolIds } from '../lib/recentTools';
import { getPopularTools, searchTools } from '../lib/toolSearch';
import type { AppRoute, ToolDefinition } from '../types/toolnova';
import { ToolIcon } from './ToolIcon';

const RECENT_KEY = 'aahora-recent-searches';
const MAX_RECENTS = 5;

function loadRecents(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string').slice(0, MAX_RECENTS) : [];
  } catch {
    return [];
  }
}

function saveRecent(term: string) {
  const clean = term.trim();
  if (clean.length < 2) return;
  try {
    const prev = loadRecents().filter((x) => x.toLowerCase() !== clean.toLowerCase());
    localStorage.setItem(RECENT_KEY, JSON.stringify([clean, ...prev].slice(0, MAX_RECENTS)));
  } catch {
    // Ignore storage quota errors
  }
}

interface GlobalSearchBarProps {
  onNavigate: (r: AppRoute) => void;
  disabledTools?: string[];
  placeholder?: string;
  className?: string;
}

export function GlobalSearchBar({
  onNavigate,
  disabledTools = [],
  placeholder = 'Search any tool, task, or typo (e.g. pdf edit, merg, json)...',
  className = '',
}: GlobalSearchBarProps) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [recents, setRecents] = useState<string[]>(() => (typeof window !== 'undefined' ? loadRecents() : []));
  const [recentToolIds, setRecentToolIds] = useState<string[]>(() =>
    typeof window !== 'undefined' ? getRecentToolIds() : []
  );
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const disabledSet = useMemo(() => new Set(disabledTools), [disabledTools]);

  useEffect(() => {
    if (open) setRecentToolIds(getRecentToolIds());
  }, [open]);

  const allMatches = useMemo(() => {
    if (!query.trim()) return [];
    return searchTools(query, { disabledIds: disabledSet });
  }, [query, disabledSet]);

  const displayedResults = useMemo(() => allMatches.slice(0, 8), [allMatches]);
  const recentToolsList = useMemo(
    () =>
      recentToolIds
        .map((id) => TOOL_BY_ID[id])
        .filter((t): t is ToolDefinition => Boolean(t && !disabledSet.has(t.id)))
        .slice(0, 4),
    [recentToolIds, disabledSet]
  );
  const popularTools = useMemo(() => {
    const used = new Set(recentToolsList.map((t) => t.id));
    return getPopularTools(8, disabledSet)
      .filter((t) => !used.has(t.id))
      .slice(0, 6);
  }, [disabledSet, recentToolsList]);

  const listItems: ToolDefinition[] = query.trim()
    ? displayedResults.map((r) => r.tool)
    : [...recentToolsList, ...popularTools];

  useEffect(() => {
    setActiveIndex(0);
  }, [query, open]);

  // Global keyboard shortcut: Ctrl/Cmd+K or "/" focuses the top search bar
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
        return;
      }
      if (e.key === '/' && !open) {
        const target = e.target as HTMLElement | null;
        const tag = target?.tagName?.toLowerCase();
        if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) return;
        e.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  // Close dropdown on click outside
  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  const openTool = (tool: ToolDefinition) => {
    if (query.trim()) {
      saveRecent(query);
      setRecents(loadRecents());
    }
    setOpen(false);
    setQuery('');
    inputRef.current?.blur();
    onNavigate(
      tool.id === 'pdf-studio'
        ? { page: 'pdf-studio' }
        : tool.id === 'humanizer-studio'
          ? { page: 'humanizer-studio' }
          : { page: 'tool', toolId: tool.id }
    );
  };

  const openAllResults = (term = query) => {
    const clean = term.trim();
    if (clean) {
      saveRecent(clean);
      setRecents(loadRecents());
    }
    setOpen(false);
    inputRef.current?.blur();
    onNavigate({ page: 'tools', category: 'all', query: clean || undefined });
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      if (query) setQuery('');
      else {
        setOpen(false);
        inputRef.current?.blur();
      }
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) setOpen(true);
      if (listItems.length) setActiveIndex((i) => (i + 1) % listItems.length);
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (listItems.length) setActiveIndex((i) => (i - 1 + listItems.length) % listItems.length);
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      if (listItems[activeIndex]) openTool(listItems[activeIndex]);
      else openAllResults();
    }
  };

  return (
    <div ref={rootRef} className={`relative w-full ${className}`}>
      <div className="relative flex items-center">
        <Search className="w-4 h-4 text-[var(--aa-subtle)] absolute left-3 pointer-events-none" />
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-autocomplete="list"
          aria-label="Search tools"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            if (!open) setOpen(true);
          }}
          onKeyDown={handleInputKeyDown}
          placeholder={placeholder}
          className="aa-field w-full h-9.5 pl-9 pr-14 rounded-lg text-sm"
        />
        {query ? (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              inputRef.current?.focus();
            }}
            aria-label="Clear search"
            className="absolute right-2 p-1 rounded-md text-[var(--aa-subtle)] hover:text-[var(--aa-text)] hover:bg-[var(--aa-hover)] cursor-pointer transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        ) : (
          <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded border border-[var(--aa-border-strong)] bg-[var(--aa-bg-secondary)] text-[10px] font-mono text-[var(--aa-subtle)] absolute right-2 pointer-events-none">
            ⌘K
          </kbd>
        )}
      </div>

      {open && (
        <div
          role="listbox"
          className="aa-popover-in absolute left-0 right-0 top-full mt-2 z-50 rounded-xl border border-[var(--aa-border-strong)] bg-[var(--aa-surface)] overflow-hidden"
          style={{ boxShadow: 'var(--aa-shadow-float)' }}
        >
          {!query.trim() && recents.length > 0 && (
            <div className="px-3.5 pt-3 pb-2.5 border-b border-[var(--aa-border)]">
              <div className="flex items-center justify-between text-[11px] font-medium text-[var(--aa-subtle)] mb-2">
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="w-3 h-3" /> Recent searches
                </span>
                <button
                  type="button"
                  onClick={() => {
                    localStorage.removeItem(RECENT_KEY);
                    setRecents([]);
                  }}
                  className="text-[11px] hover:text-[var(--aa-text)] cursor-pointer transition-colors"
                >
                  Clear
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {recents.map((term) => (
                  <button
                    key={term}
                    type="button"
                    onClick={() => {
                      setQuery(term);
                      inputRef.current?.focus();
                    }}
                    className="px-2.5 py-1 rounded-md bg-[var(--aa-bg-secondary)] hover:bg-[var(--aa-elevated)] text-xs text-[var(--aa-muted)] hover:text-[var(--aa-text)] cursor-pointer transition-colors"
                  >
                    {term}
                  </button>
                ))}
              </div>
            </div>
          )}

          {!query.trim() && recentToolsList.length > 0 && (
            <div className="px-2.5 pt-2.5 pb-2 border-b border-[var(--aa-border)]">
              <div className="px-1.5 pb-1 text-[11px] font-medium text-[var(--aa-subtle)] inline-flex items-center gap-1.5">
                <History className="w-3 h-3" /> Recently opened
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-0.5">
                {recentToolsList.map((tool, idx) => {
                  const active = idx === activeIndex;
                  return (
                    <button
                      key={`rec-${tool.id}`}
                      type="button"
                      role="option"
                      aria-selected={active}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => openTool(tool)}
                      className={`w-full text-left px-2.5 py-2 rounded-lg flex items-center gap-2.5 transition-colors cursor-pointer ${
                        active
                          ? 'bg-[var(--aa-hover)] text-[var(--aa-text)]'
                          : 'text-[var(--aa-muted)] hover:text-[var(--aa-text)]'
                      }`}
                    >
                      <ToolIcon name={tool.icon} className="w-3.5 h-3.5 text-[var(--aa-primary)] shrink-0" />
                      <span className="text-xs font-medium truncate">{tool.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="max-h-[360px] overflow-y-auto p-1.5">
            <div className="px-2.5 py-1.5 text-[11px] font-medium text-[var(--aa-subtle)] flex items-center justify-between">
              <span>{query.trim() ? `Matches (${allMatches.length})` : 'Popular tools'}</span>
              {query.trim() && <span>Typo-tolerant</span>}
            </div>

            {(query.trim() ? displayedResults.map((r) => r.tool) : popularTools).length === 0 ? (
              <div className="p-6 text-center space-y-2">
                <div className="text-sm font-medium text-[var(--aa-text)]">
                  No close matches for &ldquo;{query.trim()}&rdquo;
                </div>
                <p className="text-xs text-[var(--aa-muted)]">
                  Try broader terms like{' '}
                  <button type="button" onClick={() => setQuery('pdf')} className="text-[var(--aa-primary)] hover:underline cursor-pointer">pdf</button>,{' '}
                  <button type="button" onClick={() => setQuery('image')} className="text-[var(--aa-primary)] hover:underline cursor-pointer">image</button>,{' '}
                  <button type="button" onClick={() => setQuery('json')} className="text-[var(--aa-primary)] hover:underline cursor-pointer">json</button>, or{' '}
                  <button type="button" onClick={() => setQuery('qr')} className="text-[var(--aa-primary)] hover:underline cursor-pointer">qr</button>.
                </p>
              </div>
            ) : (
              (query.trim() ? displayedResults.map((r) => r.tool) : popularTools).map((tool, idx) => {
                const realIdx = query.trim() ? idx : recentToolsList.length + idx;
                const active = realIdx === activeIndex;
                const cat = getCategoryMeta(tool.category);
                return (
                  <button
                    key={tool.id}
                    type="button"
                    role="option"
                    aria-selected={active}
                    onMouseEnter={() => setActiveIndex(realIdx)}
                    onClick={() => openTool(tool)}
                    className={`w-full text-left px-3 py-2.5 rounded-lg flex items-center gap-3 transition-colors cursor-pointer ${
                      active ? 'bg-[var(--aa-hover)]' : ''
                    }`}
                  >
                    <span className="w-8 h-8 rounded-lg bg-[var(--aa-bg-secondary)] border border-[var(--aa-border)] flex items-center justify-center shrink-0">
                      <ToolIcon name={tool.icon} className="w-4 h-4 text-[var(--aa-primary)]" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 text-sm">
                        <span className="font-medium text-[var(--aa-text)] truncate">{tool.name}</span>
                        <span aria-hidden="true" className="text-[var(--aa-subtle)]">·</span>
                        <span className="text-xs text-[var(--aa-subtle)] shrink-0">{cat.shortName}</span>
                      </div>
                      <div className="text-xs text-[var(--aa-muted)] truncate">
                        {tool.description}
                      </div>
                    </div>
                    <ArrowRight
                      className={`w-3.5 h-3.5 shrink-0 transition-opacity text-[var(--aa-primary)] ${
                        active ? 'opacity-100' : 'opacity-0'
                      }`}
                    />
                  </button>
                );
              })
            )}
          </div>

          {query.trim() && (
            <div className="border-t border-[var(--aa-border)] px-3.5 py-2 bg-[var(--aa-bg-secondary)] flex items-center justify-between text-xs">
              <span className="text-[var(--aa-subtle)] hidden sm:inline">↑↓ navigate · Enter open · Esc close</span>
              <button
                type="button"
                onClick={() => openAllResults()}
                className="font-medium text-[var(--aa-primary)] hover:underline inline-flex items-center gap-1 ml-auto cursor-pointer"
              >
                {allMatches.length > 0 ? `See all ${allMatches.length} results` : 'Browse all tools'}
                <ArrowRight className="w-3 h-3" />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
