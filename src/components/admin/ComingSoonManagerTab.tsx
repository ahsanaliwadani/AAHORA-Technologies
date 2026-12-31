import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Eye,
  KeyRound,
  Mail,
  Maximize2,
  PartyPopper,
  Rocket,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  Users,
} from 'lucide-react';
import { api } from '../../lib/api';
import type {
  CouponCode,
  SiteSettingsConfig,
  WaitlistBroadcastRecord,
  WaitlistSubscriber,
} from '../../types/toolnova';
import { ComingSoonScreen } from '../ComingSoonScreen';
import { LaunchCelebration } from '../LaunchCelebration';
import { safePublicImage } from '../SiteOverlays';
import { ImageField } from './ImageField';
import { ConfirmModal, StatusPill } from './UiPrimitives';

function toLocalDatetimeInput(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function escapeCsvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}

function ToggleRow({
  title,
  description,
  checked,
  onChange,
  accent = 'primary',
}: {
  title: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  accent?: 'primary' | 'amber' | 'emerald';
}) {
  const onBg =
    accent === 'amber'
      ? 'bg-amber-500'
      : accent === 'emerald'
        ? 'bg-emerald-500'
        : 'bg-[#7654F6]';
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="w-full cc-elevated flex items-center justify-between gap-4 p-3.5 rounded-xl text-left cursor-pointer hover:opacity-95 transition-opacity"
    >
      <div className="min-w-0">
        <div className="text-xs font-semibold">{title}</div>
        <div className="text-[11px] mt-0.5 leading-relaxed" style={{ color: 'var(--cc-muted)' }}>
          {description}
        </div>
      </div>
      <span
        className={`relative w-10 h-5.5 rounded-full shrink-0 transition-colors ${
          checked ? onBg : 'bg-slate-600/50'
        }`}
      >
        <span
          className={`absolute top-0.5 left-0.5 w-4.5 h-4.5 rounded-full bg-white shadow transition-transform ${
            checked ? 'translate-x-4.5' : 'translate-x-0'
          }`}
        />
      </span>
    </button>
  );
}

interface ComingSoonManagerTabProps {
  draft: SiteSettingsConfig;
  setDraft: React.Dispatch<React.SetStateAction<SiteSettingsConfig>>;
  saving: boolean;
  onSave: (override?: Partial<SiteSettingsConfig>, successMsg?: string) => Promise<void>;
  onToast: (tone: 'success' | 'error' | 'info', msg: string) => void;
}

const DEFAULT_HIGHLIGHTS_TEXT = [
  'PDF Studio — Edit, merge, annotate, and export documents in seconds',
  'Local AI Image Tools — Private on-device background removal & editing',
  'Developer & SEO Suite — Formatters, inspectors, QR & data converters',
].join('\n');

