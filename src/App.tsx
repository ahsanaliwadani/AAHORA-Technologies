import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Lock, Rocket } from 'lucide-react';
import { BrandEmblem } from './components/BrandLogo';
import { ErrorBoundary, lazyWithRetry } from './components/ErrorBoundary';
import { HomeView } from './components/HomeView';
import { ContactView, DeployKitView, HelpView, LegalView } from './components/InfoPages';
import { Layout } from './components/Layout';
import {
  ComingSoonScreen,
  PreLaunchPreviewBanner,
} from './components/ComingSoonScreen';
import { LaunchCelebration } from './components/LaunchCelebration';
import {
  CookieNoticeBar,
  MaintenanceScreen,
  OpeningPopupModal,
  TopAnnouncementBar,
} from './components/SiteOverlays';
import { Button } from './components/ui';

const AdminConsole = lazyWithRetry(() =>
  import('./components/AdminConsole').then((m) => ({ default: m.AdminConsole }))
);
const PricingView = lazyWithRetry(() =>
  import('./components/DashboardViews').then((m) => ({ default: m.PricingView }))
);
const AuthView = lazyWithRetry(() =>
  import('./components/DashboardViews').then((m) => ({ default: m.AuthView }))
);
const UserDashboard = lazyWithRetry(() =>
  import('./components/DashboardViews').then((m) => ({ default: m.UserDashboard }))
);
const PdfStudio = lazyWithRetry(() =>
  import('./components/pdf-studio/PdfStudio').then((m) => ({ default: m.PdfStudio }))
);
const HumanizerStudio = lazyWithRetry(() =>
  import('./components/humanizer/HumanizerStudio').then((m) => ({ default: m.HumanizerStudio }))
);
const ToolDirectory = lazyWithRetry(() =>
  import('./components/ToolDirectory').then((m) => ({ default: m.ToolDirectory }))
);
const ToolRunner = lazyWithRetry(() =>
  import('./components/ToolRunner').then((m) => ({ default: m.ToolRunner }))
);
import { getCategoryMeta, TOOL_BY_ID } from './data/toolRegistry';
import { api, setAuthToken } from './lib/api';
import { COOKIE_CONSENT_CHANGED_EVENT, hasAnalyticsConsent } from './lib/cookieConsent';
import { recordRecentToolId } from './lib/recentTools';
import {
  applyPageSeo,
  BRAND_NAME,
  buildOrganizationJsonLd,
  buildWebsiteJsonLd,
  COMPANY_NAME,
  getCanonicalOrigin,
  HOME_SEO_DESCRIPTION,
  HOME_SEO_TITLE,
} from './lib/seo';
import type {
  AdminTabId,
  AnnouncementItem,
  AppRoute,
  PlanDefinition,
  PublicConfig,
  SeoSettings,
  ToolCategoryId,
  ToolOverrideConfig,
  UserProfile,
} from './types/toolnova';

const FALLBACK_PLANS: PlanDefinition[] = [
  {
    id: 'free',
    name: 'Free',
    audience: 'For individuals & quick tasks',
    priceMonthly: 0,
    priceAnnual: 0,
    dailyOperations: 40,
    maxUploadMb: 15,
    batchLimit: 3,
    features: [
      'Full access to Developer, Text & QR tools',
      'PDF Studio text editing, annotations & signatures',
      'FileForge PDF & Image conversions up to 15 MB',
      'Favorite tools & instant browser processing',
    ],
  },
  {
    id: 'pro',
    name: 'Pro',
    audience: 'For power users & freelancers',
    priceMonthly: 4.99,
    priceAnnual: 49.99,
    dailyOperations: 500,
    maxUploadMb: 100,
    batchLimit: 25,
    features: [
      'Unlimited PDF Studio multi-document workflows',
      'Batch FileForge conversions & ZIP exports',
      'AcroForm creation, watermarks & flattening',
      'Complete usage history & saved tool presets',
      'Higher SEO & Network inspection quotas',
    ],
  },
  {
    id: 'business',
    name: 'Business',
    audience: 'For teams & client operations',
    priceMonthly: 9.99,
    priceAnnual: 99.99,
    dailyOperations: 2500,
    maxUploadMb: 250,
    batchLimit: 100,
    features: [
      'Everything in Pro plus priority processing',
      'Team workspace & shared tool presets',
      'Higher daily limits & 100-file batch jobs',
      'REST API keys & webhook integration support',
      'Dedicated audit trail & priority support',
    ],
  },
];

