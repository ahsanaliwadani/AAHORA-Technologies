import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ExternalLink,
  Eye,
  Moon,
  Rocket,
  Sun,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { OPEN_COOKIE_PREFS_EVENT } from '../lib/cookieConsent';
import type { AppRoute, SiteSettingsConfig } from '../types/toolnova';
import { BrandEmblem, BrandLogo } from './BrandLogo';
import { navigateWithHref, safePublicHref, safePublicImage } from './SiteOverlays';

const DEFAULT_HIGHLIGHTS = [
  'PDF Studio — Edit, merge, annotate, and export documents in seconds',
  'Local AI Image Tools — Private on-device background removal & editing',
  'Developer & SEO Suite — Formatters, inspectors, QR & data converters',
];

function computeCountdown(targetIso: string | null | undefined, nowMs: number) {
  if (!targetIso) return null;
  const targetMs = new Date(targetIso).getTime();
  if (!Number.isFinite(targetMs)) return null;
  const diffSec = Math.floor((targetMs - nowMs) / 1000);
  if (diffSec <= 0) return { expired: true, days: 0, hours: 0, mins: 0, secs: 0, targetMs };
  return {
    expired: false,
    days: Math.floor(diffSec / 86400),
    hours: Math.floor((diffSec % 86400) / 3600),
    mins: Math.floor((diffSec % 3600) / 60),
    secs: diffSec % 60,
    targetMs,
  };
}

function formatLaunchDate(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  try {
    return d.toLocaleString(undefined, {
      dateStyle: 'long',
      timeStyle: 'short',
    });
  } catch {
    return d.toUTCString();
  }
}

interface ComingSoonScreenProps {
  settings?: Partial<SiteSettingsConfig>;
  onNavigate?: (r: AppRoute) => void;
  onPreviewWebsite?: () => void;
  onAutoLaunch?: (launchAtIso: string) => void;
  serverClockOffsetMs?: number;
  theme?: 'dark' | 'light';
  onToggleTheme?: () => void;
  previewMode?: boolean;
  onClosePreview?: () => void;
}