export function ComingSoonManagerTab({
  draft,
  setDraft,
  saving,
  onSave,
  onToast,
}: ComingSoonManagerTabProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [fullPreviewOpen, setFullPreviewOpen] = useState(false);
  const [celebrationPreviewOpen, setCelebrationPreviewOpen] = useState(false);
  const [subscribers, setSubscribers] = useState<WaitlistSubscriber[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [generatedSlug, setGeneratedSlug] = useState('');
  const [copiedSlug, setCopiedSlug] = useState(false);

  // Waitlist broadcast state
  const [broadcasts, setBroadcasts] = useState<WaitlistBroadcastRecord[]>([]);
  const [resendConfigured, setResendConfigured] = useState(false);
  const [uniqueSubCount, setUniqueSubCount] = useState(0);
  const [coupons, setCoupons] = useState<CouponCode[]>([]);
  const [bcSubject, setBcSubject] = useState('AAHORA is now live — your early access is ready!');
  const [bcHeading, setBcHeading] = useState('We have officially launched.');
  const [bcBody, setBcBody] = useState(
    'Thank you for joining the AAHORA early-access waitlist.\n\nAll 120+ browser-private PDF, image, developer, and productivity tools are now live. Sign in today and claim your early-access launch offer below.'
  );
  const [bcCtaLabel, setBcCtaLabel] = useState('Launch AAHORA');
  const [bcCtaUrl, setBcCtaUrl] = useState('/#/pricing');
  const [bcCoupon, setBcCoupon] = useState('');
  const [bcTestEmail, setBcTestEmail] = useState('');
  const [bcPreviewHtml, setBcPreviewHtml] = useState<string | null>(null);
  const [bcBusy, setBcBusy] = useState<'preview' | 'test' | 'send' | null>(null);
  const [bcConfirmOpen, setBcConfirmOpen] = useState(false);

  const generateSecretSlug = () => {
    const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
    const bytes = new Uint8Array(12);
    crypto.getRandomValues(bytes);
    const suffix = Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
    setGeneratedSlug(`aahora-vault-${suffix}`);
    setCopiedSlug(false);
  };

  const copySecretSlug = async () => {
    if (!generatedSlug) return;
    try {
      await navigator.clipboard.writeText(`ADMIN_PANEL_PATH=${generatedSlug}`);
      setCopiedSlug(true);
      onToast('success', 'Copied ADMIN_PANEL_PATH line — paste into your server .env and restart.');
      window.setTimeout(() => setCopiedSlug(false), 2500);
    } catch {
      onToast('error', 'Unable to copy automatically. Please select and copy the slug.');
    }
  };

  const loadWaitlist = useCallback(async () => {
    setLoadingList(true);
    try {
      const [res, bcRes, cpRes] = await Promise.all([
        api.adminListWaitlist(),
        api.adminListWaitlistBroadcasts().catch(() => null),
        api.adminListCoupons().catch(() => null),
      ]);
      setSubscribers(res.subscribers || []);
      if (bcRes) {
        setBroadcasts(bcRes.broadcasts || []);
        setResendConfigured(Boolean(bcRes.resendConfigured));
        setUniqueSubCount(bcRes.subscriberCount || 0);
      }
      if (cpRes) {
        setCoupons((cpRes.coupons || []).filter((c) => c.active));
      }
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to load waitlist subscribers.');
    } finally {
      setLoadingList(false);
    }
  }, [onToast]);

  const buildBroadcastPayload = () => ({
    subject: bcSubject.trim(),
    heading: bcHeading.trim(),
    body: bcBody.trim(),
    ctaLabel: bcCtaLabel.trim() || 'Explore AAHORA',
    ctaUrl: bcCtaUrl.trim() || '/#/pricing',
    couponCode: bcCoupon || null,
  });

  const handlePreviewBroadcast = async () => {
    setBcBusy('preview');
    try {
      const res = await api.adminPreviewWaitlistBroadcast(buildBroadcastPayload());
      setBcPreviewHtml(res.html);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not render preview.');
    } finally {
      setBcBusy(null);
    }
  };

  const handleTestBroadcast = async () => {
    setBcBusy('test');
    try {
      const payload = {
        ...buildBroadcastPayload(),
        ...(bcTestEmail.trim() ? { toEmail: bcTestEmail.trim() } : {}),
      };
      const res = await api.adminTestWaitlistBroadcast(payload);
      onToast('success', `Test launch email sent to ${res.toEmail}.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Test send failed.');
    } finally {
      setBcBusy(null);
    }
  };

  const handleSendBroadcast = async () => {
    setBcConfirmOpen(false);
    setBcBusy('send');
    try {
      const res = await api.adminSendWaitlistBroadcast(buildBroadcastPayload());
      setBroadcasts((prev) => [res.broadcast, ...prev]);
      onToast(
        res.broadcast.failedCount === 0 ? 'success' : 'info',
        `Broadcast sent to ${res.broadcast.sentCount}/${res.broadcast.totalRecipients} subscriber(s).`
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Broadcast send failed.');
    } finally {
      setBcBusy(null);
    }
  };

  useEffect(() => {
    void loadWaitlist();
  }, [loadWaitlist]);

  useEffect(() => {
    if (!draft.comingSoonLaunchAt || draft.comingSoonShowCountdown === false) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [draft.comingSoonLaunchAt, draft.comingSoonShowCountdown]);

  const previewCountdown = useMemo(() => {
    if (draft.comingSoonShowCountdown === false || !draft.comingSoonLaunchAt) return null;
    const targetMs = new Date(draft.comingSoonLaunchAt).getTime();
    if (!Number.isFinite(targetMs)) return null;
    const diff = Math.max(0, Math.floor((targetMs - nowMs) / 1000));
    return {
      expired: targetMs <= nowMs,
      days: Math.floor(diff / 86400),
      hours: Math.floor((diff % 86400) / 3600),
      mins: Math.floor((diff % 3600) / 60),
      secs: diff % 60,
    };
  }, [draft.comingSoonLaunchAt, draft.comingSoonShowCountdown, nowMs]);

  const filteredSubscribers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return subscribers;
    return subscribers.filter((s) => s.email.toLowerCase().includes(q));
  }, [subscribers, search]);

  const setPresetLaunchDays = (days: number) => {
    const target = new Date(Date.now() + days * 86_400_000);
    target.setMinutes(0, 0, 0);
    setDraft((p) => ({ ...p, comingSoonLaunchAt: target.toISOString() }));
  };

  const handleDeleteSubscriber = async (sub: WaitlistSubscriber) => {
    setDeletingId(sub.id);
    try {
      await api.adminDeleteWaitlist(sub.id);
      setSubscribers((prev) => prev.filter((item) => item.id !== sub.id));
      onToast('success', `Removed ${sub.email} from waitlist.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to remove subscriber.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleExportCsv = () => {
    if (subscribers.length === 0) {
      onToast('info', 'No waitlist subscribers to export yet.');
      return;
    }
    const header = ['Email', 'Source', 'Joined At'].map(escapeCsvCell).join(',');
    const rows = subscribers.map((s) =>
      [s.email, s.source || 'coming_soon', s.createdAt].map(escapeCsvCell).join(',')
    );
    const csv = [header, ...rows].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aahora-launch-waitlist-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onToast('success', `Exported ${subscribers.length} subscribers to CSV.`);
  };

  const posterImg = safePublicImage(draft.comingSoonImageUrl);
  const highlightsText =
    Array.isArray(draft.comingSoonHighlights) && draft.comingSoonHighlights.length > 0
      ? draft.comingSoonHighlights.join('\n')
      : DEFAULT_HIGHLIGHTS_TEXT;

  return (
    <div className="space-y-6 text-xs">
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Configuration Panel */}
        <div className="xl:col-span-7 cc-card rounded-2xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="font-display text-sm font-bold flex items-center gap-2">
                <Rocket className="w-4 h-4 text-[#A78BFA]" /> Coming Soon Poster & Launch Timer
              </div>
              <p className="text-[11px] mt-0.5" style={{ color: 'var(--cc-muted)' }}>
                Show a branded pre-launch poster with a live countdown timer and early-access waitlist before your public launch.
              </p>
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={() => {
                const next = !draft.comingSoonMode;
                setDraft((p) => ({ ...p, comingSoonMode: next }));
                void onSave(
                  { comingSoonMode: next },
                  next ? 'Coming Soon poster enabled for public visitors.' : 'Coming Soon mode disabled — site is live.'
                );
              }}
              className={`px-3.5 h-8 rounded-xl text-[11px] font-semibold cursor-pointer shrink-0 ${
                draft.comingSoonMode
                  ? 'bg-emerald-500/20 border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/30'
                  : 'bg-[#7654F6]/20 border border-[#7654F6]/45 text-[#5B3FE0] dark:text-[#C4B5FD] hover:bg-[#7654F6]/30'
              }`}
            >
              {draft.comingSoonMode ? 'Launch Site Live' : 'Enable Coming Soon'}
            </button>
          </div>

          {draft.maintenanceMode && (
            <div className="rounded-xl p-3 bg-amber-500/12 border border-amber-500/30 text-amber-800 dark:text-amber-300 text-[11px]">
              Maintenance Mode is currently ON. Visitors will see the Maintenance screen until Maintenance Mode is turned off.
            </div>
          )}

          <div className="cc-divider" />

          <div className="space-y-2.5">
            <ToggleRow
              title="Coming Soon Mode Active"
              description="Show the launch poster to public visitors across homepage, tools, and pricing until launch."
              checked={Boolean(draft.comingSoonMode)}
              onChange={(v) => setDraft((p) => ({ ...p, comingSoonMode: v }))}
            />
            <ToggleRow
              title="Allow Logged-in Admins to Bypass"
              description="Admins can keep testing the full website with a subtle top reminder ribbon."
              checked={draft.comingSoonAllowAdmins !== false}
              onChange={(v) => setDraft((p) => ({ ...p, comingSoonAllowAdmins: v }))}
              accent="emerald"
            />
            <ToggleRow
              title="Show Live Launch Countdown Timer"
              description="Display ticking Days, Hours, Minutes, and Seconds toward your launch date."
              checked={draft.comingSoonShowCountdown !== false}
              onChange={(v) => setDraft((p) => ({ ...p, comingSoonShowCountdown: v }))}
            />
            <ToggleRow
              title="Show Waitlist / Notify Me Form"
              description="Let visitors subscribe with their email and store entries below for launch announcements."
              checked={draft.comingSoonShowWaitlist !== false}
              onChange={(v) => setDraft((p) => ({ ...p, comingSoonShowWaitlist: v }))}
            />
            <ToggleRow
              title="Allow Visitors to Preview Website"
              description="Adds an Explore Website Preview button so visitors can browse all pages while tools stay locked until launch."
              checked={draft.comingSoonAllowPreview !== false}
              onChange={(v) => setDraft((p) => ({ ...p, comingSoonAllowPreview: v }))}
              accent="emerald"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="font-medium" style={{ color: 'var(--cc-muted)' }}>
                Pre-Launch Label
              </label>
              <input
                value={draft.comingSoonBadge || ''}
                onChange={(e) => setDraft((p) => ({ ...p, comingSoonBadge: e.target.value }))}
                placeholder="Pre-Launch Edition"
                className="cc-input w-full mt-1 h-9.5 px-3 rounded-xl"
              />
            </div>

            <div>
              <label className="font-medium" style={{ color: 'var(--cc-muted)' }}>
                Target Launch Date & Time
              </label>
              <input
                type="datetime-local"
                value={toLocalDatetimeInput(draft.comingSoonLaunchAt)}
                onChange={(e) => {
                  const val = e.target.value;
                  setDraft((p) => ({
                    ...p,
                    comingSoonLaunchAt: val ? new Date(val).toISOString() : null,
                  }));
                }}
                className="cc-input w-full mt-1 h-9.5 px-3 rounded-xl font-mono"
              />
              <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const target = new Date(Date.now() + 3_600_000);
                    setDraft((p) => ({ ...p, comingSoonLaunchAt: target.toISOString() }));
                  }}
                  className="px-2 py-0.5 rounded-md cc-elevated text-[10px] font-mono cursor-pointer hover:opacity-80"
                >
                  +1h
                </button>
                {[
                  { label: '+7d', days: 7 },
                  { label: '+14d', days: 14 },
                  { label: '+30d', days: 30 },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setPresetLaunchDays(preset.days)}
                    className="px-2 py-0.5 rounded-md cc-elevated text-[10px] font-mono cursor-pointer hover:opacity-80"
                  >
                    {preset.label}
                  </button>
                ))}
                {draft.comingSoonLaunchAt && (
                  <button
                    type="button"
                    onClick={() => setDraft((p) => ({ ...p, comingSoonLaunchAt: null }))}
                    className="px-2 py-0.5 rounded-md text-[10px] text-rose-500 hover:underline cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>
              <p className="text-[10.5px] mt-1.5 leading-relaxed" style={{ color: 'var(--cc-muted)' }}>
                When this countdown reaches zero, the website automatically launches live and plays a full celebration for visitors.
              </p>
              {draft.comingSoonMode && previewCountdown?.expired && (
                <p className="text-[10.5px] mt-1 text-amber-600 dark:text-amber-400 font-medium">
                  This launch time has already passed — saving with Coming Soon ON will auto-launch the site live. Pick a future date to keep Coming Soon active.
                </p>
              )}
            </div>

            <div className="sm:col-span-2">
              <label className="font-medium" style={{ color: 'var(--cc-muted)' }}>
                Poster Headline
              </label>
              <input
                value={draft.comingSoonTitle || ''}
                onChange={(e) => setDraft((p) => ({ ...p, comingSoonTitle: e.target.value }))}
                placeholder="Something extraordinary is launching soon."
                className="cc-input w-full mt-1 h-9.5 px-3 rounded-xl"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="font-medium" style={{ color: 'var(--cc-muted)' }}>
                Launch Message
              </label>
              <textarea
                value={draft.comingSoonMessage || ''}
                onChange={(e) => setDraft((p) => ({ ...p, comingSoonMessage: e.target.value }))}
                placeholder="We are putting the finishing touches on AAHORA..."
                className="cc-input w-full mt-1 h-24 p-3 rounded-xl"
              />
            </div>

            <div>
              <label className="font-medium" style={{ color: 'var(--cc-muted)' }}>
                Waitlist Button Label
              </label>
              <input
                value={draft.comingSoonWaitlistButtonLabel || ''}
                onChange={(e) => setDraft((p) => ({ ...p, comingSoonWaitlistButtonLabel: e.target.value }))}
                placeholder="Notify Me"
                className="cc-input w-full mt-1 h-9.5 px-3 rounded-xl"
              />
            </div>

            <div>
              <label className="font-medium" style={{ color: 'var(--cc-muted)' }}>
                Waitlist Confirmation Message
              </label>
              <input
                value={draft.comingSoonWaitlistSuccessMessage || ''}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, comingSoonWaitlistSuccessMessage: e.target.value }))
                }
                placeholder="You are on the early-access list."
                className="cc-input w-full mt-1 h-9.5 px-3 rounded-xl"
              />
            </div>

            <div>
              <label className="font-medium" style={{ color: 'var(--cc-muted)' }}>
                Optional Link Label
              </label>
              <input
                value={draft.comingSoonCtaLabel || ''}
                onChange={(e) => setDraft((p) => ({ ...p, comingSoonCtaLabel: e.target.value }))}
                placeholder="Contact our team"
                className="cc-input w-full mt-1 h-9.5 px-3 rounded-xl"
              />
            </div>

            <div>
              <label className="font-medium" style={{ color: 'var(--cc-muted)' }}>
                Optional Link URL
              </label>
              <input
                value={draft.comingSoonCtaUrl || ''}
                onChange={(e) => setDraft((p) => ({ ...p, comingSoonCtaUrl: e.target.value }))}
                placeholder="mailto:aahora@ahsanali.bond"
                className="cc-input w-full mt-1 h-9.5 px-3 rounded-xl font-mono"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="font-medium" style={{ color: 'var(--cc-muted)' }}>
                Poster Highlights (one per line, up to 3 — use “Title — short description”)
              </label>
              <textarea
                value={highlightsText}
                onChange={(e) => {
                  const lines = e.target.value
                    .split('\n')
                    .map((line) => line.trim())
                    .filter(Boolean)
                    .slice(0, 3);
                  setDraft((p) => ({ ...p, comingSoonHighlights: lines }));
                }}
                className="cc-input w-full mt-1 h-24 p-3 rounded-xl font-mono text-[11px]"
              />
            </div>
          </div>

          <ImageField
            label="Poster Artwork / Banner Image (Optional)"
            value={draft.comingSoonImageUrl || ''}
            onChange={(v) => setDraft((p) => ({ ...p, comingSoonImageUrl: v }))}
            onError={(msg) => onToast('error', msg)}
          />
        </div>

        {/* Live Poster Preview */}
        <div className="xl:col-span-5 space-y-4">
          <div className="cc-card rounded-2xl p-5 space-y-3.5 sticky top-20">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-display text-sm font-bold inline-flex items-center gap-2">
                <Eye className="w-4 h-4 text-[#A78BFA]" /> Live Poster Preview
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setCelebrationPreviewOpen(true)}
                  className="inline-flex items-center gap-1.5 px-2.5 h-7 rounded-lg bg-[#7654F6]/15 border border-[#7654F6]/35 text-[#5B3FE0] dark:text-[#C4B5FD] text-[11px] font-medium cursor-pointer hover:bg-[#7654F6]/25 transition-colors"
                >
                  <PartyPopper className="w-3 h-3" />
                  Celebrate
                </button>
                <button
                  type="button"
                  onClick={() => setFullPreviewOpen(true)}
                  className="cc-elevated inline-flex items-center gap-1.5 px-2.5 h-7 rounded-lg text-[11px] font-medium cursor-pointer hover:opacity-90"
                >
                  <Maximize2 className="w-3 h-3" />
                  Fullscreen
                </button>
              </div>
            </div>

            <div
              className="rounded-2xl border p-6 text-center space-y-4 relative overflow-hidden"
              style={{
                borderColor: 'var(--cc-border-strong)',
                background:
                  'radial-gradient(ellipse 72% 50% at 50% -5%, rgba(118,84,246,0.28), transparent 65%), radial-gradient(ellipse 46% 36% at 88% 92%, rgba(240,155,203,0.14), transparent 70%), var(--cc-sidebar)',
              }}
            >
              <div className="text-[11px] font-medium text-[#A78BFA]">
                {draft.comingSoonBadge?.trim() || 'Pre-Launch Edition'}
                <span className="mx-1.5 opacity-50">·</span>
                <span style={{ color: 'var(--cc-muted)' }}>{draft.tagline || 'One Platform. Endless Possibilities.'}</span>
              </div>

              <div className="font-display text-xl font-bold leading-tight">
                {draft.comingSoonTitle?.trim() || 'Something extraordinary is launching soon.'}
              </div>

              <p className="text-[11px] leading-relaxed" style={{ color: 'var(--cc-muted)' }}>
                {draft.comingSoonMessage?.trim() ||
                  'We are putting the finishing touches on AAHORA — bringing 120+ PDF, developer, image, SEO, and productivity tools together under one roof.'}
              </p>

              {posterImg && (
                <div className="rounded-xl overflow-hidden border max-h-32" style={{ borderColor: 'var(--cc-border)' }}>
                  <img src={posterImg} alt="Coming soon poster preview" className="w-full h-full object-cover" />
                </div>
              )}

              {previewCountdown && (
                <div className="py-3 border-y" style={{ borderColor: 'var(--cc-border)' }}>
                  {previewCountdown.expired ? (
                    <div className="text-xs font-semibold text-[#C4B5FD]">
                      Launch window has arrived — opening shortly.
                    </div>
                  ) : (
                    <div className="grid grid-cols-4 divide-x" style={{ borderColor: 'var(--cc-border)' }}>
                      {[
                        { label: 'Days', value: previewCountdown.days },
                        { label: 'Hours', value: previewCountdown.hours },
                        { label: 'Mins', value: previewCountdown.mins },
                        { label: 'Secs', value: previewCountdown.secs },
                      ].map((u) => (
                        <div key={u.label} className="px-1">
                          <div className="font-mono text-lg font-bold tabular-nums">
                            {String(u.value).padStart(2, '0')}
                          </div>
                          <div className="text-[9px]" style={{ color: 'var(--cc-muted)' }}>
                            {u.label}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {!previewCountdown && draft.comingSoonShowCountdown !== false && (
                <div className="flex items-center justify-center gap-1.5 text-[11px]" style={{ color: 'var(--cc-muted)' }}>
                  <Clock className="w-3 h-3 text-[#A78BFA]" /> Set a Target Launch Date to activate the live timer.
                </div>
              )}

              {draft.comingSoonShowWaitlist !== false && (
                <div className="flex items-center gap-1.5 max-w-[300px] mx-auto pt-1">
                  <div className="flex-1 h-8 rounded-lg cc-elevated px-2.5 flex items-center text-[10px]" style={{ color: 'var(--cc-muted)' }}>
                    Enter your email...
                  </div>
                  <span className="h-8 px-3 rounded-lg bg-[#7654F6] text-white text-[10px] font-semibold inline-flex items-center gap-1 shrink-0">
                    {draft.comingSoonWaitlistButtonLabel?.trim() || 'Notify Me'}
                    <ArrowRight className="w-3 h-3" />
                  </span>
                </div>
              )}

              {draft.comingSoonCtaLabel?.trim() && draft.comingSoonCtaUrl?.trim() && (
                <div className="inline-flex items-center gap-1 text-[11px] font-medium text-[#A78BFA]">
                  {draft.comingSoonCtaLabel.trim()}
                  <ExternalLink className="w-3 h-3" />
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Launch Waitlist Subscribers Table */}
      <div className="cc-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="font-display text-sm font-bold flex items-center gap-2">
              <Users className="w-4 h-4 text-[#A78BFA]" /> Launch Waitlist Subscribers
              <span className="font-mono text-[11px] font-medium" style={{ color: 'var(--cc-muted)' }}>
                ({subscribers.length})
              </span>
            </div>
            <p className="text-[11px] mt-0.5" style={{ color: 'var(--cc-muted)' }}>
              Emails submitted on the Coming Soon poster are stored here for your launch announcement.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 opacity-50" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter by email..."
                className="cc-input h-8.5 pl-8 pr-3 rounded-xl text-xs w-48"
              />
            </div>
            <button
              type="button"
              onClick={handleExportCsv}
              className="cc-elevated inline-flex items-center gap-1.5 px-3 h-8.5 rounded-xl text-[11px] font-semibold cursor-pointer hover:opacity-90"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b text-[11px]" style={{ borderColor: 'var(--cc-border)', color: 'var(--cc-muted)' }}>
                <th className="py-2.5 pr-4 font-medium">Email Address</th>
                <th className="py-2.5 px-4 font-medium">Source</th>
                <th className="py-2.5 px-4 font-medium">Joined</th>
                <th className="py-2.5 pl-4 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y" style={{ borderColor: 'var(--cc-border)' }}>
              {loadingList && (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-xs" style={{ color: 'var(--cc-muted)' }}>
                    Loading waitlist subscribers...
                  </td>
                </tr>
              )}
              {!loadingList && filteredSubscribers.length === 0 && (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-xs" style={{ color: 'var(--cc-muted)' }}>
                    {subscribers.length === 0
                      ? 'No waitlist signups yet. Enable Coming Soon mode to start collecting launch emails.'
                      : 'No subscribers match your search filter.'}
                  </td>
                </tr>
              )}
              {!loadingList &&
                filteredSubscribers.map((sub) => (
                  <tr key={sub.id} className="text-xs">
                    <td className="py-3 pr-4 font-medium font-mono">{sub.email}</td>
                    <td className="py-3 px-4" style={{ color: 'var(--cc-muted)' }}>
                      {sub.source === 'coming_soon' ? 'Coming Soon Poster' : sub.source || 'Coming Soon'}
                    </td>
                    <td className="py-3 px-4 tabular-nums" style={{ color: 'var(--cc-muted)' }}>
                      {new Date(sub.createdAt).toLocaleString()}
                    </td>
                    <td className="py-3 pl-4 text-right">
                      <button
                        type="button"
                        disabled={deletingId === sub.id}
                        onClick={() => void handleDeleteSubscriber(sub)}
                        aria-label={`Remove ${sub.email}`}
                        className="inline-flex items-center gap-1 px-2.5 h-7 rounded-lg text-[11px] text-rose-500 hover:bg-rose-500/10 cursor-pointer disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Launch Waitlist Email Broadcast */}
      <div className="cc-card rounded-2xl p-5 sm:p-6 space-y-5 text-xs">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="font-display text-sm font-bold flex items-center gap-2">
              <Mail className="w-4 h-4 text-[#F09BCB]" /> Launch Waitlist Email Broadcast
            </div>
            <p className="text-[11px] mt-0.5 max-w-2xl leading-relaxed" style={{ color: 'var(--cc-muted)' }}>
              Send a branded launch email (with optional free-trial or promo coupon code) to all deduplicated waitlist subscribers. Preview safely before sending.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <StatusPill
              label={`${uniqueSubCount || subscribers.length} recipient${(uniqueSubCount || subscribers.length) === 1 ? '' : 's'}`}
              tone="accent"
            />
            <StatusPill
              label={resendConfigured ? 'Resend Ready' : 'Resend Not Configured'}
              tone={resendConfigured ? 'success' : 'warning'}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-6 space-y-3">
            <div>
              <label className="text-[11px] font-medium" style={{ color: 'var(--cc-muted)' }}>
                Email Subject
              </label>
              <input
                value={bcSubject}
                onChange={(e) => setBcSubject(e.target.value)}
                className="cc-input w-full mt-1 h-9 px-3 rounded-xl text-xs"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium" style={{ color: 'var(--cc-muted)' }}>
                Email Headline
              </label>
              <input
                value={bcHeading}
                onChange={(e) => setBcHeading(e.target.value)}
                className="cc-input w-full mt-1 h-9 px-3 rounded-xl text-xs"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium" style={{ color: 'var(--cc-muted)' }}>
                Message Body
              </label>
              <textarea
                value={bcBody}
                onChange={(e) => setBcBody(e.target.value)}
                className="cc-input w-full mt-1 h-28 p-3 rounded-xl text-xs leading-relaxed"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-medium" style={{ color: 'var(--cc-muted)' }}>
                  Attach Active Coupon (Optional)
                </label>
                <select
                  value={bcCoupon}
                  onChange={(e) => setBcCoupon(e.target.value)}
                  className="cc-input w-full mt-1 h-9 px-3 rounded-xl text-xs"
                >
                  <option value="">No coupon attached</option>
                  {coupons.map((c) => (
                    <option key={c.id} value={c.code}>
                      {c.code} (
                      {c.type === 'percentage' && c.value >= 100
                        ? `100% Free ${c.trialDurationDays ? `${c.trialDurationDays}d` : 'Trial'}`
                        : c.type === 'percentage'
                          ? `${c.value}% Off`
                          : `$${c.value} Off`}
                      )
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[11px] font-medium" style={{ color: 'var(--cc-muted)' }}>
                  CTA Button Label
                </label>
                <input
                  value={bcCtaLabel}
                  onChange={(e) => setBcCtaLabel(e.target.value)}
                  className="cc-input w-full mt-1 h-9 px-3 rounded-xl text-xs"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-medium" style={{ color: 'var(--cc-muted)' }}>
                  CTA Target URL
                </label>
                <input
                  value={bcCtaUrl}
                  onChange={(e) => setBcCtaUrl(e.target.value)}
                  placeholder="/#/pricing"
                  className="cc-input w-full mt-1 h-9 px-3 rounded-xl font-mono text-xs"
                />
              </div>
              <div>
                <label className="text-[11px] font-medium" style={{ color: 'var(--cc-muted)' }}>
                  Test Recipient (blank = your admin email)
                </label>
                <input
                  type="email"
                  value={bcTestEmail}
                  onChange={(e) => setBcTestEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="cc-input w-full mt-1 h-9 px-3 rounded-xl text-xs"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                disabled={bcBusy !== null}
                onClick={() => void handlePreviewBroadcast()}
                className="cc-btn-secondary inline-flex items-center gap-1.5 px-3.5 h-9 rounded-xl text-xs font-medium cursor-pointer disabled:opacity-60"
              >
                <Eye className="w-3.5 h-3.5" />
                {bcBusy === 'preview' ? 'Rendering...' : 'Render Preview'}
              </button>
              <button
                type="button"
                disabled={bcBusy !== null || !resendConfigured}
                onClick={() => void handleTestBroadcast()}
                className="cc-btn-secondary inline-flex items-center gap-1.5 px-3.5 h-9 rounded-xl text-xs font-medium cursor-pointer disabled:opacity-50"
              >
                <Mail className="w-3.5 h-3.5" />
                {bcBusy === 'test' ? 'Sending Test...' : 'Send Test Email'}
              </button>
              <button
                type="button"
                disabled={bcBusy !== null || !resendConfigured || subscribers.length === 0}
                onClick={() => setBcConfirmOpen(true)}
                className="cc-btn-primary inline-flex items-center gap-1.5 px-4 h-9 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                {bcBusy === 'send' ? 'Broadcasting...' : `Send to Waitlist (${uniqueSubCount || subscribers.length})`}
              </button>
            </div>
            {!resendConfigured && (
              <p className="text-[11px] text-amber-400">
                Sending is disabled until <span className="font-mono">RESEND_API_KEY</span> and{' '}
                <span className="font-mono">RESEND_FROM_EMAIL</span> are configured on the server.
              </p>
            )}
          </div>

          <div className="lg:col-span-6 space-y-2">
            <div className="text-[11px] font-medium" style={{ color: 'var(--cc-muted)' }}>
              Sandboxed Email Preview
            </div>
            {bcPreviewHtml ? (
              <iframe
                title="Waitlist Broadcast Email Preview"
                srcDoc={bcPreviewHtml}
                sandbox=""
                className="w-full h-[380px] rounded-xl border bg-[#090811]"
                style={{ borderColor: 'var(--cc-border)' }}
              />
            ) : (
              <div
                className="h-[380px] rounded-xl border border-dashed flex flex-col items-center justify-center p-6 text-center gap-2"
                style={{ borderColor: 'var(--cc-border)', color: 'var(--cc-muted)' }}
              >
                <Eye className="w-6 h-6 opacity-50" />
                <div className="text-xs font-medium">Click "Render Preview" to inspect the exact HTML email.</div>
                <div className="text-[11px]">Rendered inside a sandboxed iframe with escaped content.</div>
              </div>
            )}
          </div>
        </div>

        {/* Broadcast History */}
        <div className="pt-2 space-y-2">
          <div className="text-xs font-semibold">Recent Broadcast History ({broadcasts.length})</div>
          {broadcasts.length === 0 ? (
            <div className="text-[11px] py-3" style={{ color: 'var(--cc-muted)' }}>
              No launch broadcasts sent yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b text-[11px]" style={{ borderColor: 'var(--cc-border)', color: 'var(--cc-muted)' }}>
                    <th className="py-2 pr-3 font-medium">Subject</th>
                    <th className="py-2 px-3 font-medium">Coupon</th>
                    <th className="py-2 px-3 font-medium">Delivery</th>
                    <th className="py-2 px-3 font-medium">Status</th>
                    <th className="py-2 pl-3 text-right font-medium">Sent</th>
                  </tr>
                </thead>
                <tbody className="divide-y" style={{ borderColor: 'var(--cc-border)' }}>
                  {broadcasts.map((b) => (
                    <tr key={b.id}>
                      <td className="py-2.5 pr-3 font-medium">{b.subject}</td>
                      <td className="py-2.5 px-3 font-mono text-[#A78BFA]">{b.couponCode || '—'}</td>
                      <td className="py-2.5 px-3 font-mono tabular-nums">
                        {b.sentCount}/{b.totalRecipients}
                        {b.failedCount > 0 ? ` (${b.failedCount} failed)` : ''}
                      </td>
                      <td className="py-2.5 px-3">
                        <StatusPill
                          label={b.status}
                          tone={b.status === 'completed' ? 'success' : b.status === 'partial' ? 'warning' : 'danger'}
                        />
                      </td>
                      <td className="py-2.5 pl-3 text-right tabular-nums" style={{ color: 'var(--cc-muted)' }}>
                        {new Date(b.createdAt).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <ConfirmModal
        open={bcConfirmOpen}
        title="Send Waitlist Broadcast"
        description={`Send "${bcSubject}" to ${uniqueSubCount || subscribers.length} unique waitlist subscriber(s)${bcCoupon ? ` with coupon ${bcCoupon}` : ''}? This sends real emails immediately.`}
        confirmLabel="Send Broadcast Now"
        onCancel={() => setBcConfirmOpen(false)}
        onConfirm={() => void handleSendBroadcast()}
      />

      {/* Private Admin Portal URL Hardening Helper */}
      <div className="cc-card rounded-2xl p-5 sm:p-6 space-y-3.5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="font-display text-sm font-bold flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-400" /> Private Admin Portal URL
            </div>
            <p className="text-[11px] mt-0.5 max-w-2xl leading-relaxed" style={{ color: 'var(--cc-muted)' }}>
              Public Admin Access buttons are removed from the site. In production, the default <span className="font-mono">/#/admin</span> route returns 404 unless you set a secret <span className="font-mono">ADMIN_PANEL_PATH</span> in your server <span className="font-mono">.env</span> file.
            </p>
          </div>
          <button
            type="button"
            onClick={generateSecretSlug}
            className="cc-elevated inline-flex items-center gap-1.5 px-3.5 h-8.5 rounded-xl text-[11px] font-semibold cursor-pointer hover:opacity-90 shrink-0"
          >
            <KeyRound className="w-3.5 h-3.5 text-[#A78BFA]" />
            Generate Secret Path
          </button>
        </div>

        {generatedSlug && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <code className="flex-1 min-w-[220px] cc-elevated px-3 py-2 rounded-xl font-mono text-[11px] break-all">
              ADMIN_PANEL_PATH={generatedSlug}
            </code>
            <button
              type="button"
              onClick={() => void copySecretSlug()}
              className="inline-flex items-center gap-1.5 px-3 h-8.5 rounded-xl bg-[#7654F6] hover:bg-[#6542EE] text-white text-[11px] font-semibold cursor-pointer shrink-0"
            >
              {copiedSlug ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedSlug ? 'Copied' : 'Copy .env line'}
            </button>
          </div>
        )}
        {generatedSlug && (
          <p className="text-[11px]" style={{ color: 'var(--cc-muted)' }}>
            After pasting this into your server <span className="font-mono">.env</span> and restarting, open your admin panel privately at{' '}
            <span className="font-mono text-[#A78BFA]">https://aahora.ahsanali.bond/#/{generatedSlug}</span>.
          </p>
        )}
      </div>

      {fullPreviewOpen && (
        <ComingSoonScreen
          settings={draft}
          previewMode
          onClosePreview={() => setFullPreviewOpen(false)}
        />
      )}

      <LaunchCelebration
        open={celebrationPreviewOpen}
        previewMode
        siteTitle={draft.siteTitle || 'AAHORA'}
        onEnter={() => setCelebrationPreviewOpen(false)}
        onClose={() => setCelebrationPreviewOpen(false)}
      />
    </div>
  );
}
