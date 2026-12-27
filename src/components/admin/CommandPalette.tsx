import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Command,
  CreditCard,
  KeyRound,
  MessageSquare,
  Search,
  Tag,
  User,
  Wrench,
  X,
} from 'lucide-react';
import { api } from '../../lib/api';
import type { AdminTabId } from '../../types/toolnova';
import { ALL_NAV_ITEMS } from './adminNav';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onNavigateTab: (tab: AdminTabId) => void;
  onSelectUser?: (userId: string) => void;
  onCreateSnapshot?: () => void;
  onToggleTheme?: () => void;
}

const RECENT_KEY = 'aahora-cc-recent-cmd';

export function CommandPalette({
  open,
  onClose,
  onNavigateTab,
  onSelectUser,
  onCreateSnapshot,
  onToggleTheme,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<Awaited<ReturnType<typeof api.adminGlobalSearch>> | null>(null);
  const [recent, setRecent] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
    } catch {
      return [];
    }
  });
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 30);
    } else {
      setQuery('');
      setResults(null);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (!trimmed) {
      setResults(null);
      setSearching(false);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const t = window.setTimeout(() => {
      api
        .adminGlobalSearch(trimmed)
        .then((res) => {
          if (!cancelled) setResults(res);
        })
        .catch(() => {})
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [query, open]);

  if (!open) return null;

  const recordSearch = (term: string) => {
    if (!term.trim()) return;
    const next = [term.trim(), ...recent.filter((x) => x !== term.trim())].slice(0, 5);
    setRecent(next);
    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const qLower = query.trim().toLowerCase();
  const matchingNav = ALL_NAV_ITEMS.filter(
    (item) =>
      !qLower ||
      item.label.toLowerCase().includes(qLower) ||
      item.description.toLowerCase().includes(qLower) ||
      item.id.toLowerCase().includes(qLower)
  ).slice(0, 6);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-start justify-center pt-[10vh] px-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl cc-card rounded-2xl shadow-2xl overflow-hidden"
        style={{ borderColor: 'var(--cc-border-strong)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="flex items-center gap-3 px-4 h-13 border-b"
          style={{ borderColor: 'var(--cc-border)' }}
        >
          <Search className="w-4 h-4 shrink-0" style={{ color: 'var(--cc-secondary)' }} />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search users, tools, payment orders, tickets, coupons, or jump to module..."
            className="w-full bg-transparent text-sm outline-none"
            style={{ color: 'var(--cc-text)' }}
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="p-1 rounded-md hover:opacity-80 cursor-pointer"
              style={{ color: 'var(--cc-muted)' }}
            >
              <X className="w-4 h-4" />
            </button>
          )}
          <kbd
            className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono border"
            style={{ borderColor: 'var(--cc-border)', color: 'var(--cc-muted)' }}
          >
            ESC
          </kbd>
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-3 space-y-4">
          {!query.trim() && recent.length > 0 && (
            <div>
              <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider" style={{ color: 'var(--cc-muted)' }}>
                Recent Searches
              </div>
              <div className="flex flex-wrap gap-1.5 px-2">
                {recent.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setQuery(r)}
                    className="px-2.5 py-1 rounded-lg text-xs cc-elevated cursor-pointer hover:opacity-85"
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>
          )}

          {matchingNav.length > 0 && (
            <div>
              <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider" style={{ color: 'var(--cc-muted)' }}>
                Modules &amp; Pages
              </div>
              <div className="space-y-1">
                {matchingNav.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      recordSearch(query);
                      onNavigateTab(item.id);
                      onClose();
                    }}
                    className="w-full flex items-center justify-between gap-3 px-3 py-2 rounded-xl cc-row text-left cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">{item.label}</div>
                      <div className="text-[11px] truncate" style={{ color: 'var(--cc-muted)' }}>
                        {item.description}
                      </div>
                    </div>
                    <ArrowRight className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--cc-secondary)' }} />
                  </button>
                ))}
              </div>
            </div>
          )}

          {!query.trim() && (
            <div>
              <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider" style={{ color: 'var(--cc-muted)' }}>
                Quick Actions
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {onCreateSnapshot && (
                  <button
                    type="button"
                    onClick={() => {
                      onCreateSnapshot();
                      onClose();
                    }}
                    className="flex items-center gap-2 px-3 py-2 rounded-xl cc-row text-xs font-medium cursor-pointer text-left"
                  >
                    <Command className="w-3.5 h-3.5" style={{ color: 'var(--cc-secondary)' }} />
                    Create Backup Snapshot Now
                  </button>
                )}
                {onToggleTheme && (
                  <button
                    type="button"
                    onClick={() => {
                      onToggleTheme();
                      onClose();
                    }}
                    className="flex items-center gap-2 px-3 py-2 rounded-xl cc-row text-xs font-medium cursor-pointer text-left"
                  >
                    <Command className="w-3.5 h-3.5" style={{ color: 'var(--cc-highlight)' }} />
                    Toggle Light / Dark Theme
                  </button>
                )}
              </div>
            </div>
          )}

          {searching && (
            <div className="px-3 py-4 text-xs" style={{ color: 'var(--cc-muted)' }}>
              Searching platform records...
            </div>
          )}

          {results && !searching && (
            <div className="space-y-3">
              {results.users.length > 0 && (
                <div>
                  <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider" style={{ color: 'var(--cc-muted)' }}>
                    Users ({results.users.length})
                  </div>
                  {results.users.map((u) => (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => {
                        recordSearch(query);
                        onNavigateTab('users');
                        onSelectUser?.(u.id);
                        onClose();
                      }}
                      className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl cc-row text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <User className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--cc-secondary)' }} />
                        <span className="text-xs font-medium truncate">{u.name}</span>
                        <span className="text-[11px] font-mono truncate" style={{ color: 'var(--cc-muted)' }}>
                          {u.email}
                        </span>
                      </div>
                      <span className="text-[10px] uppercase font-mono px-1.5 py-0.5 rounded cc-elevated">
                        {u.plan}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {results.tools.length > 0 && (
                <div>
                  <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider" style={{ color: 'var(--cc-muted)' }}>
                    Tools ({results.tools.length})
                  </div>
                  {results.tools.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        recordSearch(query);
                        onNavigateTab('tools');
                        onClose();
                      }}
                      className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl cc-row text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Wrench className="w-3.5 h-3.5 shrink-0 text-sky-400" />
                        <span className="text-xs font-medium truncate">{t.name}</span>
                        <span className="text-[11px] capitalize" style={{ color: 'var(--cc-muted)' }}>
                          {t.category}
                        </span>
                      </div>
                      <span className={`text-[10px] font-mono ${t.enabled ? 'text-emerald-400' : 'text-red-400'}`}>
                        {t.enabled ? 'Active' : 'Paused'}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {results.orders.length > 0 && (
                <div>
                  <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider" style={{ color: 'var(--cc-muted)' }}>
                    Payment Orders ({results.orders.length})
                  </div>
                  {results.orders.map((o) => (
                    <button
                      key={o.id}
                      type="button"
                      onClick={() => {
                        recordSearch(query);
                        onNavigateTab('payments');
                        onClose();
                      }}
                      className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl cc-row text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <CreditCard className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
                        <span className="text-xs font-mono font-semibold">{o.referenceCode}</span>
                        <span className="text-[11px] truncate" style={{ color: 'var(--cc-muted)' }}>
                          {o.userEmail}
                        </span>
                      </div>
                      <span className="text-[11px] font-mono tabular-nums">Rs. {o.amountPkr.toLocaleString()}</span>
                    </button>
                  ))}
                </div>
              )}

              {results.tickets.length > 0 && (
                <div>
                  <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider" style={{ color: 'var(--cc-muted)' }}>
                    Support Tickets ({results.tickets.length})
                  </div>
                  {results.tickets.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        recordSearch(query);
                        onNavigateTab('tickets');
                        onClose();
                      }}
                      className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl cc-row text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <MessageSquare className="w-3.5 h-3.5 shrink-0 text-amber-400" />
                        <span className="text-xs truncate">{t.subject}</span>
                      </div>
                      <span className="text-[10px] uppercase font-mono">{t.status}</span>
                    </button>
                  ))}
                </div>
              )}

              {results.coupons.length > 0 && (
                <div>
                  <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider" style={{ color: 'var(--cc-muted)' }}>
                    Coupons ({results.coupons.length})
                  </div>
                  {results.coupons.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        recordSearch(query);
                        onNavigateTab('coupons');
                        onClose();
                      }}
                      className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl cc-row text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-2">
                        <Tag className="w-3.5 h-3.5" style={{ color: 'var(--cc-highlight)' }} />
                        <span className="text-xs font-mono font-bold">{c.code}</span>
                      </div>
                      <span className="text-[11px] font-mono">
                        {c.type === 'percentage' ? `${c.value}% OFF` : `$${c.value} OFF`}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {results.apiKeys.length > 0 && (
                <div>
                  <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider" style={{ color: 'var(--cc-muted)' }}>
                    API Keys ({results.apiKeys.length})
                  </div>
                  {results.apiKeys.map((k) => (
                    <button
                      key={k.id}
                      type="button"
                      onClick={() => {
                        recordSearch(query);
                        onNavigateTab('developer');
                        onClose();
                      }}
                      className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl cc-row text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-2">
                        <KeyRound className="w-3.5 h-3.5" style={{ color: 'var(--cc-secondary)' }} />
                        <span className="text-xs font-medium">{k.name}</span>
                        <span className="text-[11px] font-mono" style={{ color: 'var(--cc-muted)' }}>
                          {k.prefix}
                        </span>
                      </div>
                      <span className="text-[10px] uppercase font-mono">{k.status}</span>
                    </button>
                  ))}
                </div>
              )}

              {results.users.length === 0 &&
                results.tools.length === 0 &&
                results.orders.length === 0 &&
                results.tickets.length === 0 &&
                results.coupons.length === 0 &&
                results.apiKeys.length === 0 &&
                matchingNav.length === 0 && (
                  <div className="py-8 text-center text-xs" style={{ color: 'var(--cc-muted)' }}>
                    No records matched &ldquo;{query}&rdquo;.
                  </div>
                )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
