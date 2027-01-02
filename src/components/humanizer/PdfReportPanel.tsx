import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Download,
  FileJson,
  FileText,
  ShieldCheck,
} from 'lucide-react';
import type { HumanizerPdfValidationReport } from '../../types/humanizer';

interface PdfReportPanelProps {
  fileName: string;
  report: HumanizerPdfValidationReport;
  onJumpToPage: (pageNumber: number) => void;
  onDownloadPdfReport: () => void;
  onDownloadTxtReport: () => void;
  onDownloadJsonReport: () => void;
}

function fmtBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function fmtDuration(ms?: number): string {
  if (!ms || ms <= 0) return '—';
  if (ms < 1000) return `${ms} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

export function PdfReportPanel({
  fileName,
  report,
  onJumpToPage,
  onDownloadPdfReport,
  onDownloadTxtReport,
  onDownloadJsonReport,
}: PdfReportPanelProps) {
  const isVerified = report.overallStatus === 'verified';
  const isFailed = report.overallStatus === 'failed';
  const totalBlocks = report.totalBlocks ?? report.blocksTransformed + report.blocksSkipped;
  const wordDelta = report.integrity
    ? report.integrity.outputWords - report.integrity.originalWords
    : 0;

  return (
    <section className="mt-6 max-w-5xl mx-auto rounded-2xl border border-[var(--aa-border)] bg-[var(--aa-surface)] overflow-hidden">
      {/* Executive Header */}
      <div className="px-5 py-4 border-b border-[var(--aa-border)] bg-[var(--aa-bg-secondary)]/60 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${
              isVerified
                ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-500'
                : isFailed
                  ? 'bg-red-500/12 border-red-500/30 text-red-500'
                  : 'bg-amber-500/12 border-amber-500/30 text-amber-500'
            }`}
          >
            {isVerified ? (
              <CheckCircle2 className="w-4.5 h-4.5" />
            ) : (
              <AlertTriangle className="w-4.5 h-4.5" />
            )}
          </div>
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display text-sm font-semibold text-[var(--aa-text)]">
                PDF Transformation &amp; Quality Report
              </h3>
              <span
                className={`px-2 py-0.5 rounded-md text-[10px] font-semibold tracking-wide uppercase ${
                  isVerified
                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                    : isFailed
                      ? 'bg-red-500/15 text-red-600 dark:text-red-300'
                      : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                }`}
              >
                {report.overallStatus.replace(/_/g, ' ')}
              </span>
            </div>
            <p className="text-[11px] text-[var(--aa-muted)] truncate">
              {fileName}
              {report.mode ? ` · ${report.mode.replace(/_/g, ' ')}` : ''}
              {report.durationMs ? ` · ${fmtDuration(report.durationMs)}` : ''}
              {report.generatedAt
                ? ` · ${new Date(report.generatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onDownloadPdfReport}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#7654F6] hover:bg-[#6644E8] text-white text-[11px] font-semibold transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>PDF Report</span>
          </button>
          <button
            type="button"
            onClick={onDownloadTxtReport}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--aa-border)] hover:bg-[var(--aa-hover)] text-[var(--aa-text)] text-[11px] font-medium cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5 text-[var(--aa-muted)]" />
            <span>TXT</span>
          </button>
          <button
            type="button"
            onClick={onDownloadJsonReport}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--aa-border)] hover:bg-[var(--aa-hover)] text-[var(--aa-text)] text-[11px] font-medium cursor-pointer"
          >
            <FileJson className="w-3.5 h-3.5 text-[var(--aa-muted)]" />
            <span>JSON</span>
          </button>
        </div>
      </div>

      {/* Hairline-divided KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 divide-y lg:divide-y-0 lg:divide-x divide-[var(--aa-border)] border-b border-[var(--aa-border)] bg-[var(--aa-bg)]/40">
        <div className="px-4 py-3">
          <div className="text-[10px] uppercase tracking-wider text-[var(--aa-muted)] font-medium">
            Pages Preserved
          </div>
          <div className="mt-1 font-display text-lg font-bold text-[var(--aa-text)] font-mono">
            {report.processedPageCount}/{report.originalPageCount}
          </div>
          <div className="text-[10px] text-[var(--aa-muted)]">
            {report.pagesProcessed} updated · {report.scannedPages} OCR-flagged
          </div>
        </div>

        <div className="px-4 py-3">
          <div className="text-[10px] uppercase tracking-wider text-[var(--aa-muted)] font-medium">
            Blocks Rewritten
          </div>
          <div className="mt-1 font-display text-lg font-bold text-[var(--aa-text)] font-mono">
            {report.blocksTransformed}
          </div>
          <div className="text-[10px] text-[var(--aa-muted)]">
            of {totalBlocks} ({report.blocksSkipped} preserved)
          </div>
        </div>

        <div className="px-4 py-3">
          <div className="text-[10px] uppercase tracking-wider text-[var(--aa-muted)] font-medium">
            Document Size
          </div>
          <div className="mt-1 font-display text-lg font-bold text-[var(--aa-text)] font-mono">
            {fmtBytes(report.outputSizeBytes)}
          </div>
          <div className="text-[10px] text-[var(--aa-muted)]">
            orig {fmtBytes(report.originalSizeBytes)}
          </div>
        </div>

        <div className="px-4 py-3">
          <div className="text-[10px] uppercase tracking-wider text-[var(--aa-muted)] font-medium">
            Word Length Ratio
          </div>
          <div className="mt-1 font-display text-lg font-bold text-[var(--aa-text)] font-mono">
            {report.integrity ? `${Math.round(report.integrity.lengthRatio * 100)}%` : '—'}
          </div>
          <div className="text-[10px] text-[var(--aa-muted)]">
            {report.integrity
              ? `${report.integrity.originalWords} → ${report.integrity.outputWords} (${wordDelta >= 0 ? '+' : ''}${wordDelta})`
              : 'No modified text'}
          </div>
        </div>

        <div className="px-4 py-3 col-span-2 lg:col-span-1">
          <div className="text-[10px] uppercase tracking-wider text-[var(--aa-muted)] font-medium">
            Media Quality
          </div>
          <div className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-[#7654F6] dark:text-[#A78BFA]">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>Lossless HD</span>
          </div>
          <div className="text-[10px] text-[var(--aa-muted)]">
            {report.overflowCount > 0 ? `${report.overflowCount} reflow note(s)` : 'Zero layout overflow'}
          </div>
        </div>
      </div>

      {/* Validation Checks List */}
      <div className="px-5 py-4 border-b border-[var(--aa-border)] space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--aa-muted)]">
            Quality Validation Checks
          </h4>
          {report.providerLabel && (
            <span className="text-[10px] text-[var(--aa-muted)] font-mono">
              Engine: {report.providerLabel}
            </span>
          )}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-2.5 pt-1">
          {report.checks.map((chk) => (
            <div key={chk.id} className="flex items-start gap-2 text-xs">
              {chk.severity === 'ok' ? (
                <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle
                  className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                    chk.severity === 'error' ? 'text-red-500' : 'text-amber-500'
                  }`}
                />
              )}
              <div className="min-w-0">
                <div className="font-medium text-[var(--aa-text)] leading-tight">{chk.label}</div>
                <div className="text-[10.5px] text-[var(--aa-muted)] leading-snug mt-0.5">
                  {chk.detail}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Content & Factual Integrity Summary */}
      {report.integrity && (
        <div className="px-5 py-3.5 border-b border-[var(--aa-border)] flex flex-wrap items-center justify-between gap-3 text-[11px]">
          <span className="font-semibold uppercase tracking-wider text-[var(--aa-muted)]">
            Factual Integrity
          </span>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 font-mono text-[var(--aa-text)]">
            <span>
              URLs missing:{' '}
              <strong className={report.integrity.missingUrls.length ? 'text-red-500' : 'text-emerald-500'}>
                {report.integrity.missingUrls.length}
              </strong>
            </span>
            <span>
              Citations missing:{' '}
              <strong className={report.integrity.missingCitations.length ? 'text-red-500' : 'text-emerald-500'}>
                {report.integrity.missingCitations.length}
              </strong>
            </span>
            <span>
              Numbers missing:{' '}
              <strong className={report.integrity.missingNumbers.length ? 'text-amber-500' : 'text-emerald-500'}>
                {report.integrity.missingNumbers.length}
              </strong>
            </span>
            <span>
              Duplicates:{' '}
              <strong className={report.integrity.duplicateParagraphs ? 'text-red-500' : 'text-emerald-500'}>
                {report.integrity.duplicateParagraphs}
              </strong>
            </span>
          </div>
        </div>
      )}

      {/* Page-by-Page Breakdown Table */}
      {report.pageBreakdown && report.pageBreakdown.length > 0 && (
        <div className="px-5 py-4 space-y-2.5">
          <h4 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--aa-muted)]">
            Page-by-Page Breakdown
          </h4>
          <div className="overflow-x-auto -mx-1 px-1">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[var(--aa-border)] text-[10px] uppercase tracking-wider text-[var(--aa-muted)]">
                  <th className="py-2 pr-3 font-medium">Page</th>
                  <th className="py-2 px-3 font-medium">Dimensions</th>
                  <th className="py-2 px-3 font-medium">Transformed</th>
                  <th className="py-2 px-3 font-medium">Preserved</th>
                  <th className="py-2 px-3 font-medium">Reflow</th>
                  <th className="py-2 px-3 font-medium">Status</th>
                  <th className="py-2 pl-3 font-medium">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--aa-border)]/70">
                {report.pageBreakdown.map((row) => (
                  <tr key={row.pageNumber} className="hover:bg-[var(--aa-hover)]/40 transition-colors">
                    <td className="py-2 pr-3">
                      <button
                        type="button"
                        onClick={() => onJumpToPage(row.pageNumber)}
                        className="font-mono font-semibold text-[#7654F6] dark:text-[#A78BFA] hover:underline cursor-pointer"
                        title={`Inspect page ${row.pageNumber}`}
                      >
                        Page {row.pageNumber}
                      </button>
                    </td>
                    <td className="py-2 px-3 font-mono text-[11px] text-[var(--aa-muted)]">
                      {row.widthPt}×{row.heightPt}pt
                    </td>
                    <td className="py-2 px-3 font-mono text-[11px] text-[var(--aa-text)]">
                      {row.transformedBlocks}/{row.totalBlocks}
                    </td>
                    <td className="py-2 px-3 font-mono text-[11px] text-[var(--aa-muted)]">
                      {row.preservedBlocks}
                    </td>
                    <td
                      className={`py-2 px-3 font-mono text-[11px] ${
                        row.overflowBlocks > 0 ? 'text-amber-500 font-semibold' : 'text-[var(--aa-muted)]'
                      }`}
                    >
                      {row.overflowBlocks}
                    </td>
                    <td className="py-2 px-3">
                      <span
                        className={`text-[10px] font-semibold uppercase tracking-wide ${
                          row.status === 'processed'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : row.status === 'needs_review'
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-[var(--aa-muted)]'
                        }`}
                      >
                        {row.status.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="py-2 pl-3 text-[11px] text-[var(--aa-muted)] max-w-xs truncate">
                      {row.notes.length > 0
                        ? row.notes.join(' · ')
                        : row.isScannedLike
                          ? 'Scanned / image-only preserved'
                          : 'Clean layout match'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Warnings List */}
      {report.warnings.length > 0 && (
        <div className="px-5 py-3.5 border-t border-[var(--aa-border)] bg-amber-500/5 space-y-1.5">
          <div className="text-[10.5px] font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-300">
            Review Notes ({report.warnings.length})
          </div>
          <ul className="space-y-1 text-[11px] text-[var(--aa-text)]/85">
            {report.warnings.map((w, idx) => (
              <li key={idx} className="flex items-start gap-2">
                <span className="text-amber-500 mt-0.5">•</span>
                <span>{w}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
