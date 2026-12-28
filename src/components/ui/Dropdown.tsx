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
  size?: 'sm' | 'md';
  disabled?: boolean;
  variant?: 'aa' | 'cc';
  fullWidth?: boolean;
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
  size = 'md',
  disabled = false,
  variant = 'aa',
  fullWidth = false,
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

  const isCc = variant === 'cc';
  const heightCls = size === 'sm' ? 'h-9 px-3 rounded-xl text-xs' : 'h-10 px-3.5 rounded-lg text-sm';
  const triggerCls = isCc
    ? `cc-input ${heightCls} inline-flex items-center justify-between gap-2.5 w-full min-w-[120px] ${
        disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
      }`
    : `aa-field ${heightCls} inline-flex items-center justify-between gap-3 w-full min-w-[150px] ${
        disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
      }`;

  return (
    <div ref={containerRef} className={`relative ${fullWidth ? 'block w-full' : 'inline-block'} ${className}`}>
      <button
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => {
          if (!disabled) setOpen((o) => !o);
        }}
        className={triggerCls}
      >
        <span className="inline-flex items-center gap-2 truncate">
          {selected?.icon && (
            <span className="shrink-0" style={{ color: isCc ? 'var(--cc-muted)' : 'var(--aa-muted)' }}>
              {selected.icon}
            </span>
          )}
          <span
            className="truncate font-medium"
            style={{
              color: selected
                ? isCc
                  ? 'var(--cc-text)'
                  : 'var(--aa-text)'
                : isCc
                  ? 'var(--cc-muted)'
                  : 'var(--aa-subtle)',
            }}
          >
            {selected ? selected.label : placeholder}
          </span>
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
          style={{
            color: open
              ? isCc
                ? 'var(--cc-secondary)'
                : 'var(--aa-primary)'
              : isCc
                ? 'var(--cc-muted)'
                : 'var(--aa-subtle)',
          }}
        />
      </button>

      {open && (
        <div
          role="listbox"
          className={`aa-popover-in absolute z-[70] mt-1.5 min-w-[190px] w-full rounded-xl p-1.5 border ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
          style={{
            backgroundColor: isCc ? 'var(--cc-card)' : 'var(--aa-surface)',
            borderColor: isCc ? 'var(--cc-border-strong)' : 'var(--aa-border-strong)',
            boxShadow: '0 22px 48px -16px rgba(0,0,0,0.45), 0 0 0 1px rgba(118,84,246,0.12)',
          }}
        >
          {searchable && (
            <div
              className="relative px-1 pb-1.5 mb-1 border-b"
              style={{ borderColor: isCc ? 'var(--cc-border)' : 'var(--aa-border)' }}
            >
              <Search
                className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-[65%]"
                style={{ color: isCc ? 'var(--cc-muted)' : 'var(--aa-subtle)' }}
              />
              <input
                ref={searchRef}
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActiveIndex(0);
                }}
                placeholder={searchPlaceholder}
                className="w-full h-8 pl-7 pr-2 rounded-md bg-transparent text-xs focus:outline-none"
                style={{ color: isCc ? 'var(--cc-text)' : 'var(--aa-text)' }}
              />
            </div>
          )}

          <div className="max-h-64 overflow-y-auto space-y-0.5 pr-0.5">
            {filtered.length === 0 ? (
              <div
                className="px-3 py-4 text-xs text-center"
                style={{ color: isCc ? 'var(--cc-muted)' : 'var(--aa-subtle)' }}
              >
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
                    className={`w-full px-2.5 py-2 rounded-lg flex items-center justify-between gap-2 text-left transition-all duration-150 cursor-pointer ${
                      isSelected
                        ? isCc
                          ? 'bg-[#7654F6]/16'
                          : 'bg-[var(--aa-primary)]/10'
                        : isActive
                          ? isCc
                            ? 'bg-white/[0.06]'
                            : 'bg-[var(--aa-hover)]'
                          : ''
                    }`}
                    style={{
                      color: isSelected || isActive
                        ? isCc
                          ? 'var(--cc-text)'
                          : 'var(--aa-text)'
                        : isCc
                          ? 'var(--cc-muted)'
                          : 'var(--aa-muted)',
                    }}
                  >
                    <span className="flex items-start gap-2 min-w-0">
                      {opt.icon && <span className="mt-0.5 shrink-0">{opt.icon}</span>}
                      <span className="min-w-0">
                        <span
                          className={`block text-xs truncate ${
                            isSelected ? 'font-semibold' : 'font-medium'
                          }`}
                        >
                          {opt.label}
                        </span>
                        {opt.description && (
                          <span
                            className="block text-[11px] truncate mt-0.5 opacity-75"
                            style={{ color: isCc ? 'var(--cc-muted)' : 'var(--aa-subtle)' }}
                          >
                            {opt.description}
                          </span>
                        )}
                      </span>
                    </span>
                    {isSelected && (
                      <Check
                        className="w-3.5 h-3.5 shrink-0"
                        style={{ color: isCc ? 'var(--cc-secondary)' : 'var(--aa-primary)' }}
                      />
                    )}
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
