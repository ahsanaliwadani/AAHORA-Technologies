import { useCallback, useEffect, useState } from 'react';
import {
  Ban,
  CheckSquare,
  Eye,
  LogOut,
  Plus,
  Search,
  ShieldAlert,
  Square,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { api } from '../../lib/api';
import { ADMIN_ROLE_DEFINITIONS } from '../../lib/rbac';
import { SelectMenu } from '../ui';
import type {
  ActiveSessionView,
  AdminRoleId,
  AdminUserSummary,
  LoginHistoryEntry,
  PaymentOrder,
  PlanTier,
  SavedProject,
  UsageLogEntry,
} from '../../types/toolnova';
import { ConfirmModal, EmptyState, StatusPill } from './UiPrimitives';

interface UsersSectionProps {
  currentAdminId: string;
  canDeleteUsers: boolean;
  canManageRoles: boolean;
  selectedUserIdExternal?: string | null;
  onClearExternalUser?: () => void;
  onToast: (tone: 'success' | 'error' | 'info', msg: string) => void;
  onChanged: () => void;
}

export function UsersSection({
  currentAdminId,
  canDeleteUsers,
  canManageRoles,
  selectedUserIdExternal,
  onClearExternalUser,
  onToast,
  onChanged,
}: UsersSectionProps) {
  const [users, setUsers] = useState<AdminUserSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);

  const [q, setQ] = useState('');
  const [planFilter, setPlanFilter] = useState('all');
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sort, setSort] = useState('newest');

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkBusy, setBulkBusy] = useState(false);

  // Drawer state
  const [drawerUserId, setDrawerUserId] = useState<string | null>(null);
  const [drawerTab, setDrawerTab] = useState<'overview' | 'usage' | 'projects' | 'payments' | 'sessions' | 'notes'>('overview');
  const [detail, setDetail] = useState<{
    user: AdminUserSummary;
    usageLogs: UsageLogEntry[];
    projects: SavedProject[];
    paymentOrders: PaymentOrder[];
    activeSessions: ActiveSessionView[];
    loginHistory: LoginHistoryEntry[];
  } | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // Editable fields inside drawer
  const [editName, setEditName] = useState('');
  const [editPlan, setEditPlan] = useState<PlanTier>('free');
  const [editCycle, setEditCycle] = useState<'monthly' | 'annual'>('monthly');
  const [editRole, setEditRole] = useState<'user' | 'admin'>('user');
  const [editAdminRole, setEditAdminRole] = useState<AdminRoleId>('administrator');
  const [editVerified, setEditVerified] = useState(true);
  const [editExpiresAt, setEditExpiresAt] = useState('');
  const [noteInput, setNoteInput] = useState('');

  // Modals
  const [banModalUser, setBanModalUser] = useState<AdminUserSummary | null>(null);
  const [banReason, setBanReason] = useState('');
  const [deleteConfirmUser, setDeleteConfirmUser] = useState<AdminUserSummary | null>(null);
  const [bulkDeleteConfirm, setBulkDeleteConfirm] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.adminListUsers({
        q,
        plan: planFilter,
        role: roleFilter,
        status: statusFilter,
        sort,
        page,
        limit: 15,
      });
      setUsers(res.users);
      setTotal(res.total);
      setTotalPages(res.totalPages);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to load users.');
    } finally {
      setLoading(false);
    }
  }, [q, planFilter, roleFilter, statusFilter, sort, page, onToast]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      void loadUsers();
    }, 150);
    return () => window.clearTimeout(t);
  }, [loadUsers]);

  const openDrawer = useCallback(async (userId: string) => {
    setDrawerUserId(userId);
    setDrawerTab('overview');
    setDetailLoading(true);
    try {
      const d = await api.adminGetUserDetail(userId);
      setDetail(d);
      setEditName(d.user.name);
      setEditPlan(d.user.plan);
      setEditCycle(d.user.billingCycle);
      setEditRole(d.user.role);
      setEditAdminRole(d.user.adminRole || 'administrator');
      setEditVerified(d.user.emailVerified !== false);
      if (d.user.planExpiresAt) {
        const dt = new Date(d.user.planExpiresAt);
        if (!Number.isNaN(dt.getTime())) {
          const pad = (n: number) => String(n).padStart(2, '0');
          setEditExpiresAt(
            `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`
          );
        } else {
          setEditExpiresAt('');
        }
      } else {
        setEditExpiresAt('');
      }
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to inspect user.');
      setDrawerUserId(null);
    } finally {
      setDetailLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    if (selectedUserIdExternal) {
      void openDrawer(selectedUserIdExternal);
      onClearExternalUser?.();
    }
  }, [selectedUserIdExternal, openDrawer, onClearExternalUser]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleSelectAllPage = () => {
    const pageIds = users.map((u) => u.id);
    const allSelected = pageIds.length > 0 && pageIds.every((id) => selectedIds.includes(id));
    if (allSelected) {
      setSelectedIds((prev) => prev.filter((id) => !pageIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...pageIds])));
    }
  };

  const nonSelfSelectedIds = selectedIds.filter((id) => id !== currentAdminId);
  const includesSelfSelection = selectedIds.includes(currentAdminId);

  const runBulk = async (action: 'ban' | 'unban' | 'set_plan' | 'revoke_sessions' | 'delete', plan?: PlanTier) => {
    if (!selectedIds.length) return;
    if (nonSelfSelectedIds.length === 0) {
      setBulkDeleteConfirm(false);
      onToast(
        'info',
        'Your own admin account is protected from bulk changes. Open the inspector drawer to edit your profile.'
      );
      return;
    }
    setBulkBusy(true);
    try {
      const res = await api.adminBulkUsers({ userIds: nonSelfSelectedIds, action, plan });
      onToast('success', `Bulk action (${action}) updated ${res.affected} account(s).`);
      setSelectedIds([]);
      setBulkDeleteConfirm(false);
      await loadUsers();
      onChanged();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Bulk action failed.');
    } finally {
      setBulkBusy(false);
    }
  };

  const saveDrawerUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setActionBusy(true);
    try {
      const res = await api.adminUpdateUser(detail.user.id, {
        action: 'update',
        name: editName,
        plan: editPlan,
        billingCycle: editCycle,
        planExpiresAt: editExpiresAt ? new Date(editExpiresAt).toISOString() : null,
        emailVerified: editVerified,
        ...(canManageRoles
          ? {
              role: editRole,
              ...(editRole === 'admin' ? { adminRole: editAdminRole } : {}),
            }
          : {}),
      });
      setDetail({ ...detail, user: res.user });
      onToast('success', `Updated ${res.user.email}.`);
      await loadUsers();
      onChanged();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Update failed.');
    } finally {
      setActionBusy(false);
    }
  };

  const addNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || !noteInput.trim()) return;
    setActionBusy(true);
    try {
      const res = await api.adminAddUserNote(detail.user.id, noteInput.trim());
      setDetail({
        ...detail,
        user: { ...detail.user, adminNotes: res.adminNotes },
      });
      setNoteInput('');
      onToast('success', 'Internal admin note saved.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to save note.');
    } finally {
      setActionBusy(false);
    }
  };

  const confirmBan = async () => {
    if (!banModalUser) return;
    setActionBusy(true);
    try {
      await api.adminUpdateUser(banModalUser.id, {
        action: 'ban',
        banReason: banReason.trim() || 'Suspended by administrator.',
      });
      onToast('success', `${banModalUser.email} has been suspended.`);
      setBanModalUser(null);
      setBanReason('');
      await loadUsers();
      onChanged();
      if (drawerUserId === banModalUser.id) void openDrawer(banModalUser.id);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Suspension failed.');
    } finally {
      setActionBusy(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteConfirmUser) return;
    setActionBusy(true);
    try {
      await api.adminDeleteUser(deleteConfirmUser.id);
      onToast('success', `Permanently deleted ${deleteConfirmUser.email}.`);
      if (drawerUserId === deleteConfirmUser.id) setDrawerUserId(null);
      setDeleteConfirmUser(null);
      await loadUsers();
      onChanged();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold">User Management</h1>
          <p className="text-xs mt-0.5" style={{ color: 'var(--cc-muted)' }}>
            {total} total accounts · Server-side filtering, bulk actions, slide-over inspection &amp; RBAC controls.
          </p>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="cc-card rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 text-xs">
        <div className="relative lg:col-span-2">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 opacity-50" />
          <input
            value={q}
            onChange={(e) => {
              setPage(1);
              setQ(e.target.value);
            }}
            placeholder="Search name, email, or user ID..."
            className="cc-input w-full h-9 pl-9 pr-3 rounded-xl text-xs"
          />
        </div>
        <SelectMenu
          variant="cc"
          size="sm"
          ariaLabel="Filter by Plan"
          value={planFilter}
          onChange={(v) => {
            setPage(1);
            setPlanFilter(v);
          }}
          options={[
            { value: 'all', label: 'All Plans' },
            { value: 'free', label: 'Free' },
            { value: 'pro', label: 'Pro' },
            { value: 'business', label: 'Business' },
          ]}
        />
        <SelectMenu
          variant="cc"
          size="sm"
          ariaLabel="Filter by Role"
          value={roleFilter}
          onChange={(v) => {
            setPage(1);
            setRoleFilter(v);
          }}
          options={[
            { value: 'all', label: 'All Roles' },
            { value: 'user', label: 'User' },
            { value: 'admin', label: 'Admin' },
          ]}
        />
        <SelectMenu
          variant="cc"
          size="sm"
          ariaLabel="Filter by Status"
          value={statusFilter}
          onChange={(v) => {
            setPage(1);
            setStatusFilter(v);
          }}
          options={[
            { value: 'all', label: 'All Statuses' },
            { value: 'active', label: 'Active & Verified' },
            { value: 'banned', label: 'Suspended' },
            { value: 'unverified', label: 'Unverified' },
          ]}
        />
        <SelectMenu
          variant="cc"
          size="sm"
          align="right"
          ariaLabel="Sort Users"
          value={sort}
          onChange={setSort}
          options={[
            { value: 'newest', label: 'Sort: Newest' },
            { value: 'oldest', label: 'Sort: Oldest' },
            { value: 'name', label: 'Sort: Name' },
            { value: 'usage', label: 'Sort: Most Runs' },
            { value: 'spent', label: 'Sort: Highest Spend' },
          ]}
        />
      </div>

      {/* Bulk Action Bar */}
      {selectedIds.length > 0 && (
        <div className="rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs border border-[#7654F6]/35 bg-[#7654F6]/10">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="font-semibold tabular-nums">
              {selectedIds.length} user{selectedIds.length === 1 ? '' : 's'} selected
            </span>
            {includesSelfSelection && (
              <span className="text-[11px]" style={{ color: 'var(--cc-muted)' }}>
                (Your own admin account is skipped in bulk actions)
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {selectedIds.length === 1 && (
              <button
                type="button"
                onClick={() => void openDrawer(selectedIds[0])}
                className="px-3 py-1.5 rounded-lg bg-[#7654F6] hover:bg-[#6442e8] text-white font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors"
              >
                Inspect User
              </button>
            )}
            <button
              type="button"
              disabled={bulkBusy || nonSelfSelectedIds.length === 0}
              onClick={() => runBulk('set_plan', 'pro')}
              className="px-2.5 py-1.5 rounded-lg bg-violet-600/25 hover:bg-violet-600/35 text-violet-300 border border-violet-500/30 cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0 transition-colors"
            >
              Set Pro
            </button>
            <button
              type="button"
              disabled={bulkBusy || nonSelfSelectedIds.length === 0}
              onClick={() => runBulk('set_plan', 'free')}
              className="px-2.5 py-1.5 rounded-lg cc-card cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              Set Free
            </button>
            <button
              type="button"
              disabled={bulkBusy || nonSelfSelectedIds.length === 0}
              onClick={() => runBulk('revoke_sessions')}
              className="px-2.5 py-1.5 rounded-lg cc-card cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              Revoke Sessions
            </button>
            <button
              type="button"
              disabled={bulkBusy || nonSelfSelectedIds.length === 0}
              onClick={() => runBulk('ban')}
              className="px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0 transition-colors"
            >
              Suspend
            </button>
            <button
              type="button"
              disabled={bulkBusy || nonSelfSelectedIds.length === 0}
              onClick={() => runBulk('unban')}
              className="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0 transition-colors"
            >
              Restore
            </button>
            {canDeleteUsers && (
              <button
                type="button"
                disabled={bulkBusy || nonSelfSelectedIds.length === 0}
                onClick={() => setBulkDeleteConfirm(true)}
                className="px-2.5 py-1.5 rounded-lg bg-red-500/15 hover:bg-red-500/25 text-red-400 border border-red-500/30 cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0 transition-colors"
              >
                Delete Selected
              </button>
            )}
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="px-2.5 py-1.5 rounded-lg cc-elevated cursor-pointer whitespace-nowrap shrink-0 opacity-85 hover:opacity-100"
            >
              Clear
            </button>
          </div>
        </div>
      )}

      {/* Table */}
      {loading ? (
        <div className="cc-card rounded-2xl p-8 text-center text-xs" style={{ color: 'var(--cc-muted)' }}>
          Loading user accounts...
        </div>
      ) : users.length === 0 ? (
        <EmptyState
          title="No matching users found"
          description="Try resetting your search query or status filters."
          actionLabel="Clear Filters"
          onAction={() => {
            setQ('');
            setPlanFilter('all');
            setRoleFilter('all');
            setStatusFilter('all');
          }}
        />
      ) : (
        <div className="cc-card rounded-2xl overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="border-b text-left" style={{ borderColor: 'var(--cc-border)', color: 'var(--cc-muted)' }}>
              <tr>
                <th className="py-3 px-4 w-12">
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={users.length > 0 && users.every((u) => selectedIds.includes(u.id))}
                    aria-label="Select all users on page"
                    onClick={toggleSelectAllPage}
                    style={
                      !(users.length > 0 && users.every((u) => selectedIds.includes(u.id)))
                        ? { borderColor: 'var(--cc-border-strong)' }
                        : undefined
                    }
                    className={`w-5 h-5 rounded-md flex items-center justify-center border transition-colors cursor-pointer ${
                      users.length > 0 && users.every((u) => selectedIds.includes(u.id))
                        ? 'bg-[#7654F6] border-[#7654F6] text-white'
                        : 'hover:border-[#7654F6] bg-transparent'
                    }`}
                  >
                    {users.length > 0 && users.every((u) => selectedIds.includes(u.id)) ? (
                      <CheckSquare className="w-3.5 h-3.5" />
                    ) : (
                      <Square className="w-3.5 h-3.5 opacity-45" />
                    )}
                  </button>
                </th>
                <th className="py-3 px-3">Account</th>
                <th className="py-3 px-3">Role</th>
                <th className="py-3 px-3">Plan</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-3 text-right">Runs / Spend</th>
                <th className="py-3 px-3">Joined</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y" style={{ borderColor: 'var(--cc-border)' }}>
              {users.map((u) => {
                const isSelf = u.id === currentAdminId;
                const checked = selectedIds.includes(u.id);
                return (
                  <tr
                    key={u.id}
                    onClick={() => void openDrawer(u.id)}
                    className={`cc-row cursor-pointer transition-colors ${
                      checked ? 'bg-[#7654F6]/12 hover:bg-[#7654F6]/16' : ''
                    }`}
                  >
                    <td
                      className="py-3 px-4"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleSelect(u.id);
                      }}
                    >
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={checked}
                        aria-label={`Select ${u.email}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleSelect(u.id);
                        }}
                        style={!checked ? { borderColor: 'var(--cc-border-strong)' } : undefined}
                        className={`w-5 h-5 rounded-md flex items-center justify-center border transition-colors cursor-pointer ${
                          checked
                            ? 'bg-[#7654F6] border-[#7654F6] text-white'
                            : 'hover:border-[#7654F6] bg-transparent'
                        }`}
                      >
                        {checked ? <CheckSquare className="w-3.5 h-3.5" /> : <Square className="w-3.5 h-3.5 opacity-45" />}
                      </button>
                    </td>
                    <td className="py-3 px-3">
                      <div className="text-left group">
                        <div className="font-semibold group-hover:text-[#A78BFA] transition-colors">
                          {u.name} {isSelf && <span className="text-[10px] text-[#A78BFA] font-normal">(You)</span>}
                        </div>
                        <div className="text-[11px] font-mono" style={{ color: 'var(--cc-muted)' }}>
                          {u.email}
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <StatusPill
                        label={u.role === 'admin' ? u.adminRole || 'admin' : 'user'}
                        tone={u.role === 'admin' ? 'accent' : 'neutral'}
                      />
                    </td>
                    <td className="py-3 px-3 uppercase font-mono">
                      <div>{u.plan}</div>
                      {u.plan !== 'free' && u.planExpiresAt && (() => {
                        const ms = new Date(u.planExpiresAt).getTime() - Date.now();
                        const days = Math.ceil(ms / 86_400_000);
                        const label = days <= 0 ? 'Expired' : `${days}d left`;
                        return (
                          <div
                            className={`text-[10px] normal-case ${
                              days <= 3 ? 'text-amber-500 font-semibold' : ''
                            }`}
                            style={days > 3 ? { color: 'var(--cc-muted)' } : undefined}
                          >
                            {label}
                          </div>
                        );
                      })()}
                    </td>
                    <td className="py-3 px-3">
                      {u.banned ? (
                        <StatusPill label="Suspended" tone="danger" />
                      ) : u.emailVerified === false ? (
                        <StatusPill label="Unverified" tone="warning" />
                      ) : (
                        <StatusPill label="Active" tone="success" />
                      )}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums">
                      <div>{u.usageCount} runs</div>
                      <div className="text-[10px]" style={{ color: 'var(--cc-muted)' }}>
                        Rs. {u.totalSpentPkr.toLocaleString()} · {u.activeSessions} sess
                      </div>
                    </td>
                    <td className="py-3 px-3 font-mono text-[11px]" style={{ color: 'var(--cc-muted)' }}>
                      {new Date(u.createdAt).toLocaleDateString()}
                    </td>
                    <td className="py-3 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void openDrawer(u.id)}
                          className="p-1.5 rounded-lg cc-elevated cursor-pointer hover:opacity-85"
                          title="Inspect User Details"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        {!isSelf && (
                          <>
                            {u.banned ? (
                              <button
                                type="button"
                                onClick={async () => {
                                  await api.adminUpdateUser(u.id, { action: 'unban' });
                                  onToast('success', `Restored ${u.email}.`);
                                  await loadUsers();
                                }}
                                className="p-1.5 rounded-lg bg-emerald-500/15 text-emerald-400 cursor-pointer"
                                title="Restore Account"
                              >
                                <UserCheck className="w-3.5 h-3.5" />
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setBanReason('');
                                  setBanModalUser(u);
                                }}
                                className="p-1.5 rounded-lg bg-amber-500/15 text-amber-400 cursor-pointer"
                                title="Suspend Account"
                              >
                                <Ban className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {canDeleteUsers && (
                              <button
                                type="button"
                                onClick={() => setDeleteConfirmUser(u)}
                                className="p-1.5 rounded-lg bg-red-500/15 text-red-400 cursor-pointer"
                                title="Delete Account"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {/* Pagination */}
          <div
            className="px-4 py-3 border-t flex items-center justify-between text-xs"
            style={{ borderColor: 'var(--cc-border)', color: 'var(--cc-muted)' }}
          >
            <span>
              Page {page} of {totalPages} ({total} users)
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1 rounded-lg cc-elevated cursor-pointer disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="px-3 py-1 rounded-lg cc-elevated cursor-pointer disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Slide-Over User Details Drawer */}
      {drawerUserId && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex justify-end" onClick={() => setDrawerUserId(null)}>
          <div
            className="w-full max-w-2xl h-full overflow-y-auto cc-card border-l p-6 space-y-5 shadow-2xl"
            style={{ borderColor: 'var(--cc-border-strong)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b pb-4" style={{ borderColor: 'var(--cc-border)' }}>
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--cc-secondary)' }}>
                  User Account Inspector
                </div>
                <h2 className="font-display text-xl font-bold mt-0.5">
                  {detail?.user.name || 'Loading...'}
                </h2>
                <div className="text-xs font-mono" style={{ color: 'var(--cc-muted)' }}>
                  {detail?.user.email} · {detail?.user.id}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDrawerUserId(null)}
                className="p-2 rounded-xl cc-elevated cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {detailLoading || !detail ? (
              <div className="py-12 text-center text-xs" style={{ color: 'var(--cc-muted)' }}>
                Loading complete user profile...
              </div>
            ) : (
              <>
                <div className="flex flex-wrap gap-1.5">
                  {(['overview', 'usage', 'projects', 'payments', 'sessions', 'notes'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setDrawerTab(t)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize cursor-pointer ${
                        drawerTab === t ? 'text-white' : 'cc-elevated'
                      }`}
                      style={drawerTab === t ? { backgroundColor: 'var(--cc-primary)' } : undefined}
                    >
                      {t}
                      {t === 'notes' && detail.user.adminNotes?.length ? ` (${detail.user.adminNotes.length})` : ''}
                    </button>
                  ))}
                </div>

                {drawerTab === 'overview' && (
                  <form onSubmit={saveDrawerUser} className="space-y-4">
                    <div className="grid grid-cols-3 gap-3 text-xs tabular-nums">
                      <div className="p-3 rounded-xl cc-elevated">
                        <div style={{ color: 'var(--cc-muted)' }}>Total Runs</div>
                        <div className="font-display text-lg font-bold mt-0.5">{detail.user.usageCount}</div>
                      </div>
                      <div className="p-3 rounded-xl cc-elevated">
                        <div style={{ color: 'var(--cc-muted)' }}>Total Spent</div>
                        <div className="font-display text-lg font-bold mt-0.5">
                          Rs. {detail.user.totalSpentPkr.toLocaleString()}
                        </div>
                      </div>
                      <div className="p-3 rounded-xl cc-elevated">
                        <div style={{ color: 'var(--cc-muted)' }}>Last Login</div>
                        <div className="font-mono text-[11px] font-semibold mt-1">
                          {detail.user.lastLoginAt ? new Date(detail.user.lastLoginAt).toLocaleString() : 'Never'}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div>
                        <label className="block mb-1 font-medium">Display Name</label>
                        <input
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          className="cc-input w-full h-9 px-3 rounded-xl"
                        />
                      </div>
                      <div>
                        <label className="block mb-1 font-medium">Plan</label>
                        <SelectMenu
                          variant="cc"
                          size="sm"
                          fullWidth
                          ariaLabel="User Plan"
                          value={editPlan}
                          onChange={(v) => setEditPlan(v as PlanTier)}
                          options={[
                            { value: 'free', label: 'Free' },
                            { value: 'pro', label: 'Pro' },
                            { value: 'business', label: 'Business' },
                          ]}
                        />
                      </div>
                      <div>
                        <label className="block mb-1 font-medium">Billing Cycle</label>
                        <SelectMenu
                          variant="cc"
                          size="sm"
                          fullWidth
                          ariaLabel="Billing Cycle"
                          value={editCycle}
                          onChange={(v) => setEditCycle(v as 'monthly' | 'annual')}
                          options={[
                            { value: 'monthly', label: 'Monthly' },
                            { value: 'annual', label: 'Annual' },
                          ]}
                        />
                      </div>
                      <div>
                        <label className="block mb-1 font-medium">Email Verification</label>
                        <SelectMenu
                          variant="cc"
                          size="sm"
                          fullWidth
                          ariaLabel="Email Verification"
                          value={editVerified ? 'yes' : 'no'}
                          onChange={(v) => setEditVerified(v === 'yes')}
                          options={[
                            { value: 'yes', label: 'Verified' },
                            { value: 'no', label: 'Unverified' },
                          ]}
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block mb-1 font-medium">Plan Expiry Date (Optional — blank = never expires)</label>
                        <input
                          type="datetime-local"
                          value={editExpiresAt}
                          onChange={(e) => setEditExpiresAt(e.target.value)}
                          className="cc-input w-full h-9 px-3 rounded-xl font-mono text-xs"
                        />
                        <div className="flex flex-wrap gap-1.5 mt-1.5">
                          {[
                            { label: '+7d', days: 7 },
                            { label: '+30d', days: 30 },
                            { label: '+90d', days: 90 },
                            { label: '+1y', days: 365 },
                          ].map((preset) => (
                            <button
                              key={preset.label}
                              type="button"
                              onClick={() => {
                                const dt = new Date(Date.now() + preset.days * 86_400_000);
                                const pad = (n: number) => String(n).padStart(2, '0');
                                setEditExpiresAt(
                                  `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`
                                );
                              }}
                              className="px-2 py-0.5 rounded-md cc-elevated text-[10px] font-mono cursor-pointer hover:opacity-90"
                            >
                              {preset.label}
                            </button>
                          ))}
                          <button
                            type="button"
                            onClick={() => setEditExpiresAt('')}
                            className="px-2 py-0.5 rounded-md cc-elevated text-[10px] cursor-pointer hover:opacity-90 text-[#A78BFA]"
                          >
                            Lifetime
                          </button>
                        </div>
                      </div>

                      {canManageRoles && (
                        <>
                          <div>
                            <label className="block mb-1 font-medium">Account Role</label>
                            <SelectMenu
                              variant="cc"
                              size="sm"
                              fullWidth
                              disabled={detail.user.id === currentAdminId}
                              ariaLabel="Account Role"
                              value={editRole}
                              onChange={(v) => setEditRole(v as 'user' | 'admin')}
                              options={[
                                { value: 'user', label: 'Standard User' },
                                { value: 'admin', label: 'Admin Operator' },
                              ]}
                            />
                          </div>
                          {editRole === 'admin' && (
                            <div>
                              <label className="block mb-1 font-medium">RBAC Role Preset</label>
                              <SelectMenu
                                variant="cc"
                                size="sm"
                                fullWidth
                                ariaLabel="RBAC Role Preset"
                                value={editAdminRole}
                                onChange={(v) => setEditAdminRole(v as AdminRoleId)}
                                options={Object.entries(ADMIN_ROLE_DEFINITIONS).map(([id, def]) => ({
                                  value: id as AdminRoleId,
                                  label: def.label,
                                }))}
                              />
                            </div>
                          )}
                        </>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                      <button
                        type="button"
                        onClick={async () => {
                          await api.adminUpdateUser(detail.user.id, { action: 'revoke_sessions' });
                          onToast('success', 'All other sessions revoked.');
                          void openDrawer(detail.user.id);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl cc-elevated text-xs font-medium cursor-pointer"
                      >
                        <LogOut className="w-3.5 h-3.5" /> Force Logout Sessions
                      </button>

                      <button
                        type="submit"
                        disabled={actionBusy}
                        className="px-4 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer"
                        style={{ backgroundColor: 'var(--cc-primary)' }}
                      >
                        {actionBusy ? 'Saving...' : 'Save Changes'}
                      </button>
                    </div>
                  </form>
                )}

                {drawerTab === 'usage' && (
                  <div className="space-y-2 text-xs">
                    {detail.usageLogs.length === 0 ? (
                      <div className="py-8 text-center" style={{ color: 'var(--cc-muted)' }}>
                        No tool usage recorded for this account.
                      </div>
                    ) : (
                      detail.usageLogs.map((u) => (
                        <div key={u.id} className="p-3 rounded-xl cc-elevated flex items-center justify-between">
                          <div>
                            <div className="font-semibold">{u.toolName}</div>
                            <div className="text-[11px] font-mono" style={{ color: 'var(--cc-muted)' }}>
                              {u.toolId} · {u.processing} · {u.durationMs}ms
                            </div>
                          </div>
                          <div className="text-right">
                            <StatusPill label={u.status} tone={u.status === 'ok' ? 'success' : 'danger'} />
                            <div className="text-[10px] mt-1 font-mono" style={{ color: 'var(--cc-muted)' }}>
                              {new Date(u.createdAt).toLocaleString()}
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}

                {drawerTab === 'projects' && (
                  <div className="space-y-2 text-xs">
                    {detail.projects.length === 0 ? (
                      <div className="py-8 text-center" style={{ color: 'var(--cc-muted)' }}>
                        No saved workspace projects.
                      </div>
                    ) : (
                      detail.projects.map((p) => (
                        <div key={p.id} className="p-3 rounded-xl cc-elevated">
                          <div className="font-semibold">{p.title}</div>
                          <div className="text-[11px] font-mono mt-0.5" style={{ color: 'var(--cc-muted)' }}>
                            {p.toolId} · {p.sizeBytes} bytes · {new Date(p.updatedAt).toLocaleString()}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}

                {drawerTab === 'payments' && (
                  <div className="space-y-2 text-xs">
                    {detail.paymentOrders.length === 0 ? (
                      <div className="py-8 text-center" style={{ color: 'var(--cc-muted)' }}>
                        No payment orders for this user.
                      </div>
                    ) : (
                      detail.paymentOrders.map((o) => (
                        <div key={o.id} className="p-3 rounded-xl cc-elevated flex items-center justify-between">
                          <div>
                            <div className="font-mono font-semibold">
                              {o.referenceCode} · {o.plan.toUpperCase()} ({o.billingCycle})
                            </div>
                            <div className="text-[11px] font-mono" style={{ color: 'var(--cc-muted)' }}>
                              TID: {o.tid || '—'} · {new Date(o.createdAt).toLocaleString()}
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="font-mono font-semibold">Rs. {o.amountPkr.toLocaleString()}</div>
                            <StatusPill
                              label={o.status}
                              tone={o.status === 'verified' ? 'success' : o.status === 'rejected' || o.status === 'refunded' ? 'danger' : 'warning'}
                            />
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}

                {drawerTab === 'sessions' && (
                  <div className="space-y-3 text-xs">
                    <div className="font-semibold">Active Sessions ({detail.activeSessions.length})</div>
                    {detail.activeSessions.map((s) => (
                      <div key={s.id} className="p-3 rounded-xl cc-elevated flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-mono">
                            {s.ip} {s.isAdminSession ? '(Admin Session)' : ''}
                          </div>
                          <div className="text-[11px] truncate" style={{ color: 'var(--cc-muted)' }}>
                            {s.userAgent}
                          </div>
                        </div>
                        <div className="text-[10px] font-mono shrink-0" style={{ color: 'var(--cc-muted)' }}>
                          Seen {new Date(s.lastSeenAt).toLocaleTimeString()}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {drawerTab === 'notes' && (
                  <div className="space-y-4 text-xs">
                    <form onSubmit={addNote} className="flex gap-2">
                      <input
                        value={noteInput}
                        onChange={(e) => setNoteInput(e.target.value)}
                        placeholder="Add internal operator note (only visible to admins)..."
                        className="cc-input flex-1 h-9 px-3 rounded-xl"
                      />
                      <button
                        type="submit"
                        disabled={actionBusy || !noteInput.trim()}
                        className="inline-flex items-center gap-1 px-3 h-9 rounded-xl text-white font-semibold cursor-pointer disabled:opacity-50"
                        style={{ backgroundColor: 'var(--cc-primary)' }}
                      >
                        <Plus className="w-3.5 h-3.5" /> Add Note
                      </button>
                    </form>
                    <div className="space-y-2">
                      {(detail.user.adminNotes || []).length === 0 ? (
                        <div className="py-6 text-center" style={{ color: 'var(--cc-muted)' }}>
                          No internal notes added yet.
                        </div>
                      ) : (
                        detail.user.adminNotes!.map((n) => (
                          <div key={n.id} className="p-3 rounded-xl cc-elevated space-y-1">
                            <div className="flex items-center justify-between text-[11px]" style={{ color: 'var(--cc-muted)' }}>
                              <span className="font-mono">{n.author}</span>
                              <span>{new Date(n.createdAt).toLocaleString()}</span>
                            </div>
                            <p className="leading-relaxed">{n.note}</p>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* Suspend Reason Modal */}
      {banModalUser && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4" onClick={() => setBanModalUser(null)}>
          <div className="w-full max-w-md cc-card rounded-2xl p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-2 text-amber-400">
              <ShieldAlert className="w-5 h-5" />
              <h3 className="font-display text-base font-bold">Suspend {banModalUser.email}</h3>
            </div>
            <p className="text-xs" style={{ color: 'var(--cc-muted)' }}>
              Suspending immediately revokes all active sessions and blocks sign-ins.
            </p>
            <input
              value={banReason}
              onChange={(e) => setBanReason(e.target.value)}
              placeholder="Reason shown to user (e.g. Abuse / Chargeback)"
              className="cc-input w-full h-10 px-3 rounded-xl text-xs"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setBanModalUser(null)} className="px-4 py-2 rounded-xl cc-elevated text-xs cursor-pointer">
                Cancel
              </button>
              <button
                type="button"
                disabled={actionBusy}
                onClick={confirmBan}
                className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold cursor-pointer"
              >
                {actionBusy ? 'Suspending...' : 'Confirm Suspend'}
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteConfirmUser)}
        title="Permanently Delete User"
        description={`Delete ${deleteConfirmUser?.email || ''} and all saved projects/sessions? This cannot be undone.`}
        confirmLabel="Delete Account"
        danger
        busy={actionBusy}
        onCancel={() => setDeleteConfirmUser(null)}
        onConfirm={confirmDelete}
      />

      <ConfirmModal
        open={bulkDeleteConfirm}
        title={`Delete ${selectedIds.length} Selected Users?`}
        description="This permanently removes selected user accounts, saved projects, and sessions."
        confirmLabel="Delete All Selected"
        danger
        busy={bulkBusy}
        onCancel={() => setBulkDeleteConfirm(false)}
        onConfirm={() => runBulk('delete')}
      />
    </div>
  );
}
