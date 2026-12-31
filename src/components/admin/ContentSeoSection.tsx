import { useMemo, useState } from 'react';
import {
  ArrowRight,
  CalendarClock,
  Eye,
  Megaphone,
  Pause,
  Pencil,
  Play,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { api, type AdminOverviewResponse } from '../../lib/api';
import type {
  AnnouncementDisplayType,
  AnnouncementItem,
  AnnouncementSeverity,
  DisplayFrequency,
} from '../../types/toolnova';
import { safePublicImage } from '../SiteOverlays';
import { SelectMenu } from '../ui';
import { ImageField } from './ImageField';
import { ConfirmModal, EmptyState, StatusPill } from './UiPrimitives';

interface ContentSeoSectionProps {
  overview: AdminOverviewResponse;
  onToast: (tone: 'success' | 'error' | 'info', msg: string) => void;
  onChanged: () => void;
  onConfigChanged: () => void;
}

interface AnnouncementDraft {
  title: string;
  body: string;
  severity: AnnouncementSeverity;
  displayType: AnnouncementDisplayType;
  badgeLabel: string;
  imageUrl: string;
  ctaLabel: string;
  ctaUrl: string;
  secondaryCtaLabel: string;
  secondaryCtaUrl: string;
  delaySeconds: number;
  frequency: DisplayFrequency;
  dismissible: boolean;
  active: boolean;
  startsAt: string;
  expiresAt: string;
}

const EMPTY_DRAFT: AnnouncementDraft = {
  title: '',
  body: '',
  severity: 'info',
  displayType: 'banner',
  badgeLabel: '',
  imageUrl: '',
  ctaLabel: '',
  ctaUrl: '',
  secondaryCtaLabel: '',
  secondaryCtaUrl: '',
  delaySeconds: 2,
  frequency: 'once_session',
  dismissible: true,
  active: true,
  startsAt: '',
  expiresAt: '',
};

function toLocalInput(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function draftFromItem(item: AnnouncementItem): AnnouncementDraft {
  return {
    title: item.title,
    body: item.body,
    severity: item.severity || 'info',
    displayType: item.displayType || 'banner',
    badgeLabel: item.badgeLabel || '',
    imageUrl: item.imageUrl || '',
    ctaLabel: item.ctaLabel || '',
    ctaUrl: item.ctaUrl || '',
    secondaryCtaLabel: item.secondaryCtaLabel || '',
    secondaryCtaUrl: item.secondaryCtaUrl || '',
    delaySeconds: item.delaySeconds ?? 2,
    frequency: item.frequency || 'once_session',
    dismissible: item.dismissible !== false,
    active: item.active !== false,
    startsAt: toLocalInput(item.startsAt),
    expiresAt: toLocalInput(item.expiresAt),
  };
}

function freqLabel(freq?: DisplayFrequency): string {
  switch (freq) {
    case 'always':
      return 'Every load';
    case 'once_day':
      return 'Once / 24h';
    case 'once_ever':
      return 'Once ever';
    default:
      return 'Once / session';
  }
}

export function ContentSeoSection({
  overview,
  onToast,
  onChanged,
  onConfigChanged,
}: ContentSeoSectionProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<AnnouncementDraft>(EMPTY_DRAFT);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AnnouncementItem | null>(null);

  const previewImg = safePublicImage(draft.imageUrl);
  const showPopupFields = draft.displayType === 'popup' || draft.displayType === 'both';

  const stats = useMemo(() => {
    const all = overview.announcements;
    return {
      total: all.length,
      active: all.filter((a) => a.active !== false).length,
      popups: all.filter((a) => a.displayType === 'popup' || a.displayType === 'both').length,
      banners: all.filter((a) => !a.displayType || a.displayType === 'banner' || a.displayType === 'both').length,
    };
  }, [overview.announcements]);

  const resetForm = () => {
    setEditingId(null);
    setDraft(EMPTY_DRAFT);
  };

  const submitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.title.trim() || !draft.body.trim()) return;
    setSaving(true);
    try {
      const payload = {
        title: draft.title.trim(),
        body: draft.body.trim(),
        severity: draft.severity,
        displayType: draft.displayType,
        badgeLabel: draft.badgeLabel.trim() || undefined,
        imageUrl: draft.imageUrl.trim() || undefined,
        ctaLabel: draft.ctaLabel.trim() || undefined,
        ctaUrl: draft.ctaUrl.trim() || undefined,
        secondaryCtaLabel: draft.secondaryCtaLabel.trim() || undefined,
        secondaryCtaUrl: draft.secondaryCtaUrl.trim() || undefined,
        delaySeconds: Math.max(0, Math.min(60, draft.delaySeconds)),
        frequency: draft.frequency,
        dismissible: draft.dismissible,
        active: draft.active,
        startsAt: draft.startsAt ? new Date(draft.startsAt).toISOString() : null,
        expiresAt: draft.expiresAt ? new Date(draft.expiresAt).toISOString() : null,
      };
      if (editingId) {
        await api.adminUpdateAnnouncement(editingId, payload);
        onToast('success', 'Announcement updated.');
      } else {
        await api.adminCreateAnnouncement(payload);
        onToast('success', 'Announcement published.');
      }
      resetForm();
      onChanged();
      onConfigChanged();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to save announcement.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header + Stats */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold">Announcements, Banners & Popups</h1>
          <p className="text-xs mt-1" style={{ color: 'var(--cc-muted)' }}>
            Create rich top bars, homepage cards, and timed opening popups with images, action buttons, frequency rules, and schedules.
          </p>
        </div>

        <div className="flex flex-wrap gap-2 text-xs">
          <div className="cc-card rounded-xl px-3 py-2 flex items-center gap-2">
            <span style={{ color: 'var(--cc-muted)' }}>Total</span>
            <span className="font-mono font-bold tabular-nums">{stats.total}</span>
          </div>
          <div className="cc-card rounded-xl px-3 py-2 flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-400" />
            <span style={{ color: 'var(--cc-muted)' }}>Active</span>
            <span className="font-mono font-bold tabular-nums">{stats.active}</span>
          </div>
          <div className="cc-card rounded-xl px-3 py-2 flex items-center gap-2">
            <span style={{ color: 'var(--cc-muted)' }}>Popups</span>
            <span className="font-mono font-bold tabular-nums">{stats.popups}</span>
          </div>
        </div>
      </div>

      {/* Composer + Live Preview */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 text-xs">
        <form onSubmit={submitForm} className="xl:col-span-7 cc-card rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-display text-sm font-bold">
              <Megaphone className="w-4 h-4 text-[#A78BFA]" />
              {editingId ? 'Edit Announcement' : 'Create New Announcement'}
            </div>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="cc-btn-secondary inline-flex items-center gap-1 px-2.5 h-7 rounded-lg text-[11px] cursor-pointer"
              >
                <X className="w-3 h-3" /> Cancel Edit
              </button>
            )}
          </div>

          <div className="cc-divider" />

          {!editingId && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-medium mr-1" style={{ color: 'var(--cc-muted)' }}>
                Quick Presets:
              </span>
              {[
                {
                  label: 'Launch Offer',
                  apply: () => ({
                    title: 'Launch Special: Try AAHORA Pro Free',
                    body: 'Use code LAUNCHFREE at checkout to unlock Pro tools with zero payment required during our launch celebration.',
                    severity: 'promo' as AnnouncementSeverity,
                    displayType: 'banner' as AnnouncementDisplayType,
                    badgeLabel: 'Launch',
                    ctaLabel: 'Claim Free Trial',
                    ctaUrl: '/#/pricing',
                    startsAt: toLocalInput(new Date().toISOString()),
                    expiresAt: toLocalInput(new Date(Date.now() + 7 * 86_400_000).toISOString()),
                  }),
                },
                {
                  label: 'Festival Sale',
                  apply: () => ({
                    title: 'Festival Promo — Limited-Time Upgrade Offer',
                    body: 'Enjoy discounted annual Pro & Business plans across our entire 120+ tool suite for a limited festival window.',
                    severity: 'promo' as AnnouncementSeverity,
                    displayType: 'both' as AnnouncementDisplayType,
                    badgeLabel: 'Sale',
                    ctaLabel: 'View Offers',
                    ctaUrl: '/#/pricing',
                    startsAt: toLocalInput(new Date().toISOString()),
                    expiresAt: toLocalInput(new Date(Date.now() + 3 * 86_400_000).toISOString()),
                  }),
                },
                {
                  label: 'Maintenance Notice',
                  apply: () => ({
                    title: 'Scheduled Maintenance Notice',
                    body: 'We will perform a brief platform upgrade soon. Browser-local tools continue working seamlessly; sign-in and billing may pause momentarily.',
                    severity: 'maintenance' as AnnouncementSeverity,
                    displayType: 'banner' as AnnouncementDisplayType,
                    badgeLabel: 'Notice',
                    ctaLabel: '',
                    ctaUrl: '',
                    startsAt: toLocalInput(new Date().toISOString()),
                    expiresAt: toLocalInput(new Date(Date.now() + 24 * 3_600_000).toISOString()),
                  }),
                },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => setDraft((p) => ({ ...p, ...preset.apply() }))}
                  className="px-2.5 h-7 rounded-lg cc-elevated text-[11px] font-medium cursor-pointer hover:opacity-90"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2">
              <label className="font-medium" style={{ color: 'var(--cc-muted)' }}>
                Headline
              </label>
              <input
                required
                value={draft.title}
                onChange={(e) => setDraft((p) => ({ ...p, title: e.target.value }))}
                placeholder="e.g., Introducing AAHORA PDF Studio v2!"
                className="cc-input w-full mt-1 h-9.5 px-3 rounded-xl text-sm"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="font-medium" style={{ color: 'var(--cc-muted)' }}>
                Message / Description
              </label>
              <textarea
                required
                value={draft.body}
                onChange={(e) => setDraft((p) => ({ ...p, body: e.target.value }))}
                placeholder="Share details shown inside the banner, homepage card, or opening popup..."
                className="cc-input w-full mt-1 h-22 p-3 rounded-xl text-sm"
              />
            </div>

            <div>
              <label className="font-medium" style={{ color: 'var(--cc-muted)' }}>
                Display Format
              </label>
              <div className="mt-1">
                <SelectMenu
                  variant="cc"
                  size="sm"
                  fullWidth
                  ariaLabel="Display format"
                  value={draft.displayType}
                  onChange={(v) => setDraft((p) => ({ ...p, displayType: v as AnnouncementDisplayType }))}
                  options={[
                    { value: 'banner', label: 'Top Bar Banner' },
                    { value: 'card', label: 'Homepage Highlight Card' },
                    { value: 'popup', label: 'Opening Popup Modal' },
                    { value: 'both', label: 'Banner + Opening Popup' },
                  ]}
                />
              </div>
            </div>

            <div>
              <label className="font-medium" style={{ color: 'var(--cc-muted)' }}>
                Visual Tone / Severity
              </label>
              <div className="mt-1">
                <SelectMenu
                  variant="cc"
                  size="sm"
                  fullWidth
                  ariaLabel="Severity"
                  value={draft.severity}
                  onChange={(v) => setDraft((p) => ({ ...p, severity: v as AnnouncementSeverity }))}
                  options={[
                    { value: 'info', label: 'Info (Neutral)' },
                    { value: 'update', label: 'Product Update (Violet)' },
                    { value: 'promo', label: 'Promo / Launch (Gradient)' },
                    { value: 'maintenance', label: 'Maintenance (Amber)' },
                  ]}
                />
              </div>
            </div>

            <div>
              <label className="font-medium" style={{ color: 'var(--cc-muted)' }}>
                Badge Label (Optional)
              </label>
              <input
                value={draft.badgeLabel}
                onChange={(e) => setDraft((p) => ({ ...p, badgeLabel: e.target.value }))}
                placeholder="NEW, OFFER, LIVE..."
                className="cc-input w-full mt-1 h-9.5 px-3 rounded-xl"
              />
            </div>

            <div>
              <label className="font-medium" style={{ color: 'var(--cc-muted)' }}>
                Popup Frequency
              </label>
              <div className="mt-1">
                <SelectMenu
                  variant="cc"
                  size="sm"
                  fullWidth
                  ariaLabel="Frequency"
                  value={draft.frequency}
                  onChange={(v) => setDraft((p) => ({ ...p, frequency: v as DisplayFrequency }))}
                  options={[
                    { value: 'always', label: 'Every Page Load' },
                    { value: 'once_session', label: 'Once Per Session' },
                    { value: 'once_day', label: 'Once Per 24 Hours' },
                    { value: 'once_ever', label: 'Once Per Browser' },
                  ]}
                />
              </div>
            </div>

            <div className="sm:col-span-2">
              <ImageField
                label="Banner / Popup Image (Optional)"
                value={draft.imageUrl}
                onChange={(v) => setDraft((p) => ({ ...p, imageUrl: v }))}
                onError={(msg) => onToast('error', msg)}
              />
            </div>

            <div>
              <label className="font-medium" style={{ color: 'var(--cc-muted)' }}>
                Primary Button Label
              </label>
              <input
                value={draft.ctaLabel}
                onChange={(e) => setDraft((p) => ({ ...p, ctaLabel: e.target.value }))}
                placeholder="Open PDF Studio"
                className="cc-input w-full mt-1 h-9.5 px-3 rounded-xl"
              />
            </div>
            <div>
              <label className="font-medium" style={{ color: 'var(--cc-muted)' }}>
                Primary Button URL
              </label>
              <input
                value={draft.ctaUrl}
                onChange={(e) => setDraft((p) => ({ ...p, ctaUrl: e.target.value }))}
                placeholder="#/pdf-studio or https://..."
                className="cc-input w-full mt-1 h-9.5 px-3 rounded-xl font-mono"
              />
            </div>

            <div>
              <label className="font-medium" style={{ color: 'var(--cc-muted)' }}>
                Secondary Button Label
              </label>
              <input
                value={draft.secondaryCtaLabel}
                onChange={(e) => setDraft((p) => ({ ...p, secondaryCtaLabel: e.target.value }))}
                placeholder="Learn more"
                className="cc-input w-full mt-1 h-9.5 px-3 rounded-xl"
              />
            </div>
            <div>
              <label className="font-medium" style={{ color: 'var(--cc-muted)' }}>
                Secondary Button URL
              </label>
              <input
                value={draft.secondaryCtaUrl}
                onChange={(e) => setDraft((p) => ({ ...p, secondaryCtaUrl: e.target.value }))}
                placeholder="#/pricing"
                className="cc-input w-full mt-1 h-9.5 px-3 rounded-xl font-mono"
              />
            </div>

            {showPopupFields && (
              <div className="sm:col-span-2 space-y-1.5 pt-1">
                <div className="flex items-center justify-between">
                  <label className="font-medium" style={{ color: 'var(--cc-muted)' }}>
                    Opening Delay Before Popup Appears
                  </label>
                  <span className="font-mono font-semibold text-[#A78BFA]">{draft.delaySeconds}s</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={60}
                  value={draft.delaySeconds}
                  onChange={(e) => setDraft((p) => ({ ...p, delaySeconds: Number(e.target.value) }))}
                  className="w-full accent-[#7654F6]"
                />
                <div className="flex justify-between text-[10px] font-mono" style={{ color: 'var(--cc-muted)' }}>
                  <span>0s (instant)</span>
                  <span>15s</span>
                  <span>30s</span>
                  <span>60s</span>
                </div>
              </div>
            )}

            <div>
              <label className="font-medium inline-flex items-center gap-1" style={{ color: 'var(--cc-muted)' }}>
                <CalendarClock className="w-3.5 h-3.5" /> Start Schedule (Optional)
              </label>
              <input
                type="datetime-local"
                value={draft.startsAt}
                onChange={(e) => setDraft((p) => ({ ...p, startsAt: e.target.value }))}
                className="cc-input w-full mt-1 h-9.5 px-3 rounded-xl font-mono"
              />
            </div>
            <div>
              <label className="font-medium inline-flex items-center gap-1" style={{ color: 'var(--cc-muted)' }}>
                <CalendarClock className="w-3.5 h-3.5" /> End Schedule (Optional)
              </label>
              <input
                type="datetime-local"
                value={draft.expiresAt}
                onChange={(e) => setDraft((p) => ({ ...p, expiresAt: e.target.value }))}
                className="cc-input w-full mt-1 h-9.5 px-3 rounded-xl font-mono"
              />
            </div>

            <div className="sm:col-span-2 flex flex-wrap items-center gap-4 pt-1">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.active}
                  onChange={(e) => setDraft((p) => ({ ...p, active: e.target.checked }))}
                  className="w-4 h-4 accent-[#7654F6]"
                />
                <span>Active immediately</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.dismissible}
                  onChange={(e) => setDraft((p) => ({ ...p, dismissible: e.target.checked }))}
                  className="w-4 h-4 accent-[#7654F6]"
                />
                <span>Allow visitors to dismiss</span>
              </label>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-2">
            <button
              type="submit"
              disabled={saving}
              className="cc-btn-primary inline-flex items-center gap-2 px-5 h-10 rounded-xl font-semibold cursor-pointer disabled:opacity-60"
            >
              <Plus className="w-4 h-4" />
              {saving ? 'Saving...' : editingId ? 'Update Announcement' : 'Publish Announcement'}
            </button>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="cc-btn-secondary px-4 h-10 rounded-xl font-medium cursor-pointer"
              >
                Reset
              </button>
            )}
          </div>
        </form>

        {/* Live Miniature Preview */}
        <div className="xl:col-span-5">
          <div className="cc-card rounded-2xl p-5 space-y-4 sticky top-20">
            <div className="flex items-center justify-between">
              <span className="font-display text-sm font-bold inline-flex items-center gap-2">
                <Eye className="w-4 h-4 text-[#A78BFA]" /> Live Preview
              </span>
              <StatusPill label={draft.displayType} tone="accent" />
            </div>

            {(draft.displayType === 'banner' || draft.displayType === 'both') && (
              <div className="space-y-1.5">
                <div className="text-[10px] font-mono uppercase tracking-wider" style={{ color: 'var(--cc-muted)' }}>
                  Top Bar Banner
                </div>
                <div
                  className={`rounded-xl px-3 py-2 text-[11px] flex flex-wrap items-center justify-center gap-2 ${
                    draft.severity === 'promo'
                      ? 'bg-gradient-to-r from-[#7654F6] via-[#8B5CF6] to-[#EC4899] text-white'
                      : draft.severity === 'maintenance'
                        ? 'bg-amber-500/20 border border-amber-500/35 text-amber-200'
                        : draft.severity === 'update'
                          ? 'bg-[#7654F6]/20 border border-[#7654F6]/35'
                          : 'cc-elevated'
                  }`}
                >
                  {previewImg ? (
                    <img src={previewImg} alt="" className="w-4 h-4 rounded object-cover" />
                  ) : (
                    <Megaphone className="w-3.5 h-3.5 shrink-0" />
                  )}
                  {draft.badgeLabel.trim() && (
                    <span className="px-1.5 py-0.5 rounded bg-black/25 text-[9px] font-bold uppercase">
                      {draft.badgeLabel.trim()}
                    </span>
                  )}
                  <span className="font-medium truncate max-w-[200px]">
                    {draft.title.trim() || 'Your announcement headline'}
                  </span>
                  {draft.ctaLabel.trim() && (
                    <span className="px-2 py-0.5 rounded-full bg-white/20 text-[10px] font-semibold inline-flex items-center gap-1">
                      {draft.ctaLabel.trim()} <ArrowRight className="w-2.5 h-2.5" />
                    </span>
                  )}
                </div>
              </div>
            )}

            {(draft.displayType === 'card' || draft.displayType === 'popup' || draft.displayType === 'both') && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[10px] font-mono" style={{ color: 'var(--cc-muted)' }}>
                  <span className="uppercase tracking-wider">
                    {draft.displayType === 'card' ? 'Homepage Card' : 'Opening Popup Modal'}
                  </span>
                  {showPopupFields && <span>Delay {draft.delaySeconds}s</span>}
                </div>
                <div className="rounded-2xl border overflow-hidden cc-elevated" style={{ borderColor: 'var(--cc-border-strong)' }}>
                  {previewImg && (
                    <div className="h-36 overflow-hidden bg-black/25">
                      <img src={previewImg} alt="Preview" className="w-full h-full object-cover" />
                    </div>
                  )}
                  <div className="p-4 space-y-2.5">
                    {(draft.badgeLabel.trim() || draft.severity) && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#7654F6]/15 border border-[#7654F6]/30 text-[#A78BFA] text-[9px] font-bold uppercase tracking-wider">
                        <Sparkles className="w-2.5 h-2.5" />
                        {draft.badgeLabel.trim() || draft.severity}
                      </span>
                    )}
                    <div className="font-display text-sm font-bold leading-snug">
                      {draft.title.trim() || 'Announcement headline preview'}
                    </div>
                    <p className="text-[11px] leading-relaxed" style={{ color: 'var(--cc-muted)' }}>
                      {draft.body.trim() || 'Your rich description and call-to-action buttons appear here.'}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {draft.ctaLabel.trim() && (
                        <span className="cc-btn-primary px-3 py-1.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1">
                          {draft.ctaLabel.trim()} <ArrowRight className="w-3 h-3" />
                        </span>
                      )}
                      {draft.secondaryCtaLabel.trim() && (
                        <span className="cc-btn-secondary px-3 py-1.5 rounded-lg text-[11px] font-medium">
                          {draft.secondaryCtaLabel.trim()}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Existing Announcements List */}
      <div className="space-y-3">
        <div className="font-display text-sm font-bold">Published & Scheduled Items ({overview.announcements.length})</div>

        {overview.announcements.length === 0 ? (
          <EmptyState
            title="No announcements yet"
            description="Create a top banner, homepage highlight card, or timed opening popup above."
          />
        ) : (
          <div className="space-y-2.5">
            {overview.announcements.map((a) => {
              const thumb = safePublicImage(a.imageUrl);
              const isActive = a.active !== false;
              const isPopup = a.displayType === 'popup' || a.displayType === 'both';
              return (
                <div
                  key={a.id}
                  className={`cc-card rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs ${
                    !isActive ? 'opacity-70' : ''
                  }`}
                >
                  <div className="flex items-start gap-3.5 min-w-0">
                    {thumb ? (
                      <img
                        src={thumb}
                        alt=""
                        className="w-16 h-14 rounded-xl object-cover shrink-0 border"
                        style={{ borderColor: 'var(--cc-border)' }}
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-xl bg-[#7654F6]/15 text-[#A78BFA] flex items-center justify-center shrink-0">
                        <Megaphone className="w-5 h-5" />
                      </div>
                    )}
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-display text-sm font-semibold">{a.title}</span>
                        {(() => {
                          const now = Date.now();
                          const startsMs = a.startsAt ? new Date(a.startsAt).getTime() : NaN;
                          const expMs = a.expiresAt ? new Date(a.expiresAt).getTime() : NaN;
                          if (!isActive) return <StatusPill label="Paused" tone="neutral" />;
                          if (Number.isFinite(expMs) && expMs < now) return <StatusPill label="Ended" tone="neutral" />;
                          if (Number.isFinite(startsMs) && startsMs > now) return <StatusPill label="Scheduled" tone="warning" />;
                          return <StatusPill label="Live Now" tone="success" />;
                        })()}
                        <StatusPill
                          label={a.severity}
                          tone={
                            a.severity === 'maintenance'
                              ? 'warning'
                              : a.severity === 'promo' || a.severity === 'update'
                                ? 'accent'
                                : 'neutral'
                          }
                        />
                        <span className="px-1.5 py-0.5 rounded-md cc-elevated text-[10px] font-mono uppercase">
                          {a.displayType || 'banner'}
                        </span>
                        {a.badgeLabel && (
                          <span className="px-1.5 py-0.5 rounded-md bg-violet-500/15 text-violet-300 text-[10px] font-semibold">
                            {a.badgeLabel}
                          </span>
                        )}
                      </div>
                      <div className="line-clamp-2" style={{ color: 'var(--cc-muted)' }}>
                        {a.body}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-mono" style={{ color: 'var(--cc-muted)' }}>
                        <span>{new Date(a.createdAt).toLocaleString()}</span>
                        {isPopup && <span>Delay: {a.delaySeconds ?? 2}s</span>}
                        {isPopup && <span>{freqLabel(a.frequency)}</span>}
                        {a.ctaLabel && <span>CTA: {a.ctaLabel}</span>}
                        {a.startsAt && <span>From: {new Date(a.startsAt).toLocaleDateString()}</span>}
                        {a.expiresAt && <span>Until: {new Date(a.expiresAt).toLocaleDateString()}</span>}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                    <button
                      type="button"
                      disabled={busyId === a.id}
                      onClick={async () => {
                        setBusyId(a.id);
                        try {
                          await api.adminUpdateAnnouncement(a.id, { active: !isActive });
                          onChanged();
                          onConfigChanged();
                          onToast('info', !isActive ? 'Announcement resumed.' : 'Announcement paused.');
                        } catch (err) {
                          onToast('error', err instanceof Error ? err.message : 'Update failed.');
                        } finally {
                          setBusyId(null);
                        }
                      }}
                      className="cc-btn-secondary inline-flex items-center gap-1 px-2.5 h-8 rounded-xl text-[11px] font-medium cursor-pointer"
                      title={isActive ? 'Pause announcement' : 'Resume announcement'}
                    >
                      {isActive ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      {isActive ? 'Pause' : 'Resume'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(a.id);
                        setDraft(draftFromItem(a));
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="cc-btn-secondary p-2 h-8 w-8 rounded-xl inline-flex items-center justify-center cursor-pointer"
                      title="Edit announcement"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(a)}
                      className="cc-btn-danger p-2 h-8 w-8 rounded-xl inline-flex items-center justify-center cursor-pointer"
                      title="Delete announcement"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Announcement"
        description={`Permanently delete "${deleteTarget?.title}"? Visitors will no longer see this banner or popup.`}
        confirmLabel="Delete"
        danger
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          try {
            await api.adminDeleteAnnouncement(deleteTarget.id);
            if (editingId === deleteTarget.id) resetForm();
            setDeleteTarget(null);
            onChanged();
            onConfigChanged();
            onToast('info', 'Announcement deleted.');
          } catch (err) {
            onToast('error', err instanceof Error ? err.message : 'Failed to delete announcement.');
          }
        }}
      />
    </div>
  );
}