export function ComingSoonScreen({
  settings,
  onNavigate,
  onPreviewWebsite,
  onAutoLaunch,
  serverClockOffsetMs = 0,
  theme,
  onToggleTheme,
  previewMode = false,
  onClosePreview,
}: ComingSoonScreenProps) {
  const [nowMs, setNowMs] = useState(() => Date.now() + serverClockOffsetMs);
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [status, setStatus] = useState<{ tone: 'success' | 'error'; message: string } | null>(null);
  const autoLaunchedForRef = useRef<string | null>(null);

  const launchAtIso = settings?.comingSoonLaunchAt || null;
  const showCountdown = Boolean(launchAtIso) && (settings?.comingSoonShowCountdown !== false || Boolean(onAutoLaunch));

  useEffect(() => {
    setNowMs(Date.now() + serverClockOffsetMs);
  }, [serverClockOffsetMs]);

  useEffect(() => {
    if (!showCountdown) return;
    const id = window.setInterval(() => setNowMs(Date.now() + serverClockOffsetMs), 500);
    return () => window.clearInterval(id);
  }, [showCountdown, serverClockOffsetMs]);

  useEffect(() => {
    if (!previewMode) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClosePreview?.();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [previewMode, onClosePreview]);

  const countdown = useMemo(
    () => (showCountdown ? computeCountdown(launchAtIso, nowMs) : null),
    [showCountdown, launchAtIso, nowMs]
  );

  const renderCountdown = Boolean(countdown) && settings?.comingSoonShowCountdown !== false;
  const isFinalCountdown = Boolean(
    countdown && !countdown.expired && countdown.days === 0 && countdown.hours === 0 && countdown.mins === 0 && countdown.secs <= 10
  );

  useEffect(() => {
    if (previewMode || !onAutoLaunch || !launchAtIso || !countdown?.expired) return;
    if (autoLaunchedForRef.current === launchAtIso) return;
    autoLaunchedForRef.current = launchAtIso;
    onAutoLaunch(launchAtIso);
  }, [previewMode, onAutoLaunch, launchAtIso, countdown?.expired]);

  const badge = settings?.comingSoonBadge?.trim() || 'Pre-Launch Edition';
  const title = settings?.comingSoonTitle?.trim() || 'Something extraordinary is launching soon.';
  const message =
    settings?.comingSoonMessage?.trim() ||
    'We are putting the finishing touches on AAHORA — a refined workspace bringing 80+ PDF, developer, image, SEO, and productivity tools together under one roof.';
  const posterImg = safePublicImage(settings?.comingSoonImageUrl);
  const showWaitlist = settings?.comingSoonShowWaitlist !== false;
  const allowPreview = settings?.comingSoonAllowPreview !== false;
  const waitlistBtnLabel = settings?.comingSoonWaitlistButtonLabel?.trim() || 'Notify Me';
  const ctaLabel = settings?.comingSoonCtaLabel?.trim() || '';
  const ctaUrl = safePublicHref(settings?.comingSoonCtaUrl);
  const contactEmail = settings?.contactEmail?.trim() || 'aahora@ahsanali.bond';
  const rawHighlights = Array.isArray(settings?.comingSoonHighlights)
    ? settings!.comingSoonHighlights.map((h) => h.trim()).filter(Boolean)
    : [];
  const highlights = (rawHighlights.length > 0 ? rawHighlights : DEFAULT_HIGHLIGHTS).slice(0, 3);
  const launchDateFormatted = formatLaunchDate(launchAtIso);

  const socialLinks = [
    { label: 'Twitter / X', href: safePublicHref(settings?.socialTwitter) },
    { label: 'GitHub', href: safePublicHref(settings?.socialGithub) },
    { label: 'LinkedIn', href: safePublicHref(settings?.socialLinkedin) },
    { label: 'YouTube', href: safePublicHref(settings?.socialYoutube) },
  ].filter((s) => Boolean(s.href));

  const handleSubscribe = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = email.trim();
    if (!cleaned || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned)) {
      setStatus({ tone: 'error', message: 'Please enter a valid email address.' });
      return;
    }
    if (previewMode) {
      setStatus({
        tone: 'success',
        message:
          settings?.comingSoonWaitlistSuccessMessage?.trim() ||
          'Preview mode: this email would be saved to your Launch Waitlist.',
      });
      setEmail('');
      return;
    }
    setSubmitting(true);
    setStatus(null);
    try {
      const res = await api.subscribeWaitlist(cleaned, 'coming_soon');
      setStatus({ tone: 'success', message: res.message });
      if (!res.alreadySubscribed) setEmail('');
    } catch (err) {
      setStatus({
        tone: 'error',
        message: err instanceof Error ? err.message : 'Unable to save your email right now.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const screenContent = (
    <div
      className={`${
        previewMode ? 'fixed inset-0 z-[200] overflow-y-auto' : 'relative min-h-screen'
      } w-full bg-[#FAF9FD] dark:bg-[#090811] text-[#0F0D1A] dark:text-[#F8F7FF] flex flex-col`}
      role={previewMode ? 'dialog' : undefined}
      aria-modal={previewMode ? true : undefined}
      aria-label={previewMode ? 'Coming Soon full preview' : undefined}
    >
      {/* Atmospheric Launch Poster Backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 dark:hidden"
        style={{
          background:
            'radial-gradient(ellipse 68% 48% at 50% -6%, rgba(118,84,246,0.16), transparent 65%), radial-gradient(ellipse 46% 36% at 88% 92%, rgba(240,155,203,0.16), transparent 70%), radial-gradient(ellipse 38% 30% at 10% 82%, rgba(167,139,250,0.12), transparent 70%)',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 hidden dark:block"
        style={{
          background:
            'radial-gradient(ellipse 72% 52% at 50% -8%, rgba(118,84,246,0.34), transparent 64%), radial-gradient(ellipse 48% 38% at 88% 92%, rgba(240,155,203,0.17), transparent 70%), radial-gradient(ellipse 42% 34% at 10% 82%, rgba(167,139,250,0.13), transparent 70%)',
        }}
      />
      {/* Subtle Architectural Poster Frame Grid */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 opacity-[0.035] dark:opacity-[0.06]"
        style={{
          backgroundImage:
            'linear-gradient(to right, currentColor 1px, transparent 1px), linear-gradient(to bottom, currentColor 1px, transparent 1px)',
          backgroundSize: '72px 72px',
          maskImage: 'radial-gradient(ellipse 80% 70% at 50% 40%, black 25%, transparent 80%)',
          WebkitMaskImage: 'radial-gradient(ellipse 80% 70% at 50% 40%, black 25%, transparent 80%)',
        }}
      />

      {/* Top Bar (no Admin Access button exposed publicly) */}
      <header className="relative z-10 w-full max-w-6xl mx-auto px-5 sm:px-8 pt-6 pb-4 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <BrandLogo size="sm" />
        </div>

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {allowPreview && onPreviewWebsite && !previewMode && (
            <button
              type="button"
              onClick={onPreviewWebsite}
              className="inline-flex items-center gap-1.5 px-3.5 h-9 rounded-lg border border-black/[0.1] dark:border-white/[0.12] bg-white/60 dark:bg-white/[0.04] hover:bg-white dark:hover:bg-white/[0.08] text-xs font-medium text-[#1D1833] dark:text-[#EDEAF9] transition-colors cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5 text-[#7654F6] dark:text-[#A78BFA]" />
              <span>Preview Website</span>
            </button>
          )}
          {onToggleTheme && (
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="w-9 h-9 rounded-lg inline-flex items-center justify-center text-[#5A5470] hover:text-[#0F0D1A] dark:text-[#A9A2C4] dark:hover:text-[#F8F7FF] hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          )}
          {previewMode && onClosePreview && (
            <button
              type="button"
              onClick={onClosePreview}
              className="inline-flex items-center gap-1.5 px-3.5 h-9 rounded-lg bg-[#7654F6] hover:bg-[#6542EE] text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              Close Preview
            </button>
          )}
        </div>
      </header>

      {/* Main Poster Body */}
      <main className="relative z-10 flex-1 w-full max-w-5xl mx-auto px-5 sm:px-8 py-6 sm:py-12 flex flex-col items-center justify-center text-center">
        {/* Prominent Centered AAHORA Brand Emblem */}
        <div className="mb-7 flex items-center justify-center">
          <BrandEmblem className="w-24 h-24 sm:w-28 sm:h-28" alt="AAHORA Technologies" />
        </div>

        {/* Quiet Unboxed Kicker */}
        <div className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-xs sm:text-[13px] font-medium text-[#5B3FE0] dark:text-[#A78BFA] tracking-wide mb-4">
          <span>{badge}</span>
          <span aria-hidden="true" className="text-[#8E87A8] dark:text-[#615A7C]">·</span>
          <span className="text-[#625B7A] dark:text-[#9D96B8]">
            {settings?.tagline?.trim() || 'One Platform. Endless Possibilities.'}
          </span>
        </div>

        {/* Display Headline */}
        <h1
          className="font-display font-bold tracking-tight text-[#0F0D1A] dark:text-[#F8F7FF] max-w-3xl leading-[1.08]"
          style={{
            fontSize: 'clamp(2.2rem, 5vw, 4.1rem)',
            textWrap: 'balance',
          }}
        >
          {title}
        </h1>

        {/* Concise Subtitle */}
        <p className="mt-5 text-[15px] sm:text-lg text-[#56506B] dark:text-[#B6B0CE] leading-relaxed max-w-2xl">
          {message}
        </p>

        {/* Optional Custom Poster Artwork */}
        {posterImg && (
          <div className="mt-8 w-full max-w-3xl rounded-2xl overflow-hidden border border-black/[0.08] dark:border-white/[0.1] shadow-[0_32px_80px_-32px_rgba(118,84,246,0.42)] bg-[#100D1C]">
            <img
              src={posterImg}
              alt={title}
              className="w-full max-h-[360px] object-cover block"
            />
          </div>
        )}

        {/* Signature Live Countdown Timer */}
        {renderCountdown && countdown && (
          <section
            aria-label="Launch countdown timer"
            className="mt-10 sm:mt-11 w-full max-w-2xl"
          >
            {countdown.expired ? (
              <div className="py-6 border-y border-[#7654F6]/30 dark:border-[#A78BFA]/35 space-y-2">
                <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-[#5B3FE0] dark:text-[#A78BFA]">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
                  Going Live
                </div>
                <p className="font-display text-xl sm:text-2xl font-semibold text-[#0F0D1A] dark:text-[#F8F7FF]">
                  {previewMode
                    ? 'Launch window reached — visitors auto-launch with full celebration.'
                    : 'Launching live right now...'}
                </p>
              </div>
            ) : (
              <div
                className={`py-6 sm:py-7 border-y transition-colors duration-300 ${
                  isFinalCountdown
                    ? 'border-[#7654F6]/55 dark:border-[#F09BCB]/55'
                    : 'border-black/[0.09] dark:border-white/[0.11]'
                }`}
              >
                {isFinalCountdown && (
                  <p className="mb-4 text-xs font-semibold uppercase tracking-widest text-[#7654F6] dark:text-[#F09BCB] animate-pulse">
                    Final countdown — launching live automatically
                  </p>
                )}
                <div className="grid grid-cols-4 divide-x divide-black/[0.08] dark:divide-white/[0.1]">
                  {[
                    { label: 'Days', value: countdown.days },
                    { label: 'Hours', value: countdown.hours },
                    { label: 'Minutes', value: countdown.mins },
                    { label: 'Seconds', value: countdown.secs },
                  ].map((unit) => (
                    <div key={unit.label} className="px-2 sm:px-5">
                      <div
                        className={`font-mono font-bold tabular-nums tracking-tight leading-none transition-colors duration-300 ${
                          isFinalCountdown
                            ? 'text-[#7654F6] dark:text-[#F09BCB]'
                            : 'text-[#0F0D1A] dark:text-[#F8F7FF]'
                        }`}
                        style={{ fontSize: 'clamp(1.85rem, 5vw, 3.6rem)' }}
                      >
                        {String(unit.value).padStart(2, '0')}
                      </div>
                      <div className="mt-2 text-[11px] sm:text-xs font-medium text-[#6B6482] dark:text-[#968FB3] tracking-wide">
                        {unit.label}
                      </div>
                    </div>
                  ))}
                </div>
                {launchDateFormatted && (
                  <p className="mt-5 text-xs text-[#6B6482] dark:text-[#8E87AB]">
                    Target launch:{' '}
                    <span className="font-medium text-[#2E2944] dark:text-[#DDD8F3]">
                      {launchDateFormatted}
                    </span>
                  </p>
                )}
              </div>
            )}
          </section>
        )}

        {/* Waitlist Signup Form */}
        {showWaitlist && (
          <div className="mt-9 w-full max-w-lg">
            <form
              onSubmit={handleSubscribe}
              noValidate
              className="flex flex-col sm:flex-row items-stretch gap-2.5"
            >
              <label htmlFor="coming-soon-email" className="sr-only">
                Email address for launch notification
              </label>
              <input
                id="coming-soon-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (status) setStatus(null);
                }}
                placeholder="Enter your email for launch access"
                disabled={submitting}
                className="flex-1 h-12 px-4 rounded-xl bg-white dark:bg-[#151222] border border-black/[0.12] dark:border-white/[0.14] text-sm text-[#0F0D1A] dark:text-[#F8F7FF] placeholder:text-[#7F7896] dark:placeholder:text-[#7E779A] focus:outline-none focus:ring-2 focus:ring-[#7654F6]/50 focus:border-[#7654F6] transition-colors disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={submitting}
                className="h-12 px-6 rounded-xl bg-[#7654F6] hover:bg-[#6542EE] active:bg-[#5B38E2] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shrink-0 transition-colors shadow-[0_12px_28px_-12px_rgba(118,84,246,0.7)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#A78BFA] cursor-pointer disabled:opacity-60"
              >
                {submitting ? 'Joining...' : waitlistBtnLabel}
                {!submitting && <ArrowRight className="w-4 h-4" />}
              </button>
            </form>

            {status && (
              <p
                role="status"
                className={`mt-3 text-xs sm:text-[13px] inline-flex items-center gap-1.5 font-medium ${
                  status.tone === 'success'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {status.tone === 'success' && <Check className="w-3.5 h-3.5 shrink-0" />}
                {status.message}
              </p>
            )}

            <p className="mt-3 text-[11px] sm:text-xs text-[#736C8A] dark:text-[#867FA3]">
              One launch email when we open. No spam, unsubscribe anytime.
            </p>
          </div>
        )}

        {/* Primary Preview CTA + Optional Secondary Link */}
        {((allowPreview && onPreviewWebsite && !previewMode) || (ctaLabel && ctaUrl)) && (
          <div className="mt-7 flex flex-wrap items-center justify-center gap-4">
            {allowPreview && onPreviewWebsite && !previewMode && (
              <button
                type="button"
                onClick={onPreviewWebsite}
                className="inline-flex items-center gap-2 h-10 px-5 rounded-xl border border-[#7654F6]/35 dark:border-[#A78BFA]/35 bg-[#7654F6]/10 hover:bg-[#7654F6]/18 text-[#4F33CF] dark:text-[#DDD6FE] text-sm font-medium transition-colors cursor-pointer"
              >
                <Eye className="w-4 h-4" />
                Explore Website Preview
              </button>
            )}
            {ctaLabel && ctaUrl && (
              <button
                type="button"
                onClick={() => !previewMode && navigateWithHref(ctaUrl, onNavigate)}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-[#5B3FE0] dark:text-[#C4B5FD] hover:underline underline-offset-4 cursor-pointer"
              >
                {ctaLabel}
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}

        {/* Clean Unboxed Launch Highlights */}
        {highlights.length > 0 && (
          <div className="mt-12 sm:mt-14 w-full max-w-4xl grid grid-cols-1 sm:grid-cols-3 gap-6 sm:gap-8 text-left pt-8 border-t border-black/[0.08] dark:border-white/[0.09]">
            {highlights.map((item, idx) => {
              const parts = item.split('—');
              const heading = parts[0]?.trim() || item;
              const detail = parts.length > 1 ? parts.slice(1).join('—').trim() : '';
              return (
                <div key={`${idx}-${heading}`} className="space-y-1.5">
                  <div className="font-mono text-[11px] text-[#5B3FE0] dark:text-[#A78BFA] font-medium">
                    0{idx + 1}.
                  </div>
                  <div className="font-display text-sm font-semibold text-[#0F0D1A] dark:text-[#F8F7FF]">
                    {heading}
                  </div>
                  {detail && (
                    <p className="text-xs leading-relaxed text-[#625B7A] dark:text-[#9D96B8]">
                      {detail}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </main>

      {/* Quiet Footer */}
      <footer className="relative z-10 w-full max-w-6xl mx-auto px-5 sm:px-8 py-6 flex flex-wrap items-center justify-between gap-4 border-t border-black/[0.06] dark:border-white/[0.07] text-xs text-[#6B6482] dark:text-[#8E87AB]">
        <span>
          {settings?.footerCopyright?.trim() ||
            `© ${new Date().getFullYear()} AAHORA Technologies. All rights reserved.`}
        </span>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          {socialLinks.map((s) => (
            <a
              key={s.label}
              href={s.href}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-[#0F0D1A] dark:hover:text-[#F8F7FF] transition-colors"
            >
              {s.label}
            </a>
          ))}
          <a
            href={`mailto:${contactEmail}`}
            title={contactEmail}
            className="hover:text-[#0F0D1A] dark:hover:text-[#F8F7FF] transition-colors"
          >
            Contact
          </a>
          {!previewMode && settings?.cookieNoticeEnabled && (
            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent(OPEN_COOKIE_PREFS_EVENT))}
              className="hover:text-[#0F0D1A] dark:hover:text-[#F8F7FF] transition-colors cursor-pointer"
            >
              Cookie Preferences
            </button>
          )}
        </div>
      </footer>
    </div>
  );

  if (previewMode && typeof document !== 'undefined') {
    return createPortal(screenContent, document.body);
  }
  return screenContent;
}

export function PreLaunchPreviewBanner({
  onBackToPoster,
}: {
  onBackToPoster: () => void;
}) {
  return (
    <div className="sticky top-0 z-40 bg-[#7654F6]/15 backdrop-blur-md border-b border-[#7654F6]/30 text-[#2E1A8A] dark:text-[#E9E3FF] text-xs px-4 py-2.5 flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
      <span className="inline-flex items-center gap-1.5 font-medium text-center">
        <Eye className="w-3.5 h-3.5 shrink-0 text-[#7654F6] dark:text-[#A78BFA]" />
        Pre-Launch Preview — Exploring AAHORA before launch. Interactive tools unlock on launch day.
      </span>
      <button
        type="button"
        onClick={onBackToPoster}
        className="inline-flex items-center gap-1 px-3 h-7 rounded-lg bg-[#7654F6] hover:bg-[#6542EE] text-white text-[11px] font-semibold transition-colors cursor-pointer shrink-0"
      >
        <ArrowLeft className="w-3 h-3" />
        Launch Countdown &amp; Waitlist
      </button>
    </div>
  );
}

export function AdminComingSoonStrip({ onOpenSettings }: { onOpenSettings: () => void }) {
  return (
    <div className="bg-[#7654F6]/15 border-b border-[#7654F6]/30 text-[#3B26A6] dark:text-[#DDD6FE] text-xs px-4 py-2 flex flex-wrap items-center justify-center gap-3">
      <span className="inline-flex items-center gap-1.5 font-medium">
        <Rocket className="w-3.5 h-3.5 shrink-0" />
        Coming Soon mode is ON — Public visitors see the launch poster. Only admins can run tools and manage the site.
      </span>
      <button
        type="button"
        onClick={onOpenSettings}
        className="px-2.5 py-0.5 rounded-lg bg-[#7654F6]/20 hover:bg-[#7654F6]/30 text-[#2E1A8A] dark:text-white font-semibold cursor-pointer"
      >
        Manage Coming Soon
      </button>
    </div>
  );
}
