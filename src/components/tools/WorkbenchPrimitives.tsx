import { useMemo, useState, type ReactNode } from 'react';
import { Check, Copy, Download, Trash2, WrapText } from 'lucide-react';
import { downloadText } from '../../lib/devUtils';

export const wbInputCls = 'aa-field h-10 px-3.5 rounded-lg text-sm';
export const wbInputSmCls = 'aa-field h-9 px-3 rounded-lg text-xs';
export const wbSelectCls = 'aa-select h-10 pl-3.5 rounded-lg text-sm cursor-pointer';
export const wbSelectSmCls = 'aa-select h-9 pl-3 rounded-lg text-xs cursor-pointer';
export const wbBtnPrimaryCls =
  'aa-btn-primary inline-flex items-center justify-center gap-1.5 h-10 px-4 rounded-lg text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';
export const wbBtnSecondaryCls =
  'aa-btn-secondary inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';
export const wbSegmentedCls =
  'inline-flex p-1 rounded-lg bg-[var(--aa-bg-secondary)] border border-[var(--aa-border)] text-xs';

export function wbSegBtnCls(active: boolean) {
  return `px-3 py-1.5 rounded-md font-medium whitespace-nowrap shrink-0 cursor-pointer transition-all duration-150 ${
    active
      ? 'bg-[var(--aa-surface)] text-[var(--aa-text)] shadow-xs border border-[var(--aa-border)]'
      : 'text-[var(--aa-muted)] hover:text-[var(--aa-text)] border border-transparent'
  }`;
}

export function WorkbenchCopyButton({
  text,
  label = 'Copy',
  compact = false,
}: {
  text: string;
  label?: string;
  compact?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      disabled={!text}
      onClick={() => {
        if (!text) return;
        navigator.clipboard
          .writeText(text)
          .then(() => {
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1600);
          })
          .catch(() => {});
      }}
      className={`aa-btn-secondary inline-flex items-center gap-1.5 rounded-md font-medium whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 ${
        compact ? 'h-7 px-2.5 text-[11px]' : 'h-9 px-3 text-xs'
      }`}
    >
      {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
      {copied ? 'Copied' : label}
    </button>
  );
}

interface WorkbenchEditorPaneProps {
  label: string;
  value?: string;
  onChange?: (val: string) => void;
  readOnly?: boolean;
  placeholder?: string;
  heightClass?: string;
  mono?: boolean;
  showLineNumbers?: boolean;
  downloadName?: string;
  downloadMime?: string;
  onClear?: () => void;
  headerExtra?: ReactNode;
  children?: ReactNode;
  formatTag?: string;
}

export function WorkbenchEditorPane({
  label,
  value = '',
  onChange,
  readOnly = false,
  placeholder,
  heightClass = 'h-72',
  mono = true,
  showLineNumbers = false,
  downloadName,
  downloadMime = 'text/plain',
  onClear,
  headerExtra,
  children,
  formatTag,
}: WorkbenchEditorPaneProps) {
  const [wrap, setWrap] = useState(true);

  const metrics = useMemo(() => {
    const chars = value.length;
    const bytes = new Blob([value]).size;
    const lines = value ? value.split(/\r?\n/).length : 0;
    return { chars, bytes, lines };
  }, [value]);

  const showGutter = showLineNumbers && !children && !wrap;

  return (
    <div className="aa-editor-shell rounded-xl overflow-hidden flex flex-col">
      <div className="aa-editor-header px-3.5 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="text-xs font-medium text-[var(--aa-text)] whitespace-nowrap">
            {label}
          </span>
          {formatTag && (
            <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--aa-primary)]">
              {formatTag}
            </span>
          )}
          {!children && (
            <span className="hidden sm:inline font-mono text-[10px] text-[var(--aa-subtle)] tabular-nums whitespace-nowrap">
              {metrics.lines} ln · {metrics.chars.toLocaleString()} ch · {metrics.bytes.toLocaleString()} B
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {headerExtra}
          {!children && (
            <>
              <button
                type="button"
                onClick={() => setWrap((w) => !w)}
                title={wrap ? 'Disable line wrap' : 'Enable line wrap'}
                className={`h-7 px-2 rounded-md text-[11px] inline-flex items-center gap-1 border transition-colors cursor-pointer whitespace-nowrap ${
                  wrap
                    ? 'border-[var(--aa-primary)]/35 bg-[var(--aa-primary)]/10 text-[var(--aa-primary)]'
                    : 'border-[var(--aa-border)] bg-transparent text-[var(--aa-muted)] hover:text-[var(--aa-text)]'
                }`}
              >
                <WrapText className="w-3 h-3" />
                <span className="hidden md:inline">Wrap</span>
              </button>
              {onClear && !readOnly && (
                <button
                  type="button"
                  onClick={onClear}
                  title="Clear input"
                  className="h-7 px-2 rounded-md text-[11px] inline-flex items-center gap-1 border border-[var(--aa-border)] text-[var(--aa-muted)] hover:text-rose-500 hover:border-rose-500/35 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              )}
              <WorkbenchCopyButton text={value} compact />
              {downloadName && (
                <button
                  type="button"
                  disabled={!value}
                  onClick={() => downloadText(value, downloadName, downloadMime)}
                  title={`Download ${downloadName}`}
                  className="aa-btn-secondary h-7 px-2.5 rounded-md text-[11px] inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 whitespace-nowrap"
                >
                  <Download className="w-3 h-3" />
                  <span className="hidden sm:inline">Export</span>
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {children ? (
        <div className={`${heightClass} overflow-auto`}>{children}</div>
      ) : (
        <div className="relative flex flex-1 min-h-0">
          {showGutter && (
            <div
              aria-hidden="true"
              className="select-none py-3.5 px-2.5 text-right font-mono text-[11px] leading-6 text-[var(--aa-subtle)] bg-[var(--aa-bg-secondary)]/50 border-r border-[var(--aa-border)] tabular-nums shrink-0 overflow-hidden"
            >
              {Array.from({ length: Math.min(Math.max(metrics.lines, 1), 300) }, (_, i) => (
                <div key={i}>{i + 1}</div>
              ))}
            </div>
          )}
          <textarea
            value={value}
            onChange={(e) => onChange?.(e.target.value)}
            readOnly={readOnly}
            placeholder={placeholder}
            spellCheck={false}
            className={`aa-editor-textarea w-full ${heightClass} p-4 ${
              mono ? 'font-mono text-xs sm:text-[13px] leading-6' : 'text-sm leading-relaxed'
            } resize-y ${wrap ? 'whitespace-pre-wrap' : 'whitespace-pre overflow-x-auto'}`}
          />
        </div>
      )}
    </div>
  );
}

export function WorkbenchAlert({
  tone = 'info',
  children,
}: {
  tone?: 'info' | 'error' | 'warning' | 'success';
  children: ReactNode;
}) {
  const styles = {
    info: 'border-[#7654F6]/25 bg-[#7654F6]/8 text-[var(--aa-text)]',
    error: 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300',
    warning: 'border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-200',
    success: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200',
  }[tone];

  return (
    <div className={`px-4 py-3 rounded-lg border text-xs leading-relaxed ${styles}`}>
      {children}
    </div>
  );
}
