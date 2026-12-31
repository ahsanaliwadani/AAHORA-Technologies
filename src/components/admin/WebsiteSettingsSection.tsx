import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Clock,
  Cookie,
  ExternalLink,
  Eye,
  FileText,
  Globe,
  Lock,
  Megaphone,
  Rocket,
  Save,
  Send,
  ShieldCheck,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { api, type AdminOverviewResponse } from '../../lib/api';
import type {
  AnnouncementSeverity,
  DisplayFrequency,
  SiteSettingsConfig,
} from '../../types/toolnova';
import { safePublicImage } from '../SiteOverlays';
import { SelectMenu } from '../ui';
import { ComingSoonManagerTab } from './ComingSoonManagerTab';
import { ImageField } from './ImageField';
import { StatusPill } from './UiPrimitives';

interface WebsiteSettingsSectionProps {
  overview: AdminOverviewResponse;
  onToast: (tone: 'success' | 'error' | 'info', msg: string) => void;
  onChanged: () => void;
  onConfigChanged: () => void;
}

type SettingsTab = 'coming_soon' | 'maintenance' | 'overlays' | 'branding' | 'policies';

function toLocalDatetimeInput(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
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

export function WebsiteSettingsSection({
  overview,
  onToast,
  onChanged,
  onConfigChanged,
}: WebsiteSettingsSectionProps) {
  const [activeTab, setActiveTab] = useState<SettingsTab>('maintenance');
  const [draft, setDraft] = useState<SiteSettingsConfig>(() => ({ ...overview.siteSettings }));
  const [saving, setSaving] = useState(false);
  const [testEmailAddr, setTestEmailAddr] = useState('');
  const [testingEmail, setTestingEmail] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    setDraft({ ...overview.siteSettings });
  }, [overview.siteSettings]);

  useEffect(() => {
    if (!draft.maintenanceEta) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [draft.maintenanceEta]);

  const previewCountdown = useMemo(() => {
    if (draft.maintenanceShowCountdown === false || !draft.maintenanceEta) return null;
    const etaMs = new Date(draft.maintenanceEta).getTime();
    if (!Number.isFinite(etaMs) || etaMs <= nowMs) return null;
    const diff = Math.max(0, Math.floor((etaMs - nowMs) / 1000));
    return {
      days: Math.floor(diff / 86400),
      hours: Math.floor((diff % 86400) / 3600),
      mins: Math.floor((diff % 3600) / 60),
      secs: diff % 60,
    };
  }, [draft.maintenanceEta, draft.maintenanceShowCountdown, nowMs]);

  const saveAll = async (override?: Partial<SiteSettingsConfig>, successMsg = 'Website settings saved and applied live.') => {
    setSaving(true);
    try {
      const payload = { ...draft, ...(override || {}) };
      await api.adminUpdateSettings(payload);
      onChanged();
      onConfigChanged();
      onToast('success', successMsg);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to save website settings.');
    } finally {
      setSaving(false);
    }
  };

  const tabs: Array<{ id: SettingsTab; label: string; icon: typeof Wrench }> = [
    { id: 'coming_soon', label: 'Coming Soon', icon: Rocket },
    { id: 'maintenance', label: 'Maintenance Mode', icon: Wrench },
    { id: 'overlays', label: 'Popup & Top Bar', icon: Megaphone },
    { id: 'branding', label: 'Branding & Access', icon: Globe },
    { id: 'policies', label: 'Policies & Email', icon: FileText },
  ];

  const maintImg = safePublicImage(draft.maintenanceImageUrl);
  const popupImg = safePublicImage(draft.welcomePopupImageUrl);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="font-display text-xl sm:text-2xl font-bold">Website Settings</h1>
            <StatusPill
              label={
                draft.maintenanceMode
                  ? 'Maintenance ON'
                  : draft.maintenanceStartAt &&
                      new Date(draft.maintenanceStartAt).getTime() <= Date.now() &&
                      (!draft.maintenanceEndAt || Date.now() < new Date(draft.maintenanceEndAt).getTime())
                    ? 'Maintenance (Scheduled)'
                    : draft.comingSoonMode
                      ? 'Coming Soon ON'
                      : 'Site Live'
              }
              tone={
                draft.maintenanceMode ||
                (draft.maintenanceStartAt &&
                  new Date(draft.maintenanceStartAt).getTime() <= Date.now() &&
                  (!draft.maintenanceEndAt || Date.now() < new Date(draft.maintenanceEndAt).getTime()))
                  ? 'warning'
                  : draft.comingSoonMode
                    ? 'accent'
                    : 'success'
              }
            />
          </div>
          <p className="text-xs mt-1" style={{ color: 'var(--cc-muted)' }}>
            Control your Coming Soon launch poster, live maintenance mode, opening welcome popups, top bar, branding, policies, and email delivery.
          </p>
        </div>

        <button
          type="button"
          disabled={saving}
          onClick={() => void saveAll()}
          className="cc-btn-primary inline-flex items-center gap-2 px-5 h-10 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-60"
        >
          <Save className="w-3.5 h-3.5" />
          {saving ? 'Saving...' : 'Save Changes'}
        </button>
      </div>

      {/* Sub-navigation tabs */}
      <div className="flex flex-wrap gap-2 p-1.5 rounded-2xl cc-card w-fit max-w-full">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`inline-flex items-center gap-2 px-3.5 h-9 rounded-xl text-xs font-medium cursor-pointer transition-all whitespace-nowrap ${
                active
                  ? 'bg-[#7654F6] text-white font-semibold shadow-[0_6px_18px_-8px_rgba(118,84,246,0.85)]'
                  : 'cc-row'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* COMING SOON */}
      {activeTab === 'coming_soon' && (
        <ComingSoonManagerTab
          draft={draft}
          setDraft={setDraft}
          saving={saving}
          onSave={saveAll}
          onToast={onToast}
        />
      )}

      {/* MAINTENANCE MODE */}
      {activeTab === 'maintenance' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 text-xs">
          <div className="xl:col-span-7 cc-card rounded-2xl p-5 sm:p-6 space-y-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="font-display text-sm font-bold flex items-center gap-2">
                  <Wrench className="w-4 h-4 text-amber-400" /> Maintenance Mode Configuration
                </div>
                <p className="text-[11px] mt-0.5" style={{ color: 'var(--cc-muted)' }}>
                  Immediately displays a branded maintenance page to public visitors while keeping admin routes accessible.
                </p>
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  const next = !draft.maintenanceMode;
                  setDraft((p) => ({ ...p, maintenanceMode: next }));
                  void saveAll(
                    { maintenanceMode: next },
                    next ? 'Maintenance mode enabled for public visitors.' : 'Maintenance mode disabled — site is live.'
                  );
                }}
                className={`px-3.5 h-8 rounded-xl text-[11px] font-semibold cursor-pointer shrink-0 ${
                  draft.maintenanceMode
                    ? 'bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/30'
                    : 'bg-amber-500/20 border border-amber-500/40 text-amber-300 hover:bg-amber-500/30'
                }`}
              >
                {draft.maintenanceMode ? 'Bring Site Live' : 'Enable Now'}
              </button>
            </div>

            <div className="cc-divider" />

            <div className="space-y-2.5">
              <ToggleRow
                title="Maintenance Mode Active"
                description="Block public access to homepage, tools, and pricing until turned off."
                checked={Boolean(draft.maintenanceMode)}
                onChange={(v) => setDraft((p) => ({ ...p, maintenanceMode: v }))}
                accent="amber"
              />
              <ToggleRow
                title="Allow Logged-in Admins to Bypass"
                description="Admins can still browse and test the full site with a top warning ribbon."
                checked={draft.maintenanceAllowAdmins !== false}
                onChange={(v) => setDraft((p) => ({ ...p, maintenanceAllowAdmins: v }))}
                accent="emerald"
              />
              <ToggleRow
                title="Show Live Countdown Timer"
                description="Display a ticking days / hours / minutes / seconds countdown when an ETA is set."
                checked={draft.maintenanceShowCountdown !== false}
                onChange={(v) => setDraft((p) => ({ ...p, maintenanceShowCountdown: v }))}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="sm:col-span-2">
                <label className="font-medium" style={{ color: 'var(--cc-muted)' }}>
                  Maintenance Headline
                </label>
                <input
                  value={draft.maintenanceTitle || ''}
                  onChange={(e) => setDraft((p) => ({ ...p, maintenanceTitle: e.target.value }))}
                  placeholder="We're upgrading AAHORA"
                  className="cc-input w-full mt-1 h-9.5 px-3 rounded-xl"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="font-medium" style={{ color: 'var(--cc-muted)' }}>
                  Visitor Message
                </label>
                <textarea
                  value={draft.maintenanceMessage || ''}
                  onChange={(e) => setDraft((p) => ({ ...p, maintenanceMessage: e.target.value }))}
                  placeholder="Explain briefly why the site is under maintenance and when users should check back..."
                  className="cc-input w-full mt-1 h-24 p-3 rounded-xl"
                />
              </div>

              <div>
                <label className="font-medium" style={{ color: 'var(--cc-muted)' }}>
                  Estimated Return (ETA)
                </label>
                <input
                  type="datetime-local"
                  value={toLocalDatetimeInput(draft.maintenanceEta)}
                  onChange={(e) => {
                    const val = e.target.value;
                    setDraft((p) => ({
                      ...p,
                      maintenanceEta: val ? new Date(val).toISOString() : null,
                    }));
                  }}
                  className="cc-input w-full mt-1 h-9.5 px-3 rounded-xl font-mono"
                />
              </div>

              <div className="sm:col-span-2 cc-elevated rounded-xl p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold">Scheduled Maintenance Window</div>
                    <div className="text-[11px]" style={{ color: 'var(--cc-muted)' }}>
                      Auto-enables maintenance at the start time and brings the site live automatically at the end time.
                    </div>
                  </div>
                  {draft.maintenanceStartAt && (() => {
                    const now = Date.now();
                    const s = new Date(draft.maintenanceStartAt).getTime();
                    const e = draft.maintenanceEndAt ? new Date(draft.maintenanceEndAt).getTime() : Infinity;
                    const label = now < s ? 'Scheduled' : now < e ? 'Active Now' : 'Ended';
                    const tone = now < s ? 'accent' : now < e ? 'warning' : 'neutral';
                    return <StatusPill label={label} tone={tone} />;
                  })()}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px]" style={{ color: 'var(--cc-muted)' }}>
                      Start Time
                    </label>
                    <input
                      type="datetime-local"
                      value={toLocalDatetimeInput(draft.maintenanceStartAt)}
                      onChange={(e) => {
                        const val = e.target.value;
                        setDraft((p) => ({
                          ...p,
                          maintenanceStartAt: val ? new Date(val).toISOString() : null,
                        }));
                      }}
                      className="cc-input w-full mt-1 h-9 px-3 rounded-xl font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-[11px]" style={{ color: 'var(--cc-muted)' }}>
                      End Time (Auto-Resume)
                    </label>
                    <input
                      type="datetime-local"
                      value={toLocalDatetimeInput(draft.maintenanceEndAt)}
                      onChange={(e) => {
                        const val = e.target.value;
                        setDraft((p) => ({
                          ...p,
                          maintenanceEndAt: val ? new Date(val).toISOString() : null,
                          ...(val ? { maintenanceEta: new Date(val).toISOString() } : {}),
                        }));
                      }}
                      className="cc-input w-full mt-1 h-9 px-3 rounded-xl font-mono text-xs"
                    />
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { label: 'Now + 1h', hours: 1 },
                    { label: 'Now + 2h', hours: 2 },
                    { label: 'Now + 6h', hours: 6 },
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        const start = new Date();
                        const end = new Date(start.getTime() + preset.hours * 3_600_000);
                        setDraft((p) => ({
                          ...p,
                          maintenanceStartAt: start.toISOString(),
                          maintenanceEndAt: end.toISOString(),
                          maintenanceEta: end.toISOString(),
                        }));
                      }}
                      className="px-2.5 py-1 rounded-lg cc-card text-[10px] font-mono cursor-pointer hover:opacity-90"
                    >
                      {preset.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((p) => ({ ...p, maintenanceStartAt: null, maintenanceEndAt: null }))
                    }
                    className="px-2.5 py-1 rounded-lg cc-card text-[10px] cursor-pointer hover:opacity-90 text-rose-400"
                  >
                    Clear Window
                  </button>
                </div>
              </div>

              <div>
                <label className="font-medium" style={{ color: 'var(--cc-muted)' }}>
                  Support Button Label
                </label>
                <input
                  value={draft.maintenanceCtaLabel || ''}
                  onChange={(e) => setDraft((p) => ({ ...p, maintenanceCtaLabel: e.target.value }))}
                  placeholder="Contact Support"
                  className="cc-input w-full mt-1 h-9.5 px-3 rounded-xl"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="font-medium" style={{ color: 'var(--cc-muted)' }}>
                  Support Button Link / URL
                </label>
                <input
                  value={draft.maintenanceCtaUrl || ''}
                  onChange={(e) => setDraft((p) => ({ ...p, maintenanceCtaUrl: e.target.value }))}
                  placeholder="mailto:aahora@ahsanali.bond or https://status.example.com"
                  className="cc-input w-full mt-1 h-9.5 px-3 rounded-xl font-mono"
                />
              </div>
            </div>

            <ImageField
              label="Maintenance Banner Image (Optional)"
              value={draft.maintenanceImageUrl || ''}
              onChange={(v) => setDraft((p) => ({ ...p, maintenanceImageUrl: v }))}
              onError={(msg) => onToast('error', msg)}
            />
          </div>

          {/* Live Preview */}
          <div className="xl:col-span-5 space-y-4">
            <div className="cc-card rounded-2xl p-5 space-y-3 sticky top-20">
              <div className="flex items-center justify-between">
                <span className="font-display text-sm font-bold inline-flex items-center gap-2">
                  <Eye className="w-4 h-4 text-[#A78BFA]" /> Live Visitor Preview
                </span>
                <span className="text-[10px] font-mono" style={{ color: 'var(--cc-muted)' }}>
                  / (public view)
                </span>
              </div>

              <div
                className="rounded-2xl border p-6 text-center space-y-4 relative overflow-hidden"
                style={{
                  borderColor: 'var(--cc-border-strong)',
                  background:
                    'radial-gradient(ellipse 70% 50% at 50% 0%, rgba(118,84,246,0.22), transparent 70%), var(--cc-sidebar)',
                }}
              >
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-400 text-[10px] font-semibold uppercase tracking-wider">
                  <Wrench className="w-3 h-3" /> Scheduled Maintenance
                </div>

                {maintImg && (
                  <div className="rounded-xl overflow-hidden border max-h-32" style={{ borderColor: 'var(--cc-border)' }}>
                    <img src={maintImg} alt="Maintenance preview" className="w-full h-full object-cover" />
                  </div>
                )}

                <div className="space-y-1.5">
                  <div className="font-display text-lg font-bold">
                    {draft.maintenanceTitle?.trim() || "We're upgrading AAHORA"}
                  </div>
                  <p className="text-[11px] leading-relaxed" style={{ color: 'var(--cc-muted)' }}>
                    {draft.maintenanceMessage?.trim() ||
                      'We are performing scheduled infrastructure maintenance to deliver faster tools and improved reliability.'}
                  </p>
                </div>

                {previewCountdown && (
                  <div className="space-y-1.5">
                    <div className="inline-flex items-center gap-1 text-[10px] uppercase tracking-wider" style={{ color: 'var(--cc-muted)' }}>
                      <Clock className="w-3 h-3 text-[#A78BFA]" /> Estimated return in
                    </div>
                    <div className="grid grid-cols-4 gap-1.5 max-w-[260px] mx-auto">
                      {[
                        { label: 'D', value: previewCountdown.days },
                        { label: 'H', value: previewCountdown.hours },
                        { label: 'M', value: previewCountdown.mins },
                        { label: 'S', value: previewCountdown.secs },
                      ].map((u) => (
                        <div key={u.label} className="cc-elevated rounded-xl py-2 px-1">
                          <div className="font-mono text-sm font-bold tabular-nums">
                            {String(u.value).padStart(2, '0')}
                          </div>
                          <div className="text-[9px]" style={{ color: 'var(--cc-muted)' }}>
                            {u.label}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="cc-divider" />

                <div className="flex flex-wrap items-center justify-center gap-2">
                  <span className="cc-btn-primary px-3.5 py-1.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1.5">
                    {draft.maintenanceCtaLabel?.trim() || 'Contact Support'}
                    <ExternalLink className="w-3 h-3" />
                  </span>
                  <span className="cc-btn-secondary px-3 py-1.5 rounded-lg text-[11px] font-medium inline-flex items-center gap-1">
                    <Lock className="w-3 h-3 text-[#A78BFA]" /> Admin Access
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* WELCOME POPUP & TOP BAR */}
      {activeTab === 'overlays' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 text-xs">
          <div className="xl:col-span-7 space-y-6">
            {/* Opening Welcome Popup */}
            <div className="cc-card rounded-2xl p-5 sm:p-6 space-y-4">
              <div className="flex items-center gap-2 font-display text-sm font-bold">
                <Sparkles className="w-4 h-4 text-[#A78BFA]" /> Opening Welcome Popup Modal
              </div>
              <p className="text-[11px]" style={{ color: 'var(--cc-muted)' }}>
                Shown automatically when visitors open the website. Note: An active popup created inside the Announcements tab takes priority over this default welcome popup.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <ToggleRow
                  title="Enable Opening Popup"
                  description="Display this welcome modal on site launch."
                  checked={Boolean(draft.welcomePopupEnabled)}
                  onChange={(v) => setDraft((p) => ({ ...p, welcomePopupEnabled: v }))}
                />
                <ToggleRow
                  title="Allow Dismissing"
                  description="Let visitors close with X or backdrop click."
                  checked={draft.welcomePopupDismissible !== false}
                  onChange={(v) => setDraft((p) => ({ ...p, welcomePopupDismissible: v }))}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="font-medium" style={{ color: 'var(--cc-muted)' }}>
                    Badge Label
                  </label>
                  <input
                    value={draft.welcomePopupBadge || ''}
                    onChange={(e) => setDraft((p) => ({ ...p, welcomePopupBadge: e.target.value }))}
                    placeholder="NEW RELEASE"
                    className="cc-input w-full mt-1 h-9.5 px-3 rounded-xl"
                  />
                </div>
                <div>
                  <label className="font-medium" style={{ color: 'var(--cc-muted)' }}>
                    Display Frequency
                  </label>
                  <div className="mt-1">
                    <SelectMenu
                      variant="cc"
                      size="sm"
                      fullWidth
                      ariaLabel="Popup display frequency"
                      value={draft.welcomePopupFrequency || 'once_session'}
                      onChange={(v) => setDraft((p) => ({ ...p, welcomePopupFrequency: v as DisplayFrequency }))}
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
                  <label className="font-medium" style={{ color: 'var(--cc-muted)' }}>
                    Popup Headline
                  </label>
                  <input
                    value={draft.welcomePopupTitle || ''}
                    onChange={(e) => setDraft((p) => ({ ...p, welcomePopupTitle: e.target.value }))}
                    placeholder="Welcome to AAHORA — 100+ Smart Tools in One Place"
                    className="cc-input w-full mt-1 h-9.5 px-3 rounded-xl"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="font-medium" style={{ color: 'var(--cc-muted)' }}>
                    Popup Message
                  </label>
                  <textarea
                    value={draft.welcomePopupMessage || ''}
                    onChange={(e) => setDraft((p) => ({ ...p, welcomePopupMessage: e.target.value }))}
                    placeholder="Highlight a new feature, limited offer, or helpful onboarding tip..."
                    className="cc-input w-full mt-1 h-20 p-3 rounded-xl"
                  />
                </div>

                <div className="sm:col-span-2 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="font-medium" style={{ color: 'var(--cc-muted)' }}>
                      Opening Delay After Load
                    </label>
                    <span className="font-mono text-[#A78BFA] font-semibold">
                      {draft.welcomePopupDelaySeconds ?? 2}s
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={60}
                    value={draft.welcomePopupDelaySeconds ?? 2}
                    onChange={(e) => setDraft((p) => ({ ...p, welcomePopupDelaySeconds: Number(e.target.value) }))}
                    className="w-full accent-[#7654F6]"
                  />
                  <div className="flex justify-between text-[10px] font-mono" style={{ color: 'var(--cc-muted)' }}>
                    <span>0s (instant)</span>
                    <span>15s</span>
                    <span>30s</span>
                    <span>60s</span>
                  </div>
                </div>

                <div>
                  <label className="font-medium" style={{ color: 'var(--cc-muted)' }}>
                    Primary Button Label
                  </label>
                  <input
                    value={draft.welcomePopupCtaLabel || ''}
                    onChange={(e) => setDraft((p) => ({ ...p, welcomePopupCtaLabel: e.target.value }))}
                    placeholder="Explore PDF Studio"
                    className="cc-input w-full mt-1 h-9.5 px-3 rounded-xl"
                  />
                </div>
                <div>
                  <label className="font-medium" style={{ color: 'var(--cc-muted)' }}>
                    Primary Button URL
                  </label>
                  <input
                    value={draft.welcomePopupCtaUrl || ''}
                    onChange={(e) => setDraft((p) => ({ ...p, welcomePopupCtaUrl: e.target.value }))}
                    placeholder="#/pdf-studio or https://..."
                    className="cc-input w-full mt-1 h-9.5 px-3 rounded-xl font-mono"
                  />
                </div>
                <div>
                  <label className="font-medium" style={{ color: 'var(--cc-muted)' }}>
                    Secondary Button Label (Optional)
                  </label>
                  <input
                    value={draft.welcomePopupSecondaryLabel || ''}
                    onChange={(e) => setDraft((p) => ({ ...p, welcomePopupSecondaryLabel: e.target.value }))}
                    placeholder="View Pricing"
                    className="cc-input w-full mt-1 h-9.5 px-3 rounded-xl"
                  />
                </div>
                <div>
                  <label className="font-medium" style={{ color: 'var(--cc-muted)' }}>
                    Secondary Button URL
                  </label>
                  <input
                    value={draft.welcomePopupSecondaryUrl || ''}
                    onChange={(e) => setDraft((p) => ({ ...p, welcomePopupSecondaryUrl: e.target.value }))}
                    placeholder="#/pricing"
                    className="cc-input w-full mt-1 h-9.5 px-3 rounded-xl font-mono"
                  />
                </div>
              </div>

              <ImageField
                label="Popup Hero Image (Optional)"
                value={draft.welcomePopupImageUrl || ''}
                onChange={(v) => setDraft((p) => ({ ...p, welcomePopupImageUrl: v }))}
                onError={(msg) => onToast('error', msg)}
              />
            </div>

            {/* Top Live Notification Bar */}
            <div className="cc-card rounded-2xl p-5 sm:p-6 space-y-4">
              <div className="flex items-center gap-2 font-display text-sm font-bold">
                <Megaphone className="w-4 h-4 text-[#F09BCB]" /> Top Live Notification Bar
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <ToggleRow
                  title="Enable Top Bar"
                  description="Pin a slim alert banner above the navbar."
                  checked={Boolean(draft.topBarEnabled)}
                  onChange={(v) => setDraft((p) => ({ ...p, topBarEnabled: v }))}
                />
                <ToggleRow
                  title="Dismissible Bar"
                  description="Show a close button for visitors."
                  checked={draft.topBarDismissible !== false}
                  onChange={(v) => setDraft((p) => ({ ...p, topBarDismissible: v }))}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="sm:col-span-2">
                  <label className="font-medium" style={{ color: 'var(--cc-muted)' }}>
                    Bar Message
                  </label>
                  <input
                    value={draft.topBarMessage || ''}
                    onChange={(e) => setDraft((p) => ({ ...p, topBarMessage: e.target.value }))}
                    placeholder="Pro Annual plans are 20% off this week!"
                    className="cc-input w-full mt-1 h-9.5 px-3 rounded-xl"
                  />
                </div>
                <div>
                  <label className="font-medium" style={{ color: 'var(--cc-muted)' }}>
                    Visual Tone
                  </label>
                  <div className="mt-1">
                    <SelectMenu
                      variant="cc"
                      size="sm"
                      fullWidth
                      ariaLabel="Top bar tone"
                      value={draft.topBarTone || 'info'}
                      onChange={(v) => setDraft((p) => ({ ...p, topBarTone: v as AnnouncementSeverity }))}
                      options={[
                        { value: 'info', label: 'Neutral Info' },
                        { value: 'update', label: 'Product Update (Violet)' },
                        { value: 'promo', label: 'Promo Gradient (Vibrant)' },
                        { value: 'maintenance', label: 'Maintenance (Amber)' },
                      ]}
                    />
                  </div>
                </div>
                <div>
                  <label className="font-medium" style={{ color: 'var(--cc-muted)' }}>
                    Button Label (Optional)
                  </label>
                  <input
                    value={draft.topBarCtaLabel || ''}
                    onChange={(e) => setDraft((p) => ({ ...p, topBarCtaLabel: e.target.value }))}
                    placeholder="Learn more"
                    className="cc-input w-full mt-1 h-9.5 px-3 rounded-xl"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="font-medium" style={{ color: 'var(--cc-muted)' }}>
                    Button URL
                  </label>
                  <input
                    value={draft.topBarCtaUrl || ''}
                    onChange={(e) => setDraft((p) => ({ ...p, topBarCtaUrl: e.target.value }))}
                    placeholder="#/pricing or https://..."
                    className="cc-input w-full mt-1 h-9.5 px-3 rounded-xl font-mono"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Live Previews */}
          <div className="xl:col-span-5 space-y-5">
            <div className="cc-card rounded-2xl p-5 space-y-4 sticky top-20">
              <div className="font-display text-sm font-bold inline-flex items-center gap-2">
                <Eye className="w-4 h-4 text-[#A78BFA]" /> Live Overlay Previews
              </div>

              {/* Top Bar Preview */}
              <div className="space-y-1.5">
                <div className="text-[10px] uppercase tracking-wider font-mono" style={{ color: 'var(--cc-muted)' }}>
                  Top Notification Bar
                </div>
                <div
                  className={`rounded-xl px-3 py-2 text-[11px] flex flex-wrap items-center justify-center gap-2 ${
                    draft.topBarTone === 'promo'
                      ? 'bg-gradient-to-r from-[#7654F6] via-[#8B5CF6] to-[#EC4899] text-white'
                      : draft.topBarTone === 'maintenance'
                        ? 'bg-amber-500/20 border border-amber-500/35 text-amber-200'
                        : draft.topBarTone === 'update'
                          ? 'bg-[#7654F6]/20 border border-[#7654F6]/35'
                          : 'cc-elevated'
                  }`}
                >
                  <Megaphone className="w-3.5 h-3.5 shrink-0" />
                  <span className="font-medium text-center">
                    {draft.topBarMessage?.trim() || 'Your live top announcement bar message appears here.'}
                  </span>
                  {draft.topBarCtaLabel?.trim() && (
                    <span className="px-2 py-0.5 rounded-full bg-white/20 text-[10px] font-semibold inline-flex items-center gap-1">
                      {draft.topBarCtaLabel} <ArrowRight className="w-2.5 h-2.5" />
                    </span>
                  )}
                </div>
              </div>

              <div className="cc-divider" />

              {/* Popup Preview */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[10px] font-mono" style={{ color: 'var(--cc-muted)' }}>
                  <span className="uppercase tracking-wider">Opening Welcome Popup</span>
                  <span>Delay: {draft.welcomePopupDelaySeconds ?? 2}s</span>
                </div>
                <div className="rounded-2xl border overflow-hidden cc-elevated" style={{ borderColor: 'var(--cc-border-strong)' }}>
                  {popupImg && (
                    <div className="h-32 overflow-hidden bg-black/25">
                      <img src={popupImg} alt="Popup preview" className="w-full h-full object-cover" />
                    </div>
                  )}
                  <div className="p-4 space-y-2.5">
                    {draft.welcomePopupBadge?.trim() && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#7654F6]/15 border border-[#7654F6]/30 text-[#A78BFA] text-[9px] font-bold uppercase tracking-wider">
                        <Sparkles className="w-2.5 h-2.5" /> {draft.welcomePopupBadge}
                      </span>
                    )}
                    <div className="font-display text-sm font-bold leading-snug">
                      {draft.welcomePopupTitle?.trim() || 'Welcome to AAHORA'}
                    </div>
                    <p className="text-[11px] leading-relaxed" style={{ color: 'var(--cc-muted)' }}>
                      {draft.welcomePopupMessage?.trim() ||
                        'Discover faster PDF editing, image optimization, and developer utilities.'}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {draft.welcomePopupCtaLabel?.trim() && (
                        <span className="cc-btn-primary px-3 py-1.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1">
                          {draft.welcomePopupCtaLabel} <ArrowRight className="w-3 h-3" />
                        </span>
                      )}
                      {draft.welcomePopupSecondaryLabel?.trim() && (
                        <span className="cc-btn-secondary px-3 py-1.5 rounded-lg text-[11px] font-medium">
                          {draft.welcomePopupSecondaryLabel}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* BRANDING & ACCESS */}
      {activeTab === 'branding' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
          <div className="cc-card rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="font-display text-sm font-bold flex items-center gap-2">
              <Globe className="w-4 h-4 text-[#A78BFA]" /> Site Identity & Localization
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="font-medium" style={{ color: 'var(--cc-muted)' }}>Platform Name</label>
                <input
                  value={draft.siteTitle}
                  onChange={(e) => setDraft((p) => ({ ...p, siteTitle: e.target.value }))}
                  className="cc-input w-full mt-1 h-9.5 px-3 rounded-xl"
                />
              </div>
              <div>
                <label className="font-medium" style={{ color: 'var(--cc-muted)' }}>Brand Tagline</label>
                <input
                  value={draft.tagline || ''}
                  onChange={(e) => setDraft((p) => ({ ...p, tagline: e.target.value }))}
                  className="cc-input w-full mt-1 h-9.5 px-3 rounded-xl"
                />
              </div>
              <div>
                <label className="font-medium" style={{ color: 'var(--cc-muted)' }}>Support Email</label>
                <input
                  type="email"
                  value={draft.contactEmail || ''}
                  onChange={(e) => setDraft((p) => ({ ...p, contactEmail: e.target.value }))}
                  placeholder="aahora@ahsanali.bond"
                  className="cc-input w-full mt-1 h-9.5 px-3 rounded-xl font-mono"
                />
              </div>
              <div>
                <label className="font-medium" style={{ color: 'var(--cc-muted)' }}>Support Phone / WhatsApp</label>
                <input
                  value={draft.supportPhone || ''}
                  onChange={(e) => setDraft((p) => ({ ...p, supportPhone: e.target.value }))}
                  className="cc-input w-full mt-1 h-9.5 px-3 rounded-xl font-mono"
                />
              </div>
              <div>
                <label className="font-medium" style={{ color: 'var(--cc-muted)' }}>Default Timezone</label>
                <input
                  value={draft.defaultTimezone || 'Asia/Karachi'}
                  onChange={(e) => setDraft((p) => ({ ...p, defaultTimezone: e.target.value }))}
                  className="cc-input w-full mt-1 h-9.5 px-3 rounded-xl font-mono"
                />
              </div>
              <div>
                <label className="font-medium" style={{ color: 'var(--cc-muted)' }}>Display Currency</label>
                <input
                  value={draft.currencyDisplay || 'USD / PKR'}
                  onChange={(e) => setDraft((p) => ({ ...p, currencyDisplay: e.target.value }))}
                  className="cc-input w-full mt-1 h-9.5 px-3 rounded-xl"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="font-medium" style={{ color: 'var(--cc-muted)' }}>Footer Copyright Text</label>
                <input
                  value={draft.footerCopyright || ''}
                  onChange={(e) => setDraft((p) => ({ ...p, footerCopyright: e.target.value }))}
                  placeholder={`© ${new Date().getFullYear()} AAHORA Technologies. All rights reserved.`}
                  className="cc-input w-full mt-1 h-9.5 px-3 rounded-xl"
                />
              </div>
            </div>

            <div className="cc-divider" />

            <div className="space-y-3">
              <div className="font-display text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--cc-muted)' }}>
                Social Links (Optional)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  value={draft.socialTwitter || ''}
                  onChange={(e) => setDraft((p) => ({ ...p, socialTwitter: e.target.value }))}
                  placeholder="https://x.com/..."
                  className="cc-input h-9 px-3 rounded-xl font-mono"
                />
                <input
                  value={draft.socialGithub || ''}
                  onChange={(e) => setDraft((p) => ({ ...p, socialGithub: e.target.value }))}
                  placeholder="https://github.com/..."
                  className="cc-input h-9 px-3 rounded-xl font-mono"
                />
                <input
                  value={draft.socialLinkedin || ''}
                  onChange={(e) => setDraft((p) => ({ ...p, socialLinkedin: e.target.value }))}
                  placeholder="https://linkedin.com/..."
                  className="cc-input h-9 px-3 rounded-xl font-mono"
                />
                <input
                  value={draft.socialYoutube || ''}
                  onChange={(e) => setDraft((p) => ({ ...p, socialYoutube: e.target.value }))}
                  placeholder="https://youtube.com/..."
                  className="cc-input h-9 px-3 rounded-xl font-mono"
                />
              </div>
            </div>
          </div>

          <div className="space-y-6">
            <div className="cc-card rounded-2xl p-5 sm:p-6 space-y-3">
              <div className="font-display text-sm font-bold flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-400" /> Access & Experience Controls
              </div>
              <ToggleRow
                title="Open User Registrations"
                description="Allow new visitors to create accounts from the login page."
                checked={draft.registrationOpen !== false}
                onChange={(v) => setDraft((p) => ({ ...p, registrationOpen: v }))}
                accent="emerald"
              />
              <ToggleRow
                title="Require Email OTP Verification"
                description="Verify emails with a 6-digit OTP before activating accounts."
                checked={draft.requireEmailVerification !== false}
                onChange={(v) => setDraft((p) => ({ ...p, requireEmailVerification: v }))}
              />
              <ToggleRow
                title="Allow Guest Tool Usage"
                description="Let visitors run free browser-first tools without signing in."
                checked={draft.allowGuestTools !== false}
                onChange={(v) => setDraft((p) => ({ ...p, allowGuestTools: v }))}
              />
              <ToggleRow
                title="Show Pricing in Navigation"
                description="Display Pricing plans link in the main site header."
                checked={draft.showPricingNav !== false}
                onChange={(v) => setDraft((p) => ({ ...p, showPricingNav: v }))}
              />
            </div>

            <div className="cc-card rounded-2xl p-5 sm:p-6 space-y-3.5">
              <div className="font-display text-sm font-bold flex items-center gap-2">
                <Cookie className="w-4 h-4 text-[#F09BCB]" /> Cookie Consent Banner
              </div>
              <ToggleRow
                title="Show Cookie Consent Notice"
                description="Display the floating privacy banner with Accept All, Reject Optional, and Customize Preferences controls."
                checked={Boolean(draft.cookieNoticeEnabled)}
                onChange={(v) => setDraft((p) => ({ ...p, cookieNoticeEnabled: v }))}
              />
              <div>
                <label className="font-medium" style={{ color: 'var(--cc-muted)' }}>
                  Cookie Banner Message
                </label>
                <textarea
                  value={draft.cookieNoticeText || ''}
                  onChange={(e) => setDraft((p) => ({ ...p, cookieNoticeText: e.target.value }))}
                  placeholder="AAHORA uses cookies and similar technologies to keep the platform running smoothly, improve your experience, understand website performance, and provide relevant features."
                  className="cc-input w-full mt-1 h-20 p-3 rounded-xl"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* POLICIES & EMAIL */}
      {activeTab === 'policies' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
          <div className="cc-card rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="font-display text-sm font-bold flex items-center gap-2">
              <FileText className="w-4 h-4 text-[#A78BFA]" /> Upload Limits & Legal Summaries
            </div>
            <div className="grid grid-cols-2 gap-3.5">
              <div>
                <label className="font-medium" style={{ color: 'var(--cc-muted)' }}>Global Max Upload (MB)</label>
                <input
                  type="number"
                  min={1}
                  max={2048}
                  value={draft.maxUploadMbGlobal ?? 250}
                  onChange={(e) => setDraft((p) => ({ ...p, maxUploadMbGlobal: Number(e.target.value) }))}
                  className="cc-input w-full mt-1 h-9.5 px-3 rounded-xl font-mono"
                />
              </div>
              <div>
                <label className="font-medium" style={{ color: 'var(--cc-muted)' }}>Log Retention (Days)</label>
                <input
                  type="number"
                  min={7}
                  max={3650}
                  value={draft.retentionDays ?? 90}
                  onChange={(e) => setDraft((p) => ({ ...p, retentionDays: Number(e.target.value) }))}
                  className="cc-input w-full mt-1 h-9.5 px-3 rounded-xl font-mono"
                />
              </div>
            </div>
            <div>
              <label className="font-medium" style={{ color: 'var(--cc-muted)' }}>Allowed File Extensions</label>
              <input
                value={draft.allowedFileTypes || ''}
                onChange={(e) => setDraft((p) => ({ ...p, allowedFileTypes: e.target.value }))}
                placeholder=".pdf,.png,.jpg,.webp,.json,.csv,.txt"
                className="cc-input w-full mt-1 h-9.5 px-3 rounded-xl font-mono"
              />
            </div>
            <div>
              <label className="font-medium" style={{ color: 'var(--cc-muted)' }}>Privacy Policy Summary</label>
              <textarea
                value={draft.privacySummary || ''}
                onChange={(e) => setDraft((p) => ({ ...p, privacySummary: e.target.value }))}
                className="cc-input w-full mt-1 h-20 p-3 rounded-xl"
              />
            </div>
            <div>
              <label className="font-medium" style={{ color: 'var(--cc-muted)' }}>Terms of Service Summary</label>
              <textarea
                value={draft.termsSummary || ''}
                onChange={(e) => setDraft((p) => ({ ...p, termsSummary: e.target.value }))}
                className="cc-input w-full mt-1 h-20 p-3 rounded-xl"
              />
            </div>
            <div>
              <label className="font-medium" style={{ color: 'var(--cc-muted)' }}>Cookie Policy Summary</label>
              <textarea
                value={draft.cookiePolicySummary || ''}
                onChange={(e) => setDraft((p) => ({ ...p, cookiePolicySummary: e.target.value }))}
                className="cc-input w-full mt-1 h-16 p-3 rounded-xl"
              />
            </div>
          </div>

          <div className="space-y-6">
            <div className="cc-card rounded-2xl p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-sm font-bold">Email System Diagnostic (Resend)</span>
                <StatusPill
                  label={overview.integrations.resendConfigured ? 'Connected' : 'Unconfigured'}
                  tone={overview.integrations.resendConfigured ? 'success' : 'warning'}
                />
              </div>
              <div className="cc-elevated rounded-xl p-3 space-y-1 text-[11px]">
                <div className="flex justify-between gap-2">
                  <span style={{ color: 'var(--cc-muted)' }}>Sender Identity</span>
                  <span className="font-mono truncate">{overview.integrations.resendFrom || 'Not set'}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span style={{ color: 'var(--cc-muted)' }}>App Base URL</span>
                  <span className="font-mono truncate">{overview.integrations.appUrl}</span>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="email"
                  value={testEmailAddr}
                  onChange={(e) => setTestEmailAddr(e.target.value)}
                  placeholder="Recipient email (defaults to admin)"
                  className="cc-input flex-1 min-w-[200px] h-9.5 px-3 rounded-xl font-mono"
                />
                <button
                  type="button"
                  disabled={testingEmail}
                  onClick={async () => {
                    setTestingEmail(true);
                    try {
                      const res = await api.adminTestResend(testEmailAddr.trim() || undefined);
                      onToast('success', res.message);
                    } catch (err) {
                      onToast('error', err instanceof Error ? err.message : 'Email test failed.');
                    } finally {
                      setTestingEmail(false);
                    }
                  }}
                  className="cc-btn-primary inline-flex items-center gap-1.5 px-4 h-9.5 rounded-xl font-semibold cursor-pointer disabled:opacity-60"
                >
                  <Send className="w-3.5 h-3.5" /> {testingEmail ? 'Sending...' : 'Send Test'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
