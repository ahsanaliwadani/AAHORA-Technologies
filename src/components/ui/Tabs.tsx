import type { ReactNode } from 'react';

export interface TabOption<T extends string = string> {
  id: T;
  label: string;
  icon?: ReactNode;
  count?: number;
}

export interface TabsProps<T extends string = string> {
  items: TabOption<T>[];
  value: T;
  onChange: (value: T) => void;
  variant?: 'underline' | 'segmented' | 'toolbar';
  className?: string;
  ariaLabel?: string;
}

export function Tabs<T extends string = string>({
  items,
  value,
  onChange,
  variant = 'underline',
  className = '',
  ariaLabel = 'Section navigation',
}: TabsProps<T>) {
  if (variant === 'segmented') {
    return (
      <div
        role="tablist"
        aria-label={ariaLabel}
        className={`inline-flex items-center gap-0.5 p-1 rounded-lg bg-[var(--aa-bg-secondary)] border border-[var(--aa-border)] overflow-x-auto max-w-full ${className}`}
      >
        {items.map((item) => {
          const active = item.id === value;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onChange(item.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-all duration-150 ${
                active
                  ? 'bg-[var(--aa-surface)] text-[var(--aa-text)] shadow-xs border border-[var(--aa-border)]'
                  : 'text-[var(--aa-muted)] hover:text-[var(--aa-text)] border border-transparent'
              }`}
            >
              {item.icon && <span className="shrink-0">{item.icon}</span>}
              <span>{item.label}</span>
              {typeof item.count === 'number' && (
                <span className="text-[11px] tabular-nums opacity-65">{item.count}</span>
              )}
            </button>
          );
        })}
      </div>
    );
  }

  if (variant === 'toolbar') {
    return (
      <div
        role="tablist"
        aria-label={ariaLabel}
        className={`flex items-center gap-1 overflow-x-auto max-w-full ${className}`}
      >
        {items.map((item) => {
          const active = item.id === value;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onChange(item.id)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150 ${
                active
                  ? 'bg-[var(--aa-primary)]/12 text-[var(--aa-primary)]'
                  : 'text-[var(--aa-muted)] hover:text-[var(--aa-text)] hover:bg-[var(--aa-hover)]'
              }`}
            >
              {item.icon && <span className="shrink-0">{item.icon}</span>}
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>
    );
  }

  // Default: refined minimal underline tabs
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`flex items-center gap-5 border-b border-[var(--aa-border)] overflow-x-auto max-w-full ${className}`}
    >
      {items.map((item) => {
        const active = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(item.id)}
            className={`relative inline-flex items-center gap-1.5 pb-2.5 pt-1 text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150 ${
              active
                ? 'text-[var(--aa-text)]'
                : 'text-[var(--aa-muted)] hover:text-[var(--aa-text)]'
            }`}
          >
            {item.icon && <span className="shrink-0">{item.icon}</span>}
            <span>{item.label}</span>
            {typeof item.count === 'number' && (
              <span className={`text-xs tabular-nums ${active ? 'text-[var(--aa-primary)]' : 'text-[var(--aa-subtle)]'}`}>
                {item.count}
              </span>
            )}
            <span
              aria-hidden="true"
              className={`absolute left-0 right-0 -bottom-px h-[2px] rounded-full transition-all duration-150 ${
                active ? 'bg-[var(--aa-primary)] opacity-100' : 'bg-transparent opacity-0'
              }`}
            />
          </button>
        );
      })}
    </div>
  );
}
