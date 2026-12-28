import { AlertTriangle, CheckCircle2, Info, TrendingDown, TrendingUp, X } from 'lucide-react';
import { Line, LineChart, ResponsiveContainer } from 'recharts';

export interface ToastItem {
  id: string;
  tone: 'success' | 'error' | 'info';
  message: string;
}

export function ToastStack({
  toasts,
  onDismiss,
}: {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}) {
  if (!toasts.length) return null;
  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`pointer-events-auto cc-card rounded-xl px-4 py-3 shadow-xl flex items-start gap-2.5 text-xs ${
            t.tone === 'error'
              ? 'border-red-500/40'
              : t.tone === 'success'
                ? 'border-emerald-500/40'
                : 'border-violet-500/40'
          }`}
        >
          {t.tone === 'error' ? (
            <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
          ) : t.tone === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          ) : (
            <Info className="w-4 h-4 text-violet-400 shrink-0 mt-0.5" />
          )}
          <div className="flex-1 leading-relaxed">{t.message}</div>
          <button
            type="button"
            onClick={() => onDismiss(t.id)}
            className="opacity-60 hover:opacity-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}

export function KpiCard({
  label,
  value,
  sub,
  deltaPct,
  sparkData,
  accentColor = '#7654F6',
  onClick,
}: {
  label: string;
  value: string | number;
  sub?: string;
  deltaPct?: number | null;
  sparkData?: Array<{ v: number }>;
  accentColor?: string;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      className={`cc-card rounded-2xl p-4 text-left transition-transform ${
        onClick ? 'cursor-pointer hover:-translate-y-0.5' : 'cursor-default'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-[11px] font-medium" style={{ color: 'var(--cc-muted)' }}>
          {label}
        </span>
        {deltaPct !== undefined && deltaPct !== null && (
          <span
            className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[10px] font-mono tabular-nums ${
              deltaPct >= 0
                ? 'bg-emerald-500/15 text-emerald-400'
                : 'bg-red-500/15 text-red-400'
            }`}
          >
            {deltaPct >= 0 ? (
              <TrendingUp className="w-2.5 h-2.5" />
            ) : (
              <TrendingDown className="w-2.5 h-2.5" />
            )}
            {deltaPct > 0 ? `+${deltaPct}%` : `${deltaPct}%`}
          </span>
        )}
      </div>

      <div className="mt-2 flex items-end justify-between gap-3">
        <div>
          <div className="font-display text-2xl font-bold tabular-nums tracking-tight">
            {value}
          </div>
          {sub && (
            <div className="text-[11px] mt-0.5 truncate" style={{ color: 'var(--cc-muted)' }}>
              {sub}
            </div>
          )}
        </div>

        {sparkData && sparkData.length > 1 && (
          <div className="w-16 h-8 shrink-0">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={sparkData}>
                <Line
                  type="monotone"
                  dataKey="v"
                  stroke={accentColor}
                  strokeWidth={2}
                  dot={false}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </button>
  );
}

export function StatusPill({
  label,
  tone = 'neutral',
}: {
  label: string;
  tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'accent';
}) {
  const cls =
    tone === 'success'
      ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/25'
      : tone === 'warning'
        ? 'bg-amber-500/15 text-amber-400 border-amber-500/25'
        : tone === 'danger'
          ? 'bg-red-500/15 text-red-400 border-red-500/25'
          : tone === 'accent'
            ? 'bg-violet-500/15 text-violet-300 border-violet-500/25'
            : 'bg-slate-500/15 text-slate-400 border-slate-500/25';
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-semibold uppercase tracking-wide ${cls}`}>
      {label}
    </span>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="cc-card rounded-2xl p-10 text-center space-y-2">
      <div className="font-display text-sm font-semibold">{title}</div>
      <p className="text-xs max-w-md mx-auto" style={{ color: 'var(--cc-muted)' }}>
        {description}
      </p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-2 px-4 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer"
          style={{ backgroundColor: 'var(--cc-primary)' }}
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function ConfirmModal({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  danger = false,
  busy = false,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-md cc-card rounded-2xl p-6 space-y-4 shadow-2xl"
        style={{ borderColor: 'var(--cc-border-strong)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="space-y-1.5">
          <h3 className="font-display text-lg font-bold">{title}</h3>
          <p className="text-xs leading-relaxed" style={{ color: 'var(--cc-muted)' }}>
            {description}
          </p>
        </div>
        <div className="cc-divider" />
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="cc-btn-secondary px-4 py-2 rounded-xl text-xs font-medium cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className={`px-4 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer disabled:opacity-60 ${
              danger ? 'bg-red-600 hover:bg-red-500' : 'bg-[#7654F6] hover:bg-[#6442e8]'
            }`}
          >
            {busy ? 'Processing...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
