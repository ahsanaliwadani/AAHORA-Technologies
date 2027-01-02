import { useMemo, useState, type ReactNode } from 'react';
import {
  ChevronRight,
  HelpCircle,
  LayoutDashboard,
  Menu,
  Moon,
  PenTool,
  Sparkles,
  Sun,
  Wrench,
  X,
} from 'lucide-react';
import { TOOL_CATEGORIES, TOOL_REGISTRY } from '../data/toolRegistry';
import { openCookiePreferences } from '../lib/cookieConsent';
import type { AppRoute, SiteSettingsConfig, UserProfile } from '../types/toolnova';
import { BrandLogo } from './BrandLogo';
import { GlobalSearchBar } from './GlobalSearchBar';
import { safePublicHref } from './SiteOverlays';
import { ToolIcon } from './ToolIcon';
import { Button } from './ui';

interface LayoutProps {
  route: AppRoute;
  onNavigate: (r: AppRoute) => void;
  user: UserProfile | null;
  disabledTools?: string[];
  siteSettings?: Partial<SiteSettingsConfig>;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  children: ReactNode;
}

const MARKETING_PAGES = new Set(['home', 'pricing', 'help', 'contact', 'privacy', 'terms', 'cookies', 'auth', 'deploy', 'not-found']);

export function Layout({
  route,
  onNavigate,
  user,
  disabledTools = [],
  siteSettings,
  theme,
  onToggleTheme,
  children,
}: LayoutProps) {
  const showPricing = siteSettings?.showPricingNav !== false;
  const socialLinks = [
    { label: 'X / Twitter', href: safePublicHref(siteSettings?.socialTwitter) },
    { label: 'GitHub', href: safePublicHref(siteSettings?.socialGithub) },
    { label: 'LinkedIn', href: safePublicHref(siteSettings?.socialLinkedin) },
    { label: 'YouTube', href: safePublicHref(siteSettings?.socialYoutube) },
  ].filter((s) => Boolean(s.href));
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const categoryCounts = useMemo(() => {
    const disabled = new Set(disabledTools);
    const counts: Record<string, number> = {};
    for (const t of TOOL_REGISTRY) {
      if (disabled.has(t.id)) continue;
      counts[t.category] = (counts[t.category] || 0) + 1;
    }
    return counts;
  }, [disabledTools]);

  const isStudio = route.page === 'pdf-studio' || route.page === 'humanizer-studio';
  const isAdmin = route.page === 'admin';
  const isMarketing = MARKETING_PAGES.has(route.page);

  const themeToggleBtn = (
    <button
      type="button"
      onClick={onToggleTheme}
      aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
      title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
      className="w-9 h-9 rounded-lg inline-flex items-center justify-center text-[var(--aa-muted)] hover:text-[var(--aa-text)] hover:bg-[var(--aa-hover)] transition-colors cursor-pointer shrink-0"
    >
      {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
    </button>
  );

  if (isStudio) {
    return (
      <div className="h-screen w-screen overflow-hidden flex flex-col bg-[var(--aa-bg)] text-[var(--aa-text)]">
        {children}
      </div>
    );
  }

  if (isAdmin) {
    return (
      <div className="min-h-screen w-full bg-[#090811] text-[#F8F7FF]">
        {children}
      </div>
    );
  }

  if (isMarketing) {
    const navCls = (active: boolean) =>
      `relative py-1 text-sm whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
        active
          ? 'text-[var(--aa-text)] font-medium'
          : 'text-[var(--aa-muted)] hover:text-[var(--aa-text)]'
      }`;

    const navItem = (label: string, active: boolean, onClick: () => void) => (
      <button type="button" onClick={onClick} className={navCls(active)}>
        {label}
        {active && (
          <span
            aria-hidden="true"
            className="absolute left-0 right-0 -bottom-[2px] h-[1.5px] bg-[var(--aa-primary)] rounded-full"
          />
        )}
      </button>
    );

    return (
      <div className="min-h-screen flex flex-col bg-[var(--aa-bg)] text-[var(--aa-text)] transition-colors duration-200">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[120] focus:px-4 focus:py-2 focus:rounded-lg focus:bg-[#7654F6] focus:text-white focus:text-sm focus:font-medium focus:shadow-lg"
        >
          Skip to main content
        </a>
        <header className="sticky top-0 z-40 border-b border-[var(--aa-border)] bg-[var(--aa-bg)]/88 backdrop-blur-xl">
          <div className="max-w-[1280px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-6">
            <button
              type="button"
              onClick={() => onNavigate({ page: 'home' })}
              aria-label="AAHORA Home"
              className="whitespace-nowrap shrink-0 cursor-pointer"
            >
              <BrandLogo size="sm" />
            </button>

            <nav aria-label="Primary navigation" className="hidden lg:flex items-center gap-7 shrink-0">
              {navItem('Tools', route.page === 'tools' && route.category !== 'developer', () =>
                onNavigate({ page: 'tools', category: 'all' }),
              )}
              {navItem('PDF Studio', false, () => onNavigate({ page: 'pdf-studio' }))}
              {navItem('Humanizer', false, () => onNavigate({ page: 'humanizer-studio' }))}
              {navItem('Developer', route.page === 'tools' && route.category === 'developer', () =>
                onNavigate({ page: 'tools', category: 'developer' }),
              )}
              {showPricing && navItem('Pricing', route.page === 'pricing', () => onNavigate({ page: 'pricing' }))}
            </nav>

            <div className="flex items-center gap-2 shrink-0">
              {themeToggleBtn}
              <Button
                variant="primary"
                size="sm"
                className="hidden sm:inline-flex"
                onClick={() =>
                  onNavigate(user ? { page: 'dashboard', tab: 'overview' } : { page: 'auth', mode: 'login' })
                }
              >
                {user ? 'Dashboard' : 'Open Workspace'}
              </Button>
              <button
                type="button"
                onClick={() => setMobileMenuOpen((v) => !v)}
                aria-label="Toggle navigation menu"
                aria-expanded={mobileMenuOpen}
                className="lg:hidden w-9 h-9 rounded-lg inline-flex items-center justify-center text-[var(--aa-muted)] hover:text-[var(--aa-text)] hover:bg-[var(--aa-hover)] cursor-pointer"
              >
                {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
              </button>
            </div>
          </div>

          {mobileMenuOpen && (
            <div className="lg:hidden border-t border-[var(--aa-border)] px-5 py-4 space-y-1 bg-[var(--aa-surface)]">
              <div className="pb-3">
                <GlobalSearchBar
                  onNavigate={(r) => {
                    onNavigate(r);
                    setMobileMenuOpen(false);
                  }}
                  disabledTools={disabledTools}
                  placeholder="Search any tool..."
                />
              </div>
              {[
                { label: 'All Tools', target: { page: 'tools', category: 'all' } as AppRoute },
                { label: 'PDF Studio', target: { page: 'pdf-studio' } as AppRoute },
                { label: 'Humanizer Studio', target: { page: 'humanizer-studio' } as AppRoute },
                { label: 'Developer Tools', target: { page: 'tools', category: 'developer' } as AppRoute },
                { label: 'Converters', target: { page: 'tools', category: 'converter' } as AppRoute },
                ...(showPricing ? [{ label: 'Pricing', target: { page: 'pricing' } as AppRoute }] : []),
                {
                  label: user ? 'Dashboard' : 'Sign in',
                  target: (user ? { page: 'dashboard', tab: 'overview' } : { page: 'auth', mode: 'login' }) as AppRoute,
                },
              ].map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => {
                    onNavigate(item.target);
                    setMobileMenuOpen(false);
                  }}
                  className="block w-full text-left px-2 py-2.5 rounded-lg text-sm font-medium text-[var(--aa-muted)] hover:text-[var(--aa-text)] hover:bg-[var(--aa-hover)] transition-colors cursor-pointer"
                >
                  {item.label}
                </button>
              ))}
            </div>
          )}
        </header>

        <main id="main-content" className="flex-1">
          {children}
        </main>

        <footer className="border-t border-[var(--aa-border)] bg-[var(--aa-bg-secondary)]/55">
          <div className="max-w-[1280px] mx-auto px-6 py-14 grid grid-cols-2 md:grid-cols-5 gap-10 text-sm">
            <div className="col-span-2 space-y-3">
              <BrandLogo size="md" />
              <p className="text-[var(--aa-muted)] max-w-sm leading-relaxed text-sm">
                One Platform. Endless Possibilities. Private browser-first PDF editing, file conversion, and developer utilities built by AAHORA Technologies.
              </p>
            </div>

            <div>
              <div className="font-medium text-[var(--aa-text)] mb-3.5 text-xs tracking-wide">Platform</div>
              <ul className="space-y-2.5 text-[var(--aa-muted)]">
                <li><button type="button" onClick={() => onNavigate({ page: 'tools', category: 'all' })} className="hover:text-[var(--aa-text)] transition-colors cursor-pointer">All Tools</button></li>
                <li><button type="button" onClick={() => onNavigate({ page: 'pdf-studio' })} className="hover:text-[var(--aa-text)] transition-colors cursor-pointer">PDF Studio</button></li>
                <li><button type="button" onClick={() => onNavigate({ page: 'humanizer-studio' })} className="hover:text-[var(--aa-text)] transition-colors cursor-pointer">Humanizer Studio</button></li>
                <li><button type="button" onClick={() => onNavigate({ page: 'tools', category: 'developer' })} className="hover:text-[var(--aa-text)] transition-colors cursor-pointer">Developer</button></li>
                <li><button type="button" onClick={() => onNavigate({ page: 'tools', category: 'image' })} className="hover:text-[var(--aa-text)] transition-colors cursor-pointer">Image Tools</button></li>
                <li><button type="button" onClick={() => onNavigate({ page: 'pricing' })} className="hover:text-[var(--aa-text)] transition-colors cursor-pointer">Pricing</button></li>
              </ul>
            </div>

            <div>
              <div className="font-medium text-[var(--aa-text)] mb-3.5 text-xs tracking-wide">Resources</div>
              <ul className="space-y-2.5 text-[var(--aa-muted)]">
                <li><button type="button" onClick={() => onNavigate({ page: 'dashboard', tab: 'overview' })} className="hover:text-[var(--aa-text)] transition-colors cursor-pointer">Dashboard</button></li>
                <li><button type="button" onClick={() => onNavigate({ page: 'help' })} className="hover:text-[var(--aa-text)] transition-colors cursor-pointer">Help Center</button></li>
                <li><button type="button" onClick={() => onNavigate({ page: 'contact' })} className="hover:text-[var(--aa-text)] transition-colors cursor-pointer">Contact</button></li>
                <li>
                  <a
                    href={`mailto:${siteSettings?.contactEmail?.trim() || 'aahora@ahsanali.bond'}`}
                    className="hover:text-[var(--aa-text)] transition-colors break-all"
                  >
                    {siteSettings?.contactEmail?.trim() || 'aahora@ahsanali.bond'}
                  </a>
                </li>
              </ul>
            </div>

            <div>
              <div className="font-medium text-[var(--aa-text)] mb-3.5 text-xs tracking-wide">Legal</div>
              <ul className="space-y-2.5 text-[var(--aa-muted)]">
                <li><button type="button" onClick={() => onNavigate({ page: 'privacy' })} className="hover:text-[var(--aa-text)] transition-colors cursor-pointer">Privacy Policy</button></li>
                <li><button type="button" onClick={() => onNavigate({ page: 'terms' })} className="hover:text-[var(--aa-text)] transition-colors cursor-pointer">Terms of Service</button></li>
                <li><button type="button" onClick={() => onNavigate({ page: 'cookies' })} className="hover:text-[var(--aa-text)] transition-colors cursor-pointer">Cookie Policy</button></li>
                <li><button type="button" onClick={openCookiePreferences} className="hover:text-[var(--aa-text)] transition-colors cursor-pointer">Cookie Preferences</button></li>
              </ul>
            </div>
          </div>

          <div className="border-t border-[var(--aa-border)]">
            <div className="max-w-[1280px] mx-auto px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[var(--aa-subtle)]">
              <span>{siteSettings?.footerCopyright?.trim() || `© ${new Date().getFullYear()} AAHORA Technologies. Founded by Ahsan Ali.`}</span>
              {socialLinks.length > 0 ? (
                <div className="flex items-center gap-4">
                  {socialLinks.map((s) => (
                    <a
                      key={s.label}
                      href={s.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="hover:text-[var(--aa-text)] transition-colors"
                    >
                      {s.label}
                    </a>
                  ))}
                </div>
              ) : (
                <span>Private processing · No watermarks</span>
              )}
            </div>
          </div>
        </footer>
      </div>
    );
  }

  // SaaS Workspace Layout (Sidebar + Breadcrumb Header)
  const sidebarContent = (
    <div className="flex flex-col h-full bg-[var(--aa-surface)] dark:bg-[#0D0B17] border-r border-[var(--aa-border)]">
      <div className="h-14 px-5 flex items-center justify-between border-b border-[var(--aa-border)] shrink-0">
        <button
          type="button"
          onClick={() => onNavigate({ page: 'home' })}
          aria-label="AAHORA Home"
          className="cursor-pointer"
        >
          <BrandLogo size="sm" />
        </button>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          aria-label="Close sidebar"
          className="lg:hidden p-1.5 rounded-lg text-[var(--aa-muted)] hover:text-[var(--aa-text)] hover:bg-[var(--aa-hover)] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        <div className="space-y-1">
          <button
            type="button"
            onClick={() => {
              onNavigate({ page: 'pdf-studio' });
              setSidebarOpen(false);
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium bg-[var(--aa-primary)]/10 text-[var(--aa-primary)] hover:bg-[var(--aa-primary)]/16 transition-colors cursor-pointer"
          >
            <PenTool className="w-4 h-4 shrink-0" />
            <span className="truncate">PDF Studio</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onNavigate({ page: 'humanizer-studio' });
              setSidebarOpen(false);
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium text-[var(--aa-muted)] hover:bg-[var(--aa-hover)] hover:text-[var(--aa-text)] transition-colors cursor-pointer"
          >
            <Sparkles className="w-4 h-4 shrink-0 text-[#7654F6] dark:text-[#A78BFA]" />
            <span className="truncate">Humanizer Studio</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onNavigate({ page: 'tools', category: 'all' });
              setSidebarOpen(false);
            }}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
              route.page === 'tools' && (!route.category || route.category === 'all')
                ? 'bg-[var(--aa-hover)] text-[var(--aa-text)]'
                : 'text-[var(--aa-muted)] hover:bg-[var(--aa-hover)] hover:text-[var(--aa-text)]'
            }`}
          >
            <Wrench className="w-4 h-4 shrink-0" />
            <span className="truncate">All Tools</span>
          </button>
        </div>

        <div>
          <div className="px-3 mb-2 text-[11px] font-medium text-[var(--aa-subtle)]">Categories</div>
          <div className="space-y-0.5">
            {TOOL_CATEGORIES.map((cat) => {
              const active = route.page === 'tools' && route.category === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    onNavigate({ page: 'tools', category: cat.id });
                    setSidebarOpen(false);
                  }}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg text-sm transition-colors cursor-pointer ${
                    active
                      ? 'bg-[var(--aa-hover)] text-[var(--aa-text)] font-medium'
                      : 'text-[var(--aa-muted)] hover:bg-[var(--aa-hover)] hover:text-[var(--aa-text)]'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <ToolIcon
                      name={cat.icon}
                      className={`w-4 h-4 shrink-0 ${active ? 'text-[var(--aa-primary)]' : 'opacity-75'}`}
                    />
                    <span className="truncate">{cat.shortName}</span>
                  </span>
                  <span className="text-[11px] font-mono tabular-nums text-[var(--aa-subtle)]">
                    {categoryCounts[cat.id] || 0}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div className="px-3 mb-2 text-[11px] font-medium text-[var(--aa-subtle)]">Account</div>
          <div className="space-y-0.5">
            <button
              type="button"
              onClick={() => {
                onNavigate({ page: 'dashboard', tab: 'overview' });
                setSidebarOpen(false);
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-sm transition-colors cursor-pointer ${
                route.page === 'dashboard'
                  ? 'bg-[var(--aa-hover)] text-[var(--aa-text)] font-medium'
                  : 'text-[var(--aa-muted)] hover:bg-[var(--aa-hover)] hover:text-[var(--aa-text)]'
              }`}
            >
              <LayoutDashboard className="w-4 h-4 shrink-0" />
              <span>Dashboard</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onNavigate({ page: 'help' });
                setSidebarOpen(false);
              }}
              className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-sm text-[var(--aa-muted)] hover:bg-[var(--aa-hover)] hover:text-[var(--aa-text)] cursor-pointer transition-colors"
            >
              <HelpCircle className="w-4 h-4 shrink-0" />
              <span>Help</span>
            </button>
          </div>
        </div>
      </div>

      <div className="p-3.5 border-t border-[var(--aa-border)] flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() =>
            onNavigate(user ? { page: 'dashboard', tab: 'settings' } : { page: 'auth', mode: 'login' })
          }
          className="inline-flex items-center gap-2 min-w-0 text-xs font-medium text-[var(--aa-text)] hover:text-[var(--aa-primary)] truncate cursor-pointer transition-colors"
        >
          {user?.avatarUrl && (
            <img
              src={user.avatarUrl}
              alt={user.name}
              referrerPolicy="no-referrer"
              className="w-6 h-6 rounded-full object-cover border border-[var(--aa-border-strong)] shrink-0"
            />
          )}
          <span className="truncate">{user ? user.name : 'Sign in'}</span>
        </button>
        {themeToggleBtn}
      </div>
    </div>
  );

  const crumbLabel =
    route.page === 'tools'
      ? route.category && route.category !== 'all'
        ? TOOL_CATEGORIES.find((c) => c.id === route.category)?.name || 'Tools'
        : 'All Tools'
      : route.page === 'tool'
        ? route.toolId
        : route.page === 'dashboard'
          ? 'Dashboard'
          : 'Workspace';

  return (
    <div className="min-h-screen flex bg-[var(--aa-bg)] text-[var(--aa-text)] transition-colors duration-200">
      <aside className="hidden lg:block w-60 shrink-0 sticky top-0 h-screen">{sidebarContent}</aside>

      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/55 backdrop-blur-xs" onClick={() => setSidebarOpen(false)} />
          <div className="relative w-64 max-w-[85vw] h-full">{sidebarContent}</div>
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 border-b border-[var(--aa-border)] bg-[var(--aa-bg)]/90 backdrop-blur-xl">
          <div className="h-14 px-4 sm:px-6 flex items-center justify-between gap-4">
            <div className="flex items-center gap-2 min-w-0 text-sm shrink-0">
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                aria-label="Open menu"
                className="lg:hidden p-1.5 -ml-1.5 rounded-lg text-[var(--aa-muted)] hover:text-[var(--aa-text)] hover:bg-[var(--aa-hover)] cursor-pointer"
              >
                <Menu className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate({ page: 'home' })}
                className="text-[var(--aa-muted)] hover:text-[var(--aa-text)] whitespace-nowrap shrink-0 cursor-pointer font-medium transition-colors"
              >
                AAHORA
              </button>
              <ChevronRight className="w-3.5 h-3.5 text-[var(--aa-subtle)] shrink-0" />
              <span className="font-medium text-[var(--aa-text)] truncate max-w-[140px] sm:max-w-[200px]">
                {crumbLabel}
              </span>
            </div>

            <div className="hidden md:block flex-1 max-w-md mx-2">
              <GlobalSearchBar
                onNavigate={onNavigate}
                disabledTools={disabledTools}
                placeholder="Search any tool or task..."
              />
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onNavigate({ page: 'pricing' })}
                className="hidden sm:inline-flex text-xs font-medium text-[var(--aa-muted)] hover:text-[var(--aa-text)] px-2.5 py-1.5 whitespace-nowrap cursor-pointer transition-colors"
              >
                Pricing
              </button>
              <div className="hidden sm:block">{themeToggleBtn}</div>
              <Button variant="primary" size="xs" onClick={() => onNavigate({ page: 'pdf-studio' })}>
                PDF Studio
              </Button>
            </div>
          </div>
          <div className="md:hidden px-4 pb-2.5">
            <GlobalSearchBar
              onNavigate={onNavigate}
              disabledTools={disabledTools}
              placeholder="Search any tool..."
            />
          </div>
        </header>

        <main id="main-content" className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
