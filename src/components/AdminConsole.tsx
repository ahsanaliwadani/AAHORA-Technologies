import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  Bell,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Code2,
  CreditCard,
  DatabaseBackup,
  ExternalLink,
  FileSearch,
  Layers,
  Lock,
  LogOut,
  Megaphone,
  Menu,
  MessageSquare,
  Moon,
  RefreshCw,
  Search,
  Server,
  Settings,
  Shield,
  ShieldCheck,
  Sparkles,
  Sun,
  Tag,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { api, setAuthToken, type AdminOverviewResponse } from '../lib/api';
import { ADMIN_ROLE_DEFINITIONS, hasAdminPermission } from '../lib/rbac';
import type { AdminTabId, AppRoute, UserProfile } from '../types/toolnova';
import { BrandLogo } from './BrandLogo';
import { ALL_NAV_ITEMS, normalizeAdminTab, type AdminNavItem } from './admin/adminNav';
import { BillingSection } from './admin/BillingSection';
import { CommandPalette } from './admin/CommandPalette';
import { ContentSeoSection } from './admin/ContentSeoSection';
import { DevIntegrationsSection } from './admin/DevIntegrationsSection';
import { ExecutiveDashboard } from './admin/ExecutiveDashboard';
import { HumanizerAdminSection } from './admin/HumanizerAdminSection';
import { SupportSection } from './admin/SupportSection';
import { SystemSecuritySection } from './admin/SystemSecuritySection';
import { ToolsSection } from './admin/ToolsSection';
import { ToastStack, type ToastItem } from './admin/UiPrimitives';
import { UsersSection } from './admin/UsersSection';
import { WebsiteSettingsSection } from './admin/WebsiteSettingsSection';

interface AdminConsoleProps {
  user: UserProfile | null;
  isAdminSession?: boolean;
  sessionChecking?: boolean;
  initialTab?: AdminTabId;
  adminSlug?: string;
  onAuthSuccess: (token: string, u: UserProfile) => void;
  onLogout: () => void;
  onConfigChanged: () => void;
  onNavigate: (r: AppRoute) => void;
}

type DateRange = '24h' | '7d' | '30d' | '90d' | '365d' | 'all';

const THEME_STORAGE_KEY = 'aahora-admin-theme';
const SIDEBAR_STORAGE_KEY = 'aahora-cc-collapsed';

function NavIcon({ iconKey, className }: { iconKey: AdminNavItem['iconKey']; className?: string }) {
  switch (iconKey) {
    case 'overview':
      return <Activity className={className} />;
    case 'analytics':
      return <BarChart3 className={className} />;
    case 'users':
      return <Users className={className} />;
    case 'tools':
      return <Wrench className={className} />;
    case 'payments':
    case 'billing':
      return <CreditCard className={className} />;
    case 'plans':
      return <Layers className={className} />;
    case 'coupons':
      return <Tag className={className} />;
    case 'announcements':
      return <Megaphone className={className} />;
    case 'tickets':
      return <MessageSquare className={className} />;
    case 'system':
      return <Server className={className} />;
    case 'security':
      return <ShieldCheck className={className} />;
    case 'audit':
      return <FileSearch className={className} />;
    case 'settings':
      return <Settings className={className} />;
    case 'backups':
      return <DatabaseBackup className={className} />;
    case 'developer':
      return <Code2 className={className} />;
    case 'humanizer':
      return <Sparkles className={className} />;
    default:
      return <Activity className={className} />;
  }
}