function parseRouteFromRaw(rawInput: string): AppRoute {
  const raw = rawInput.replace(/^#\/?/, '').replace(/^\/+/, '');
  if (!raw || raw === '/') return { page: 'home' };

  const [pathOnly, queryString] = raw.split('?');
  const params = new URLSearchParams(queryString || '');
  const query = params.get('q') || undefined;
  const segments = pathOnly.split('/').filter(Boolean);
  const [seg, arg] = segments;

  if (!seg) return { page: 'home' };
  if (seg === 'pdf-studio') return { page: 'pdf-studio' };
  if (seg === 'humanizer-studio') return { page: 'humanizer-studio' };
  if (seg === 'tools' && arg) {
    const validCat = getCategoryMeta(arg as ToolCategoryId);
    if (arg === 'all' || validCat.id === arg) {
      return { page: 'tools', category: arg as ToolCategoryId | 'all', query };
    }
    return { page: 'not-found', path: `/${pathOnly}` };
  }
  if (seg === 'tools') return { page: 'tools', category: 'all', query };
  if (seg === 'tool' && arg) {
    if (!TOOL_BY_ID[arg]) return { page: 'not-found', path: `/${pathOnly}` };
    return { page: 'tool', toolId: arg };
  }
  if (seg === 'pricing') return { page: 'pricing' };
  if (seg === 'login') return { page: 'auth', mode: 'login' };
  if (seg === 'register') return { page: 'auth', mode: 'register' };
  if (seg === 'forgot-password') return { page: 'auth', mode: 'forgot' };
  if (seg === 'dashboard') {
    const allowed = ['overview', 'projects', 'history', 'favorites', 'billing', 'settings'];
    const tab = arg && allowed.includes(arg) ? (arg as 'overview') : 'overview';
    return { page: 'dashboard', tab };
  }
  if (seg === 'admin') {
    const allowed: AdminTabId[] = [
      'overview',
      'analytics',
      'users',
      'tools',
      'billing',
      'payments',
      'plans',
      'coupons',
      'seo',
      'marketing',
      'announcements',
      'tickets',
      'system',
      'security',
      'audit',
      'integrations',
      'settings',
      'backups',
      'developer',
      'humanizer',
    ];
    const tab = arg && allowed.includes(arg as AdminTabId) ? (arg as AdminTabId) : 'overview';
    return { page: 'admin', tab };
  }
  if (seg === 'help') return { page: 'help' };
  if (seg === 'contact') return { page: 'contact' };
  if (seg === 'privacy') return { page: 'privacy' };
  if (seg === 'terms') return { page: 'terms' };
  if (seg === 'cookies') return { page: 'cookies' };
  if (seg === 'deploy') return { page: 'deploy' };
  return { page: 'not-found', path: `/${pathOnly}` };
}

function parseRouteFromLocation(): AppRoute {
  const rawHash = window.location.hash.replace(/^#\/?/, '');
  const rawPath = window.location.pathname.replace(/^\/+/, '');
  return parseRouteFromRaw(rawHash || rawPath);
}

function extractAuthQueryParams(): { authError: string; redirectParam: string } {
  if (typeof window === 'undefined') return { authError: '', redirectParam: '' };
  const hashQ = window.location.hash.includes('?') ? window.location.hash.split('?')[1] : '';
  const searchQ = window.location.search.replace(/^\?/, '');
  const params = new URLSearchParams(hashQ || searchQ);
  return {
    authError: params.get('auth_error') || '',
    redirectParam: params.get('redirect') || '',
  };
}

function routeToHash(r: AppRoute): string {
  switch (r.page) {
    case 'home': return '#/';
    case 'pdf-studio': return '#/pdf-studio';
    case 'humanizer-studio': return '#/humanizer-studio';
    case 'tools': {
      const base = r.category && r.category !== 'all' ? `#/tools/${r.category}` : '#/tools';
      return r.query ? `${base}?q=${encodeURIComponent(r.query)}` : base;
    }
    case 'tool': return `#/tool/${r.toolId}`;
    case 'pricing': return '#/pricing';
    case 'auth': return r.mode === 'register' ? '#/register' : r.mode === 'forgot' ? '#/forgot-password' : '#/login';
    case 'dashboard': return `#/dashboard/${r.tab || 'overview'}`;
    case 'admin': return `#/admin/${r.tab || 'overview'}`;
    case 'help': return '#/help';
    case 'contact': return '#/contact';
    case 'privacy': return '#/privacy';
    case 'terms': return '#/terms';
    case 'cookies': return '#/cookies';
    case 'deploy': return '#/deploy';
    case 'not-found': return `#${r.path || '/404'}`;
  }
}

function applyOptionalAnalytics(analytics?: PublicConfig['analytics']) {
  if (!analytics || typeof document === 'undefined') return;
  const setVerify = (name: string, content?: string) => {
    if (!content) return;
    let el = document.querySelector(`meta[name="${name}"]`) as HTMLMetaElement | null;
    if (!el) {
      el = document.createElement('meta');
      el.setAttribute('name', name);
      document.head.appendChild(el);
    }
    el.setAttribute('content', content);
  };
  setVerify('google-site-verification', analytics.gscVerification);
  setVerify('msvalidate.01', analytics.bingVerification);

  const gaId = analytics.gaMeasurementId;
  if (
    gaId &&
    hasAnalyticsConsent() &&
    /^G-[A-Z0-9]+$/i.test(gaId) &&
    !document.querySelector(`script[data-aahora-ga="${gaId}"]`)
  ) {
    const s = document.createElement('script');
    s.async = true;
    s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(gaId)}`;
    s.setAttribute('data-aahora-ga', gaId);
    document.head.appendChild(s);
    const w = window as unknown as { dataLayer?: unknown[]; gtag?: (...args: unknown[]) => void };
    w.dataLayer = w.dataLayer || [];
    w.gtag = (...args: unknown[]) => {
      w.dataLayer!.push(args);
    };
    w.gtag('js', new Date());
    w.gtag('config', gaId, { anonymize_ip: true });
  }
}

export default function App() {
  const [route, setRoute] = useState<AppRoute>(() => parseRouteFromLocation());
  const [user, setUser] = useState<UserProfile | null>(null);
  const [isAdminSession, setIsAdminSession] = useState(false);
  const [authChecking, setAuthChecking] = useState(true);
  const [localFavorites, setLocalFavorites] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('aahora-favs') ?? localStorage.getItem('toolnova-favs');
      return JSON.parse(saved || '["pdf-studio","merge-pdf","json-formatter"]');
    } catch {
      return [];
    }
  });
  const [plans, setPlans] = useState<PlanDefinition[]>(FALLBACK_PLANS);
  const [disabledTools, setDisabledTools] = useState<string[]>([]);
  const [toolOverrides, setToolOverrides] = useState<Record<string, ToolOverrideConfig>>({});
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [comingSoonMode, setComingSoonMode] = useState(false);
  const [preLaunchPreview, setPreLaunchPreview] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem('aahora-prelaunch-preview') === '1';
    } catch {
      return false;
    }
  });
  const [serverClockOffsetMs, setServerClockOffsetMs] = useState(0);
  const [showLaunchCelebration, setShowLaunchCelebration] = useState(false);
  const celebrationKeyRef = useRef<string | null>(null);
  const autoLaunchInFlightRef = useRef(false);
  const autoLaunchRetryTimerRef = useRef<number | null>(null);
  const verifiedAdminSlugsRef = useRef<Set<string>>(new Set());
  const [adminGate, setAdminGate] = useState<{ slug: string; allowed: boolean; tab?: AdminTabId } | null>(null);
  const [adminGateChecking, setAdminGateChecking] = useState<boolean>(() => {
    const initial = parseRouteFromLocation();
    if (initial.page === 'admin') return true;
    if (initial.page === 'not-found' && initial.path) {
      const cleaned = initial.path.replace(/^\/+/, '').split('/')[0] || '';
      return /^[a-z0-9][a-z0-9_-]{5,63}$/i.test(cleaned);
    }
    return false;
  });
  const [registrationOpen, setRegistrationOpen] = useState(true);
  const [siteSettings, setSiteSettings] = useState<PublicConfig['siteSettings']>();
  const [analyticsConfig, setAnalyticsConfig] = useState<PublicConfig['analytics']>();
  const [seoSettings, setSeoSettings] = useState<Partial<SeoSettings> | undefined>(undefined);
  const [authRedirectTo, setAuthRedirectTo] = useState<string>(() => {
    const { redirectParam } = extractAuthQueryParams();
    return redirectParam || '/#/dashboard/overview';
  });
  const [authInitialError, setAuthInitialError] = useState<string>(() => extractAuthQueryParams().authError);

  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    if (typeof window === 'undefined') return 'dark';
    const saved = localStorage.getItem('aahora-theme');
    return saved === 'light' ? 'light' : 'dark';
  });

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    localStorage.setItem('aahora-theme', theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#090811' : '#FAF9FD');
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  useEffect(() => {
    const onNav = () => {
      setRoute(parseRouteFromLocation());
      const { authError, redirectParam } = extractAuthQueryParams();
      if (authError) setAuthInitialError(authError);
      if (redirectParam) setAuthRedirectTo(redirectParam);
    };
    window.addEventListener('hashchange', onNav);
    window.addEventListener('popstate', onNav);
    return () => {
      window.removeEventListener('hashchange', onNav);
      window.removeEventListener('popstate', onNav);
    };
  }, []);

  // Stealth server-side verification for /#/admin and any secret ADMIN_PANEL_PATH slug
  useEffect(() => {
    let candidateSlug = '';
    let candidateTab: AdminTabId | undefined;
    if (route.page === 'admin') {
      candidateSlug = 'admin';
      candidateTab = route.tab;
    } else if (route.page === 'not-found' && route.path) {
      const parts = route.path.replace(/^\/+/, '').split('/');
      const cleaned = parts[0] || '';
      const maybeTab = parts[1] as AdminTabId | undefined;
      if (/^[a-z0-9][a-z0-9_-]{5,63}$/i.test(cleaned)) {
        candidateSlug = cleaned;
        candidateTab = maybeTab;
      }
    }
    if (!candidateSlug) {
      setAdminGate(null);
      setAdminGateChecking(false);
      return;
    }
    // Never re-call /api/admin/gate-check when switching tabs inside an already-verified slug
    if (verifiedAdminSlugsRef.current.has(candidateSlug)) {
      setAdminGate({ slug: candidateSlug, allowed: true, tab: candidateTab });
      setAdminGateChecking(false);
      return;
    }
    let cancelled = false;
    setAdminGateChecking(true);
    api
      .adminGateCheck(candidateSlug)
      .then((res) => {
        if (cancelled) return;
        const ok = Boolean(res.allowed);
        if (ok) {
          verifiedAdminSlugsRef.current.add(candidateSlug);
        }
        setAdminGate({ slug: candidateSlug, allowed: ok, tab: candidateTab });
      })
      .catch((err: Error & { status?: number }) => {
        if (cancelled) return;
        // Preserve already-verified state on transient 429/network errors
        if (err?.status !== 404 && verifiedAdminSlugsRef.current.has(candidateSlug)) {
          setAdminGate({ slug: candidateSlug, allowed: true, tab: candidateTab });
          return;
        }
        setAdminGate({ slug: candidateSlug, allowed: false });
      })
      .finally(() => {
        if (!cancelled) setAdminGateChecking(false);
      });
    return () => {
      cancelled = true;
    };
  }, [route]);

  const enterPreLaunchPreview = useCallback(() => {
    setPreLaunchPreview(true);
    try {
      sessionStorage.setItem('aahora-prelaunch-preview', '1');
    } catch {
      // ignore storage quota errors
    }
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  const exitPreLaunchPreview = useCallback(() => {
    setPreLaunchPreview(false);
    try {
      sessionStorage.removeItem('aahora-prelaunch-preview');
    } catch {
      // ignore storage errors
    }
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  useEffect(() => {
    if (route.page === 'tool') {
      recordRecentToolId(route.toolId);
    } else if (route.page === 'pdf-studio') {
      recordRecentToolId('pdf-studio');
    }
  }, [route]);

  // Route-level SEO metadata (ToolRunner manages its own richer tool-specific schema)
  useEffect(() => {
    if (route.page === 'tool') return;
    const origin = getCanonicalOrigin();
    switch (route.page) {
      case 'home':
        applyPageSeo({
          title: seoSettings?.homeTitle || HOME_SEO_TITLE,
          description: seoSettings?.homeDescription || HOME_SEO_DESCRIPTION,
          canonicalPath: '/',
          jsonLd: [buildOrganizationJsonLd(origin), buildWebsiteJsonLd(origin)],
        });
        break;
      case 'tools': {
        const isCat = route.category && route.category !== 'all';
        const cat = isCat ? getCategoryMeta(route.category as ToolCategoryId) : null;
        applyPageSeo({
          title: cat ? `${cat.name} | ${BRAND_NAME}` : `All Online Tools | ${BRAND_NAME}`,
          description: cat
            ? `${cat.description} Browse free browser-first utilities from ${COMPANY_NAME}.`
            : `Browse the complete directory of ${BRAND_NAME} PDF, image, developer, text, SEO, network, QR, and productivity tools.`,
          canonicalPath: cat ? `/tools/${cat.id}` : '/tools',
          jsonLd: [
            {
              '@context': 'https://schema.org',
              '@type': 'BreadcrumbList',
              itemListElement: [
                { '@type': 'ListItem', position: 1, name: BRAND_NAME, item: `${origin}/` },
                { '@type': 'ListItem', position: 2, name: 'All Tools', item: `${origin}/tools` },
                ...(cat
                  ? [{ '@type': 'ListItem', position: 3, name: cat.name, item: `${origin}/tools/${cat.id}` }]
                  : []),
              ],
            },
          ],
        });
        break;
      }
      case 'pdf-studio':
        applyPageSeo({
          title: `AAHORA PDF Studio – Online PDF Editor & Form Filler | ${BRAND_NAME}`,
          description:
            'Edit PDFs directly in your browser with visual text cover-and-replace overlays, annotations, signatures, AcroForms, page management, and export.',
          canonicalPath: '/pdf-studio',
          jsonLd: [
            {
              '@context': 'https://schema.org',
              '@type': 'SoftwareApplication',
              name: 'AAHORA PDF Studio',
              applicationCategory: 'UtilitiesApplication',
              operatingSystem: 'Web Browser',
              url: `${origin}/pdf-studio`,
              publisher: { '@type': 'Organization', name: COMPANY_NAME },
              offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
            },
            {
              '@context': 'https://schema.org',
              '@type': 'BreadcrumbList',
              itemListElement: [
                { '@type': 'ListItem', position: 1, name: BRAND_NAME, item: `${origin}/` },
                { '@type': 'ListItem', position: 2, name: 'AAHORA PDF Studio', item: `${origin}/pdf-studio` },
              ],
            },
          ],
        });
        break;
      case 'humanizer-studio':
        applyPageSeo({
          title: `AAHORA Humanizer Studio – AI Writing & PDF Document Naturalizer | ${BRAND_NAME}`,
          description:
            'Refine prose and naturalize multi-page PDF documents while preserving layout, images, tables, headers, footers, and factual accuracy across 12 editorial modes.',
          canonicalPath: '/humanizer-studio',
          jsonLd: [
            {
              '@context': 'https://schema.org',
              '@type': 'SoftwareApplication',
              name: 'AAHORA Humanizer Studio',
              applicationCategory: 'ProductivityApplication',
              operatingSystem: 'Web Browser',
              url: `${origin}/humanizer-studio`,
              publisher: { '@type': 'Organization', name: COMPANY_NAME },
            },
          ],
        });
        break;
      case 'pricing':
        applyPageSeo({
          title: `Pricing Plans – Free, Pro & Business | ${BRAND_NAME}`,
          description: `Compare ${BRAND_NAME} plans for daily operations, file size limits, and batch workflows. Start free with no software installation.`,
          canonicalPath: '/pricing',
        });
        break;
      case 'help':
        applyPageSeo({
          title: `Help Center & FAQ | ${BRAND_NAME}`,
          description: `Answers to common questions about ${BRAND_NAME} PDF Studio, browser-first privacy, file tools, and plans.`,
          canonicalPath: '/help',
        });
        break;
      case 'contact':
        applyPageSeo({
          title: `Contact Support | ${BRAND_NAME}`,
          description: `Reach ${COMPANY_NAME} support with feedback, bug reports, or business inquiries.`,
          canonicalPath: '/contact',
        });
        break;
      case 'privacy':
        applyPageSeo({
          title: `Privacy Policy | ${BRAND_NAME}`,
          description: `How ${COMPANY_NAME} handles in-browser processing, server lookup safeguards, and account data.`,
          canonicalPath: '/privacy',
        });
        break;
      case 'terms':
        applyPageSeo({
          title: `Terms of Service | ${BRAND_NAME}`,
          description: `Terms governing the use of ${COMPANY_NAME} online tools, PDF Studio, and API utilities.`,
          canonicalPath: '/terms',
        });
        break;
      case 'cookies':
        applyPageSeo({
          title: `Cookie Policy | ${BRAND_NAME}`,
          description: `Learn how ${COMPANY_NAME} uses essential, analytics, functional, and marketing cookies and manage your preferences.`,
          canonicalPath: '/cookies',
        });
        break;
      case 'auth':
        applyPageSeo({
          title: `${route.mode === 'register' ? 'Create Account' : route.mode === 'forgot' ? 'Password Recovery' : 'Sign In'} | ${BRAND_NAME}`,
          description: `Access your ${BRAND_NAME} account.`,
          canonicalPath: route.mode === 'register' ? '/register' : route.mode === 'forgot' ? '/forgot-password' : '/login',
          noindex: true,
        });
        break;
      case 'dashboard':
        applyPageSeo({
          title: `Dashboard | ${BRAND_NAME}`,
          description: `Manage your ${BRAND_NAME} projects, favorites, and settings.`,
          canonicalPath: '/dashboard',
          noindex: true,
        });
        break;
      case 'admin':
        applyPageSeo({
          title: `Page Not Found (404) | ${BRAND_NAME}`,
          description: `The requested page could not be found on ${BRAND_NAME}.`,
          canonicalPath: '/404',
          noindex: true,
        });
        break;
      case 'deploy':
        applyPageSeo({
          title: `Deployment Reference | ${BRAND_NAME}`,
          description: `Reference deployment configuration for ${COMPANY_NAME}.`,
          canonicalPath: '/deploy',
          noindex: true,
        });
        break;
      case 'not-found':
        applyPageSeo({
          title: `Page Not Found (404) | ${BRAND_NAME}`,
          description: `The requested page could not be found on ${BRAND_NAME}.`,
          canonicalPath: route.path || '/404',
          noindex: true,
        });
        break;
    }
  }, [route, seoSettings]);

  const markLaunchCelebrated = useCallback((key: string | null | undefined) => {
    if (!key) return;
    try {
      localStorage.setItem(`aahora-launch-celebrated:${key}`, '1');
    } catch {
      // Ignore storage errors
    }
  }, []);

  const hasCelebratedLaunch = useCallback((key: string | null | undefined) => {
    if (!key) return false;
    try {
      return localStorage.getItem(`aahora-launch-celebrated:${key}`) === '1';
    } catch {
      return false;
    }
  }, []);

  const triggerLaunchCelebration = useCallback((key: string) => {
    if (hasCelebratedLaunch(key)) return;
    celebrationKeyRef.current = key;
    setShowLaunchCelebration(true);
  }, [hasCelebratedLaunch]);

  const applyPublicConfig = useCallback(
    (cfg: PublicConfig, options?: { celebrateIfRecentlyAutoLaunched?: boolean }) => {
      if (cfg.serverNow) {
        const srvMs = new Date(cfg.serverNow).getTime();
        if (Number.isFinite(srvMs)) {
          setServerClockOffsetMs(srvMs - Date.now());
        }
      }
      if (cfg.plans?.length) setPlans(cfg.plans);
      setDisabledTools(cfg.disabledTools || []);
      setToolOverrides(cfg.toolOverrides || {});
      setAnnouncements(cfg.announcements || []);
      setMaintenanceMode(Boolean(cfg.maintenanceMode));
      setComingSoonMode(Boolean(cfg.comingSoonMode));
      setSiteSettings(cfg.siteSettings);
      setRegistrationOpen(cfg.siteSettings?.registrationOpen !== false);
      setSeoSettings(cfg.seoSettings);
      setAnalyticsConfig(cfg.analytics);
      applyOptionalAnalytics(cfg.analytics);

      if (
        options?.celebrateIfRecentlyAutoLaunched &&
        !cfg.comingSoonMode &&
        !cfg.maintenanceMode &&
        cfg.autoLaunchedAt
      ) {
        const autoMs = new Date(cfg.autoLaunchedAt).getTime();
        const ageMs = Date.now() - autoMs;
        if (Number.isFinite(autoMs) && ageMs >= -60_000 && ageMs <= 10 * 60_000) {
          triggerLaunchCelebration(cfg.autoLaunchedAt);
        }
      }
    },
    [triggerLaunchCelebration]
  );

  const loadPublicConfig = useCallback(() => {
    api
      .getPublicConfig()
      .then((cfg) => applyPublicConfig(cfg, { celebrateIfRecentlyAutoLaunched: true }))
      .catch(() => {});
  }, [applyPublicConfig]);

  useEffect(() => {
    loadPublicConfig();
  }, [loadPublicConfig]);

  const handleAutoLaunch = useCallback(
    async (launchAtIso: string, attempt = 0) => {
      if (autoLaunchInFlightRef.current) return;
      autoLaunchInFlightRef.current = true;
      try {
        const cfg = await api.getPublicConfig();
        applyPublicConfig(cfg);
        if (!cfg.comingSoonMode) {
          setComingSoonMode(false);
          setPreLaunchPreview(false);
          try {
            sessionStorage.removeItem('aahora-prelaunch-preview');
          } catch {
            // Ignore
          }
          const celebKey = cfg.autoLaunchedAt || launchAtIso;
          triggerLaunchCelebration(celebKey);
        } else if (attempt < 6) {
          autoLaunchRetryTimerRef.current = window.setTimeout(() => {
            autoLaunchInFlightRef.current = false;
            void handleAutoLaunch(launchAtIso, attempt + 1);
          }, 1200);
          return;
        }
      } catch {
        if (attempt < 4) {
          autoLaunchRetryTimerRef.current = window.setTimeout(() => {
            autoLaunchInFlightRef.current = false;
            void handleAutoLaunch(launchAtIso, attempt + 1);
          }, 2000);
          return;
        }
      }
      autoLaunchInFlightRef.current = false;
    },
    [applyPublicConfig, triggerLaunchCelebration]
  );

  useEffect(() => {
    return () => {
      if (autoLaunchRetryTimerRef.current !== null) {
        window.clearTimeout(autoLaunchRetryTimerRef.current);
      }
    };
  }, []);

  // Also monitor auto-launch while browsing in Pre-Launch Preview Mode
  useEffect(() => {
    if (!comingSoonMode || !preLaunchPreview) return;
    const launchAtIso = siteSettings?.comingSoonLaunchAt;
    if (!launchAtIso) return;
    const targetMs = new Date(launchAtIso).getTime();
    if (!Number.isFinite(targetMs)) return;
    const id = window.setInterval(() => {
      if (Date.now() + serverClockOffsetMs >= targetMs) {
        window.clearInterval(id);
        void handleAutoLaunch(launchAtIso);
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [comingSoonMode, preLaunchPreview, siteSettings?.comingSoonLaunchAt, serverClockOffsetMs, handleAutoLaunch]);

  // Restore active cookie session (Admin, Google OAuth, or email/password) on mount
  useEffect(() => {
    api
      .getGoogleAuthStatus()
      .then((res) => {
        if (res.authenticated && res.user) {
          setUser((prev) => prev || res.user);
          setIsAdminSession((prev) => prev || Boolean(res.isAdminSession));
        }
      })
      .catch(() => {})
      .finally(() => {
        setAuthChecking(false);
      });
  }, []);

  useEffect(() => {
    const onConsentChanged = () => {
      if (analyticsConfig) applyOptionalAnalytics(analyticsConfig);
    };
    window.addEventListener(COOKIE_CONSENT_CHANGED_EVENT, onConsentChanged);
    return () => window.removeEventListener(COOKIE_CONSENT_CHANGED_EVENT, onConsentChanged);
  }, [analyticsConfig]);

  const navigate = useCallback(
    (next: AppRoute) => {
      if (next.page === 'auth') {
        setAuthInitialError('');
        if (route.page !== 'auth' && route.page !== 'home' && route.page !== 'not-found') {
          setAuthRedirectTo(`/${routeToHash(route)}`);
        } else if (route.page === 'home') {
          setAuthRedirectTo('/#/dashboard/overview');
        }
      }
      setRoute(next);
      window.location.hash = routeToHash(next);
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    },
    [route]
  );

  const handleAuthSuccess = (token: string, u: UserProfile, targetRedirect?: string) => {
    if (token) setAuthToken(token);
    setUser(u);
    setAuthInitialError('');
    if (targetRedirect !== undefined) {
      const targetRoute = parseRouteFromRaw(targetRedirect);
      setAuthRedirectTo('/#/dashboard/overview');
      if (targetRoute.page === 'auth' || targetRoute.page === 'not-found') {
        navigate({ page: 'dashboard', tab: 'overview' });
      } else {
        navigate(targetRoute);
      }
    }
  };

  const handleLogout = async () => {
    await api.logout().catch(() => {});
    setAuthToken(null);
    setUser(null);
    setIsAdminSession(false);
    navigate({ page: 'home' });
  };

  const favorites = user ? user.favorites : localFavorites;

  const handleToggleFavorite = async (toolId: string) => {
    if (user) {
      try {
        const res = await api.toggleFavorite(toolId);
        setUser({ ...user, favorites: res.favorites });
      } catch {
        // Ignore
      }
      return;
    }
    setLocalFavorites((prev) => {
      const next = prev.includes(toolId) ? prev.filter((id) => id !== toolId) : [...prev, toolId];
      localStorage.setItem('aahora-favs', JSON.stringify(next));
      return next;
    });
  };

  const isAdminUser = user?.role === 'admin';
  const isVerifiedAdminRoute = Boolean(
    adminGate?.allowed &&
      ((route.page === 'admin' && adminGate.slug === 'admin') ||
        (route.page === 'not-found' && (route.path || '').replace(/^\/+/, '').split('/')[0] === adminGate.slug))
  );
  const allowAdminsDuringMaint = siteSettings?.maintenanceAllowAdmins !== false;
  const allowAdminsDuringComingSoon = siteSettings?.comingSoonAllowAdmins !== false;
  const allowVisitorPreview = siteSettings?.comingSoonAllowPreview !== false;
  const isPreLaunchVisitor = comingSoonMode && !(isAdminUser && allowAdminsDuringComingSoon);
  const isToolsLockedForLaunch = isPreLaunchVisitor;

  const isCheckingAdminCandidate =
    adminGateChecking &&
    (route.page === 'admin' ||
      (route.page === 'not-found' &&
        /^[a-z0-9][a-z0-9_-]{5,63}$/i.test((route.path || '').replace(/^\/+/, '').split('/')[0] || '')));

  const isMaintenanceBlocked =
    maintenanceMode &&
    !isVerifiedAdminRoute &&
    !isCheckingAdminCandidate &&
    route.page !== 'auth' &&
    !(isAdminUser && allowAdminsDuringMaint);
  const isComingSoonBlocked =
    !isMaintenanceBlocked &&
    isPreLaunchVisitor &&
    !(allowVisitorPreview && preLaunchPreview) &&
    !isVerifiedAdminRoute &&
    !isCheckingAdminCandidate &&
    route.page !== 'auth';

  if (isVerifiedAdminRoute && adminGate) {
    return (
      <ErrorBoundary resetKey={adminGate.slug} onNavigateHome={() => navigate({ page: 'home' })}>
        <Suspense
          fallback={
            <div className="min-h-screen flex items-center justify-center bg-[#090811] text-sm text-[#A9A2C4]">
              Loading portal...
            </div>
          }
        >
          <AdminConsole
            user={user}
            isAdminSession={isAdminSession}
            sessionChecking={authChecking}
            initialTab={adminGate.tab || (route.page === 'admin' ? route.tab : 'overview')}
            adminSlug={adminGate.slug}
            onAuthSuccess={(token, u) => {
              setIsAdminSession(true);
              handleAuthSuccess(token, u);
            }}
            onLogout={handleLogout}
            onConfigChanged={loadPublicConfig}
            onNavigate={navigate}
          />
        </Suspense>
      </ErrorBoundary>
    );
  }

  if (isMaintenanceBlocked) {
    return <MaintenanceScreen settings={siteSettings} onNavigate={navigate} />;
  }

  const dismissLaunchCelebration = () => {
    setShowLaunchCelebration(false);
    markLaunchCelebrated(celebrationKeyRef.current);
  };

  if (isComingSoonBlocked) {
    return (
      <ComingSoonScreen
        settings={siteSettings}
        onNavigate={navigate}
        onPreviewWebsite={allowVisitorPreview ? enterPreLaunchPreview : undefined}
        onAutoLaunch={(iso) => void handleAutoLaunch(iso)}
        serverClockOffsetMs={serverClockOffsetMs}
        theme={theme}
        onToggleTheme={toggleTheme}
      />
    );
  }

  return (
    <>
      {!maintenanceMode && isPreLaunchVisitor && allowVisitorPreview && preLaunchPreview && (
        <PreLaunchPreviewBanner onBackToPoster={exitPreLaunchPreview} />
      )}
      {route.page !== 'pdf-studio' && route.page !== 'humanizer-studio' && (
        <TopAnnouncementBar
          settings={siteSettings}
          announcements={announcements}
          onNavigate={navigate}
        />
      )}
      <Layout
        route={route}
        onNavigate={navigate}
        user={user}
        disabledTools={disabledTools}
        siteSettings={siteSettings}
        theme={theme}
        onToggleTheme={toggleTheme}
      >
      <ErrorBoundary
        resetKey={`${route.page}-${'toolId' in route ? route.toolId : ''}`}
        compact={route.page !== 'pdf-studio' && route.page !== 'humanizer-studio'}
        onNavigateHome={() => navigate({ page: 'home' })}
      >
      <Suspense
        fallback={
          <div className="min-h-[50vh] flex items-center justify-center px-6 py-24 text-sm text-[var(--aa-muted)]">
            <div className="flex items-center gap-3">
              <span className="w-4 h-4 rounded-full border-2 border-[var(--aa-primary)] border-t-transparent animate-spin" />
              <span>Loading workspace...</span>
            </div>
          </div>
        }
      >
      {route.page === 'home' && (
        <HomeView
          onNavigate={navigate}
          plans={plans}
          disabledTools={disabledTools}
          announcements={announcements}
        />
      )}
      {route.page === 'tools' && (
        <ToolDirectory
          key={`${route.category || 'all'}-${route.query || ''}`}
          initialCategory={route.category || 'all'}
          initialQuery={route.query || ''}
          disabledTools={disabledTools}
          toolOverrides={toolOverrides}
          favorites={favorites}
          onToggleFavorite={handleToggleFavorite}
          onNavigate={navigate}
        />
      )}
      {route.page === 'tool' && (
        <ToolRunner
          key={route.toolId}
          toolId={route.toolId}
          user={user}
          favorites={favorites}
          disabledTools={disabledTools}
          toolOverrides={toolOverrides}
          lockedForLaunch={isToolsLockedForLaunch}
          onBackToPoster={exitPreLaunchPreview}
          onToggleFavorite={handleToggleFavorite}
          onNavigate={navigate}
        />
      )}
      {route.page === 'pdf-studio' &&
        (isToolsLockedForLaunch ? (
          <div className="max-w-3xl mx-auto px-6 py-20 sm:py-28 text-center space-y-6 aa-animate-in">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-[#7654F6]/15 border border-[#7654F6]/30 flex items-center justify-center text-[#7654F6] dark:text-[#A78BFA]">
              <Lock className="w-7 h-7" />
            </div>
            <div className="space-y-2.5">
              <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[var(--aa-text)]">
                PDF Studio unlocks on launch day
              </h1>
              <p className="text-sm sm:text-base text-[var(--aa-muted)] leading-relaxed max-w-xl mx-auto">
                Edit PDF text overlays, merge pages, annotate, sign, and export cleanly in one dedicated studio workspace. Join the launch list to be notified the moment AAHORA goes live.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <Button variant="primary" size="lg" onClick={exitPreLaunchPreview} leftIcon={<Rocket className="w-4 h-4" />}>
                Join Launch Waitlist
              </Button>
              <Button variant="secondary" size="lg" onClick={() => navigate({ page: 'tools' })}>
                Browse Tools Catalog
              </Button>
            </div>
          </div>
        ) : (
          <PdfStudio onNavigate={navigate} />
        ))}
      {route.page === 'humanizer-studio' &&
        (isToolsLockedForLaunch ? (
          <div className="max-w-3xl mx-auto px-6 py-20 sm:py-28 text-center space-y-6 aa-animate-in">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-[#7654F6]/15 border border-[#7654F6]/30 flex items-center justify-center text-[#7654F6] dark:text-[#A78BFA]">
              <Lock className="w-7 h-7" />
            </div>
            <div className="space-y-2.5">
              <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[var(--aa-text)]">
                Humanizer Studio unlocks on launch day
              </h1>
              <p className="text-sm sm:text-base text-[var(--aa-muted)] leading-relaxed max-w-xl mx-auto">
                Refine articles, reports, and layout-preserving PDF documents across 12 editorial modes. Join the launch list to be notified when AAHORA opens.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <Button variant="primary" size="lg" onClick={exitPreLaunchPreview} leftIcon={<Rocket className="w-4 h-4" />}>
                Join Launch Waitlist
              </Button>
              <Button variant="secondary" size="lg" onClick={() => navigate({ page: 'tools' })}>
                Browse Tools Catalog
              </Button>
            </div>
          </div>
        ) : (
          <HumanizerStudio
            user={user}
            theme={theme}
            onToggleTheme={toggleTheme}
            onNavigate={navigate}
          />
        ))}
      {route.page === 'pricing' && (
        <PricingView
          plans={plans}
          user={user}
          onUserUpdate={setUser}
          onNavigate={navigate}
        />
      )}
      {route.page === 'auth' && (
        <AuthView
          mode={route.mode}
          registrationOpen={registrationOpen}
          redirectTo={authRedirectTo}
          initialError={authInitialError}
          contactEmail={siteSettings?.contactEmail}
          onAuthSuccess={handleAuthSuccess}
          onNavigate={navigate}
        />
      )}
      {route.page === 'dashboard' && (
        <UserDashboard
          user={user}
          plans={plans}
          initialTab={route.tab}
          onUserUpdate={setUser}
          onLogout={handleLogout}
          onNavigate={navigate}
        />
      )}
      {route.page === 'help' && (
        <HelpView contactEmail={siteSettings?.contactEmail} onNavigate={navigate} />
      )}
      {route.page === 'contact' && (
        <ContactView contactEmail={siteSettings?.contactEmail} onNavigate={navigate} />
      )}
      {route.page === 'privacy' && (
        <LegalView type="privacy" contactEmail={siteSettings?.contactEmail} onNavigate={navigate} />
      )}
      {route.page === 'terms' && (
        <LegalView type="terms" contactEmail={siteSettings?.contactEmail} onNavigate={navigate} />
      )}
      {route.page === 'cookies' && (
        <LegalView
          type="cookies"
          cookiePolicySummary={siteSettings?.cookiePolicySummary}
          contactEmail={siteSettings?.contactEmail}
          onNavigate={navigate}
        />
      )}
      {route.page === 'deploy' && <DeployKitView />}
      {(route.page === 'not-found' || route.page === 'admin') && !isVerifiedAdminRoute && !isCheckingAdminCandidate && (
        <div className="max-w-xl mx-auto px-6 py-24 sm:py-28 text-center space-y-6 aa-animate-in">
          <BrandEmblem className="w-20 h-20 mx-auto" alt="AAHORA Technologies" />
          <div className="space-y-2.5">
            <div className="font-mono text-xs font-semibold tracking-widest uppercase text-[var(--aa-primary)] tabular-nums">
              Error 404
            </div>
            <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-[var(--aa-text)]">
              Page not found
            </h1>
            <p className="text-sm text-[var(--aa-muted)] leading-relaxed max-w-md mx-auto">
              We couldn&apos;t locate <span className="font-mono text-xs text-[var(--aa-text)] bg-[var(--aa-bg-secondary)] px-1.5 py-0.5 rounded">{route.page === 'not-found' ? (route.path || 'this page') : '/admin'}</span> on {BRAND_NAME}. It may have moved or the link may be mistyped.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <Button variant="primary" size="md" onClick={() => navigate({ page: 'home' })}>
              Return home
            </Button>
            <Button variant="secondary" size="md" onClick={() => navigate({ page: 'tools', category: 'all' })}>
              Browse tools
            </Button>
            <Button variant="secondary" size="md" onClick={() => navigate({ page: 'pdf-studio' })}>
              Open PDF Studio
            </Button>
          </div>
        </div>
      )}
      </Suspense>
      </ErrorBoundary>
      </Layout>
      {route.page !== 'admin' && route.page !== 'pdf-studio' && route.page !== 'humanizer-studio' && route.page !== 'auth' && (
        <>
          <OpeningPopupModal
            settings={siteSettings}
            announcements={announcements}
            onNavigate={navigate}
          />
          <CookieNoticeBar settings={siteSettings} onNavigate={navigate} />
        </>
      )}
      <LaunchCelebration
        open={showLaunchCelebration && !isVerifiedAdminRoute}
        siteTitle={siteSettings?.siteTitle || BRAND_NAME}
        onEnter={() => {
          dismissLaunchCelebration();
          if (route.page === 'not-found') navigate({ page: 'home' });
        }}
        onExploreTools={() => {
          dismissLaunchCelebration();
          navigate({ page: 'tools', category: 'all' });
        }}
        onClose={dismissLaunchCelebration}
      />
    </>
  );
}
