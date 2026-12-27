import { useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { SlidersHorizontal } from 'lucide-react';
import type { AdminOverviewResponse } from '../../lib/api';
import type { AdminTabId } from '../../types/toolnova';
import { KpiCard, StatusPill } from './UiPrimitives';

type DateRange = '24h' | '7d' | '30d' | '90d' | '365d' | 'all';

const WIDGET_PREFS_KEY = 'aahora-cc-widgets';

interface WidgetPrefs {
  registrations: boolean;
  transactions: boolean;
  topTools: boolean;
  tickets: boolean;
  security: boolean;
  server: boolean;
}

const DEFAULT_WIDGETS: WidgetPrefs = {
  registrations: true,
  transactions: true,
  topTools: true,
  tickets: true,
  security: true,
  server: true,
};

export function ExecutiveDashboard({
  mode = 'overview',
  data,
  range,
  onChangeRange,
  onNavigateTab,
  onInspectUser,
}: {
  mode?: 'overview' | 'analytics';
  data: AdminOverviewResponse;
  range: DateRange;
  onChangeRange: (r: DateRange) => void;
  onNavigateTab: (tab: AdminTabId) => void;
  onInspectUser: (userId: string) => void;
}) {
  const [widgets, setWidgets] = useState<WidgetPrefs>(() => {
    try {
      return { ...DEFAULT_WIDGETS, ...JSON.parse(localStorage.getItem(WIDGET_PREFS_KEY) || '{}') };
    } catch {
      return DEFAULT_WIDGETS;
    }
  });
  const [showCustomize, setShowCustomize] = useState(false);

  const toggleWidget = (key: keyof WidgetPrefs) => {
    setWidgets((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        localStorage.setItem(WIDGET_PREFS_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const runsSpark = data.dailyActivity.map((d) => ({ v: d.runs }));
  const signupsSpark = data.dailyActivity.map((d) => ({ v: d.signups }));
  const revSpark = data.dailyActivity.map((d) => ({ v: d.revenuePkr }));
  const errSpark = data.dailyActivity.map((d) => ({ v: d.errors }));

  const ranges: Array<{ id: DateRange; label: string }> = [
    { id: '24h', label: 'Today' },
    { id: '7d', label: '7D' },
    { id: '30d', label: '30D' },
    { id: '90d', label: '90D' },
    { id: '365d', label: '1Y' },
    { id: 'all', label: 'All' },
  ];

  const recentRegistrations = [...data.users]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 5);

  return (
    <div className="space-y-6">
      {/* Header Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold">
            {mode === 'analytics' ? 'Analytics & Growth Insights' : 'Executive Overview'}
          </h1>
          <p className="text-xs mt-0.5" style={{ color: 'var(--cc-muted)' }}>
            Live platform metrics, revenue telemetry, tool executions, and server health.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex p-1 rounded-xl cc-card text-xs">
            {ranges.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => onChangeRange(r.id)}
                className={`px-2.5 py-1 rounded-lg font-medium cursor-pointer transition-colors ${
                  range === r.id ? 'text-white' : 'hover:opacity-80'
                }`}
                style={
                  range === r.id
                    ? { backgroundColor: 'var(--cc-primary)' }
                    : { color: 'var(--cc-muted)' }
                }
              >
                {r.label}
              </button>
            ))}
          </div>

          {mode === 'overview' && (
            <button
              type="button"
              onClick={() => setShowCustomize((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl cc-card text-xs font-medium cursor-pointer hover:opacity-85"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" style={{ color: 'var(--cc-secondary)' }} />
              Widgets
            </button>
          )}
        </div>
      </div>

      {showCustomize && (
        <div className="cc-card rounded-2xl p-4 flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold mr-2">Visible Dashboard Widgets:</span>
          {(
            [
              ['registrations', 'Recent Registrations'],
              ['transactions', 'Recent Payments'],
              ['topTools', 'Popular Tools'],
              ['tickets', 'Open Tickets'],
              ['security', 'Security Events'],
              ['server', 'Server Metrics'],
            ] as Array<[keyof WidgetPrefs, string]>
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => toggleWidget(key)}
              className={`px-2.5 py-1 rounded-lg border cursor-pointer ${
                widgets[key] ? 'border-violet-500/50 bg-violet-500/15 text-violet-300' : 'opacity-60'
              }`}
              style={!widgets[key] ? { borderColor: 'var(--cc-border)' } : undefined}
            >
              {widgets[key] ? '✓ ' : ''}
              {label}
            </button>
          ))}
        </div>
      )}

      {/* KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          label="Total Users"
          value={data.stats.totalUsers}
          sub={`${data.stats.periodSignups} new in window · ${data.stats.bannedUsersCount} suspended`}
          deltaPct={data.stats.deltas.signupsPct}
          sparkData={signupsSpark}
          onClick={() => onNavigateTab('users')}
        />
        <KpiCard
          label="Paid Subscribers"
          value={data.stats.paidUsersCount}
          sub={`${data.stats.proUsers} Pro · ${data.stats.businessUsers} Business`}
          accentColor="#A78BFA"
          onClick={() => onNavigateTab('users')}
        />
        <KpiCard
          label="Verified Revenue"
          value={`Rs. ${data.stats.periodRevenuePkr.toLocaleString()}`}
          sub={`All-time: Rs. ${data.stats.verifiedRevenuePkr.toLocaleString()} · ${data.stats.pendingPayments} pending`}
          deltaPct={data.stats.deltas.revenuePct}
          sparkData={revSpark}
          accentColor="#34D399"
          onClick={() => onNavigateTab('payments')}
        />
        <KpiCard
          label="Tool Executions"
          value={data.stats.periodOperations}
          sub={`Total: ${data.stats.totalOperations} · ${data.stats.periodErrors} errors`}
          deltaPct={data.stats.deltas.operationsPct}
          sparkData={runsSpark}
          accentColor="#F09BCB"
          onClick={() => onNavigateTab('tools')}
        />
        <KpiCard
          label="Active Tools"
          value={`${data.stats.activeToolsCount} / ${data.stats.totalToolsCount}`}
          sub={`${data.stats.disabledToolsCount} paused/disabled`}
          onClick={() => onNavigateTab('tools')}
        />
        <KpiCard
          label="Active Sessions"
          value={data.stats.activeSessionsCount}
          sub={`${data.stats.pendingOtpCount} pending OTP signups`}
          onClick={() => onNavigateTab('security')}
        />
        <KpiCard
          label="Open Support Tickets"
          value={data.stats.openTickets}
          sub="Helpdesk queue"
          onClick={() => onNavigateTab('tickets')}
        />
        <KpiCard
          label="API Error Rate"
          value={`${data.system.errorRatePct}%`}
          sub={`Avg response ${data.system.avgResponseMs}ms · RSS ${data.system.memoryRssMb} MB`}
          deltaPct={data.stats.deltas.errorsPct}
          sparkData={errSpark}
          accentColor="#F87171"
          onClick={() => onNavigateTab('system')}
        />
      </div>

      {/* Primary Charts */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <div className="cc-card rounded-2xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-display text-sm font-semibold">Tool Executions &amp; Errors</h2>
              <p className="text-[11px]" style={{ color: 'var(--cc-muted)' }}>
                Volume and errors across the selected window
              </p>
            </div>
            <span className="text-[11px] font-mono tabular-nums" style={{ color: 'var(--cc-secondary)' }}>
              {data.stats.periodOperations} runs
            </span>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.dailyActivity}>
                <defs>
                  <linearGradient id="ccRunsGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#7654F6" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="#7654F6" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#A7A2B8' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#A7A2B8' }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#151222',
                    border: '1px solid rgba(255,255,255,0.12)',
                    borderRadius: 12,
                    fontSize: 12,
                    color: '#F8F7FF',
                  }}
                />
                <Area type="monotone" dataKey="runs" name="Tool Runs" stroke="#7654F6" fill="url(#ccRunsGrad)" strokeWidth={2} />
                <Area type="monotone" dataKey="errors" name="Errors" stroke="#F87171" fill="transparent" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="cc-card rounded-2xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-display text-sm font-semibold">Revenue (PKR) &amp; User Signups</h2>
              <p className="text-[11px]" style={{ color: 'var(--cc-muted)' }}>
                Verified NayaPay revenue and verified account registrations
              </p>
            </div>
            <span className="text-[11px] font-mono tabular-nums text-emerald-400">
              Rs. {data.stats.periodRevenuePkr.toLocaleString()}
            </span>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.dailyActivity}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#A7A2B8' }} />
                <YAxis yAxisId="left" allowDecimals={false} tick={{ fontSize: 11, fill: '#A7A2B8' }} />
                <YAxis yAxisId="right" orientation="right" allowDecimals={false} tick={{ fontSize: 11, fill: '#A7A2B8' }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#151222',
                    border: '1px solid rgba(255,255,255,0.12)',
                    borderRadius: 12,
                    fontSize: 12,
                    color: '#F8F7FF',
                  }}
                />
                <Bar yAxisId="left" dataKey="revenuePkr" name="Revenue (PKR)" fill="#34D399" radius={[5, 5, 0, 0]} />
                <Bar yAxisId="right" dataKey="signups" name="Signups" fill="#F09BCB" radius={[5, 5, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Popular Tools Bar Chart (Analytics Focus) */}
      {(mode === 'analytics' || widgets.topTools) && (
        <div className="cc-card rounded-2xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-sm font-semibold">Most Popular Tools (Window Telemetry)</h2>
            <button
              type="button"
              onClick={() => onNavigateTab('tools')}
              className="text-xs font-medium cursor-pointer hover:underline"
              style={{ color: 'var(--cc-secondary)' }}
            >
              Manage Tools →
            </button>
          </div>
          {data.topTools.length === 0 ? (
            <div className="py-10 text-center text-xs" style={{ color: 'var(--cc-muted)' }}>
              No recorded tool runs in this date range yet.
            </div>
          ) : (
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.topTools.slice(0, 8)} layout="vertical" margin={{ left: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#A7A2B8' }} />
                  <YAxis dataKey="name" type="category" width={150} tick={{ fontSize: 11, fill: '#A7A2B8' }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#151222',
                      border: '1px solid rgba(255,255,255,0.12)',
                      borderRadius: 12,
                      fontSize: 12,
                      color: '#F8F7FF',
                    }}
                  />
                  <Bar dataKey="count" name="Executions" fill="#7654F6" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      )}

      {/* Actionable Operational Widgets */}
      {mode === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-5">
          {widgets.registrations && (
            <div className="cc-card rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-semibold">Recent Registrations</h3>
                <button
                  type="button"
                  onClick={() => onNavigateTab('users')}
                  className="text-[11px] cursor-pointer hover:underline"
                  style={{ color: 'var(--cc-secondary)' }}
                >
                  View all
                </button>
              </div>
              {recentRegistrations.length === 0 ? (
                <div className="text-xs py-6 text-center" style={{ color: 'var(--cc-muted)' }}>
                  No registered users yet.
                </div>
              ) : (
                <div className="space-y-2">
                  {recentRegistrations.map((u) => (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => onInspectUser(u.id)}
                      className="w-full flex items-center justify-between gap-2 p-2.5 rounded-xl cc-elevated text-left cursor-pointer hover:opacity-90"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate">{u.name}</div>
                        <div className="text-[11px] font-mono truncate" style={{ color: 'var(--cc-muted)' }}>
                          {u.email}
                        </div>
                      </div>
                      <StatusPill
                        label={u.banned ? 'banned' : u.plan}
                        tone={u.banned ? 'danger' : u.plan === 'free' ? 'neutral' : 'accent'}
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {widgets.transactions && (
            <div className="cc-card rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-semibold">Recent Payment Orders</h3>
                <button
                  type="button"
                  onClick={() => onNavigateTab('payments')}
                  className="text-[11px] cursor-pointer hover:underline"
                  style={{ color: 'var(--cc-secondary)' }}
                >
                  Manage
                </button>
              </div>
              {data.paymentOrders.length === 0 ? (
                <div className="text-xs py-6 text-center" style={{ color: 'var(--cc-muted)' }}>
                  No payment orders yet.
                </div>
              ) : (
                <div className="space-y-2">
                  {data.paymentOrders.slice(0, 5).map((o) => (
                    <div
                      key={o.id}
                      className="flex items-center justify-between gap-2 p-2.5 rounded-xl cc-elevated text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-mono font-semibold truncate">
                          {o.referenceCode} · {o.plan.toUpperCase()}
                        </div>
                        <div className="text-[11px] truncate" style={{ color: 'var(--cc-muted)' }}>
                          {o.userEmail}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-mono font-semibold tabular-nums">
                          Rs. {o.amountPkr.toLocaleString()}
                        </div>
                        <StatusPill
                          label={o.status.replace('_', ' ')}
                          tone={
                            o.status === 'verified'
                              ? 'success'
                              : o.status === 'rejected' || o.status === 'refunded'
                                ? 'danger'
                                : 'warning'
                          }
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {widgets.tickets && (
            <div className="cc-card rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-semibold">Open Support Queue</h3>
                <button
                  type="button"
                  onClick={() => onNavigateTab('tickets')}
                  className="text-[11px] cursor-pointer hover:underline"
                  style={{ color: 'var(--cc-secondary)' }}
                >
                  Helpdesk
                </button>
              </div>
              {data.tickets.length === 0 ? (
                <div className="text-xs py-6 text-center" style={{ color: 'var(--cc-muted)' }}>
                  No support tickets submitted yet.
                </div>
              ) : (
                <div className="space-y-2">
                  {data.tickets.slice(0, 5).map((t) => (
                    <div
                      key={t.id}
                      className="flex items-center justify-between gap-2 p-2.5 rounded-xl cc-elevated text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold truncate">{t.subject}</div>
                        <div className="text-[11px] truncate" style={{ color: 'var(--cc-muted)' }}>
                          {t.email}
                        </div>
                      </div>
                      <StatusPill
                        label={t.priority || 'medium'}
                        tone={t.priority === 'urgent' || t.priority === 'high' ? 'danger' : 'accent'}
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {widgets.security && (
            <div className="cc-card rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-semibold">Recent Security &amp; Logins</h3>
                <button
                  type="button"
                  onClick={() => onNavigateTab('security')}
                  className="text-[11px] cursor-pointer hover:underline"
                  style={{ color: 'var(--cc-secondary)' }}
                >
                  Security Center
                </button>
              </div>
              {data.securityEvents.length === 0 ? (
                <div className="text-xs py-6 text-center" style={{ color: 'var(--cc-muted)' }}>
                  No authentication events recorded yet.
                </div>
              ) : (
                <div className="space-y-2">
                  {data.securityEvents.slice(0, 5).map((ev) => (
                    <div
                      key={ev.id}
                      className="flex items-center justify-between gap-2 p-2.5 rounded-xl cc-elevated text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-mono truncate">{ev.email}</div>
                        <div className="text-[11px] font-mono" style={{ color: 'var(--cc-muted)' }}>
                          {ev.ip} · {ev.kind}
                        </div>
                      </div>
                      <StatusPill label={ev.success ? 'OK' : 'Denied'} tone={ev.success ? 'success' : 'danger'} />
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {widgets.server && (
            <div className="cc-card rounded-2xl p-5 space-y-3 lg:col-span-2">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-semibold">Live Server Telemetry</h3>
                <button
                  type="button"
                  onClick={() => onNavigateTab('system')}
                  className="text-[11px] cursor-pointer hover:underline"
                  style={{ color: 'var(--cc-secondary)' }}
                >
                  Diagnostics
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs tabular-nums">
                <div className="p-3 rounded-xl cc-elevated">
                  <div style={{ color: 'var(--cc-muted)' }}>CPU / Load (1m)</div>
                  <div className="font-mono font-bold mt-1">
                    {data.system.cpuCount} cores · {data.system.loadAvg[0] ?? 0}
                  </div>
                </div>
                <div className="p-3 rounded-xl cc-elevated">
                  <div style={{ color: 'var(--cc-muted)' }}>Process RSS / Heap</div>
                  <div className="font-mono font-bold mt-1">
                    {data.system.memoryRssMb} / {data.system.heapUsedMb} MB
                  </div>
                </div>
                <div className="p-3 rounded-xl cc-elevated">
                  <div style={{ color: 'var(--cc-muted)' }}>OS Free RAM</div>
                  <div className="font-mono font-bold mt-1">
                    {data.system.osFreeMemMb} / {data.system.osTotalMemMb} MB
                  </div>
                </div>
                <div className="p-3 rounded-xl cc-elevated">
                  <div style={{ color: 'var(--cc-muted)' }}>Disk Used</div>
                  <div className="font-mono font-bold mt-1">
                    {data.system.disk ? `${data.system.disk.usedPct}% (${data.system.disk.freeGb} GB free)` : 'N/A'}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
