import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { api } from '../../lib/api';
import type {
  HumanizerAdminSettings,
  HumanizerJobSummary,
  HumanizerUsageStats,
} from '../../types/humanizer';

interface HumanizerAdminSectionProps {
  onToast: (kind: 'success' | 'error' | 'info', msg: string) => void;
}

export function HumanizerAdminSection({ onToast }: HumanizerAdminSectionProps) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const [settings, setSettings] = useState<HumanizerAdminSettings | null>(null);
  const [stats, setStats] = useState<HumanizerUsageStats | null>(null);
  const [provider, setProvider] = useState<{
    configured: boolean;
    activeProvider: 'builtin_free' | 'gemini' | 'openai' | 'none';
    providerLabel: string;
    model: string | null;
    ocrSupport: 'detection_only';
    disclosure: string;
  } | null>(null);
  const [activeTempJobs, setActiveTempJobs] = useState(0);
  const [recentJobs, setRecentJobs] = useState<HumanizerJobSummary[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.adminGetHumanizer();
      setSettings(res.settings);
      setStats(res.stats);
      setProvider(res.provider);
      setActiveTempJobs(res.activeTempJobs);
      setRecentJobs(res.recentJobs);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to load Humanizer Studio settings.');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSave = async () => {
    if (!settings) return;
    setSaving(true);
    try {
      const res = await api.adminUpdateHumanizer(settings);
      setSettings(res.settings);
      onToast('success', 'Humanizer Studio settings saved.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleCleanup = async (forceAll: boolean) => {
    setCleaning(true);
    try {
      const res = await api.adminCleanupHumanizer(forceAll);
      onToast(
        'success',
        `Cleaned ${res.removedJobs} job(s) and ${res.removedFiles} temporary file(s).`
      );
      await load();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Cleanup failed.');
    } finally {
      setCleaning(false);
    }
  };

  if (loading) {
    return (
      <div className="py-16 flex items-center justify-center gap-2 text-sm text-[var(--aa-muted)]">
        <Loader2 className="w-4 h-4 animate-spin" /> Loading Humanizer Studio configuration...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#F8F7FF] flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-[#A78BFA]" />
            Humanizer Studio Management
          </h2>
          <p className="text-xs text-[#A78BFA]/70 mt-1">
            Runs 100% free with zero API keys via AAHORA Built-In Engine. Control availability, limits, usage metrics, and temp PDF cleanup.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/10 text-xs text-[#F8F7FF] hover:bg-white/5 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh
        </button>
      </div>

      {/* Provider Status Banner (zero secrets) */}
      <div
        className={`p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
          provider?.configured
            ? 'border-emerald-500/30 bg-emerald-500/10'
            : 'border-amber-500/35 bg-amber-500/10'
        }`}
      >
        <div className="flex items-start gap-3">
          {provider?.configured ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          )}
          <div className="space-y-0.5 text-xs">
            <div className="font-semibold text-[#F8F7FF]">
              {provider?.configured
                ? `${provider.providerLabel} · ${provider.model}`
                : 'AI Provider Not Configured'}
            </div>
            <p className="text-white/70 leading-relaxed">{provider?.disclosure}</p>
            <div className="text-[11px] text-white/55">
              OCR support: <code className="font-mono">detection_only</code> (scanned pages are flagged and preserved verbatim).
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1.5 text-[11px] text-white/70 shrink-0">
          <ShieldCheck className="w-4 h-4 text-[#A78BFA]" />
          <span>Secrets hidden</span>
        </div>
      </div>

      {/* KPI Summary Row */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
        {[
          ['Total Jobs', stats?.totalJobs ?? 0],
          ['Text Rewrites', stats?.textTransformations ?? 0],
          ['PDF Jobs', stats?.pdfJobs ?? 0],
          ['Pages Processed', stats?.pdfPagesProcessed ?? 0],
          ['Failed Jobs', stats?.failedJobs ?? 0],
          ['Avg Time', stats?.avgDurationMs ? `${(stats.avgDurationMs / 1000).toFixed(1)}s` : '—'],
        ].map(([label, val]) => (
          <div key={String(label)} className="p-3.5 rounded-xl border border-white/10 bg-[#151222]">
            <div className="text-[11px] text-white/55">{label}</div>
            <div className="mt-1 font-display text-xl font-semibold text-[#F8F7FF] tabular-nums">{val}</div>
          </div>
        ))}
      </div>

      {/* Settings Form */}
      {settings && (
        <div className="p-5 rounded-xl border border-white/10 bg-[#151222] space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
            <label className="flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.enabled}
                onChange={(e) => setSettings((s) => (s ? { ...s, enabled: e.target.checked } : s))}
                className="w-4 h-4 accent-[#7654F6]"
              />
              <div>
                <div className="text-sm font-medium text-[#F8F7FF]">Enable Humanizer Studio</div>
                <div className="text-[11px] text-white/55">Turn off to immediately pause new text and PDF transformations.</div>
              </div>
            </label>
            <label className="flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.requireAuth}
                onChange={(e) => setSettings((s) => (s ? { ...s, requireAuth: e.target.checked } : s))}
                className="w-4 h-4 accent-[#7654F6]"
              />
              <div>
                <div className="text-sm font-medium text-[#F8F7FF]">Require Sign-In</div>
                <div className="text-[11px] text-white/55">When enabled, only logged-in users can run AI jobs.</div>
              </div>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 text-xs">
            <label className="space-y-1">
              <span className="text-white/65">Max Pages (1–25)</span>
              <input
                type="number"
                min={1}
                max={25}
                value={settings.maxPages}
                onChange={(e) => setSettings((s) => (s ? { ...s, maxPages: Number(e.target.value) || 25 } : s))}
                className="w-full px-3 py-2 rounded-lg border border-white/10 bg-[#090811] text-[#F8F7FF] focus:outline-none focus:border-[#7654F6]"
              />
            </label>
            <label className="space-y-1">
              <span className="text-white/65">Max File Size (MB)</span>
              <input
                type="number"
                min={1}
                max={50}
                value={settings.maxFileMb}
                onChange={(e) => setSettings((s) => (s ? { ...s, maxFileMb: Number(e.target.value) || 20 } : s))}
                className="w-full px-3 py-2 rounded-lg border border-white/10 bg-[#090811] text-[#F8F7FF] focus:outline-none focus:border-[#7654F6]"
              />
            </label>
            <label className="space-y-1">
              <span className="text-white/65">Max Text Chars</span>
              <input
                type="number"
                min={1000}
                max={120000}
                step={1000}
                value={settings.maxTextChars}
                onChange={(e) => setSettings((s) => (s ? { ...s, maxTextChars: Number(e.target.value) || 30000 } : s))}
                className="w-full px-3 py-2 rounded-lg border border-white/10 bg-[#090811] text-[#F8F7FF] focus:outline-none focus:border-[#7654F6]"
              />
            </label>
            <label className="space-y-1">
              <span className="text-white/65">Rate Limit / min</span>
              <input
                type="number"
                min={1}
                max={120}
                value={settings.rateLimitPerMin}
                onChange={(e) => setSettings((s) => (s ? { ...s, rateLimitPerMin: Number(e.target.value) || 12 } : s))}
                className="w-full px-3 py-2 rounded-lg border border-white/10 bg-[#090811] text-[#F8F7FF] focus:outline-none focus:border-[#7654F6]"
              />
            </label>
            <label className="space-y-1">
              <span className="text-white/65">Retention (mins)</span>
              <input
                type="number"
                min={5}
                max={1440}
                value={settings.retentionMinutes}
                onChange={(e) => setSettings((s) => (s ? { ...s, retentionMinutes: Number(e.target.value) || 60 } : s))}
                className="w-full px-3 py-2 rounded-lg border border-white/10 bg-[#090811] text-[#F8F7FF] focus:outline-none focus:border-[#7654F6]"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <button
                type="button"
                disabled={cleaning}
                onClick={() => void handleCleanup(false)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-white/15 hover:bg-white/5 text-[#F8F7FF] cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clean Expired ({activeTempJobs} active)
              </button>
              <button
                type="button"
                disabled={cleaning}
                onClick={() => void handleCleanup(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-red-500/35 hover:bg-red-500/10 text-red-300 cursor-pointer disabled:opacity-50"
              >
                Purge All Temp Files
              </button>
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-[#7654F6] hover:bg-[#6644E8] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Save Limits
            </button>
          </div>
        </div>
      )}

      {/* Recent Jobs Table (metadata only) */}
      <div className="rounded-xl border border-white/10 bg-[#151222] overflow-x-auto">
        <div className="px-4 py-3 border-b border-white/10 text-xs font-semibold text-[#F8F7FF]">
          Recent Document Jobs (Metadata Only)
        </div>
        {recentJobs.length === 0 ? (
          <div className="py-10 text-center text-xs text-white/50">No recent Humanizer PDF jobs recorded.</div>
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="border-b border-white/10 text-[11px] text-white/55">
              <tr>
                <th className="px-4 py-2.5 font-medium">File</th>
                <th className="px-4 py-2.5 font-medium">Pages</th>
                <th className="px-4 py-2.5 font-medium">Mode</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
                <th className="px-4 py-2.5 font-medium">Warnings</th>
                <th className="px-4 py-2.5 font-medium">Created</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {recentJobs.map((j) => (
                <tr key={j.id} className="hover:bg-white/[0.02]">
                  <td className="px-4 py-2.5 text-[#F8F7FF]">{j.fileName}</td>
                  <td className="px-4 py-2.5 font-mono text-white/70">{j.pageCount}</td>
                  <td className="px-4 py-2.5 text-white/70">{j.mode.replace(/_/g, ' ')}</td>
                  <td className="px-4 py-2.5">
                    <span className="px-2 py-0.5 rounded bg-white/10 text-[10px] text-white/80">{j.status}</span>
                  </td>
                  <td className="px-4 py-2.5 font-mono text-white/60">{j.warningsCount}</td>
                  <td className="px-4 py-2.5 font-mono text-[11px] text-white/55">
                    {new Date(j.createdAt).toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
