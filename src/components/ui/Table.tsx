import type { ReactNode, TdHTMLAttributes, ThHTMLAttributes } from 'react';

export function DataTableShell({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`overflow-x-auto rounded-xl border border-[var(--aa-border)] bg-[var(--aa-surface)] ${className}`}
    >
      <table className="w-full text-sm border-collapse">{children}</table>
    </div>
  );
}

export function DataThead({ children }: { children: ReactNode }) {
  return (
    <thead className="border-b border-[var(--aa-border)] bg-[var(--aa-bg-secondary)]/60">
      {children}
    </thead>
  );
}

export function DataTh({
  children,
  className = '',
  ...rest
}: ThHTMLAttributes<HTMLTableCellElement>) {
  return (
    <th
      className={`text-left px-4 py-3 text-xs font-medium text-[var(--aa-muted)] whitespace-nowrap ${className}`}
      {...rest}
    >
      {children}
    </th>
  );
}

export function DataTr({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <tr
      className={`border-b border-[var(--aa-border)] last:border-b-0 transition-colors hover:bg-[var(--aa-hover)] ${className}`}
    >
      {children}
    </tr>
  );
}

export function DataTd({
  children,
  className = '',
  ...rest
}: TdHTMLAttributes<HTMLTableCellElement>) {
  return (
    <td className={`px-4 py-3.5 text-[var(--aa-text)] align-middle ${className}`} {...rest}>
      {children}
    </td>
  );
}
