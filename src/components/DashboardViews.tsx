import { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Check, LogOut, Shield, Star, Trash2 } from 'lucide-react';
import { TOOL_BY_ID, TOOL_REGISTRY } from '../data/toolRegistry';
import { api, setAuthToken } from '../lib/api';
import { formatBytes } from '../lib/devUtils';
import type {
  AppRoute,
  PlanDefinition,
  PlanTier,
  SavedProject,
  UsageLogEntry,
  UserProfile,
} from '../types/toolnova';
import { BrandEmblem } from './BrandLogo';

// === PRICING PAGE ===
export function PricingView({
  plans,
  user,
  onUserUpdate,
  onNavigate,
}: {
  plans: PlanDefinition[];
  user: UserProfile | null;
  onUserUpdate: (u: UserProfile) => void;
  onNavigate: (r: AppRoute) => void;
}) {
  const [cycle, setCycle] = useState<'monthly' | 'annual'>('monthly');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState('');

  const selectPlan = async (planId: PlanTier) => {
    if (!user) {
      onNavigate({ page: 'auth', mode: 'register' });
      return;
    }
    setBusy(planId);
    setMsg('');
    try {
      const res = await api.changeSubscription(planId, cycle);
      onUserUpdate(res.user);
      setMsg(res.note);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Unable to update plan.');
    } finally {
      setBusy('');
    }
  };

  return (
    <div className="max-w-[1280px] mx-auto px-6 py-16 space-y-12">
      <div className="text-center max-w-2xl mx-auto">
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-white">
          Pricing built for global creators and teams
        </h1>
        <p className="mt-3 text-sm sm:text-base text-slate-300">
          Start free with essential tools. Upgrade anytime for higher daily limits, larger files, and batch exports.
        </p>
        <div className="mt-6 inline-flex p-1 rounded-xl bg-[#090C16] border border-white/[0.08] text-xs">
          <button onClick={() => setCycle('monthly')} className={`px-4 py-1.5 rounded-lg font-semibold cursor-pointer transition-all ${cycle === 'monthly' ? 'bg-[#7654F6] text-white shadow-sm' : 'text-slate-400 hover:text-white'}`}>Monthly</button>
          <button onClick={() => setCycle('annual')} className={`px-4 py-1.5 rounded-lg font-semibold cursor-pointer transition-all ${cycle === 'annual' ? 'bg-[#7654F6] text-white shadow-sm' : 'text-slate-400 hover:text-white'}`}>Annual (2 months free)</button>
        </div>
      </div>

      {msg && (
        <div className="max-w-2xl mx-auto p-3.5 rounded-xl border border-[#38BDF8]/40 bg-[#38BDF8]/10 text-xs text-slate-700 dark:text-slate-200 text-center">
          {msg}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
        {plans.map((p) => {
          const isCurrent = user?.plan === p.id;
          const highlight = p.id === 'pro';
          const displayPrice = cycle === 'monthly' ? p.priceMonthly : p.priceAnnual;
          return (
            <div
              key={p.id}
              className={`p-7 sm:p-8 rounded-3xl flex flex-col justify-between ${
                highlight ? 'aa-card-featured aa-card-rim' : 'aa-card aa-card-interactive aa-card-rim'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-400">{p.audience}</span>
                  {highlight && (
                    <span className="text-[11px] font-semibold text-[#C4B5FD]">Recommended</span>
                  )}
                </div>
                <h2 className="font-display text-2xl font-bold text-white mt-2">{p.name}</h2>
                <div className="mt-5 flex items-baseline gap-1.5">
                  <span className="font-display text-4xl font-bold tabular-nums text-white tracking-tight">
                    ${displayPrice.toFixed(displayPrice === 0 ? 0 : 2)}
                  </span>
                  <span className="text-xs text-slate-400">/ {cycle === 'monthly' ? 'month' : 'year'}</span>
                </div>
                <div className="mt-5 pt-4 border-t border-white/[0.07] grid grid-cols-3 gap-2 text-xs tabular-nums">
                  <div>
                    <div className="font-semibold text-white font-mono">{p.dailyOperations}</div>
                    <div className="text-slate-500 mt-0.5">ops/day</div>
                  </div>
                  <div>
                    <div className="font-semibold text-white font-mono">{p.maxUploadMb} MB</div>
                    <div className="text-slate-500 mt-0.5">max file</div>
                  </div>
                  <div>
                    <div className="font-semibold text-white font-mono">{p.batchLimit}</div>
                    <div className="text-slate-500 mt-0.5">batch</div>
                  </div>
                </div>
                <ul className="mt-6 space-y-3 text-sm text-slate-300">
                  {p.features.map((f) => (
                    <li key={f} className="flex items-start gap-2.5">
                      <span className="mt-0.5 w-4 h-4 rounded-full bg-[#7654F6]/15 flex items-center justify-center shrink-0">
                        <Check className="w-3 h-3 text-[#C4B5FD]" />
                      </span>
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <button
                disabled={isCurrent || busy === p.id}
                onClick={() => selectPlan(p.id)}
                className={`mt-8 w-full py-3 rounded-xl text-sm font-semibold transition-all cursor-pointer disabled:opacity-60 ${
                  highlight
                    ? 'bg-[#7654F6] hover:bg-[#6442e8] text-white shadow-[0_10px_28px_rgba(118,84,246,0.35)]'
                    : 'bg-white/[0.05] border border-white/[0.12] text-slate-100 hover:bg-white/[0.1] hover:border-[#7654F6]/45'
                }`}
              >
                {isCurrent ? 'Current Plan' : busy === p.id ? 'Updating...' : p.id === 'free' ? 'Switch to Free' : `Choose ${p.name}`}
              </button>
            </div>
          );
        })}
      </div>

      {/* Quota Comparison Table */}
      <div className="aa-card aa-card-rim rounded-3xl overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b border-white/[0.08] text-xs text-slate-400 text-left">
            <tr>
              <th className="py-4 px-6 font-semibold">Resource Quota</th>
              {plans.map((p) => <th key={p.id} className="py-4 px-6 text-right font-semibold text-slate-200">{p.name}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.06] tabular-nums">
            <tr className="hover:bg-white/[0.02] transition-colors"><td className="py-3.5 px-6 text-slate-300">Daily operations</td>{plans.map((p) => <td key={p.id} className="py-3.5 px-6 text-right font-mono text-white">{p.dailyOperations}</td>)}</tr>
            <tr className="hover:bg-white/[0.02] transition-colors"><td className="py-3.5 px-6 text-slate-300">Max file upload size</td>{plans.map((p) => <td key={p.id} className="py-3.5 px-6 text-right font-mono text-white">{p.maxUploadMb} MB</td>)}</tr>
            <tr className="hover:bg-white/[0.02] transition-colors"><td className="py-3.5 px-6 text-slate-300">Batch job limit</td>{plans.map((p) => <td key={p.id} className="py-3.5 px-6 text-right font-mono text-white">{p.batchLimit} files</td>)}</tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}

// === AUTH VIEW ===
export function AuthView({
  mode,
  onAuthSuccess,
  onNavigate,
}: {
  mode: 'login' | 'register' | 'forgot';
  onAuthSuccess: (token: string, user: UserProfile) => void;
  onNavigate: (r: AppRoute) => void;
}) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    if (mode === 'forgot') {
      setInfo('Please contact your workspace administrator or support team via the Contact page to request a password reset.');
      return;
    }
    setBusy(true);
    try {
      if (mode === 'register') {
        const res = await api.register({ name, email, password });
        onAuthSuccess(res.token, res.user);
      } else {
        const res = await api.login({ email, password });
        onAuthSuccess(res.token, res.user);
      }
      onNavigate({ page: 'dashboard', tab: 'overview' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-md mx-auto px-6 py-20">
      <div className="aa-card aa-card-rim p-7 rounded-2xl space-y-5">
        <div className="flex flex-col items-center text-center">
          <BrandEmblem className="w-28 h-28 mb-4" alt="AAHORA Technologies" />
          <h1 className="font-display text-2xl font-bold text-white">
            {mode === 'login' ? 'Sign in to AAHORA' : mode === 'register' ? 'Create your account' : 'Password recovery'}
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            {mode === 'login'
              ? 'Access saved projects, favorites, usage history, and billing.'
              : mode === 'register'
                ? 'Start free with 40 daily operations and full on-device tool privacy.'
                : 'Reset instructions for your AAHORA account.'}
          </p>
        </div>

        <form onSubmit={submit} className="space-y-3.5">
          {mode === 'register' && (
            <div>
              <label className="text-xs text-slate-400 block mb-1">Full Name</label>
              <input required value={name} onChange={(e) => setName(e.target.value)} className="aa-input w-full h-10 px-3 rounded-lg text-sm" />
            </div>
          )}
          <div>
            <label className="text-xs text-slate-400 block mb-1">Email Address</label>
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="aa-input w-full h-10 px-3 rounded-lg text-sm" />
          </div>
          {mode !== 'forgot' && (
            <div>
              <label className="text-xs text-slate-400 block mb-1">Password</label>
              <input type="password" required minLength={mode === 'register' ? 8 : 1} value={password} onChange={(e) => setPassword(e.target.value)} className="aa-input w-full h-10 px-3 rounded-lg text-sm" />
            </div>
          )}

          {error && <div className="p-2.5 rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 text-xs">{error}</div>}
          {info && <div className="p-2.5 rounded-lg bg-[#38BDF8]/10 border border-[#38BDF8]/30 text-slate-200 text-xs">{info}</div>}

          <button type="submit" disabled={busy} className="w-full h-10 rounded-lg bg-[#7654F6] hover:bg-[#6442e8] text-white text-sm font-semibold cursor-pointer disabled:opacity-60 transition-colors">
            {busy ? 'Please wait...' : mode === 'login' ? 'Sign In' : mode === 'register' ? 'Create Account' : 'Request Guidance'}
          </button>
        </form>

        <div className="pt-3 border-t border-white/[0.08] flex items-center justify-between text-xs text-slate-400">
          {mode === 'login' ? (
            <>
              <button onClick={() => onNavigate({ page: 'auth', mode: 'register' })} className="text-[#A78BFA] hover:underline cursor-pointer">Create account</button>
              <button onClick={() => onNavigate({ page: 'auth', mode: 'forgot' })} className="hover:text-white hover:underline cursor-pointer">Forgot password?</button>
            </>
          ) : (
            <button onClick={() => onNavigate({ page: 'auth', mode: 'login' })} className="text-[#A78BFA] hover:underline cursor-pointer">Back to Sign In</button>
          )}
        </div>
      </div>
    </div>
  );
}

// === USER DASHBOARD ===
export function UserDashboard({
  user,
  plans,
  initialTab = 'overview',
  onUserUpdate,
  onLogout,
  onNavigate,
}: {
  user: UserProfile | null;
  plans: PlanDefinition[];
  initialTab?: 'overview' | 'projects' | 'history' | 'favorites' | 'billing' | 'settings';
  onUserUpdate: (u: UserProfile) => void;
  onLogout: () => void;
  onNavigate: (r: AppRoute) => void;
}) {
  const [tab, setTab] = useState(initialTab);
  const [projects, setProjects] = useState<SavedProject[]>([]);
  const [usage, setUsage] = useState<UsageLogEntry[]>([]);
  const [profileName, setProfileName] = useState(user?.name || '');
  const [curPass, setCurPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [feedback, setFeedback] = useState('');

  useEffect(() => {
    if (!user) return;
    setProfileName(user.name);
    api.getProjects().then((r) => setProjects(r.projects)).catch(() => {});
    api.getUsage().then((r) => setUsage(r.usage)).catch(() => {});
  }, [user]);

  const chartData = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const u of usage) {
      const label = u.toolName.split(' ').slice(0, 2).join(' ');
      counts[label] = (counts[label] || 0) + 1;
    }
    return Object.entries(counts).slice(0, 6).map(([name, runs]) => ({ name, runs }));
  }, [usage]);

  if (!user) {
    return (
      <div className="p-12 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-center max-w-lg mx-auto my-8">
        <h1 className="font-display text-2xl font-bold">Sign in to view your dashboard</h1>
        <p className="text-sm text-slate-500 mt-2">Save projects, track recent tools, manage subscriptions, and sync favorites.</p>
        <div className="mt-6 flex justify-center gap-3">
          <button onClick={() => onNavigate({ page: 'auth', mode: 'login' })} className="px-5 py-2 rounded-lg bg-[#7654F6] text-white text-sm font-medium cursor-pointer">Sign In</button>
          <button onClick={() => onNavigate({ page: 'auth', mode: 'register' })} className="px-5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm cursor-pointer">Register</button>
        </div>
      </div>
    );
  }

  const activePlan = plans.find((p) => p.id === user.plan) || plans[0];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold">Welcome, {user.name}</h1>
          <div className="text-xs text-slate-500 mt-0.5">{user.email} · {user.plan.toUpperCase()} Plan · {user.billingCycle}</div>
        </div>
        <button onClick={onLogout} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800">
          <LogOut className="w-3.5 h-3.5" /> Sign Out
        </button>
      </div>

      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {(['overview', 'projects', 'history', 'favorites', 'billing', 'settings'] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium capitalize whitespace-nowrap cursor-pointer ${
              tab === t ? 'bg-[#7654F6] text-white' : 'bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {feedback && <div className="p-3 rounded-lg border border-[#38BDF8]/40 bg-[#38BDF8]/10 text-xs">{feedback}</div>}

      {tab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]">
              <div className="text-xs text-slate-500">Current Plan</div>
              <div className="font-display text-2xl font-bold capitalize mt-1">{user.plan}</div>
            </div>
            <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]">
              <div className="text-xs text-slate-500">Saved Projects</div>
              <div className="font-display text-2xl font-bold tabular-nums mt-1">{projects.length}</div>
            </div>
            <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]">
              <div className="text-xs text-slate-500">Recorded Runs</div>
              <div className="font-display text-2xl font-bold tabular-nums mt-1">{usage.length}</div>
            </div>
            <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]">
              <div className="text-xs text-slate-500">Favorite Tools</div>
              <div className="font-display text-2xl font-bold tabular-nums mt-1">{user.favorites.length}</div>
            </div>
          </div>

          <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]">
            <h2 className="font-display font-semibold text-sm mb-4">Most Used Tools</h2>
            {chartData.length === 0 ? (
              <div className="h-48 flex items-center justify-center text-xs text-slate-500">Run tools while signed in to populate usage charts.</div>
            ) : (
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#94A3B8' }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#94A3B8' }} />
                    <Tooltip contentStyle={{ backgroundColor: '#111827', border: '1px solid #334155', fontSize: 12 }} />
                    <Bar dataKey="runs" fill="#7654F6" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'projects' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] divide-y divide-slate-100 dark:divide-slate-800">
          {projects.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">No saved projects yet. Use any developer tool and click Save.</div>
          ) : (
            projects.map((p) => (
              <div key={p.id} className="p-4 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="font-medium text-sm truncate">{p.title}</div>
                  <div className="text-xs text-slate-500 mt-0.5">{p.toolId} · {formatBytes(p.sizeBytes)} · {new Date(p.updatedAt).toLocaleString()}</div>
                </div>
                <button
                  onClick={async () => {
                    await api.deleteProject(p.id);
                    setProjects((prev) => prev.filter((x) => x.id !== p.id));
                  }}
                  className="p-2 text-red-500 hover:bg-red-500/10 rounded-lg cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'history' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-left text-slate-500">
              <tr><th className="py-2.5 px-4">Tool</th><th className="py-2.5 px-4">Mode</th><th className="py-2.5 px-4">Status</th><th className="py-2.5 px-4 text-right">Time</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {usage.length === 0 ? (
                <tr><td colSpan={4} className="p-8 text-center text-slate-500">No recorded tool runs yet.</td></tr>
              ) : (
                usage.map((u) => (
                  <tr key={u.id}>
                    <td className="py-2.5 px-4 font-medium">{u.toolName}</td>
                    <td className="py-2.5 px-4 capitalize text-slate-500">{u.processing}</td>
                    <td className="py-2.5 px-4 uppercase">{u.status}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-500">{new Date(u.createdAt).toLocaleString()}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'favorites' && (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {user.favorites.length === 0 ? (
            <div className="sm:col-span-2 lg:col-span-3 p-10 text-center text-sm text-slate-500 rounded-xl border border-dashed border-slate-300 dark:border-slate-700">
              Star any tool in the directory to pin it here.
            </div>
          ) : (
            user.favorites.map((id) => {
              const t = TOOL_BY_ID[id];
              if (!t) return null;
              return (
                <button
                  key={id}
                  onClick={() => onNavigate(id === 'pdf-studio' ? { page: 'pdf-studio' } : { page: 'tool', toolId: id })}
                  className="text-left p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] hover:border-[#7654F6] cursor-pointer"
                >
                  <div className="flex items-center justify-between"><span className="font-semibold text-sm">{t.name}</span><Star className="w-4 h-4 text-amber-400 fill-amber-400" /></div>
                  <div className="text-xs text-slate-500 mt-1">{t.subcategory}</div>
                </button>
              );
            })
          )}
        </div>
      )}

      {tab === 'billing' && (
        <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="text-xs text-slate-500">Active Subscription</div>
              <div className="font-display text-2xl font-bold capitalize">{activePlan?.name} ({user.billingCycle})</div>
              <div className="text-xs text-slate-500 mt-1 tabular-nums">Quota: {activePlan?.dailyOperations} ops/day · {activePlan?.maxUploadMb} MB max file · {activePlan?.batchLimit} batch files</div>
            </div>
            <button onClick={() => onNavigate({ page: 'pricing' })} className="px-4 py-2 rounded-lg bg-[#7654F6] text-white text-xs font-medium cursor-pointer">
              Manage Plan
            </button>
          </div>
        </div>
      )}

      {tab === 'settings' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-3">
            <h3 className="font-display font-semibold text-sm">Profile Settings</h3>
            <input value={profileName} onChange={(e) => setProfileName(e.target.value)} className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0E18] text-sm" />
            <button
              onClick={async () => {
                try {
                  const res = await api.updateProfile(profileName);
                  onUserUpdate(res.user);
                  setFeedback('Profile updated.');
                } catch (err) {
                  setFeedback(err instanceof Error ? err.message : 'Update failed.');
                }
              }}
              className="px-4 py-2 rounded-lg bg-[#7654F6] text-white text-xs font-medium cursor-pointer"
            >
              Save Profile
            </button>
          </div>

          <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-3">
            <h3 className="font-display font-semibold text-sm">Change Password</h3>
            <input type="password" value={curPass} onChange={(e) => setCurPass(e.target.value)} placeholder="Current password" className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0E18] text-sm" />
            <input type="password" value={newPass} onChange={(e) => setNewPass(e.target.value)} placeholder="New password (min 8 chars)" className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0E18] text-sm" />
            <button
              onClick={async () => {
                try {
                  await api.changePassword(curPass, newPass);
                  setCurPass('');
                  setNewPass('');
                  setFeedback('Password updated and other sessions revoked.');
                } catch (err) {
                  setFeedback(err instanceof Error ? err.message : 'Password change failed.');
                }
              }}
              className="px-4 py-2 rounded-lg bg-[#7654F6] text-white text-xs font-medium cursor-pointer"
            >
              Update Password
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// === RESTRICTED ADMIN PANEL (Hidden from public UI; requires server ADMIN_PASSCODE secret) ===
export function AdminDashboard({
  user,
  onAuthSuccess,
  onLogout,
  onConfigChanged,
}: {
  user: UserProfile | null;
  onAuthSuccess: (token: string, u: UserProfile) => void;
  onLogout: () => void;
  onConfigChanged: () => void;
}) {
  const [available, setAvailable] = useState<boolean | null>(null);
  const [passcode, setPasscode] = useState('');
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<'overview' | 'tools' | 'users' | 'plans' | 'tickets' | 'announcements' | 'audit' | 'system'>('overview');
  const [overview, setOverview] = useState<Awaited<ReturnType<typeof api.adminOverview>> | null>(null);
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annSev, setAnnSev] = useState<'info' | 'update' | 'maintenance'>('info');

  const isAdmin = user?.role === 'admin';

  useEffect(() => {
    api.adminStatus().then((s) => setAvailable(s.available)).catch(() => setAvailable(false));
  }, []);

  const refreshOverview = () => {
    api.adminOverview().then(setOverview).catch((err) => setError(err.message));
  };

  useEffect(() => {
    if (isAdmin) refreshOverview();
  }, [isAdmin]);

  if (!isAdmin) {
    return (
      <div className="max-w-md mx-auto my-14 p-7 rounded-2xl border border-slate-800 bg-[#111827] space-y-5">
        <div className="flex items-center gap-2.5">
          <Shield className="w-6 h-6 text-[#A78BFA]" />
          <h1 className="font-display text-xl font-bold text-white">Restricted Access</h1>
        </div>
        {available === false ? (
          <p className="text-xs text-slate-400 leading-relaxed">
            Access is currently disabled. Configure the server secret before attempting to sign in.
          </p>
        ) : (
          <>
            <p className="text-xs text-slate-400 leading-relaxed">
              Enter your authorized email and secret key to continue. Repeated failed attempts are rate-limited and temporarily locked.
            </p>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setError('');
                setBusy(true);
                try {
                  const res = await api.adminClaim(passcode, email);
                  setPasscode('');
                  setAuthToken(res.token);
                  onAuthSuccess(res.token, res.user);
                } catch (err) {
                  setError(err instanceof Error ? err.message : 'Authorization failed.');
                } finally {
                  setBusy(false);
                }
              }}
              className="space-y-3"
            >
              <input
                type="email"
                required
                autoComplete="off"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Authorized email"
                className="w-full h-10 px-3 rounded-lg border border-slate-800 bg-[#0B0E18] text-sm text-white"
              />
              <input
                type="password"
                required
                autoComplete="new-password"
                minLength={8}
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder="Secret key"
                className="w-full h-10 px-3 rounded-lg border border-slate-800 bg-[#0B0E18] text-sm text-white"
              />
              {error && <div className="p-2.5 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-400">{error}</div>}
              <button
                type="submit"
                disabled={busy || available === null}
                className="w-full h-10 rounded-lg bg-[#7654F6] hover:bg-[#6442e8] disabled:opacity-60 text-white text-sm font-medium cursor-pointer"
              >
                {busy ? 'Verifying...' : 'Verify & Unlock'}
              </button>
            </form>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">Control Panel</h1>
          <p className="text-xs text-slate-400 mt-0.5">Session expires automatically after 4 hours. Lock immediately when finished.</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={refreshOverview} className="px-3.5 py-1.5 rounded-lg border border-slate-700 text-xs font-medium text-slate-200 hover:bg-slate-800 cursor-pointer">Refresh</button>
          <button onClick={onLogout} className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-red-500/40 bg-red-500/10 text-red-300 hover:bg-red-500/20 text-xs font-medium cursor-pointer">
            <LogOut className="w-3.5 h-3.5" /> Lock &amp; Sign Out
          </button>
        </div>
      </div>

      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {(['overview', 'tools', 'users', 'plans', 'tickets', 'announcements', 'audit', 'system'] as const).map((t) => (
          <button key={t} onClick={() => setTab(t)} className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize whitespace-nowrap cursor-pointer ${tab === t ? 'bg-[#7654F6] text-white' : 'bg-[#111827] border border-slate-800 text-slate-400'}`}>
            {t}
          </button>
        ))}
      </div>

      {!overview ? (
        <div className="p-10 text-center text-sm text-slate-500">Loading admin metrics...</div>
      ) : (
        <>
          {tab === 'overview' && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                ['Total Users', overview.stats.totalUsers],
                ['Pro / Business', `${overview.stats.proUsers} / ${overview.stats.businessUsers}`],
                ['Tool Runs', overview.stats.totalOperations],
                ['Open Tickets', overview.stats.openTickets],
                ['Saved Projects', overview.stats.totalProjects],
                ['Disabled Tools', overview.stats.disabledToolsCount],
                ['Active Jobs', overview.stats.activeJobs],
                ['Server RSS', `${overview.system.memoryRssMb} MB`],
              ].map(([label, value]) => (
                <div key={String(label)} className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]">
                  <div className="text-xs text-slate-500">{label}</div>
                  <div className="font-display text-2xl font-bold tabular-nums mt-1">{value}</div>
                </div>
              ))}
            </div>
          )}

          {tab === 'tools' && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] divide-y divide-slate-100 dark:divide-slate-800 max-h-[600px] overflow-y-auto">
              {TOOL_REGISTRY.map((tool) => {
                const enabled = !overview.disabledTools.includes(tool.id);
                return (
                  <div key={tool.id} className="px-4 py-2.5 flex items-center justify-between gap-4 text-sm">
                    <div className="min-w-0">
                      <div className="font-medium truncate">{tool.name}</div>
                      <div className="text-xs text-slate-500">{tool.id} · {tool.category} · {tool.processing}</div>
                    </div>
                    <button
                      onClick={async () => {
                        await api.adminToggleTool(tool.id, !enabled);
                        refreshOverview();
                        onConfigChanged();
                      }}
                      className={`px-3 py-1 rounded-md text-xs font-medium cursor-pointer shrink-0 ${enabled ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' : 'bg-red-500/15 text-red-500'}`}
                    >
                      {enabled ? 'Enabled' : 'Disabled'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'users' && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="border-b border-slate-200 dark:border-slate-800 text-left text-slate-500">
                  <tr><th className="py-2.5 px-4">Name</th><th className="py-2.5 px-4">Email</th><th className="py-2.5 px-4">Role</th><th className="py-2.5 px-4">Plan</th><th className="py-2.5 px-4 text-right">Joined</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {overview.users.map((u) => (
                    <tr key={u.id}>
                      <td className="py-2.5 px-4 font-medium">{u.name}</td>
                      <td className="py-2.5 px-4 font-mono">{u.email}</td>
                      <td className="py-2.5 px-4 capitalize">{u.role}</td>
                      <td className="py-2.5 px-4 uppercase">{u.plan}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-500">{new Date(u.createdAt).toLocaleDateString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'plans' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {overview.plans.map((p) => (
                <div key={p.id} className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-3 text-xs">
                  <div className="font-display text-base font-bold capitalize">{p.name}</div>
                  <div>
                    <label className="text-slate-500">Daily Operations</label>
                    <input
                      type="number"
                      defaultValue={p.dailyOperations}
                      onBlur={async (e) => {
                        await api.adminUpdatePlan(p.id, { dailyOperations: Number(e.target.value) });
                        refreshOverview();
                        onConfigChanged();
                      }}
                      className="w-full mt-1 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0E18] font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-slate-500">Max Upload (MB)</label>
                    <input
                      type="number"
                      defaultValue={p.maxUploadMb}
                      onBlur={async (e) => {
                        await api.adminUpdatePlan(p.id, { maxUploadMb: Number(e.target.value) });
                        refreshOverview();
                        onConfigChanged();
                      }}
                      className="w-full mt-1 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0E18] font-mono"
                    />
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === 'tickets' && (
            <div className="space-y-3">
              {overview.tickets.length === 0 ? (
                <div className="p-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-center text-xs text-slate-500">No support tickets received.</div>
              ) : (
                overview.tickets.map((t) => (
                  <div key={t.id} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div><strong className="text-sm">{t.subject}</strong> · {t.name} ({t.email})</div>
                      <select
                        value={t.status}
                        onChange={async (e) => {
                          await api.adminUpdateTicket(t.id, e.target.value as 'open' | 'in_progress' | 'resolved');
                          refreshOverview();
                        }}
                        className="h-8 px-2 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0E18]"
                      >
                        <option value="open">Open</option>
                        <option value="in_progress">In Progress</option>
                        <option value="resolved">Resolved</option>
                      </select>
                    </div>
                    <p className="text-slate-600 dark:text-slate-300">{t.message}</p>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'announcements' && (
            <div className="space-y-5">
              <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-3">
                <input value={annTitle} onChange={(e) => setAnnTitle(e.target.value)} placeholder="Announcement title" className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0E18] text-sm" />
                <textarea value={annBody} onChange={(e) => setAnnBody(e.target.value)} placeholder="Announcement message..." className="w-full h-20 p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0E18] text-sm" />
                <div className="flex gap-2">
                  <select value={annSev} onChange={(e) => setAnnSev(e.target.value as typeof annSev)} className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0E18] text-xs">
                    <option value="info">Info</option>
                    <option value="update">Update</option>
                    <option value="maintenance">Maintenance</option>
                  </select>
                  <button
                    onClick={async () => {
                      if (!annTitle.trim() || !annBody.trim()) return;
                      await api.adminCreateAnnouncement({ title: annTitle, body: annBody, severity: annSev });
                      setAnnTitle('');
                      setAnnBody('');
                      refreshOverview();
                      onConfigChanged();
                    }}
                    className="px-4 h-9 rounded-lg bg-[#7654F6] text-white text-xs font-medium cursor-pointer"
                  >
                    Publish
                  </button>
                </div>
              </div>
              <div className="space-y-2">
                {overview.announcements.map((a) => (
                  <div key={a.id} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] flex items-center justify-between gap-4 text-xs">
                    <div><strong>{a.title}</strong> — {a.body}</div>
                    <button onClick={async () => { await api.adminDeleteAnnouncement(a.id); refreshOverview(); onConfigChanged(); }} className="text-red-500 cursor-pointer"><Trash2 className="w-4 h-4" /></button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'audit' && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="border-b border-slate-200 dark:border-slate-800 text-left text-slate-500">
                  <tr><th className="py-2.5 px-4">Actor</th><th className="py-2.5 px-4">Action</th><th className="py-2.5 px-4">Target</th><th className="py-2.5 px-4 text-right">Time</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 font-mono">
                  {overview.auditLogs.map((l) => (
                    <tr key={l.id}>
                      <td className="py-2 px-4">{l.actor}</td>
                      <td className="py-2 px-4 text-[#7654F6] dark:text-[#A78BFA]">{l.action}</td>
                      <td className="py-2 px-4">{l.target}</td>
                      <td className="py-2 px-4 text-right text-slate-500">{new Date(l.createdAt).toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'system' && (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 text-sm">
              {[
                ['CPU Architecture', overview.system.arch],
                ['OS Platform', overview.system.platform],
                ['Node Runtime', overview.system.nodeVersion],
                ['Process Uptime', `${overview.system.uptimeSec}s`],
                ['Memory RSS', `${overview.system.memoryRssMb} MB`],
                ['Max Concurrent Jobs', String(overview.system.maxConcurrentJobs)],
              ].map(([k, v]) => (
                <div key={k} className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]">
                  <div className="text-xs text-slate-500">{k}</div>
                  <div className="font-mono text-lg font-semibold mt-1 tabular-nums">{v}</div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
