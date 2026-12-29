import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  Clock,
  Cookie,
  ExternalLink,
  Lock,
  Megaphone,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import {
  getCookieConsent,
  OPEN_COOKIE_PREFS_EVENT,
  saveCookieConsent,
} from '../lib/cookieConsent';
import type {
  AnnouncementItem,
  AnnouncementSeverity,
  AppRoute,
  DisplayFrequency,
  SiteSettingsConfig,
} from '../types/toolnova';
import { BrandLogo } from './BrandLogo';

export function safePublicHref(raw?: string): string {
  const val = (raw || '').trim();
  if (!val) return '';
  if (val.startsWith('#/') || val.startsWith('/')) return val;
  if (/^https?:\/\//i.test(val) || /^mailto:/i.test(val)) return val;
  return '';
}

export function safePublicImage(raw?: string): string {
  const val = (raw || '').trim();
  if (!val) return '';
  if (val.startsWith('/')) return val;
  if (/^https?:\/\//i.test(val)) return val;
  if (/^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(val)) return val;
  return '';
}

export function navigateWithHref(raw: string | undefined, onNavigate?: (r: AppRoute) => void) {
  const href = safePublicHref(raw);
  if (!href) return;
  if (href.startsWith('#/')) {
    window.location.hash = href;
    return;
  }
  if (href === '/' && onNavigate) {
    onNavigate({ page: 'home' });
    return;
  }
  if (href.startsWith('/') && onNavigate) {
    window.location.hash = `#${href}`;
    return;
  }
  window.open(href, '_blank', 'noopener,noreferrer');
}

function isFrequencyEligible(storageKey: string, frequency: DisplayFrequency): boolean {
  if (frequency === 'always') return true;
  try {
    if (frequency === 'once_session') {
      return sessionStorage.getItem(storageKey) !== '1';
    }
    const raw = localStorage.getItem(storageKey);
    if (!raw) return true;
    if (frequency === 'once_ever') return false;
    if (frequency === 'once_day') {
      const ts = Number(raw);
      return !Number.isFinite(ts) || Date.now() - ts > 86_400_000;
    }
  } catch {
    return true;
  }
  return true;
}

function markFrequencySeen(storageKey: string, frequency: DisplayFrequency) {
  if (frequency === 'always') return;
  try {
    if (frequency === 'once_session') {
      sessionStorage.setItem(storageKey, '1');
    } else if (frequency === 'once_day') {
      localStorage.setItem(storageKey, String(Date.now()));
    } else if (frequency === 'once_ever') {
      localStorage.setItem(storageKey, '1');
    }
  } catch {
    // ignore storage quota errors
  }
}

export function MaintenanceScreen({
  settings,
  onNavigate,
}: {
  settings?: Partial<SiteSettingsConfig>;
  onNavigate: (r: AppRoute) => void;
}) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const etaMs = settings?.maintenanceEta ? new Date(settings.maintenanceEta).getTime() : NaN;
  const showCountdown = settings?.maintenanceShowCountdown !== false && Number.isFinite(etaMs) && etaMs > nowMs;

  useEffect(() => {
    if (!Number.isFinite(etaMs) || etaMs <= Date.now()) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [etaMs]);

  const countdown = useMemo(() => {
    if (!showCountdown) return null;
    const diff = Math.max(0, Math.floor((etaMs - nowMs) / 1000));
    const days = Math.floor(diff / 86400);
    const hours = Math.floor((diff % 86400) / 3600);
    const mins = Math.floor((diff % 3600) / 60);
    const secs = diff % 60;
    return { days, hours, mins, secs };
  }, [etaMs, nowMs, showCountdown]);

  const title = settings?.maintenanceTitle?.trim() || "We're upgrading AAHORA";
  const message =
    settings?.maintenanceMessage?.trim() ||
    'We are performing scheduled infrastructure maintenance to deliver faster tools and improved reliability. Everything will be back online shortly.';
  const imgUrl = safePublicImage(settings?.maintenanceImageUrl);
  const ctaLabel = settings?.maintenanceCtaLabel?.trim() || 'Contact Support';
  const ctaUrl = safePublicHref(settings?.maintenanceCtaUrl) || (settings?.contactEmail ? `mailto:${settings.contactEmail}` : '');

  return (
    <div className="min-h-screen w-full bg-[var(--aa-bg)] text-[var(--aa-text)] relative overflow-hidden flex flex-col items-center justify-center px-5 py-12">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            'radial-gradient(ellipse 70% 50% at 50% 0%, rgba(118,84,246,0.22), transparent 65%), radial-gradient(ellipse 40% 35% at 85% 90%, rgba(240,155,203,0.12), transparent 70%)',
        }}
      />

      <div className="relative z-10 w-full max-w-xl aa-card aa-card-rim rounded-3xl p-7 sm:p-10 text-center space-y-6 aa-animate-in">
        <div className="flex items-center justify-center">
          <BrandLogo size="md" />
        </div>

        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-700 dark:text-amber-400 text-[11px] font-semibold uppercase tracking-wider">
          <Wrench className="w-3.5 h-3.5" />
          Scheduled Maintenance
        </div>

        {imgUrl && (
          <div className="rounded-2xl overflow-hidden border border-[var(--aa-border)] max-h-52">
            <img src={imgUrl} alt="Maintenance banner" className="w-full h-full object-cover" />
          </div>
        )}

        <div className="space-y-2.5">
          <h1 className="font-display text-2xl sm:text-4xl font-bold tracking-tight">
            {title}
          </h1>
          <p className="text-sm sm:text-base text-[var(--aa-muted)] leading-relaxed max-w-lg mx-auto">
            {message}
          </p>
        </div>

        {countdown && (
          <div className="space-y-2 pt-1">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-[var(--aa-subtle)]">
              <Clock className="w-3.5 h-3.5 text-[var(--aa-primary)]" /> Estimated return in
            </div>
            <div className="grid grid-cols-4 gap-2.5 max-w-sm mx-auto">
              {[
                { label: 'Days', value: countdown.days },
                { label: 'Hours', value: countdown.hours },
                { label: 'Mins', value: countdown.mins },
                { label: 'Secs', value: countdown.secs },
              ].map((u) => (
                <div
                  key={u.label}
                  className="rounded-2xl py-3 px-2 bg-[var(--aa-bg-secondary)] border border-[var(--aa-border)]"
                >
                  <div className="font-mono text-2xl font-bold tabular-nums text-[var(--aa-text)]">
                    {String(u.value).padStart(2, '0')}
                  </div>
                  <div className="text-[10px] uppercase tracking-wider text-[var(--aa-subtle)] mt-0.5">
                    {u.label}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="aa-divider" />

        <div className="flex flex-wrap items-center justify-center gap-3">
          {ctaUrl && (
            <button
              type="button"
              onClick={() => navigateWithHref(ctaUrl, onNavigate)}
              className="aa-btn-primary px-5 h-10 rounded-xl text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              {ctaLabel}
              <ExternalLink className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate({ page: 'admin', tab: 'settings' })}
            className="aa-btn-secondary px-4 h-10 rounded-xl text-sm font-medium inline-flex items-center gap-2 cursor-pointer"
          >
            <Lock className="w-3.5 h-3.5 text-[var(--aa-primary)]" />
            Admin Access
          </button>
        </div>

        <p className="text-[11px] text-[var(--aa-subtle)]">
          {settings?.footerCopyright || `© ${new Date().getFullYear()} AAHORA Technologies. All rights reserved.`}
        </p>
      </div>
    </div>
  );
}

export function AdminMaintenanceStrip({ onOpenSettings }: { onOpenSettings: () => void }) {
  return (
    <div className="bg-amber-500/15 border-b border-amber-500/30 text-amber-900 dark:text-amber-300 text-xs px-4 py-2 flex flex-wrap items-center justify-center gap-3">
      <span className="inline-flex items-center gap-1.5 font-medium">
        <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
        Maintenance Mode is ON — Public visitors see the maintenance screen. Only admins can browse the site.
      </span>
      <button
        type="button"
        onClick={onOpenSettings}
        className="px-2.5 py-0.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-950 dark:text-amber-200 font-semibold cursor-pointer"
      >
        Open Website Settings
      </button>
    </div>
  );
}

function toneStyles(tone: AnnouncementSeverity = 'info') {
  switch (tone) {
    case 'promo':
      return 'bg-gradient-to-r from-[#7654F6] via-[#8B5CF6] to-[#EC4899] text-white';
    case 'maintenance':
      return 'bg-amber-500/18 border-b border-amber-500/35 text-amber-950 dark:text-amber-200';
    case 'update':
      return 'bg-[#7654F6]/16 border-b border-[#7654F6]/35 text-[var(--aa-text)]';
    default:
      return 'bg-[var(--aa-elevated)] border-b border-[var(--aa-border-strong)] text-[var(--aa-text)]';
  }
}

export function TopAnnouncementBar({
  settings,
  announcements,
  onNavigate,
}: {
  settings?: Partial<SiteSettingsConfig>;
  announcements: AnnouncementItem[];
  onNavigate: (r: AppRoute) => void;
}) {
  const bannerItem = useMemo(() => {
    if (settings?.topBarEnabled && settings.topBarMessage?.trim()) {
      return {
        key: `topbar-${settings.topBarMessage.slice(0, 24)}`,
        badge: '',
        text: settings.topBarMessage.trim(),
        tone: (settings.topBarTone || 'info') as AnnouncementSeverity,
        ctaLabel: settings.topBarCtaLabel?.trim() || '',
        ctaUrl: safePublicHref(settings.topBarCtaUrl),
        dismissible: settings.topBarDismissible !== false,
        imageUrl: '',
      };
    }
    const ann = announcements.find(
      (a) => a.active !== false && (a.displayType === 'banner' || a.displayType === 'both' || !a.displayType)
    );
    if (!ann) return null;
    return {
      key: `ann-bar-${ann.id}`,
      badge: ann.badgeLabel || '',
      text: ann.title,
      tone: ann.severity,
      ctaLabel: ann.ctaLabel || '',
      ctaUrl: safePublicHref(ann.ctaUrl),
      dismissible: ann.dismissible !== false,
      imageUrl: safePublicImage(ann.imageUrl),
    };
  }, [settings, announcements]);

  const [dismissedKey, setDismissedKey] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem('aahora-dismissed-bar');
    } catch {
      return null;
    }
  });

  if (!bannerItem || dismissedKey === bannerItem.key) return null;

  return (
    <div className={`relative z-50 px-4 py-2 text-xs ${toneStyles(bannerItem.tone)}`}>
      <div className="max-w-[1280px] mx-auto flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 pr-7">
        {bannerItem.imageUrl ? (
          <img src={bannerItem.imageUrl} alt="" className="w-5 h-5 rounded object-cover shrink-0" />
        ) : (
          <Megaphone className="w-3.5 h-3.5 shrink-0 opacity-90" />
        )}
        {bannerItem.badge && (
          <span className="px-1.5 py-0.5 rounded bg-black/25 text-[10px] font-bold uppercase tracking-wider">
            {bannerItem.badge}
          </span>
        )}
        <span className="font-medium text-center">{bannerItem.text}</span>
        {bannerItem.ctaLabel && bannerItem.ctaUrl && (
          <button
            type="button"
            onClick={() => navigateWithHref(bannerItem.ctaUrl, onNavigate)}
            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/18 hover:bg-white/28 font-semibold cursor-pointer transition-colors"
          >
            {bannerItem.ctaLabel}
            <ArrowRight className="w-3 h-3" />
          </button>
        )}
      </div>
      {bannerItem.dismissible && (
        <button
          type="button"
          aria-label="Dismiss announcement"
          onClick={() => {
            setDismissedKey(bannerItem.key);
            try {
              sessionStorage.setItem('aahora-dismissed-bar', bannerItem.key);
            } catch {
              // ignore
            }
          }}
          className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-md hover:bg-black/15 opacity-80 hover:opacity-100 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}

interface ActivePopupConfig {
  storageKey: string;
  badge?: string;
  title: string;
  body: string;
  imageUrl?: string;
  ctaLabel?: string;
  ctaUrl?: string;
  secondaryLabel?: string;
  secondaryUrl?: string;
  delaySeconds: number;
  frequency: DisplayFrequency;
  dismissible: boolean;
}

export function OpeningPopupModal({
  settings,
  announcements,
  onNavigate,
}: {
  settings?: Partial<SiteSettingsConfig>;
  announcements: AnnouncementItem[];
  onNavigate: (r: AppRoute) => void;
}) {
  const activePopup: ActivePopupConfig | null = useMemo(() => {
    const popupAnn = announcements.find(
      (a) => a.active !== false && (a.displayType === 'popup' || a.displayType === 'both')
    );
    if (popupAnn) {
      return {
        storageKey: `aahora-popup-ann-${popupAnn.id}`,
        badge: popupAnn.badgeLabel || popupAnn.severity.toUpperCase(),
        title: popupAnn.title,
        body: popupAnn.body,
        imageUrl: safePublicImage(popupAnn.imageUrl),
        ctaLabel: popupAnn.ctaLabel,
        ctaUrl: safePublicHref(popupAnn.ctaUrl),
        secondaryLabel: popupAnn.secondaryCtaLabel,
        secondaryUrl: safePublicHref(popupAnn.secondaryCtaUrl),
        delaySeconds: Math.max(0, Math.min(60, popupAnn.delaySeconds ?? 2)),
        frequency: popupAnn.frequency || 'once_session',
        dismissible: popupAnn.dismissible !== false,
      };
    }

    if (settings?.welcomePopupEnabled && settings.welcomePopupTitle?.trim()) {
      return {
        storageKey: `aahora-welcome-popup-${settings.welcomePopupTitle.trim().slice(0, 24)}`,
        badge: settings.welcomePopupBadge?.trim() || 'WELCOME',
        title: settings.welcomePopupTitle.trim(),
        body: settings.welcomePopupMessage?.trim() || '',
        imageUrl: safePublicImage(settings.welcomePopupImageUrl),
        ctaLabel: settings.welcomePopupCtaLabel?.trim(),
        ctaUrl: safePublicHref(settings.welcomePopupCtaUrl),
        secondaryLabel: settings.welcomePopupSecondaryLabel?.trim(),
        secondaryUrl: safePublicHref(settings.welcomePopupSecondaryUrl),
        delaySeconds: Math.max(0, Math.min(60, settings.welcomePopupDelaySeconds ?? 2)),
        frequency: settings.welcomePopupFrequency || 'once_session',
        dismissible: settings.welcomePopupDismissible !== false,
      };
    }
    return null;
  }, [settings, announcements]);

  const [visible, setVisible] = useState(false);

  useEffect(() => {
    setVisible(false);
    if (!activePopup) return;
    if (!isFrequencyEligible(activePopup.storageKey, activePopup.frequency)) return;
    const timer = window.setTimeout(() => {
      setVisible(true);
      markFrequencySeen(activePopup.storageKey, activePopup.frequency);
    }, activePopup.delaySeconds * 1000);
    return () => window.clearTimeout(timer);
  }, [activePopup?.storageKey, activePopup?.delaySeconds, activePopup?.frequency]);

  useEffect(() => {
    if (!visible || !activePopup?.dismissible) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setVisible(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [visible, activePopup?.dismissible]);

  if (!activePopup || !visible) return null;

  const close = () => {
    if (activePopup.dismissible) setVisible(false);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={activePopup.title}
      className="fixed inset-0 z-[100] bg-black/72 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={close}
    >
      <div
        className="w-full max-w-lg rounded-3xl overflow-hidden aa-card aa-card-rim aa-popover-in shadow-2xl relative"
        onClick={(e) => e.stopPropagation()}
      >
        {activePopup.dismissible && (
          <button
            type="button"
            aria-label="Close popup"
            onClick={close}
            className="absolute right-3.5 top-3.5 z-10 w-8 h-8 rounded-full bg-black/50 hover:bg-black/70 text-white inline-flex items-center justify-center cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        )}

        {activePopup.imageUrl && (
          <div className="w-full h-48 sm:h-56 overflow-hidden bg-[var(--aa-bg-secondary)]">
            <img
              src={activePopup.imageUrl}
              alt={activePopup.title}
              className="w-full h-full object-cover"
            />
          </div>
        )}

        <div className="p-6 sm:p-7 space-y-4">
          {activePopup.badge && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#7654F6]/15 border border-[#7654F6]/30 text-[#A78BFA] text-[10px] font-bold uppercase tracking-wider">
              <Sparkles className="w-3 h-3" />
              {activePopup.badge}
            </span>
          )}

          <div className="space-y-2">
            <h2 className="font-display text-xl sm:text-2xl font-bold text-[var(--aa-text)] leading-snug">
              {activePopup.title}
            </h2>
            {activePopup.body && (
              <p className="text-sm text-[var(--aa-muted)] leading-relaxed">
                {activePopup.body}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-2">
            {activePopup.ctaLabel && activePopup.ctaUrl && (
              <button
                type="button"
                onClick={() => {
                  setVisible(false);
                  navigateWithHref(activePopup.ctaUrl, onNavigate);
                }}
                className="aa-btn-primary px-5 h-10 rounded-xl text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                {activePopup.ctaLabel}
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
            {activePopup.secondaryLabel && activePopup.secondaryUrl && (
              <button
                type="button"
                onClick={() => {
                  setVisible(false);
                  navigateWithHref(activePopup.secondaryUrl, onNavigate);
                }}
                className="aa-btn-secondary px-4 h-10 rounded-xl text-sm font-medium cursor-pointer"
              >
                {activePopup.secondaryLabel}
              </button>
            )}
            {activePopup.dismissible && !activePopup.secondaryLabel && (
              <button
                type="button"
                onClick={close}
                className="px-4 h-10 rounded-xl text-sm font-medium text-[var(--aa-muted)] hover:text-[var(--aa-text)] cursor-pointer"
              >
                Maybe later
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

const DEFAULT_COOKIE_BODY =
  'AAHORA uses cookies and similar technologies to keep the platform running smoothly, improve your experience, understand website performance, and provide relevant features. You can accept all cookies, reject optional cookies, or customize your preferences at any time.';

function cleanCookieBody(raw?: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return DEFAULT_COOKIE_BODY;
  // Strip duplicated heading if entered inside the admin message field
  const withoutTitle = trimmed.replace(/^your privacy matters to us[\s:.—\-–]*/i, '').trim();
  return withoutTitle || DEFAULT_COOKIE_BODY;
}

const COOKIE_CATEGORIES: Array<{
  key: 'essential' | 'analytics' | 'functional' | 'marketing';
  title: string;
  description: string;
  locked?: boolean;
}> = [
  {
    key: 'essential',
    title: 'Essential Cookies',
    description: 'Required for core website functionality, security, and account access.',
    locked: true,
  },
  {
    key: 'analytics',
    title: 'Analytics Cookies',
    description: 'Help us understand how visitors use AAHORA and improve our services.',
  },
  {
    key: 'functional',
    title: 'Functional Cookies',
    description: 'Remember your preferences and settings for a more personalized experience.',
  },
  {
    key: 'marketing',
    title: 'Marketing Cookies',
    description: 'Help measure promotional campaigns and deliver relevant content, where enabled.',
  },
];

export function CookieNoticeBar({
  settings,
  onNavigate,
}: {
  settings?: Partial<SiteSettingsConfig>;
  onNavigate: (r: AppRoute) => void;
}) {
  const [hasSaved, setHasSaved] = useState<boolean>(() => Boolean(getCookieConsent()));
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [analytics, setAnalytics] = useState<boolean>(() => Boolean(getCookieConsent()?.analytics));
  const [functional, setFunctional] = useState<boolean>(() => Boolean(getCookieConsent()?.functional ?? true));
  const [marketing, setMarketing] = useState<boolean>(() => Boolean(getCookieConsent()?.marketing));

  useEffect(() => {
    const handleOpen = () => {
      const existing = getCookieConsent();
      setAnalytics(Boolean(existing?.analytics));
      setFunctional(existing ? existing.functional : true);
      setMarketing(Boolean(existing?.marketing));
      setPrefsOpen(true);
    };
    window.addEventListener(OPEN_COOKIE_PREFS_EVENT, handleOpen);
    return () => window.removeEventListener(OPEN_COOKIE_PREFS_EVENT, handleOpen);
  }, []);

  const applyChoice = (next: { analytics: boolean; functional: boolean; marketing: boolean }) => {
    saveCookieConsent(next);
    setAnalytics(next.analytics);
    setFunctional(next.functional);
    setMarketing(next.marketing);
    setHasSaved(true);
    setPrefsOpen(false);
  };

  useEffect(() => {
    if (!prefsOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPrefsOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [prefsOpen]);

  const showBanner = Boolean(settings?.cookieNoticeEnabled) && !hasSaved && !prefsOpen;
  if (!showBanner && !prefsOpen) return null;

  const descriptionText = cleanCookieBody(settings?.cookieNoticeText);

  return (
    <>
      {showBanner && (
        <div
          role="dialog"
          aria-live="polite"
          aria-label="Cookie consent notice"
          className="fixed bottom-3 inset-x-3 sm:bottom-6 sm:inset-x-6 z-[90] flex justify-center pointer-events-none"
        >
          <div className="pointer-events-auto w-full max-w-4xl max-h-[75vh] overflow-y-auto rounded-2xl border border-[var(--aa-border-strong)] bg-[var(--aa-surface)]/95 backdrop-blur-xl shadow-[0_24px_64px_-16px_rgba(0,0,0,0.68)] aa-animate-in">
            <div className="h-[2px] w-full bg-gradient-to-r from-[#7654F6] via-[#A78BFA] to-[#F09BCB]" />
            <div className="p-4 sm:p-6 space-y-3.5 sm:space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
                <div className="flex items-start gap-3.5 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-[#7654F6]/15 border border-[#7654F6]/30 text-[var(--aa-primary)] flex items-center justify-center shrink-0 mt-0.5">
                    <Cookie className="w-5 h-5" />
                  </div>
                  <div className="space-y-1.5 min-w-0">
                    <h2 className="font-display text-base font-bold text-[var(--aa-text)] tracking-tight">
                      Your Privacy Matters to Us
                    </h2>
                    <p className="text-xs sm:text-[13px] text-[var(--aa-muted)] leading-relaxed max-w-2xl">
                      {descriptionText}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap lg:flex-nowrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => applyChoice({ analytics: true, functional: true, marketing: true })}
                    className="aa-btn-primary px-4 h-9.5 rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Accept All
                  </button>
                  <button
                    type="button"
                    onClick={() => applyChoice({ analytics: false, functional: false, marketing: false })}
                    className="aa-btn-secondary px-4 h-9.5 rounded-xl text-xs font-medium whitespace-nowrap cursor-pointer"
                  >
                    Reject Optional
                  </button>
                  <button
                    type="button"
                    onClick={() => setPrefsOpen(true)}
                    className="px-3.5 h-9.5 rounded-xl border border-[var(--aa-border-strong)] hover:bg-[var(--aa-hover)] text-[var(--aa-text)] text-xs font-medium whitespace-nowrap cursor-pointer inline-flex items-center gap-1.5 transition-colors"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5 text-[#A78BFA]" />
                    Customize Preferences
                  </button>
                </div>
              </div>

              <div className="aa-divider" />

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--aa-subtle)]">
                <span>Essential cookies remain active to keep AAHORA secure and functional.</span>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => onNavigate({ page: 'cookies' })}
                    className="text-[var(--aa-primary)] hover:underline font-medium cursor-pointer"
                  >
                    Cookie Policy
                  </button>
                  <span aria-hidden="true" className="opacity-40">|</span>
                  <button
                    type="button"
                    onClick={() => onNavigate({ page: 'privacy' })}
                    className="text-[var(--aa-primary)] hover:underline font-medium cursor-pointer"
                  >
                    Privacy Policy
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {prefsOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Cookie preferences"
          className="fixed inset-0 z-[110] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setPrefsOpen(false)}
        >
          <div
            className="w-full max-w-xl rounded-3xl overflow-hidden aa-card aa-card-rim aa-popover-in shadow-2xl max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-[2px] w-full bg-gradient-to-r from-[#7654F6] via-[#A78BFA] to-[#F09BCB] shrink-0" />

            <div className="px-6 py-5 border-b border-[var(--aa-border)] flex items-start justify-between gap-4 shrink-0">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#7654F6]/15 border border-[#7654F6]/30 text-[#A78BFA] flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-display text-lg font-bold text-[var(--aa-text)]">
                    Your Privacy Matters to Us
                  </h2>
                  <p className="text-xs text-[var(--aa-muted)] mt-0.5 leading-relaxed">
                    Choose which optional cookie categories AAHORA may use. You can update these settings anytime from the footer.
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close cookie preferences"
                onClick={() => setPrefsOpen(false)}
                className="w-8 h-8 rounded-lg hover:bg-[var(--aa-hover)] text-[var(--aa-muted)] hover:text-[var(--aa-text)] inline-flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-3 overflow-y-auto">
              {COOKIE_CATEGORIES.map((cat) => {
                const checked =
                  cat.key === 'essential'
                    ? true
                    : cat.key === 'analytics'
                      ? analytics
                      : cat.key === 'functional'
                        ? functional
                        : marketing;

                const toggle = () => {
                  if (cat.locked) return;
                  if (cat.key === 'analytics') setAnalytics((v) => !v);
                  if (cat.key === 'functional') setFunctional((v) => !v);
                  if (cat.key === 'marketing') setMarketing((v) => !v);
                };

                return (
                  <div
                    key={cat.key}
                    className="rounded-2xl border border-[var(--aa-border)] bg-[var(--aa-bg-secondary)]/75 p-4 flex items-start justify-between gap-4"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-display text-sm font-semibold text-[var(--aa-text)]">
                          {cat.title}
                        </span>
                        {cat.locked && (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-[10px] font-semibold uppercase tracking-wider">
                            Always On
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[var(--aa-muted)] leading-relaxed">
                        {cat.description}
                      </p>
                    </div>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={checked}
                      aria-label={cat.title}
                      disabled={cat.locked}
                      onClick={toggle}
                      className={`relative w-11 h-6 rounded-full shrink-0 mt-0.5 transition-colors ${
                        cat.locked ? 'bg-emerald-500/75 cursor-not-allowed opacity-85' : checked ? 'bg-[#7654F6] cursor-pointer' : 'bg-slate-600/55 cursor-pointer'
                      }`}
                    >
                      <span
                        className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                          checked ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="px-6 py-4 border-t border-[var(--aa-border)] bg-[var(--aa-bg-secondary)]/55 space-y-3 shrink-0">
              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => applyChoice({ analytics: false, functional: false, marketing: false })}
                  className="aa-btn-secondary px-4 h-9.5 rounded-xl text-xs font-medium cursor-pointer"
                >
                  Reject Optional
                </button>
                <button
                  type="button"
                  onClick={() => applyChoice({ analytics, functional, marketing })}
                  className="px-4 h-9.5 rounded-xl border border-[#7654F6]/45 bg-[#7654F6]/15 hover:bg-[#7654F6]/25 text-[var(--aa-primary)] text-xs font-semibold cursor-pointer transition-colors"
                >
                  Save Preferences
                </button>
                <button
                  type="button"
                  onClick={() => applyChoice({ analytics: true, functional: true, marketing: true })}
                  className="aa-btn-primary px-4 h-9.5 rounded-xl text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5"
                >
                  <Check className="w-3.5 h-3.5" />
                  Accept All
                </button>
              </div>
              <div className="flex items-center justify-center gap-2.5 text-[11px] text-[var(--aa-subtle)]">
                <button
                  type="button"
                  onClick={() => {
                    setPrefsOpen(false);
                    onNavigate({ page: 'cookies' });
                  }}
                  className="text-[var(--aa-primary)] hover:underline font-medium cursor-pointer"
                >
                  Cookie Policy
                </button>
                <span aria-hidden="true" className="opacity-40">|</span>
                <button
                  type="button"
                  onClick={() => {
                    setPrefsOpen(false);
                    onNavigate({ page: 'privacy' });
                  }}
                  className="text-[var(--aa-primary)] hover:underline font-medium cursor-pointer"
                >
                  Privacy Policy
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
