import { useMemo, useState } from 'react';
import {
  Lock,
  Mail,
  MessageSquare,
  Search,
  Send,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { api, type AdminOverviewResponse } from '../../lib/api';
import type { SupportTicket } from '../../types/toolnova';
import { SelectMenu } from '../ui';
import { ConfirmModal, EmptyState, StatusPill } from './UiPrimitives';

interface SupportSectionProps {
  overview: AdminOverviewResponse;
  onToast: (tone: 'success' | 'error' | 'info', msg: string) => void;
  onChanged: () => void;
}

export function SupportSection({ overview, onToast, onChanged }: SupportSectionProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | SupportTicket['status']>('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | 'low' | 'medium' | 'high' | 'urgent'>('all');
  const [q, setQ] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(overview.tickets[0]?.id || null);

  // Reply state
  const [replyBody, setReplyBody] = useState('');
  const [isInternal, setIsInternal] = useState(false);
  const [sendEmail, setSendEmail] = useState(true);
  const [replyBusy, setReplyBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<SupportTicket | null>(null);

  const filteredTickets = useMemo(() => {
    const ql = q.trim().toLowerCase();
    return overview.tickets.filter((t) => {
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (priorityFilter !== 'all' && (t.priority || 'medium') !== priorityFilter) return false;
      if (!ql) return true;
      return (
        t.subject.toLowerCase().includes(ql) ||
        t.name.toLowerCase().includes(ql) ||
        t.email.toLowerCase().includes(ql) ||
        t.message.toLowerCase().includes(ql)
      );
    });
  }, [overview.tickets, statusFilter, priorityFilter, q]);

  const activeTicket =
    filteredTickets.find((t) => t.id === selectedId) ||
    overview.tickets.find((t) => t.id === selectedId) ||
    filteredTickets[0] ||
    null;

  const priorityTone = (p?: SupportTicket['priority']) => {
    if (p === 'urgent' || p === 'high') return 'danger';
    if (p === 'medium') return 'warning';
    return 'neutral';
  };

  const statusTone = (s: SupportTicket['status']) => {
    if (s === 'resolved' || s === 'closed') return 'success';
    if (s === 'in_progress') return 'accent';
    if (s === 'waiting_user') return 'warning';
    return 'danger';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold">Customer Support Helpdesk</h1>
          <p className="text-xs mt-0.5" style={{ color: 'var(--cc-muted)' }}>
            Prioritized ticket queue with internal staff notes, status assignment, and Resend email replies.
          </p>
        </div>
        <div className="text-xs font-mono tabular-nums" style={{ color: 'var(--cc-muted)' }}>
          {overview.tickets.filter((t) => t.status === 'open' || t.status === 'in_progress').length} active ·{' '}
          {overview.tickets.length} total
        </div>
      </div>

      {/* Filters */}
      <div className="cc-card rounded-2xl p-3 flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 opacity-50" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search tickets by subject, user, or content..."
            className="cc-input w-full h-9 pl-9 pr-3 rounded-xl text-xs"
          />
        </div>
        <SelectMenu
          variant="cc"
          size="sm"
          ariaLabel="Filter by Status"
          value={statusFilter}
          onChange={(v) => setStatusFilter(v as typeof statusFilter)}
          options={[
            { value: 'all', label: 'All Statuses' },
            { value: 'open', label: 'Open' },
            { value: 'in_progress', label: 'In Progress' },
            { value: 'waiting_user', label: 'Waiting User' },
            { value: 'resolved', label: 'Resolved' },
            { value: 'closed', label: 'Closed' },
          ]}
        />
        <SelectMenu
          variant="cc"
          size="sm"
          align="right"
          ariaLabel="Filter by Priority"
          value={priorityFilter}
          onChange={(v) => setPriorityFilter(v as typeof priorityFilter)}
          options={[
            { value: 'all', label: 'All Priorities' },
            { value: 'urgent', label: 'Urgent' },
            { value: 'high', label: 'High' },
            { value: 'medium', label: 'Medium' },
            { value: 'low', label: 'Low' },
          ]}
        />
      </div>

      {filteredTickets.length === 0 ? (
        <EmptyState
          title="No support tickets found"
          description="No customer support submissions match your current filters."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[360px_1fr] gap-5 items-start">
          {/* Ticket Queue List */}
          <div className="cc-card rounded-2xl divide-y max-h-[680px] overflow-y-auto" style={{ borderColor: 'var(--cc-border)' }}>
            {filteredTickets.map((t) => {
              const selected = activeTicket?.id === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSelectedId(t.id)}
                  className={`w-full text-left p-4 transition-colors cursor-pointer space-y-1.5 ${
                    selected ? 'bg-[#7654F6]/15 border-l-2 border-l-[#7654F6]' : 'cc-row'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-semibold line-clamp-1">{t.subject}</span>
                    <StatusPill label={t.priority || 'medium'} tone={priorityTone(t.priority)} />
                  </div>
                  <div className="text-[11px] truncate" style={{ color: 'var(--cc-muted)' }}>
                    {t.name} · <span className="font-mono">{t.email}</span>
                  </div>
                  <div className="flex items-center justify-between pt-1">
                    <StatusPill label={t.status.replace('_', ' ')} tone={statusTone(t.status)} />
                    <span className="text-[10px] font-mono" style={{ color: 'var(--cc-muted)' }}>
                      {(t.replies?.length || 0)} replies · {new Date(t.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Ticket Thread & Controls */}
          {activeTicket && (
            <div className="cc-card rounded-2xl p-5 space-y-5 text-xs">
              <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b" style={{ borderColor: 'var(--cc-border)' }}>
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="font-display text-lg font-bold">{activeTicket.subject}</h2>
                    <StatusPill label={activeTicket.category || 'general'} tone="accent" />
                  </div>
                  <div style={{ color: 'var(--cc-muted)' }}>
                    From <span className="font-medium" style={{ color: 'var(--cc-text)' }}>{activeTicket.name}</span> (
                    <span className="font-mono">{activeTicket.email}</span>) · {new Date(activeTicket.createdAt).toLocaleString()}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <SelectMenu
                    variant="cc"
                    size="sm"
                    ariaLabel="Ticket Status"
                    value={activeTicket.status}
                    onChange={async (v) => {
                      try {
                        await api.adminUpdateTicket(activeTicket.id, {
                          status: v as SupportTicket['status'],
                        });
                        onChanged();
                        onToast('info', 'Ticket status updated.');
                      } catch (err) {
                        onToast('error', err instanceof Error ? err.message : 'Update failed.');
                      }
                    }}
                    options={[
                      { value: 'open', label: 'Open' },
                      { value: 'in_progress', label: 'In Progress' },
                      { value: 'waiting_user', label: 'Waiting User' },
                      { value: 'resolved', label: 'Resolved' },
                      { value: 'closed', label: 'Closed' },
                    ]}
                  />

                  <SelectMenu
                    variant="cc"
                    size="sm"
                    align="right"
                    ariaLabel="Ticket Priority"
                    value={activeTicket.priority || 'medium'}
                    onChange={async (v) => {
                      try {
                        await api.adminUpdateTicket(activeTicket.id, {
                          priority: v as SupportTicket['priority'],
                        });
                        onChanged();
                        onToast('info', 'Ticket priority updated.');
                      } catch (err) {
                        onToast('error', err instanceof Error ? err.message : 'Update failed.');
                      }
                    }}
                    options={[
                      { value: 'low', label: 'Low' },
                      { value: 'medium', label: 'Medium' },
                      { value: 'high', label: 'High' },
                      { value: 'urgent', label: 'Urgent' },
                    ]}
                  />

                  <button
                    type="button"
                    onClick={async () => {
                      const assignee = window.prompt('Assign ticket to staff email/name:', activeTicket.assignedTo || '');
                      if (assignee === null) return;
                      try {
                        await api.adminUpdateTicket(activeTicket.id, { assignedTo: assignee });
                        onChanged();
                        onToast('info', assignee ? `Assigned to ${assignee}` : 'Assignment cleared.');
                      } catch (err) {
                        onToast('error', err instanceof Error ? err.message : 'Assignment failed.');
                      }
                    }}
                    className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg cc-elevated cursor-pointer"
                  >
                    <UserCheck className="w-3.5 h-3.5" />
                    {activeTicket.assignedTo ? activeTicket.assignedTo : 'Assign'}
                  </button>

                  <button
                    type="button"
                    onClick={() => setDeleteTarget(activeTicket)}
                    className="p-1.5 rounded-lg bg-red-500/15 hover:bg-red-500/25 text-red-400 cursor-pointer"
                    title="Delete ticket"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Original Message + Replies */}
              <div className="space-y-3 max-h-[360px] overflow-y-auto pr-1">
                <div className="cc-elevated rounded-xl p-4 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]" style={{ color: 'var(--cc-muted)' }}>
                    <span className="font-semibold" style={{ color: 'var(--cc-text)' }}>
                      {activeTicket.name} (Customer Message)
                    </span>
                    <span className="font-mono">{new Date(activeTicket.createdAt).toLocaleString()}</span>
                  </div>
                  <p className="whitespace-pre-wrap leading-relaxed">{activeTicket.message}</p>
                </div>

                {(activeTicket.replies || []).map((r) => (
                  <div
                    key={r.id}
                    className={`rounded-xl p-4 space-y-1.5 border ${
                      r.internal
                        ? 'bg-amber-500/10 border-amber-500/30'
                        : 'bg-[#7654F6]/10 border-[#7654F6]/30'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold inline-flex items-center gap-1.5">
                        {r.internal ? <Lock className="w-3 h-3 text-amber-400" /> : <MessageSquare className="w-3 h-3 text-[#A78BFA]" />}
                        {r.author}
                        {r.internal && <span className="text-amber-400 font-mono text-[10px]">[INTERNAL NOTE]</span>}
                      </span>
                      <span className="font-mono opacity-70">{new Date(r.createdAt).toLocaleString()}</span>
                    </div>
                    <p className="whitespace-pre-wrap leading-relaxed">{r.body}</p>
                  </div>
                ))}
              </div>

              {/* Reply Composer */}
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!replyBody.trim()) return;
                  setReplyBusy(true);
                  try {
                    const res = await api.adminReplyTicket(activeTicket.id, {
                      body: replyBody.trim(),
                      internal: isInternal,
                      sendEmail: !isInternal && sendEmail,
                    });
                    setReplyBody('');
                    onChanged();
                    onToast(
                      'success',
                      isInternal
                        ? 'Internal staff note saved.'
                        : res.emailed
                          ? `Reply logged & emailed to ${activeTicket.email}.`
                          : 'Reply added to ticket thread.'
                    );
                  } catch (err) {
                    onToast('error', err instanceof Error ? err.message : 'Failed to post reply.');
                  } finally {
                    setReplyBusy(false);
                  }
                }}
                className="space-y-3 pt-2 border-t"
                style={{ borderColor: 'var(--cc-border)' }}
              >
                <textarea
                  required
                  value={replyBody}
                  onChange={(e) => setReplyBody(e.target.value)}
                  placeholder={isInternal ? 'Write a private staff-only note...' : `Reply to ${activeTicket.name}...`}
                  className="cc-input w-full h-24 p-3 rounded-xl text-xs"
                />
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-4">
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isInternal}
                        onChange={(e) => setIsInternal(e.target.checked)}
                        className="accent-[#7654F6]"
                      />
                      <span>Internal Note (hidden from user)</span>
                    </label>
                    {!isInternal && (
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={sendEmail && overview.integrations.resendConfigured}
                          disabled={!overview.integrations.resendConfigured}
                          onChange={(e) => setSendEmail(e.target.checked)}
                          className="accent-[#7654F6]"
                        />
                        <span className="inline-flex items-center gap-1">
                          <Mail className="w-3.5 h-3.5 text-[#A78BFA]" />
                          Also send via Resend email
                          {!overview.integrations.resendConfigured && ' (RESEND_API_KEY unset)'}
                        </span>
                      </label>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={replyBusy}
                    className="inline-flex items-center gap-1.5 px-4 h-9 rounded-xl bg-[#7654F6] hover:bg-[#6442e8] disabled:opacity-60 text-white font-semibold cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {replyBusy ? 'Posting...' : isInternal ? 'Save Internal Note' : 'Send Reply'}
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Support Ticket"
        description={`Delete "${deleteTarget?.subject}" from ${deleteTarget?.email}? This removes the full conversation thread.`}
        confirmLabel="Delete Ticket"
        danger
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          try {
            await api.adminDeleteTicket(deleteTarget.id);
            setDeleteTarget(null);
            onChanged();
            onToast('info', 'Support ticket deleted.');
          } catch (err) {
            onToast('error', err instanceof Error ? err.message : 'Delete failed.');
          }
        }}
      />
    </div>
  );
}
