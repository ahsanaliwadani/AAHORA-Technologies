import { Check, ChevronDown, Search } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

export interface SelectOption<T extends string = string> {
  value: T;
  label: string;
  description?: string;
  icon?: ReactNode;
  group?: string;
}

export interface SelectMenuProps<T extends string = string> {
  options: SelectOption<T>[];
  value: T;
  onChange: (value: T) => void;
  placeholder?: string;
  searchable?: boolean;
  searchPlaceholder?: string;
  ariaLabel?: string;
  className?: string;
  align?: 'left' | 'right';
}

export function SelectMenu<T extends string = string>({
  options,
  value,
  onChange,
  placeholder = 'Select option',
  searchable = false,
  searchPlaceholder = 'Filter options...',
  ariaLabel = 'Select option',
  className = '',
  align = 'left',
}: SelectMenuProps<T>) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const selected = useMemo(
    () => options.find((opt) => opt.value === value) || null,
    [options, value],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        (opt.description || '').toLowerCase().includes(q),
    );
  }, [options, query]);

  useEffect(() => {
    if (!open) {
      setQuery('');
      return;
    }
    const idx = filtered.findIndex((o) => o.value === value);
    setActiveIndex(idx >= 0 ? idx : 0);
    if (searchable) {
      requestAnimationFrame(() => searchRef.current?.focus());
    }
  }, [open, searchable, filtered.length, value]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => Math.min(filtered.length - 1, prev + 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) => Math.max(0, prev - 1));
      } else if (e.key === 'Enter' && filtered[activeIndex]) {
        e.preventDefault();
        onChange(filtered[activeIndex].value);
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, filtered, activeIndex, onChange]);

  return (
    <div ref={containerRef} className={`relative inline-block ${className}`}>
      <button
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="aa-field h-10 px-3.5 rounded-lg inline-flex items-center justify-between gap-3 text-sm w-full min-w-[160px] cursor-pointer"
      >
        <span className="inline-flex items-center gap-2 truncate">
          {selected?.icon && <span className="shrink-0 text-[var(--aa-muted)]">{selected.icon}</span>}
          <span className={selected ? 'text-[var(--aa-text)] truncate' : 'text-[var(--aa-subtle)] truncate'}>
            {selected ? selected.label : placeholder}
          </span>
        </span>
        <ChevronDown
          className={`w-4 h-4 shrink-0 text-[var(--aa-subtle)] transition-transform duration-150 ${
            open ? 'rotate-180 text-[var(--aa-primary)]' : ''
          }`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          className={`aa-popover-in absolute z-50 mt-2 min-w-[220px] w-full rounded-xl bg-[var(--aa-surface)] border border-[var(--aa-border-strong)] p-1.5 ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
          style={{ boxShadow: 'var(--aa-shadow-float)' }}
        >
          {searchable && (
            <div className="relative px-1 pb-1.5 mb-1 border-b border-[var(--aa-border)]">
              <Search className="w-3.5 h-3.5 text-[var(--aa-subtle)] absolute left-3 top-1/2 -translate-y-[65%]" />
              <input
                ref={searchRef}
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActiveIndex(0);
                }}
                placeholder={searchPlaceholder}
                className="w-full h-8 pl-7 pr-2 rounded-md bg-transparent text-xs text-[var(--aa-text)] placeholder:text-[var(--aa-subtle)] focus:outline-none"
              />
            </div>
          )}

          <div className="max-h-64 overflow-y-auto space-y-0.5">
            {filtered.length === 0 ? (
              <div className="px-3 py-4 text-xs text-center text-[var(--aa-subtle)]">
                No matching options
              </div>
            ) : (
              filtered.map((opt, idx) => {
                const isSelected = opt.value === value;
                const isActive = idx === activeIndex;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => {
                      onChange(opt.value);
                      setOpen(false);
                    }}
                    className={`w-full px-2.5 py-2 rounded-lg flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-[var(--aa-hover)] text-[var(--aa-text)]'
                        : 'text-[var(--aa-muted)] hover:text-[var(--aa-text)]'
                    }`}
                  >
                    <span className="flex items-start gap-2 min-w-0">
                      {opt.icon && <span className="mt-0.5 shrink-0">{opt.icon}</span>}
                      <span className="min-w-0">
                        <span
                          className={`block text-xs truncate ${
                            isSelected ? 'font-semibold text-[var(--aa-text)]' : 'font-medium'
                          }`}
                        >
                          {opt.label}
                        </span>
                        {opt.description && (
                          <span className="block text-[11px] text-[var(--aa-subtle)] truncate mt-0.5">
                            {opt.description}
                          </span>
                        )}
                      </span>
                    </span>
                    {isSelected && <Check className="w-3.5 h-3.5 text-[var(--aa-primary)] shrink-0" />}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