export function AdminConsole({
  user,
  isAdminSession = false,
  sessionChecking = false,
  initialTab = 'overview',
  adminSlug = 'admin',
  onAuthSuccess,
  onLogout,
  onConfigChanged,
  onNavigate,
}: AdminConsoleProps) {
  const [tab, setTab] = useState<AdminTabId>(() => normalizeAdminTab(initialTab));
  const [range, setRange] = useState<DateRange>('7d');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SIDEBAR_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [adminTheme, setAdminTheme] = useState<'dark' | 'light'>(() => {
    try {
      return localStorage.getItem(THEME_STORAGE_KEY) === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });

  // Auth gate state
  const [available, setAvailable] = useState<boolean | null>(null);
  const [email, setEmail] = useState('');
  const [passcode, setPasscode] = useState('');
  const [authError, setAuthError] = useState('');
  const [authBusy, setAuthBusy] = useState(false);

  // Overview state
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [loadError, setLoadError] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  // Command palette, notifications, toasts, external user inspect
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [inspectUserId, setInspectUserId] = useState<string | null>(null);

  const isAdmin = user?.role === 'admin' && isAdminSession;

  const pushToast = useCallback((tone: ToastItem['tone'], message: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-4), { id, tone, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const toggleTheme = useCallback(() => {
    setAdminTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      try {
        localStorage.setItem(THEME_STORAGE_KEY, next);
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const toggleSidebarCollapsed = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? '1' : '0');
      } catch {
        // ignore
      }
      return next;
    });
  };

  useEffect(() => {
    setTab(normalizeAdminTab(initialTab));
  }, [initialTab]);

  useEffect(() => {
    api.adminStatus(adminSlug).then((s) => setAvailable(s.available)).catch(() => setAvailable(false));
  }, [adminSlug]);

  // Global Ctrl+K / Cmd+K shortcut
  useEffect(() => {
    if (!isAdmin) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isAdmin]);

  const refreshOverview = useCallback(
    async (targetRange: DateRange = range) => {
      setRefreshing(true);
      setLoadError('');
      try {
        const data = await api.adminOverview(targetRange);
        setOverview(data);
      } catch (err) {
        setLoadError(err instanceof Error ? err.message : 'Unable to load Control Center metrics.');
      } finally {
        setRefreshing(false);
      }
    },
    [range]
  );

  useEffect(() => {
    if (isAdmin) {
      void refreshOverview(range);
    }
  }, [isAdmin, range, refreshOverview]);

  const switchTab = useCallback((next: AdminTabId) => {
    const normalized = normalizeAdminTab(next);
    setTab(normalized);
    setMobileNavOpen(false);
    setNotifOpen(false);
    window.location.hash = `#/${adminSlug}/${normalized}`;
  }, [adminSlug]);

  const permittedItems = useMemo(() => {
    return ALL_NAV_ITEMS.filter((item) => !item.permission || hasAdminPermission(user, item.permission));
  }, [user]);

  // Redirect if current tab isn't permitted for this RBAC role
  useEffect(() => {
    if (!isAdmin || permittedItems.length === 0) return;
    const currentAllowed = permittedItems.some((item) => item.id === tab);
    if (!currentAllowed) {
      setTab(permittedItems[0].id);
    }
  }, [isAdmin, permittedItems, tab]);

  // Wait briefly for HttpOnly session cookie restoration before showing login gate
  if (!isAdmin && sessionChecking) {
    return (
      <div className="aahora-cc min-h-screen flex flex-col items-center justify-center px-4 py-12" data-theme={adminTheme}>
        <div className="flex flex-col items-center gap-4 text-center">
          <BrandLogo size="md" />
          <div className="inline-flex items-center gap-2 text-xs" style={{ color: 'var(--cc-muted)' }}>
            <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#A78BFA]" />
            Restoring session...
          </div>
        </div>
      </div>
    );
  }

  // Isolated Admin Authentication Gate
  if (!isAdmin) {
    return (
      <div className="aahora-cc min-h-screen flex flex-col items-center justify-center px-4 py-12" data-theme="dark">
        <div className="w-full max-w-md cc-card rounded-2xl p-8 space-y-6 shadow-2xl">
          <div className="flex items-center justify-between">
            <BrandLogo size="md" />
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#A78BFA]">
              <Lock className="w-3.5 h-3.5" /> Control Center
            </span>
          </div>

          <div className="space-y-1.5">
            <h1 className="font-display text-xl font-bold">AAHORA Control Center Access</h1>
            {available === false ? (
              <p className="text-xs text-amber-300 leading-relaxed">
                Portal access is currently unavailable. Please verify your server configuration and try again.
              </p>
            ) : (
              <p className="text-xs leading-relaxed" style={{ color: 'var(--cc-muted)' }}>
                Restricted operations plane. Repeated failed attempts trigger an automatic 30-minute lockout.
              </p>
            )}
          </div>

          {available !== false && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setAuthError('');
                setAuthBusy(true);
                try {
                  const res = await api.adminClaim(passcode, email, adminSlug);
                  setPasscode('');
                  setAuthToken(res.token);
                  onAuthSuccess(res.token, res.user);
                } catch (err) {
                  setAuthError(err instanceof Error ? err.message : 'Authorization failed.');
                } finally {
                  setAuthBusy(false);
                }
              }}
              className="space-y-3.5"
            >
              <div>
                <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--cc-muted)' }}>
                  Administrator Email
                </label>
                <input
                  type="email"
                  required
                  autoComplete="off"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Enter admin email"
                  className="cc-input w-full h-10 px-3 rounded-xl text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--cc-muted)' }}>
                  Access Key
                </label>
                <input
                  type="password"
                  required
                  autoComplete="new-password"
                  minLength={8}
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  placeholder="Enter access key"
                  className="cc-input w-full h-10 px-3 rounded-xl text-sm"
                />
              </div>

              {authError && (
                <div className="p-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-400">
                  {authError}
                </div>
              )}

              <button
                type="submit"
                disabled={authBusy || available === null}
                className="w-full h-10 rounded-xl bg-[#7654F6] hover:bg-[#6442e8] disabled:opacity-60 text-white text-sm font-semibold cursor-pointer transition-colors"
              >
                {authBusy ? 'Verifying Credentials...' : 'Unlock Control Center'}
              </button>
            </form>
          )}

          <div className="pt-3 border-t flex items-center justify-between text-xs" style={{ borderColor: 'var(--cc-border)', color: 'var(--cc-muted)' }}>
            <span>4-hour session lifetime</span>
            <button
              type="button"
              onClick={() => onNavigate({ page: 'home' })}
              className="hover:opacity-100 opacity-80 inline-flex items-center gap-1 cursor-pointer"
            >
              Return to site <ExternalLink className="w-3 h-3" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  const activeNavItem = permittedItems.find((i) => i.id === tab) || permittedItems[0];
  const roleLabel =
    ADMIN_ROLE_DEFINITIONS[user.adminRole || 'super_owner']?.label || 'Super Owner';

  const getBadgeCount = (key?: AdminNavItem['badgeKey']): number | undefined => {
    if (!overview || !key) return undefined;
    if (key === 'pendingPayments') return overview.stats.pendingPayments || undefined;
    if (key === 'openTickets') return overview.stats.openTickets || undefined;
    if (key === 'disabledTools') return overview.stats.disabledToolsCount || undefined;
    if (key === 'unreadNotifications') return overview.unreadNotificationsCount || undefined;
    return undefined;
  };

  const renderSidebar = (collapsed: boolean) => (
    <div
      className="flex flex-col h-full border-r select-none"
      style={{ backgroundColor: 'var(--cc-sidebar)', borderColor: 'var(--cc-border)' }}
    >
      {/* Brand Header */}
      <div
        className={`h-16 flex items-center border-b shrink-0 ${collapsed ? 'justify-center px-2' : 'justify-between px-4'}`}
        style={{ borderColor: 'var(--cc-border)' }}
      >
        {!collapsed ? (
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-[#7654F6]/20 border border-[#7654F6]/40 flex items-center justify-center text-[#A78BFA] shrink-0">
              <Shield className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="font-display text-sm font-bold truncate">AAHORA Control</div>
              <div className="text-[10px] font-mono truncate" style={{ color: 'var(--cc-muted)' }}>
                {roleLabel}
              </div>
            </div>
          </div>
        ) : (
          <div
            className="w-9 h-9 rounded-xl bg-[#7654F6]/20 border border-[#7654F6]/40 flex items-center justify-center text-[#A78BFA]"
            title="AAHORA Control Center"
          >
            <Shield className="w-4 h-4" />
          </div>
        )}

        <button
          type="button"
          onClick={() => setMobileNavOpen(false)}
          aria-label="Close menu"
          className="lg:hidden p-1.5 opacity-70 hover:opacity-100 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        {!collapsed && (
          <button
            type="button"
            onClick={toggleSidebarCollapsed}
            aria-label="Collapse sidebar"
            title="Collapse sidebar"
            className="hidden lg:inline-flex p-1.5 rounded-lg opacity-65 hover:opacity-100 cc-row cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
        )}
      </div>

      {collapsed && (
        <div className="hidden lg:flex justify-center py-2 border-b" style={{ borderColor: 'var(--cc-border)' }}>
          <button
            type="button"
            onClick={toggleSidebarCollapsed}
            aria-label="Expand sidebar"
            title="Expand sidebar"
            className="p-1.5 rounded-lg opacity-70 hover:opacity-100 cc-row cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Navigation Tabs */}
      <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-1">
        {permittedItems.map((item) => {
          const active = tab === item.id;
          const badge = getBadgeCount(item.badgeKey);
          return (
            <button
              key={item.id}
              type="button"
              title={collapsed ? `${item.label} — ${item.description}` : item.description}
              onClick={() => switchTab(item.id)}
              className={`w-full flex items-center ${
                collapsed ? 'justify-center px-2 py-2.5' : 'justify-between px-3 py-2.5'
              } rounded-xl text-[13px] transition-all duration-150 cursor-pointer border ${
                active
                  ? 'bg-[#7654F6] text-white font-semibold border-[#8E72FA]/70 shadow-[0_6px_18px_-8px_rgba(118,84,246,0.75)]'
                  : 'border-transparent cc-row font-medium'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <NavIcon iconKey={item.iconKey} className="w-4 h-4 shrink-0 opacity-90" />
                {!collapsed && <span className="truncate whitespace-nowrap">{item.label}</span>}
              </span>
              {!collapsed && badge !== undefined && (
                <span
                  className={`px-1.5 py-0.5 rounded-md font-mono text-[10px] tabular-nums shrink-0 ${
                    active ? 'bg-white/20 text-white' : 'bg-[#7654F6]/15 text-[#A78BFA]'
                  }`}
                >
                  {badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Footer Account Controls */}
      <div className="p-2.5 border-t space-y-2 shrink-0" style={{ borderColor: 'var(--cc-border)' }}>
        {!collapsed && (
          <div className="cc-elevated px-2.5 py-2 rounded-xl">
            <div className="text-[10px]" style={{ color: 'var(--cc-muted)' }}>
              Authenticated Operator
            </div>
            <div className="text-xs font-mono truncate">{user.email}</div>
          </div>
        )}
        <div className={`flex ${collapsed ? 'flex-col' : 'flex-row'} gap-1.5`}>
          <button
            type="button"
            title="Return to public AAHORA site"
            onClick={() => onNavigate({ page: 'home' })}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl cc-elevated text-xs font-medium cursor-pointer"
          >
            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
            {!collapsed && <span>Public Site</span>}
          </button>
          <button
            type="button"
            title="Lock & Sign Out"
            onClick={onLogout}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl border border-red-500/35 bg-red-500/10 hover:bg-red-500/20 text-xs font-medium text-red-400 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" />
            {!collapsed && <span>Lock</span>}
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="aahora-cc min-h-screen flex" data-theme={adminTheme}>
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:block shrink-0 sticky top-0 h-screen transition-all duration-200 ${
          sidebarCollapsed ? 'w-[72px]' : 'w-64'
        }`}
      >
        {renderSidebar(sidebarCollapsed)}
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/75" onClick={() => setMobileNavOpen(false)} />
          <div className="relative w-72 max-w-[85vw] h-full">{renderSidebar(false)}</div>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Command Header */}
        <header
          className="sticky top-0 z-30 h-16 px-4 sm:px-6 border-b backdrop-blur-xl flex items-center justify-between gap-3"
          style={{
            borderColor: 'var(--cc-border)',
            backgroundColor: adminTheme === 'dark' ? 'rgba(9, 8, 17, 0.88)' : 'rgba(245, 246, 250, 0.9)',
          }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-2 -ml-2 rounded-xl cc-elevated cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs sm:text-sm">
                <span className="hidden sm:inline" style={{ color: 'var(--cc-muted)' }}>
                  Control Center
                </span>
                <span className="hidden sm:inline opacity-40">/</span>
                <span className="font-semibold truncate">{activeNavItem?.label || 'Overview'}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Command Palette Trigger */}
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="cc-input hidden md:inline-flex items-center justify-between gap-3 h-9 px-3 rounded-xl text-xs w-56 cursor-pointer"
            >
              <span className="inline-flex items-center gap-2 opacity-70">
                <Search className="w-3.5 h-3.5" /> Jump to anything...
              </span>
              <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-white/10">Ctrl+K</kbd>
            </button>
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              aria-label="Command Palette"
              className="md:hidden p-2 rounded-xl cc-elevated cursor-pointer"
            >
              <Search className="w-4 h-4" />
            </button>

            {/* Environment / Maintenance / Coming Soon Quick Toggle */}
            {overview && hasAdminPermission(user, 'settings.manage') && (
              <button
                type="button"
                onClick={async () => {
                  if (overview.siteSettings.maintenanceMode) {
                    await api.adminUpdateSettings({ maintenanceMode: false });
                    await refreshOverview();
                    onConfigChanged();
                    pushToast('info', 'Maintenance mode disabled — site updated.');
                  } else if (overview.siteSettings.comingSoonMode) {
                    await api.adminUpdateSettings({ comingSoonMode: false });
                    await refreshOverview();
                    onConfigChanged();
                    pushToast('info', 'Coming Soon mode disabled — site is now live.');
                  } else {
                    await api.adminUpdateSettings({ maintenanceMode: true });
                    await refreshOverview();
                    onConfigChanged();
                    pushToast('info', 'Maintenance mode enabled across public site.');
                  }
                }}
                className={`hidden sm:inline-flex items-center gap-1.5 px-3 h-9 rounded-xl border text-xs font-medium cursor-pointer ${
                  overview.siteSettings.maintenanceMode
                    ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                    : overview.siteSettings.comingSoonMode
                      ? 'border-[#7654F6]/45 bg-[#7654F6]/15 text-[#C4B5FD]'
                      : 'cc-elevated'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    overview.siteSettings.maintenanceMode
                      ? 'bg-amber-400'
                      : overview.siteSettings.comingSoonMode
                        ? 'bg-[#A78BFA]'
                        : 'bg-emerald-400'
                  }`}
                />
                {overview.siteSettings.maintenanceMode
                  ? 'Maintenance'
                  : overview.siteSettings.comingSoonMode
                    ? 'Coming Soon'
                    : overview.system.environment === 'production'
                      ? 'Prod Live'
                      : 'Dev Live'}
              </button>
            )}

            {/* Notifications Bell */}
            <div className="relative">
              <button
                type="button"
                aria-label="Notifications"
                onClick={() => setNotifOpen((v) => !v)}
                className="relative p-2 rounded-xl cc-elevated cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                {(overview?.unreadNotificationsCount || 0) > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-[#7654F6] text-white font-mono text-[10px] font-bold flex items-center justify-center">
                    {overview!.unreadNotificationsCount > 9 ? '9+' : overview!.unreadNotificationsCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div
                  className="absolute right-0 mt-2 w-80 sm:w-96 cc-card rounded-2xl shadow-2xl overflow-hidden z-50"
                  style={{ borderColor: 'var(--cc-border-strong)' }}
                >
                  <div className="px-4 py-3 border-b flex items-center justify-between" style={{ borderColor: 'var(--cc-border)' }}>
                    <span className="font-display text-xs font-bold">
                      Admin Activity Notifications ({overview?.unreadNotificationsCount || 0} unread)
                    </span>
                    <button
                      type="button"
                      onClick={async () => {
                        await api.adminMarkNotificationsRead({ all: true });
                        await refreshOverview();
                      }}
                      className="inline-flex items-center gap-1 text-[11px] text-[#A78BFA] hover:underline cursor-pointer"
                    >
                      <CheckCheck className="w-3 h-3" /> Mark all read
                    </button>
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y" style={{ borderColor: 'var(--cc-border)' }}>
                    {!overview || overview.notifications.length === 0 ? (
                      <div className="p-6 text-center text-xs" style={{ color: 'var(--cc-muted)' }}>
                        No platform alerts recorded yet.
                      </div>
                    ) : (
                      overview.notifications.slice(0, 20).map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={async () => {
                            if (!n.read) {
                              await api.adminMarkNotificationsRead({ id: n.id });
                              void refreshOverview();
                            }
                            if (n.targetSection) {
                              switchTab(n.targetSection);
                            } else {
                              setNotifOpen(false);
                            }
                          }}
                          className={`w-full text-left px-4 py-3 cc-row cursor-pointer space-y-0.5 ${
                            !n.read ? 'bg-[#7654F6]/10' : ''
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold">{n.title}</span>
                            {!n.read && <span className="w-2 h-2 rounded-full bg-[#7654F6] shrink-0" />}
                          </div>
                          <div className="text-[11px] line-clamp-2" style={{ color: 'var(--cc-muted)' }}>
                            {n.body}
                          </div>
                          <div className="text-[10px] font-mono" style={{ color: 'var(--cc-muted)' }}>
                            {new Date(n.createdAt).toLocaleString()}
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Theme Toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              title={`Switch to ${adminTheme === 'dark' ? 'Light' : 'Dark'} Control Center`}
              aria-label="Toggle Control Center theme"
              className="p-2 rounded-xl cc-elevated cursor-pointer"
            >
              {adminTheme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {/* Refresh */}
            <button
              type="button"
              onClick={() => void refreshOverview()}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 px-3 h-9 rounded-xl cc-elevated text-xs font-medium cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
          </div>
        </header>

        {/* Main View Canvas */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1520px] w-full mx-auto space-y-6">
          {loadError && (
            <div className="p-4 rounded-2xl border border-red-500/40 bg-red-500/10 text-xs text-red-300 flex items-center justify-between gap-3">
              <span>{loadError}</span>
              <button
                type="button"
                onClick={() => void refreshOverview()}
                className="px-3 py-1 rounded-lg bg-red-500/20 hover:bg-red-500/30 text-white cursor-pointer"
              >
                Retry
              </button>
            </div>
          )}

          {!overview ? (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {Array.from({ length: 8 }).map((_, idx) => (
                <div key={idx} className="h-28 rounded-2xl cc-card animate-pulse" />
              ))}
            </div>
          ) : (
            <>
              {(tab === 'overview' || tab === 'analytics') && (
                <ExecutiveDashboard
                  mode={tab}
                  data={overview}
                  range={range}
                  onChangeRange={(nextRange) => setRange(nextRange)}
                  onNavigateTab={switchTab}
                  onInspectUser={(uid) => {
                    setInspectUserId(uid);
                    switchTab('users');
                  }}
                />
              )}

              {tab === 'users' && (
                <UsersSection
                  currentAdminId={user.id}
                  canDeleteUsers={hasAdminPermission(user, 'users.delete')}
                  canManageRoles={hasAdminPermission(user, 'security.manage')}
                  selectedUserIdExternal={inspectUserId}
                  onClearExternalUser={() => setInspectUserId(null)}
                  onToast={pushToast}
                  onChanged={() => void refreshOverview()}
                />
              )}

              {tab === 'tools' && (
                <ToolsSection
                  disabledTools={overview.disabledTools}
                  toolOverrides={overview.toolOverrides}
                  onToast={pushToast}
                  onChanged={() => {
                    void refreshOverview();
                    onConfigChanged();
                  }}
                />
              )}

              {tab === 'humanizer' && (
                <HumanizerAdminSection onToast={pushToast} />
              )}

              {(tab === 'payments' || tab === 'plans' || tab === 'coupons') && (
                <BillingSection
                  tab={tab}
                  overview={overview}
                  onToast={pushToast}
                  onChanged={() => void refreshOverview()}
                  onConfigChanged={onConfigChanged}
                />
              )}

              {tab === 'announcements' && (
                <ContentSeoSection
                  overview={overview}
                  onToast={pushToast}
                  onChanged={() => void refreshOverview()}
                  onConfigChanged={onConfigChanged}
                />
              )}

              {tab === 'tickets' && (
                <SupportSection
                  overview={overview}
                  onToast={pushToast}
                  onChanged={() => void refreshOverview()}
                />
              )}

              {tab === 'settings' && (
                <WebsiteSettingsSection
                  overview={overview}
                  onToast={pushToast}
                  onChanged={() => void refreshOverview()}
                  onConfigChanged={onConfigChanged}
                />
              )}

              {(tab === 'system' || tab === 'security' || tab === 'audit' || tab === 'backups') && (
                <SystemSecuritySection
                  tab={tab}
                  overview={overview}
                  onToast={pushToast}
                  onChanged={() => void refreshOverview()}
                  onConfigChanged={onConfigChanged}
                />
              )}

              {tab === 'developer' && (
                <DevIntegrationsSection
                  appUrl={overview.integrations.appUrl}
                  onToast={pushToast}
                  onChanged={() => void refreshOverview()}
                />
              )}
            </>
          )}
        </main>
      </div>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onNavigateTab={switchTab}
        onSelectUser={(uid) => {
          setInspectUserId(uid);
          switchTab('users');
        }}
        onCreateSnapshot={
          hasAdminPermission(user, 'backup.manage')
            ? async () => {
                try {
                  await api.adminCreateBackup();
                  pushToast('success', 'Quick backup snapshot created.');
                  switchTab('backups');
                } catch (err) {
                  pushToast('error', err instanceof Error ? err.message : 'Snapshot failed.');
                }
              }
            : undefined
        }
        onToggleTheme={toggleTheme}
      />

      <ToastStack
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
}
