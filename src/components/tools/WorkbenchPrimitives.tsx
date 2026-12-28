import { useMemo, useState, type ReactNode } from 'react';
import { Check, Copy, Download, Trash2, WrapText } from 'lucide-react';
import { downloadText } from '../../lib/devUtils';

export const wbInputCls = 'aa-field h-10 px-3.5 rounded-xl text-sm';
export const wbInputSmCls = 'aa-field h-9 px-3 rounded-xl text-xs';
export const wbSelectCls = 'aa-select h-10 pl-3.5 rounded-xl text-sm cursor-pointer';
export const wbSelectSmCls = 'aa-select h-9 pl-3 rounded-xl text-xs cursor-pointer';
export const wbBtnPrimaryCls =
  'aa-btn-primary inline-flex items-center justify-center gap-1.5 h-10 px-4 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';
export const wbBtnSecondaryCls =
  'aa-btn-secondary inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';
export const wbSegmentedCls =
  'inline-flex p-1 rounded-xl bg-[#090C16] border border-white/[0.1] shadow-inner text-xs';

export function wbSegBtnCls(active: boolean) {
  return `px-3 py-1.5 rounded-lg font-medium whitespace-nowrap shrink-0 cursor-pointer transition-all duration-150 ${
    active
      ? 'bg-[#7654F6] text-white shadow-[0_4px_12px_-4px_rgba(118,84,246,0.75)]'
      : 'text-slate-400 hover:text-white'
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
      className={`aa-btn-secondary inline-flex items-center gap-1.5 rounded-lg font-medium whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 ${
        compact ? 'h-7 px-2.5 text-[11px]' : 'h-9 px-3 text-xs'
      }`}
    >
      {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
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
    <div className="aa-editor-shell rounded-2xl overflow-hidden flex flex-col">
      <div className="aa-editor-header px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="text-xs font-semibold text-slate-200 tracking-wide whitespace-nowrap">
            {label}
          </span>
          {formatTag && (
            <span className="font-mono text-[10px] uppercase tracking-wider text-[#A78BFA]/90">
              {formatTag}
            </span>
          )}
          {!children && (
            <span className="hidden sm:inline font-mono text-[10px] text-slate-500 tabular-nums whitespace-nowrap">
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
                className={`h-7 px-2 rounded-lg text-[11px] inline-flex items-center gap-1 border transition-colors cursor-pointer whitespace-nowrap ${
                  wrap
                    ? 'border-[#7654F6]/40 bg-[#7654F6]/15 text-[#C4B5FD]'
                    : 'border-white/[0.1] bg-white/[0.03] text-slate-400 hover:text-white'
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
                  className="h-7 px-2 rounded-lg text-[11px] inline-flex items-center gap-1 border border-white/[0.1] bg-white/[0.03] text-slate-400 hover:text-red-300 hover:border-red-500/35 transition-colors cursor-pointer"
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
                  className="aa-btn-secondary h-7 px-2.5 rounded-lg text-[11px] inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 whitespace-nowrap"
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
              className="select-none py-3.5 px-2.5 text-right font-mono text-[11px] leading-6 text-slate-600 bg-white/[0.015] border-r border-white/[0.06] tabular-nums shrink-0 overflow-hidden"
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
    info: 'border-[#38BDF8]/30 bg-[#38BDF8]/8 text-sky-200',
    error: 'border-red-500/35 bg-red-500/10 text-red-300',
    warning: 'border-amber-500/35 bg-amber-500/10 text-amber-200',
    success: 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200',
  }[tone];

  return (
    <div className={`px-4 py-3 rounded-xl border text-xs leading-relaxed ${styles}`}>
      {children}
    </div>
  );
}
