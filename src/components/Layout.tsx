import { useMemo, useState, type ReactNode } from 'react';
import {
  ChevronRight,
  HelpCircle,
  LayoutDashboard,
  Menu,
  PenTool,
  Wrench,
  X,
} from 'lucide-react';
import { TOOL_CATEGORIES, TOOL_REGISTRY } from '../data/toolRegistry';
import type { AppRoute, UserProfile } from '../types/toolnova';
import { BrandLogo } from './BrandLogo';
import { GlobalSearchBar } from './GlobalSearchBar';
import { ToolIcon } from './ToolIcon';

interface LayoutProps {
  route: AppRoute;
  onNavigate: (r: AppRoute) => void;
  user: UserProfile | null;
  disabledTools?: string[];
  maintenanceMode?: boolean;
  children: ReactNode;
}

const MARKETING_PAGES = new Set(['home', 'pricing', 'help', 'contact', 'privacy', 'terms', 'auth', 'deploy']);

export function Layout({
  route,
  onNavigate,
  user,
  disabledTools = [],
  maintenanceMode = false,
  children,
}: LayoutProps) {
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

  const isStudio = route.page === 'pdf-studio';
  const isAdmin = route.page === 'admin';
  const isMarketing = MARKETING_PAGES.has(route.page);

  if (isStudio) {
    return (
      <div className="h-screen w-screen overflow-hidden flex flex-col bg-[#080B13] text-[#F8FAFC]">
        {children}
      </div>
    );
  }

  if (isAdmin) {
    return (
      <div className="min-h-screen w-full bg-[#070A12] text-[#F8FAFC]">
        {children}
      </div>
    );
  }

  if (isMarketing) {
    const navCls = (active: boolean) =>
      `transition-colors whitespace-nowrap shrink-0 cursor-pointer py-1 ${
        active ? 'text-white font-semibold border-b-2 border-[#7654F6]' : 'text-slate-300 hover:text-white'
      }`;

    return (
      <div className="min-h-screen flex flex-col bg-[#090B14] text-[#F8FAFC]">
        {/* Clean 3-zone Top Bar Contract */}
        <header className="sticky top-0 z-40 border-b border-white/[0.07] bg-[#090B14]/88 backdrop-blur-xl">
          <div className="max-w-[1280px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 lg:gap-6">
            <button
              onClick={() => onNavigate({ page: 'home' })}
              aria-label="AAHORA Home"
              className="whitespace-nowrap shrink-0 cursor-pointer"
            >
              <BrandLogo />
            </button>

            <nav className="hidden xl:flex items-center gap-6 text-sm font-medium shrink-0">
              <button
                onClick={() => onNavigate({ page: 'tools', category: 'all' })}
                className={navCls(route.page === 'tools' && route.category !== 'developer')}
              >
                AAHORA Tools
              </button>
              <button
                onClick={() => onNavigate({ page: 'pdf-studio' })}
                className={navCls(false)}
              >
                AAHORA PDF
              </button>
              <button
                onClick={() => onNavigate({ page: 'tools', category: 'developer' })}
                className={navCls(route.page === 'tools' && route.category === 'developer')}
              >
                AAHORA Dev
              </button>
              <button
                onClick={() => onNavigate({ page: 'pricing' })}
                className={navCls(route.page === 'pricing')}
              >
                Pricing
              </button>
            </nav>

            <div className="hidden md:block flex-1 max-w-md min-w-[200px]">
              <GlobalSearchBar
                onNavigate={onNavigate}
                disabledTools={disabledTools}
                placeholder="Search any tool or task..."
              />
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <button
                onClick={() => onNavigate(user ? { page: 'dashboard', tab: 'overview' } : { page: 'auth', mode: 'login' })}
                className="hidden sm:inline-flex items-center px-4 py-2 text-sm font-semibold text-white bg-[#7654F6] hover:bg-[#6442e8] shadow-[0_6px_20px_rgba(118,84,246,0.3)] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {user ? 'Dashboard' : 'Open Workspace'}
              </button>
              <button
                onClick={() => setMobileMenuOpen((v) => !v)}
                aria-label="Toggle navigation menu"
                className="xl:hidden p-2 rounded-lg text-slate-300 hover:bg-white/[0.07] cursor-pointer"
              >
                {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
              </button>
            </div>
          </div>

          <div className="md:hidden px-4 pb-3">
            <GlobalSearchBar
              onNavigate={onNavigate}
              disabledTools={disabledTools}
              placeholder="Search any tool (no exact words needed)..."
            />
          </div>

          {mobileMenuOpen && (
            <div className="xl:hidden border-t border-slate-200 dark:border-slate-800 px-6 py-4 space-y-2 bg-white dark:bg-[#111827]">
              {[
                { label: 'AAHORA Tools', target: { page: 'tools', category: 'all' } as AppRoute },
                { label: 'AAHORA PDF', target: { page: 'pdf-studio' } as AppRoute },
                { label: 'AAHORA Dev', target: { page: 'tools', category: 'developer' } as AppRoute },
                { label: 'Converters', target: { page: 'tools', category: 'converter' } as AppRoute },
                { label: 'Pricing', target: { page: 'pricing' } as AppRoute },
                { label: user ? 'Dashboard' : 'Sign In', target: (user ? { page: 'dashboard', tab: 'overview' } : { page: 'auth', mode: 'login' }) as AppRoute },
              ].map((item) => (
                <button
                  key={item.label}
                  onClick={() => {
                    onNavigate(item.target);
                    setMobileMenuOpen(false);
                  }}
                  className="block w-full text-left py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:text-[#7654F6] cursor-pointer"
                >
                  {item.label}
                </button>
              ))}
            </div>
          )}
        </header>

        <main className="flex-1">
          {maintenanceMode && (
            <div className="border-b border-amber-500/30 bg-amber-500/10 text-amber-200 px-4 py-2 text-xs text-center">
              Scheduled maintenance is currently in progress. Some server operations may experience brief interruptions.
            </div>
          )}
          {children}
        </main>

        <footer className="border-t border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0D101B]">
          <div className="max-w-[1280px] mx-auto px-6 py-12 grid grid-cols-2 md:grid-cols-5 gap-8 text-sm">
            <div className="col-span-2">
              <BrandLogo size="lg" />
              <p className="mt-3 text-slate-400 max-w-sm leading-relaxed">
                One Name. Endless Possibilities. Fast, private PDF editing, file conversion, and developer utilities built by AAHORA Technologies.
              </p>
            </div>

            <div>
              <div className="font-semibold text-white mb-3">Platform</div>
              <ul className="space-y-2 text-slate-400">
                <li><button onClick={() => onNavigate({ page: 'tools', category: 'all' })} className="hover:text-white cursor-pointer">AAHORA Tools</button></li>
                <li><button onClick={() => onNavigate({ page: 'pdf-studio' })} className="hover:text-white cursor-pointer">AAHORA PDF</button></li>
                <li><button onClick={() => onNavigate({ page: 'tools', category: 'developer' })} className="hover:text-white cursor-pointer">AAHORA Dev</button></li>
                <li><button onClick={() => onNavigate({ page: 'tools', category: 'image' })} className="hover:text-white cursor-pointer">Image Tools</button></li>
                <li><button onClick={() => onNavigate({ page: 'pricing' })} className="hover:text-white cursor-pointer">Pricing</button></li>
              </ul>
            </div>

            <div>
              <div className="font-semibold text-white mb-3">Account</div>
              <ul className="space-y-2 text-slate-400">
                <li><button onClick={() => onNavigate({ page: 'dashboard', tab: 'overview' })} className="hover:text-white cursor-pointer">User Dashboard</button></li>
                <li><button onClick={() => onNavigate({ page: 'help' })} className="hover:text-white cursor-pointer">Help Center</button></li>
              </ul>
            </div>

            <div>
              <div className="font-semibold text-white mb-3">Legal</div>
              <ul className="space-y-2 text-slate-400">
                <li><button onClick={() => onNavigate({ page: 'contact' })} className="hover:text-white cursor-pointer">Contact</button></li>
                <li><button onClick={() => onNavigate({ page: 'privacy' })} className="hover:text-white cursor-pointer">Privacy Policy</button></li>
                <li><button onClick={() => onNavigate({ page: 'terms' })} className="hover:text-white cursor-pointer">Terms of Service</button></li>
              </ul>
            </div>
          </div>
          <div className="border-t border-slate-200 dark:border-slate-800/70">
            <div className="max-w-[1280px] mx-auto px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>© {new Date().getFullYear()} AAHORA Technologies. Founded by Ahsan Ali.</span>
              <span>Private processing · No watermarks</span>
            </div>
          </div>
        </footer>
      </div>
    );
  }

  // SaaS Workspace Layout (Sidebar + Breadcrumb Header)
  const sidebarContent = (
    <div className="flex flex-col h-full bg-white dark:bg-[#0D101B] border-r border-slate-200 dark:border-slate-800/80">
      <div className="h-14 px-5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800/80 shrink-0">
        <button
          onClick={() => onNavigate({ page: 'home' })}
          aria-label="AAHORA Home"
          className="cursor-pointer"
        >
          <BrandLogo size="sm" />
        </button>
        <button
          onClick={() => setSidebarOpen(false)}
          className="lg:hidden p-1 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        <div className="space-y-1">
          <button
            onClick={() => { onNavigate({ page: 'pdf-studio' }); setSidebarOpen(false); }}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium bg-[#7654F6]/12 text-[#6D4AFF] dark:text-[#A78BFA] hover:bg-[#7654F6]/20 transition-colors cursor-pointer"
          >
            <PenTool className="w-4 h-4 shrink-0" />
            <span className="truncate">PDF Studio</span>
          </button>
          <button
            onClick={() => { onNavigate({ page: 'tools', category: 'all' }); setSidebarOpen(false); }}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
              route.page === 'tools' && (!route.category || route.category === 'all')
                ? 'bg-slate-100 dark:bg-slate-800/80 text-slate-900 dark:text-white'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/50 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Wrench className="w-4 h-4 shrink-0" />
            <span className="truncate">All Tools</span>
          </button>
        </div>

        <div>
          <div className="px-3 mb-2 text-xs font-medium text-slate-400 dark:text-slate-500">Categories</div>
          <div className="space-y-0.5">
            {TOOL_CATEGORIES.map((cat) => {
              const active = route.page === 'tools' && route.category === cat.id;
              return (
                <button
                  key={cat.id}
                  onClick={() => { onNavigate({ page: 'tools', category: cat.id }); setSidebarOpen(false); }}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg text-sm transition-colors cursor-pointer ${
                    active
                      ? 'bg-white/[0.08] text-white font-medium'
                      : 'text-slate-400 hover:bg-white/[0.04] hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <ToolIcon name={cat.icon} className="w-4 h-4 shrink-0 opacity-80" />
                    <span className="truncate">{cat.shortName}</span>
                  </span>
                  <span className="text-[11px] font-mono tabular-nums text-slate-500">
                    {categoryCounts[cat.id] || 0}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div className="px-3 mb-2 text-xs font-medium text-slate-400 dark:text-slate-500">Account</div>
          <div className="space-y-0.5">
            <button
              onClick={() => { onNavigate({ page: 'dashboard', tab: 'overview' }); setSidebarOpen(false); }}
              className={`w-full flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-sm transition-colors cursor-pointer ${
                route.page === 'dashboard'
                  ? 'bg-slate-100 dark:bg-slate-800/80 text-slate-900 dark:text-white font-medium'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/50'
              }`}
            >
              <LayoutDashboard className="w-4 h-4 shrink-0" />
              <span>Dashboard</span>
            </button>
            <button
              onClick={() => { onNavigate({ page: 'help' }); setSidebarOpen(false); }}
              className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-sm text-slate-400 hover:bg-slate-800/50 cursor-pointer"
            >
              <HelpCircle className="w-4 h-4 shrink-0" />
              <span>Help</span>
            </button>
          </div>
        </div>
      </div>

      <div className="p-3 border-t border-slate-800/80 flex items-center justify-between gap-2">
        <span className="text-[11px] text-slate-500">AAHORA</span>
        <button
          onClick={() => onNavigate(user ? { page: 'dashboard', tab: 'settings' } : { page: 'auth', mode: 'login' })}
          className="text-xs font-medium text-[#A78BFA] hover:underline truncate cursor-pointer"
        >
          {user ? user.name : 'Sign in'}
        </button>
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
    <div className="min-h-screen flex bg-[#090B14] text-[#F8FAFC]">
      <aside className="hidden lg:block w-60 shrink-0 sticky top-0 h-screen">{sidebarContent}</aside>

      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/60" onClick={() => setSidebarOpen(false)} />
          <div className="relative w-64 max-w-[85vw] h-full">{sidebarContent}</div>
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 border-b border-white/[0.07] bg-[#090B14]/90 backdrop-blur-xl">
          <div className="h-14 px-4 sm:px-6 flex items-center justify-between gap-4">
            <div className="flex items-center gap-2 min-w-0 text-sm shrink-0">
              <button
                onClick={() => setSidebarOpen(true)}
                aria-label="Open menu"
                className="lg:hidden p-1.5 -ml-1.5 rounded-lg text-slate-300 hover:bg-white/[0.07] cursor-pointer"
              >
                <Menu className="w-5 h-5" />
              </button>
              <button
                onClick={() => onNavigate({ page: 'home' })}
                className="text-slate-400 hover:text-white whitespace-nowrap shrink-0 cursor-pointer font-medium"
              >
                AAHORA
              </button>
              <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="font-medium text-slate-900 dark:text-white truncate max-w-[140px] sm:max-w-[200px]">{crumbLabel}</span>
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
                onClick={() => onNavigate({ page: 'pricing' })}
                className="hidden sm:inline-flex text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white px-2.5 py-1.5 whitespace-nowrap cursor-pointer"
              >
                Pricing
              </button>
              <button
                onClick={() => onNavigate({ page: 'pdf-studio' })}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#7654F6] hover:bg-[#6442e8] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Open PDF Studio
              </button>
            </div>
          </div>
          <div className="md:hidden px-4 pb-2.5">
            <GlobalSearchBar
              onNavigate={onNavigate}
              disabledTools={disabledTools}
              placeholder="Search any tool (no exact words needed)..."
            />
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {maintenanceMode && (
            <div className="mb-4 rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-200 px-4 py-2.5 text-xs">
              Scheduled maintenance is currently active. Core in-browser tools remain available.
            </div>
          )}
          {children}
        </main>
      </div>
    </div>
  );
}
