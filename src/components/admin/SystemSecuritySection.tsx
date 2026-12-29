import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Cpu,
  Database,
  Download,
  HardDrive,
  KeyRound,
  LogOut,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Settings,
  Shield,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import { api, type AdminOverviewResponse } from '../../lib/api';
import { SelectMenu } from '../ui';
import type {
  ActiveSessionView,
  AdminPermission,
  AdminRoleId,
  AuditLogEntry,
  BackupSummary,
  IpAccessRule,
  LoginHistoryEntry,
  SiteSettingsConfig,
} from '../../types/toolnova';
import { ConfirmModal, EmptyState, StatusPill } from './UiPrimitives';

interface SystemSecuritySectionProps {
  tab: 'system' | 'security' | 'audit' | 'settings' | 'backups';
  overview: AdminOverviewResponse;
  onToast: (tone: 'success' | 'error' | 'info', msg: string) => void;
  onChanged: () => void;
  onConfigChanged: () => void;
}

function formatDuration(sec: number): string {
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m ${sec % 60}s`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function SystemSecuritySection({
  tab,
  overview,
  onToast,
  onChanged,
  onConfigChanged,
}: SystemSecuritySectionProps) {
  // Security state
  const [securityLoading, setSecurityLoading] = useState(false);
  const [sessions, setSessions] = useState<ActiveSessionView[]>([]);
  const [loginHistory, setLoginHistory] = useState<LoginHistoryEntry[]>([]);
  const [ipRules, setIpRules] = useState<IpAccessRule[]>([]);
  const [roles, setRoles] = useState<
    Array<{ id: AdminRoleId; label: string; description: string; permissions: AdminPermission[] }>
  >([]);
  const [newIp, setNewIp] = useState('');
  const [newIpMode, setNewIpMode] = useState<'block' | 'allow'>('block');
  const [newIpNote, setNewIpNote] = useState('');

  // Audit explorer state
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(overview.auditLogs);
  const [auditQ, setAuditQ] = useState('');
  const [auditPage, setAuditPage] = useState(1);
  const [auditTotalPages, setAuditTotalPages] = useState(1);
  const [auditTotal, setAuditTotal] = useState(overview.auditLogs.length);
  const [auditLoading, setAuditLoading] = useState(false);

  // System prune state
  const [trimDays, setTrimDays] = useState('90');
  const [pruneBusy, setPruneBusy] = useState(false);

  // Settings state
  const [draft, setDraft] = useState<SiteSettingsConfig>({ ...overview.siteSettings });
  const [savingSettings, setSavingSettings] = useState(false);
  const [testEmailAddr, setTestEmailAddr] = useState('');
  const [testingEmail, setTestingEmail] = useState(false);

  // Backups state
  const [backups, setBackups] = useState<BackupSummary[]>([]);
  const [backupsLoading, setBackupsLoading] = useState(false);
  const [creatingBackup, setCreatingBackup] = useState(false);
  const [restoreTarget, setRestoreTarget] = useState<BackupSummary | null>(null);
  const [restorePasscode, setRestorePasscode] = useState('');
  const [restoreConfirmWord, setRestoreConfirmWord] = useState('');
  const [restoreBusy, setRestoreBusy] = useState(false);
  const [deleteBackupTarget, setDeleteBackupTarget] = useState<BackupSummary | null>(null);

  useEffect(() => {
    setDraft({ ...overview.siteSettings });
  }, [overview.siteSettings]);

  const loadSecurity = useCallback(async () => {
    setSecurityLoading(true);
    try {
      const res = await api.adminGetSecurity();
      setSessions(res.sessions);
      setLoginHistory(res.loginHistory);
      setIpRules(res.ipRules);
      setRoles(res.roles);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to load security center.');
    } finally {
      setSecurityLoading(false);
    }
  }, [onToast]);

  const loadAudit = useCallback(async () => {
    setAuditLoading(true);
    try {
      const res = await api.adminGetAudit({ q: auditQ || undefined, page: auditPage, limit: 35 });
      setAuditLogs(res.auditLogs);
      setAuditTotal(res.total);
      setAuditTotalPages(res.totalPages);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to load audit logs.');
    } finally {
      setAuditLoading(false);
    }
  }, [auditQ, auditPage, onToast]);

  const loadBackups = useCallback(async () => {
    setBackupsLoading(true);
    try {
      const res = await api.adminListBackups();
      setBackups(res.backups);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to load snapshots.');
    } finally {
      setBackupsLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    if (tab === 'security') void loadSecurity();
    if (tab === 'audit') void loadAudit();
    if (tab === 'backups') void loadBackups();
  }, [tab, loadSecurity, loadAudit, loadBackups]);

  if (tab === 'system') {
    const osUsedPct =
      overview.system.osTotalMemMb > 0
        ? Math.round(((overview.system.osTotalMemMb - overview.system.osFreeMemMb) / overview.system.osTotalMemMb) * 100)
        : 0;
    const heapPct =
      overview.system.heapTotalMb > 0
        ? Math.round((overview.system.heapUsedMb / overview.system.heapTotalMb) * 100)
        : 0;

    return (
      <div className="space-y-6">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold">Server Health & Maintenance</h1>
          <p className="text-xs mt-0.5" style={{ color: 'var(--cc-muted)' }}>
            Live runtime telemetry from Node.js, OS memory/CPU/disk probes, HTTP error rates, and database cleanup.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div className="cc-card rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-semibold inline-flex items-center gap-2">
                <Cpu className="w-4 h-4 text-[#A78BFA]" /> Compute & Uptime
              </span>
              <StatusPill label={overview.system.environment} tone={overview.system.environment === 'production' ? 'success' : 'accent'} />
            </div>
            <div className="space-y-1.5 font-mono">
              <div className="flex justify-between">
                <span style={{ color: 'var(--cc-muted)' }}>Architecture</span>
                <span>{overview.system.arch} ({overview.system.platform})</span>
              </div>
              <div className="flex justify-between">
                <span style={{ color: 'var(--cc-muted)' }}>Node.js</span>
                <span>{overview.system.nodeVersion}</span>
              </div>
              <div className="flex justify-between">
                <span style={{ color: 'var(--cc-muted)' }}>CPU Cores</span>
                <span>{overview.system.cpuCount} cores</span>
              </div>
              <div className="flex justify-between">
                <span style={{ color: 'var(--cc-muted)' }}>Load Avg (1/5/15m)</span>
                <span>{overview.system.loadAvg.join(' / ')}</span>
              </div>
              <div className="flex justify-between">
                <span style={{ color: 'var(--cc-muted)' }}>Uptime</span>
                <span>{formatDuration(overview.system.uptimeSec)}</span>
              </div>
            </div>
          </div>

          <div className="cc-card rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-semibold inline-flex items-center gap-2">
                <Activity className="w-4 h-4 text-[#F09BCB]" /> Memory & Disk
              </span>
              <span className="font-mono text-[11px]" style={{ color: 'var(--cc-muted)' }}>
                RSS {overview.system.memoryRssMb} MB
              </span>
            </div>
            <div className="space-y-3">
              <div>
                <div className="flex justify-between mb-1 font-mono text-[11px]">
                  <span>Node Heap</span>
                  <span>
                    {overview.system.heapUsedMb} / {overview.system.heapTotalMb} MB ({heapPct}%)
                  </span>
                </div>
                <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                  <div className="h-full bg-[#7654F6]" style={{ width: `${Math.min(100, heapPct)}%` }} />
                </div>
              </div>
              <div>
                <div className="flex justify-between mb-1 font-mono text-[11px]">
                  <span>Host RAM Used</span>
                  <span>{osUsedPct}% ({overview.system.osFreeMemMb} MB free)</span>
                </div>
                <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                  <div className="h-full bg-[#A78BFA]" style={{ width: `${Math.min(100, osUsedPct)}%` }} />
                </div>
              </div>
              {overview.system.disk && (
                <div>
                  <div className="flex justify-between mb-1 font-mono text-[11px]">
                    <span className="inline-flex items-center gap-1">
                      <HardDrive className="w-3 h-3" /> Disk
                    </span>
                    <span>
                      {overview.system.disk.usedGb} / {overview.system.disk.totalGb} GB ({overview.system.disk.usedPct}%)
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                    <div className="h-full bg-[#F09BCB]" style={{ width: `${Math.min(100, overview.system.disk.usedPct)}%` }} />
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="cc-card rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-semibold inline-flex items-center gap-2">
                <Database className="w-4 h-4 text-[#A78BFA]" /> HTTP & Maintenance
              </span>
              <span className="font-mono text-[11px]" style={{ color: 'var(--cc-muted)' }}>
                {overview.system.avgResponseMs} ms avg
              </span>
            </div>
            <div className="space-y-1.5 font-mono">
              <div className="flex justify-between">
                <span style={{ color: 'var(--cc-muted)' }}>Total HTTP Requests</span>
                <span>{overview.system.totalRequests}</span>
              </div>
              <div className="flex justify-between">
                <span style={{ color: 'var(--cc-muted)' }}>Error Responses</span>
                <span>
                  {overview.system.errorResponses} ({overview.system.errorRatePct}%)
                </span>
              </div>
              <div className="flex justify-between">
                <span style={{ color: 'var(--cc-muted)' }}>Worker Concurrency</span>
                <span>
                  {overview.system.activeJobs} active / {overview.system.maxConcurrentJobs} max
                </span>
              </div>
            </div>
            <div className="pt-2 border-t flex items-center gap-2" style={{ borderColor: 'var(--cc-border)' }}>
              <input
                type="number"
                min={7}
                max={365}
                value={trimDays}
                onChange={(e) => setTrimDays(e.target.value)}
                className="cc-input w-20 h-8 px-2 rounded-lg font-mono text-xs"
                title="Prune usage logs older than N days"
              />
              <button
                type="button"
                disabled={pruneBusy}
                onClick={async () => {
                  setPruneBusy(true);
                  try {
                    const res = await api.adminPruneMaintenance(Number(trimDays) || undefined);
                    onChanged();
                    onToast(
                      'success',
                      `Pruned ${res.prunedSessions} expired sessions, ${res.prunedOtps} OTPs, and ${res.prunedUsage} old usage rows.`
                    );
                  } catch (err) {
                    onToast('error', err instanceof Error ? err.message : 'Prune failed.');
                  } finally {
                    setPruneBusy(false);
                  }
                }}
                className="flex-1 h-8 rounded-lg bg-[#7654F6] hover:bg-[#6442e8] disabled:opacity-60 text-white font-semibold cursor-pointer"
              >
                {pruneBusy ? 'Cleaning...' : 'Prune Stale Records'}
              </button>
            </div>
          </div>
        </div>

        {/* Job Queue */}
        <div className="cc-card rounded-2xl overflow-x-auto">
          <div className="px-4 py-3 border-b flex items-center justify-between" style={{ borderColor: 'var(--cc-border)' }}>
            <span className="text-sm font-semibold">Server Background Job Queue</span>
            <span className="text-xs font-mono" style={{ color: 'var(--cc-muted)' }}>
              {overview.jobs.length} recorded jobs
            </span>
          </div>
          <table className="w-full text-xs">
            <thead className="border-b text-left" style={{ borderColor: 'var(--cc-border)', color: 'var(--cc-muted)' }}>
              <tr>
                <th className="py-2.5 px-4">Tool</th>
                <th className="py-2.5 px-4">Summary</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4 text-right">Created</th>
              </tr>
            </thead>
            <tbody className="divide-y" style={{ borderColor: 'var(--cc-border)' }}>
              {overview.jobs.length === 0 ? (
                <tr>
                  <td colSpan={4} className="p-6 text-center" style={{ color: 'var(--cc-muted)' }}>
                    No background jobs executed yet.
                  </td>
                </tr>
              ) : (
                overview.jobs.slice(0, 40).map((j) => (
                  <tr key={j.id} className="cc-row">
                    <td className="py-2.5 px-4 font-mono">{j.toolId}</td>
                    <td className="py-2.5 px-4">{j.summary}</td>
                    <td className="py-2.5 px-4">
                      <StatusPill
                        label={`${j.status} (${j.progress}%)`}
                        tone={j.status === 'completed' ? 'success' : j.status === 'failed' ? 'danger' : 'accent'}
                      />
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums" style={{ color: 'var(--cc-muted)' }}>
                      {new Date(j.createdAt).toLocaleString()}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (tab === 'security') {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold">Security Center</h1>
            <p className="text-xs mt-0.5" style={{ color: 'var(--cc-muted)' }}>
              Inspect live sessions with instant revocation, authentication audit trail, IP firewall rules, and RBAC matrix.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadSecurity()}
            disabled={securityLoading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl cc-elevated text-xs font-medium cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${securityLoading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>

        {/* Active Sessions */}
        <div className="cc-card rounded-2xl overflow-x-auto">
          <div className="px-4 py-3 border-b flex items-center justify-between" style={{ borderColor: 'var(--cc-border)' }}>
            <span className="text-sm font-semibold">Active User & Admin Sessions ({sessions.length})</span>
          </div>
          <table className="w-full text-xs">
            <thead className="border-b text-left" style={{ borderColor: 'var(--cc-border)', color: 'var(--cc-muted)' }}>
              <tr>
                <th className="py-2.5 px-4">Account</th>
                <th className="py-2.5 px-4">Scope</th>
                <th className="py-2.5 px-4">IP / Client</th>
                <th className="py-2.5 px-4">Last Seen</th>
                <th className="py-2.5 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y" style={{ borderColor: 'var(--cc-border)' }}>
              {sessions.map((s) => (
                <tr key={s.id} className="cc-row">
                  <td className="py-2.5 px-4">
                    <div className="font-medium">
                      {s.userName} {s.isCurrent && <span className="text-[#A78BFA] text-[10px]">(Current)</span>}
                    </div>
                    <div className="font-mono text-[11px]" style={{ color: 'var(--cc-muted)' }}>
                      {s.userEmail}
                    </div>
                  </td>
                  <td className="py-2.5 px-4">
                    <StatusPill label={s.isAdminSession ? 'Admin' : 'User'} tone={s.isAdminSession ? 'accent' : 'neutral'} />
                  </td>
                  <td className="py-2.5 px-4 max-w-xs">
                    <div className="font-mono">{s.ip}</div>
                    <div className="text-[10px] truncate" style={{ color: 'var(--cc-muted)' }}>
                      {s.userAgent || 'Unknown client'}
                    </div>
                  </td>
                  <td className="py-2.5 px-4 font-mono tabular-nums" style={{ color: 'var(--cc-muted)' }}>
                    {new Date(s.lastSeenAt).toLocaleString()}
                  </td>
                  <td className="py-2.5 px-4 text-right">
                    {!s.isCurrent && (
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await api.adminKillSession(s.id);
                            await loadSecurity();
                            onChanged();
                            onToast('info', `Terminated session for ${s.userEmail}.`);
                          } catch (err) {
                            onToast('error', err instanceof Error ? err.message : 'Kill failed.');
                          }
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-500/15 hover:bg-red-500/25 text-red-400 font-medium cursor-pointer"
                      >
                        <LogOut className="w-3 h-3" /> Revoke
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* IP Access Rules & Login History */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="cc-card rounded-2xl p-5 space-y-4 text-xs">
            <div className="flex items-center gap-2 font-display text-sm font-bold">
              <ShieldAlert className="w-4 h-4 text-[#F09BCB]" /> IP Access Control Rules
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newIp.trim()) return;
                try {
                  const res = await api.adminCreateIpRule({
                    ip: newIp.trim(),
                    mode: newIpMode,
                    note: newIpNote.trim(),
                  });
                  setIpRules(res.ipRules);
                  setNewIp('');
                  setNewIpNote('');
                  onToast('success', `IP rule added for ${newIp.trim()}.`);
                } catch (err) {
                  onToast('error', err instanceof Error ? err.message : 'Failed to add rule.');
                }
              }}
              className="grid grid-cols-1 sm:grid-cols-[1fr_126px_1fr_auto] gap-2"
            >
              <input
                required
                value={newIp}
                onChange={(e) => setNewIp(e.target.value)}
                placeholder="IP or prefix (e.g. 203.0.113.5)"
                className="cc-input h-9 px-3 rounded-xl font-mono"
              />
              <SelectMenu
                variant="cc"
                size="sm"
                ariaLabel="IP Rule Mode"
                value={newIpMode}
                onChange={(v) => setNewIpMode(v as 'block' | 'allow')}
                options={[
                  { value: 'block', label: 'Block' },
                  { value: 'allow', label: 'Allow' },
                ]}
              />
              <input
                value={newIpNote}
                onChange={(e) => setNewIpNote(e.target.value)}
                placeholder="Reason / note"
                className="cc-input h-9 px-3 rounded-xl"
              />
              <button
                type="submit"
                className="px-3 h-9 rounded-xl bg-[#7654F6] hover:bg-[#6442e8] text-white font-semibold cursor-pointer inline-flex items-center justify-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> Add
              </button>
            </form>

            {ipRules.length === 0 ? (
              <div className="py-4 text-center" style={{ color: 'var(--cc-muted)' }}>
                No manual IP rules active. Automated brute-force protection remains enabled.
              </div>
            ) : (
              <div className="divide-y rounded-xl border overflow-hidden" style={{ borderColor: 'var(--cc-border)' }}>
                {ipRules.map((r) => (
                  <div key={r.id} className="px-3 py-2.5 flex items-center justify-between gap-2 cc-row">
                    <div>
                      <span className="font-mono font-semibold mr-2">{r.ip}</span>
                      <StatusPill label={r.mode} tone={r.mode === 'block' ? 'danger' : 'success'} />
                      {r.note && (
                        <span className="ml-2 text-[11px]" style={{ color: 'var(--cc-muted)' }}>
                          {r.note}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await api.adminDeleteIpRule(r.id);
                        setIpRules(res.ipRules);
                        onToast('info', 'IP rule deleted.');
                      }}
                      className="p-1.5 rounded-lg text-red-400 hover:bg-red-500/15 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="cc-card rounded-2xl p-5 space-y-3 text-xs">
            <div className="font-display text-sm font-bold">Recent Login & Failed Sign-In History</div>
            <div className="max-h-72 overflow-y-auto divide-y" style={{ borderColor: 'var(--cc-border)' }}>
              {loginHistory.slice(0, 40).map((l) => (
                <div key={l.id} className="py-2 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-mono truncate">
                      {l.email} <span className="opacity-60">({l.kind})</span>
                    </div>
                    <div className="text-[10px] font-mono" style={{ color: 'var(--cc-muted)' }}>
                      {l.ip} {l.reason ? `· ${l.reason}` : ''}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <StatusPill label={l.success ? 'Success' : 'Failed'} tone={l.success ? 'success' : 'danger'} />
                    <div className="text-[10px] font-mono mt-0.5" style={{ color: 'var(--cc-muted)' }}>
                      {new Date(l.createdAt).toLocaleTimeString()}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* RBAC Matrix */}
        <div className="cc-card rounded-2xl p-5 space-y-4 text-xs">
          <div className="flex items-center gap-2 font-display text-sm font-bold">
            <Shield className="w-4 h-4 text-[#A78BFA]" /> RBAC Roles & Permissions Matrix (7 Roles)
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {roles.map((r) => (
              <div key={r.id} className="cc-elevated rounded-xl p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold">{r.label}</span>
                  <span className="font-mono text-[10px] text-[#A78BFA]">{r.permissions.length} perms</span>
                </div>
                <p className="text-[11px] leading-relaxed" style={{ color: 'var(--cc-muted)' }}>
                  {r.description}
                </p>
                <div className="flex flex-wrap gap-1 pt-1">
                  {r.permissions.map((p) => (
                    <span key={p} className="px-1.5 py-0.5 rounded bg-white/5 border border-white/10 font-mono text-[10px]">
                      {p}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (tab === 'audit') {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold">Audit Log Explorer</h1>
            <p className="text-xs mt-0.5" style={{ color: 'var(--cc-muted)' }}>
              Immutable server record of authentication, user modifications, payments, RBAC, and system events ({auditTotal} entries).
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              const rows = auditLogs.map((l) => [l.id, l.actor, l.action, l.target, l.createdAt].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','));
              const csv = ['ID,Actor,Action,Target,Timestamp', ...rows].join('\n');
              const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = `aahora-audit-${new Date().toISOString().slice(0, 10)}.csv`;
              document.body.appendChild(a);
              a.click();
              a.remove();
              URL.revokeObjectURL(url);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl cc-elevated text-xs font-medium cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Export Page CSV
          </button>
        </div>

        <div className="cc-card rounded-2xl p-3 flex items-center gap-2">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 opacity-50" />
            <input
              value={auditQ}
              onChange={(e) => {
                setAuditQ(e.target.value);
                setAuditPage(1);
              }}
              placeholder="Filter audit log by actor, action, or target..."
              className="cc-input w-full h-9 pl-9 pr-3 rounded-xl text-xs"
            />
          </div>
          <button
            type="button"
            onClick={() => void loadAudit()}
            disabled={auditLoading}
            className="inline-flex items-center gap-1.5 px-3 h-9 rounded-xl cc-elevated text-xs cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${auditLoading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>

        <div className="cc-card rounded-2xl overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="border-b text-left" style={{ borderColor: 'var(--cc-border)', color: 'var(--cc-muted)' }}>
              <tr>
                <th className="py-2.5 px-4">Actor</th>
                <th className="py-2.5 px-4">Action</th>
                <th className="py-2.5 px-4">Target</th>
                <th className="py-2.5 px-4 text-right">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y font-mono" style={{ borderColor: 'var(--cc-border)' }}>
              {auditLogs.map((l) => (
                <tr key={l.id} className="cc-row">
                  <td className="py-2.5 px-4">{l.actor}</td>
                  <td className="py-2.5 px-4 text-[#A78BFA]">{l.action}</td>
                  <td className="py-2.5 px-4 break-all max-w-md">{l.target}</td>
                  <td className="py-2.5 px-4 text-right tabular-nums whitespace-nowrap" style={{ color: 'var(--cc-muted)' }}>
                    {new Date(l.createdAt).toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="px-4 py-3 border-t flex items-center justify-between text-xs" style={{ borderColor: 'var(--cc-border)' }}>
            <span style={{ color: 'var(--cc-muted)' }}>
              Page {auditPage} of {auditTotalPages}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={auditPage <= 1}
                onClick={() => setAuditPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1 rounded-lg cc-elevated disabled:opacity-40 cursor-pointer"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={auditPage >= auditTotalPages}
                onClick={() => setAuditPage((p) => Math.min(auditTotalPages, p + 1))}
                className="px-3 py-1 rounded-lg cc-elevated disabled:opacity-40 cursor-pointer"
              >
                Next
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (tab === 'backups') {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold">Backup & Restore Center</h1>
            <p className="text-xs mt-0.5" style={{ color: 'var(--cc-muted)' }}>
              Create SHA-256 checksummed store snapshots, download full JSON exports, or execute passcode-verified restores.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={async () => {
                try {
                  await api.adminDownloadBackup();
                  onToast('success', 'Full live JSON backup downloaded.');
                } catch (err) {
                  onToast('error', err instanceof Error ? err.message : 'Download failed.');
                }
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl cc-elevated text-xs font-medium cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Export Live JSON
            </button>
            <button
              type="button"
              disabled={creatingBackup}
              onClick={async () => {
                setCreatingBackup(true);
                try {
                  await api.adminCreateBackup();
                  await loadBackups();
                  onToast('success', 'Server snapshot created & checksummed.');
                } catch (err) {
                  onToast('error', err instanceof Error ? err.message : 'Snapshot creation failed.');
                } finally {
                  setCreatingBackup(false);
                }
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#7654F6] hover:bg-[#6442e8] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> {creatingBackup ? 'Snapshotting...' : 'Create Snapshot'}
            </button>
          </div>
        </div>

        {backupsLoading ? (
          <div className="cc-card rounded-2xl p-8 text-center text-xs" style={{ color: 'var(--cc-muted)' }}>
            Loading snapshots...
          </div>
        ) : backups.length === 0 ? (
          <EmptyState
            title="No snapshots created yet"
            description="Click Create Snapshot to save a SHA-256 verified point-in-time copy on the server."
          />
        ) : (
          <div className="cc-card rounded-2xl overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="border-b text-left" style={{ borderColor: 'var(--cc-border)', color: 'var(--cc-muted)' }}>
                <tr>
                  <th className="py-3 px-4">Snapshot File</th>
                  <th className="py-3 px-4">SHA-256 Checksum</th>
                  <th className="py-3 px-4">Contents</th>
                  <th className="py-3 px-4">Size</th>
                  <th className="py-3 px-4">Created</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: 'var(--cc-border)' }}>
                {backups.map((b) => (
                  <tr key={b.id} className="cc-row">
                    <td className="py-3 px-4 font-mono font-medium">{b.filename}</td>
                    <td className="py-3 px-4 font-mono text-[11px]" style={{ color: 'var(--cc-muted)' }} title={b.checksumSha256}>
                      {b.checksumSha256.slice(0, 16)}...
                    </td>
                    <td className="py-3 px-4 font-mono">
                      {b.userCount} users · {b.orderCount} orders
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums">{formatBytes(b.sizeBytes)}</td>
                    <td className="py-3 px-4 font-mono tabular-nums" style={{ color: 'var(--cc-muted)' }}>
                      {new Date(b.createdAt).toLocaleString()}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                      <button
                        type="button"
                        onClick={() => void api.adminDownloadBackup(b.id)}
                        className="px-2.5 py-1 rounded-lg cc-elevated text-xs cursor-pointer inline-flex items-center gap-1"
                      >
                        <Download className="w-3 h-3" /> Download
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRestoreTarget(b);
                          setRestorePasscode('');
                          setRestoreConfirmWord('');
                        }}
                        className="px-2.5 py-1 rounded-lg bg-amber-500/20 text-amber-300 hover:bg-amber-500/30 text-xs font-medium cursor-pointer inline-flex items-center gap-1"
                      >
                        <RotateCcw className="w-3 h-3" /> Restore
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteBackupTarget(b)}
                        className="p-1.5 rounded-lg bg-red-500/15 hover:bg-red-500/25 text-red-400 cursor-pointer inline-flex"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Passcode-gated Restore Modal */}
        {restoreTarget && (
          <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="w-full max-w-md cc-card rounded-2xl p-6 space-y-4 shadow-2xl">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-lg font-bold">Verified Snapshot Restore</h3>
                <button type="button" onClick={() => setRestoreTarget(null)} className="cursor-pointer opacity-70 hover:opacity-100">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xs leading-relaxed" style={{ color: 'var(--cc-muted)' }}>
                Restoring <span className="font-mono font-semibold">{restoreTarget.filename}</span> verifies the SHA-256 checksum,
                saves an automatic pre-restore safety snapshot, and replaces live platform data. Enter your server{' '}
                <span className="font-mono">ADMIN_PASSCODE</span> and type <span className="font-mono font-bold">RESTORE</span>.
              </p>
              <div className="space-y-3 text-xs">
                <div>
                  <label style={{ color: 'var(--cc-muted)' }}>Server Secret Key (ADMIN_PASSCODE)</label>
                  <div className="relative mt-1">
                    <KeyRound className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 opacity-50" />
                    <input
                      type="password"
                      value={restorePasscode}
                      onChange={(e) => setRestorePasscode(e.target.value)}
                      className="cc-input w-full h-9 pl-9 pr-3 rounded-xl font-mono"
                    />
                  </div>
                </div>
                <div>
                  <label style={{ color: 'var(--cc-muted)' }}>Type RESTORE to confirm</label>
                  <input
                    value={restoreConfirmWord}
                    onChange={(e) => setRestoreConfirmWord(e.target.value)}
                    placeholder="RESTORE"
                    className="cc-input w-full mt-1 h-9 px-3 rounded-xl font-mono uppercase"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRestoreTarget(null)}
                  className="px-4 py-2 rounded-xl cc-elevated text-xs cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={restoreBusy || restoreConfirmWord !== 'RESTORE' || !restorePasscode}
                  onClick={async () => {
                    setRestoreBusy(true);
                    try {
                      await api.adminRestoreBackup(restoreTarget.id, restorePasscode, 'RESTORE');
                      setRestoreTarget(null);
                      await loadBackups();
                      onChanged();
                      onConfigChanged();
                      onToast('success', 'Snapshot restored cleanly with safety backup created.');
                    } catch (err) {
                      onToast('error', err instanceof Error ? err.message : 'Restore failed.');
                    } finally {
                      setRestoreBusy(false);
                    }
                  }}
                  className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                >
                  {restoreBusy ? 'Restoring...' : 'Execute Restore'}
                </button>
              </div>
            </div>
          </div>
        )}

        <ConfirmModal
          open={Boolean(deleteBackupTarget)}
          title="Delete Snapshot"
          description={`Remove snapshot "${deleteBackupTarget?.filename}" from server storage?`}
          confirmLabel="Delete Snapshot"
          danger
          onCancel={() => setDeleteBackupTarget(null)}
          onConfirm={async () => {
            if (!deleteBackupTarget) return;
            try {
              await api.adminDeleteBackup(deleteBackupTarget.id);
              setDeleteBackupTarget(null);
              await loadBackups();
              onToast('info', 'Snapshot deleted.');
            } catch (err) {
              onToast('error', err instanceof Error ? err.message : 'Delete failed.');
            }
          }}
        />
      </div>
    );
  }

  // Platform & Email Settings
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-xl sm:text-2xl font-bold">Platform & Email Settings</h1>
        <p className="text-xs mt-0.5" style={{ color: 'var(--cc-muted)' }}>
          Configure site branding, registration/verification policy, upload limits, legal copy, and test Resend email delivery.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
        <div className="cc-card rounded-2xl p-5 space-y-4">
          <div className="flex items-center gap-2 font-display text-sm font-bold">
            <Settings className="w-4 h-4 text-[#A78BFA]" /> General, Registration & Localization
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label style={{ color: 'var(--cc-muted)' }}>Platform Name</label>
              <input
                value={draft.siteTitle}
                onChange={(e) => setDraft((p) => ({ ...p, siteTitle: e.target.value }))}
                className="cc-input w-full mt-1 h-9 px-3 rounded-xl"
              />
            </div>
            <div>
              <label style={{ color: 'var(--cc-muted)' }}>Brand Tagline</label>
              <input
                value={draft.tagline || ''}
                onChange={(e) => setDraft((p) => ({ ...p, tagline: e.target.value }))}
                className="cc-input w-full mt-1 h-9 px-3 rounded-xl"
              />
            </div>
            <div>
              <label style={{ color: 'var(--cc-muted)' }}>Support Email</label>
              <input
                type="email"
                value={draft.contactEmail || ''}
                onChange={(e) => setDraft((p) => ({ ...p, contactEmail: e.target.value }))}
                placeholder="aahora@ahsanali.bond"
                className="cc-input w-full mt-1 h-9 px-3 rounded-xl font-mono"
              />
            </div>
            <div>
              <label style={{ color: 'var(--cc-muted)' }}>Support Phone</label>
              <input
                value={draft.supportPhone || ''}
                onChange={(e) => setDraft((p) => ({ ...p, supportPhone: e.target.value }))}
                className="cc-input w-full mt-1 h-9 px-3 rounded-xl font-mono"
              />
            </div>
            <div>
              <label style={{ color: 'var(--cc-muted)' }}>Timezone</label>
              <input
                value={draft.defaultTimezone || 'Asia/Karachi'}
                onChange={(e) => setDraft((p) => ({ ...p, defaultTimezone: e.target.value }))}
                className="cc-input w-full mt-1 h-9 px-3 rounded-xl font-mono"
              />
            </div>
            <div>
              <label style={{ color: 'var(--cc-muted)' }}>Display Currency</label>
              <input
                value={draft.currencyDisplay || 'USD / PKR'}
                onChange={(e) => setDraft((p) => ({ ...p, currencyDisplay: e.target.value }))}
                className="cc-input w-full mt-1 h-9 px-3 rounded-xl"
              />
            </div>
          </div>

          <div className="space-y-2.5 pt-1">
            <label className="cc-elevated flex items-center justify-between p-3 rounded-xl cursor-pointer">
              <div>
                <div className="font-semibold">Maintenance Mode</div>
                <div className="text-[11px]" style={{ color: 'var(--cc-muted)' }}>
                  Show maintenance banner and pause public tool launches
                </div>
              </div>
              <input
                type="checkbox"
                checked={draft.maintenanceMode}
                onChange={(e) => setDraft((p) => ({ ...p, maintenanceMode: e.target.checked }))}
                className="w-4 h-4 accent-[#7654F6]"
              />
            </label>

            <label className="cc-elevated flex items-center justify-between p-3 rounded-xl cursor-pointer">
              <div>
                <div className="font-semibold">Open User Registrations</div>
                <div className="text-[11px]" style={{ color: 'var(--cc-muted)' }}>
                  Allow new accounts to sign up via OTP verification
                </div>
              </div>
              <input
                type="checkbox"
                checked={draft.registrationOpen !== false}
                onChange={(e) => setDraft((p) => ({ ...p, registrationOpen: e.target.checked }))}
                className="w-4 h-4 accent-[#7654F6]"
              />
            </label>

            <label className="cc-elevated flex items-center justify-between p-3 rounded-xl cursor-pointer">
              <div>
                <div className="font-semibold">Require Email OTP Verification</div>
                <div className="text-[11px]" style={{ color: 'var(--cc-muted)' }}>
                  Enforce real-time Resend OTP validation before creating accounts
                </div>
              </div>
              <input
                type="checkbox"
                checked={draft.requireEmailVerification !== false}
                onChange={(e) => setDraft((p) => ({ ...p, requireEmailVerification: e.target.checked }))}
                className="w-4 h-4 accent-[#7654F6]"
              />
            </label>
          </div>
        </div>

        <div className="space-y-6">
          <div className="cc-card rounded-2xl p-5 space-y-4">
            <div className="font-display text-sm font-bold">Upload Policy & Legal Summaries</div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label style={{ color: 'var(--cc-muted)' }}>Global Max Upload (MB)</label>
                <input
                  type="number"
                  min={1}
                  max={2048}
                  value={draft.maxUploadMbGlobal ?? 250}
                  onChange={(e) => setDraft((p) => ({ ...p, maxUploadMbGlobal: Number(e.target.value) }))}
                  className="cc-input w-full mt-1 h-9 px-3 rounded-xl font-mono"
                />
              </div>
              <div>
                <label style={{ color: 'var(--cc-muted)' }}>Log Retention (Days)</label>
                <input
                  type="number"
                  min={7}
                  max={3650}
                  value={draft.retentionDays ?? 90}
                  onChange={(e) => setDraft((p) => ({ ...p, retentionDays: Number(e.target.value) }))}
                  className="cc-input w-full mt-1 h-9 px-3 rounded-xl font-mono"
                />
              </div>
            </div>
            <div>
              <label style={{ color: 'var(--cc-muted)' }}>Allowed File Extensions</label>
              <input
                value={draft.allowedFileTypes || ''}
                onChange={(e) => setDraft((p) => ({ ...p, allowedFileTypes: e.target.value }))}
                className="cc-input w-full mt-1 h-9 px-3 rounded-xl font-mono"
              />
            </div>
            <div>
              <label style={{ color: 'var(--cc-muted)' }}>Privacy Policy Notice</label>
              <textarea
                value={draft.privacySummary || ''}
                onChange={(e) => setDraft((p) => ({ ...p, privacySummary: e.target.value }))}
                className="cc-input w-full mt-1 h-16 p-2.5 rounded-xl"
              />
            </div>
            <div>
              <label style={{ color: 'var(--cc-muted)' }}>Terms of Service Notice</label>
              <textarea
                value={draft.termsSummary || ''}
                onChange={(e) => setDraft((p) => ({ ...p, termsSummary: e.target.value }))}
                className="cc-input w-full mt-1 h-16 p-2.5 rounded-xl"
              />
            </div>

            <button
              type="button"
              disabled={savingSettings}
              onClick={async () => {
                setSavingSettings(true);
                try {
                  await api.adminUpdateSettings(draft);
                  onChanged();
                  onConfigChanged();
                  onToast('success', 'Platform settings updated.');
                } catch (err) {
                  onToast('error', err instanceof Error ? err.message : 'Save failed.');
                } finally {
                  setSavingSettings(false);
                }
              }}
              className="w-full h-9 rounded-xl bg-[#7654F6] hover:bg-[#6442e8] disabled:opacity-60 text-white font-semibold cursor-pointer"
            >
              {savingSettings ? 'Saving Settings...' : 'Save All Platform Settings'}
            </button>
          </div>

          <div className="cc-card rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-display text-sm font-bold">Email System Diagnostic (Resend)</span>
              <StatusPill
                label={overview.integrations.resendConfigured ? 'Connected' : 'Unconfigured'}
                tone={overview.integrations.resendConfigured ? 'success' : 'warning'}
              />
            </div>
            <div className="flex items-center gap-2">
              <input
                type="email"
                value={testEmailAddr}
                onChange={(e) => setTestEmailAddr(e.target.value)}
                placeholder="Recipient email (defaults to current admin)"
                className="cc-input flex-1 h-9 px-3 rounded-xl font-mono"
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
                className="inline-flex items-center gap-1.5 px-4 h-9 rounded-xl bg-[#7654F6] hover:bg-[#6442e8] text-white font-semibold cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" /> Test
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
