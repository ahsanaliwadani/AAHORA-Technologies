import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  CreditCard,
  Download,
  Link2,
  MailCheck,
  Plus,
  QrCode,
  RefreshCw,
  RotateCcw,
  Send,
  Sliders,
  Tag,
  Terminal,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { api, type AdminOverviewResponse } from '../../lib/api';
import { generateAppsScriptCode } from '../../lib/appsScriptTemplate';
import type { CouponCode, PaymentOrder, PlanDefinition } from '../../types/toolnova';
import { SelectMenu } from '../ui';
import { ConfirmModal, EmptyState, StatusPill } from './UiPrimitives';

type GmailEventItem = AdminOverviewResponse['gmailEvents'][number];

interface BillingSectionProps {
  tab: 'payments' | 'plans' | 'coupons';
  overview: AdminOverviewResponse;
  onToast: (tone: 'success' | 'error' | 'info', msg: string) => void;
  onChanged: () => void;
  onConfigChanged: () => void;
}

function escapeCsvCell(value: unknown): string {
  const s = String(value ?? '');
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function exportOrdersCsv(orders: PaymentOrder[]) {
  const headers = ['Reference', 'User', 'Email', 'Plan', 'Cycle', 'USD', 'PKR', 'Coupon', 'TID', 'Status', 'Verified Via', 'Created'];
  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const o of orders) {
    lines.push(
      [
        o.referenceCode,
        o.userName,
        o.userEmail,
        o.plan,
        o.billingCycle,
        o.amountUsd,
        o.amountPkr,
        o.couponCode || '',
        o.tid || '',
        o.status,
        o.verifiedBy || '',
        o.createdAt,
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `aahora-orders-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function BillingSection({
  tab,
  overview,
  onToast,
  onChanged,
  onConfigChanged,
}: BillingSectionProps) {
  // Payment settings
  const [payAcctName, setPayAcctName] = useState(overview.paymentSettings.accountName);
  const [payAcctNum, setPayAcctNum] = useState(overview.paymentSettings.accountNumber);
  const [payHandle, setPayHandle] = useState(overview.paymentSettings.nayapayId);
  const [payRate, setPayRate] = useState(String(overview.paymentSettings.pkrPerUsd));
  const [savingPaySettings, setSavingPaySettings] = useState(false);

  // Orders & modals
  const [orderFilter, setOrderFilter] = useState<'all' | 'pending' | 'verified' | 'rejected' | 'refunded'>('all');
  const [orderSearch, setOrderSearch] = useState('');
  const [rejectOrderTarget, setRejectOrderTarget] = useState<PaymentOrder | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [refundOrderTarget, setRefundOrderTarget] = useState<PaymentOrder | null>(null);
  const [refundReason, setRefundReason] = useState('');
  const [deleteOrderTarget, setDeleteOrderTarget] = useState<PaymentOrder | null>(null);
  const [matchEventTarget, setMatchEventTarget] = useState<GmailEventItem | null>(null);
  const [matchSearch, setMatchSearch] = useState('');
  const [deleteEventTarget, setDeleteEventTarget] = useState<GmailEventItem | null>(null);
  const [clearingPings, setClearingPings] = useState(false);
  const [rescanningEvents, setRescanningEvents] = useState(false);
  const [orderActionBusy, setOrderActionBusy] = useState(false);

  // Script & copy
  const [copiedScript, setCopiedScript] = useState(false);
  const [copiedWebhook, setCopiedWebhook] = useState(false);
  const [testingResend, setTestingResend] = useState(false);

  // Plans drafts
  const [planDrafts, setPlanDrafts] = useState<Record<string, PlanDefinition>>({});
  const [savingPlanId, setSavingPlanId] = useState<string | null>(null);

  // Coupons
  const [couponCode, setCouponCode] = useState('');
  const [couponType, setCouponType] = useState<'percentage' | 'fixed_usd'>('percentage');
  const [couponValue, setCouponValue] = useState('20');
  const [couponMaxUses, setCouponMaxUses] = useState('100');
  const [couponPerUser, setCouponPerUser] = useState('1');
  const [couponPlan, setCouponPlan] = useState<'all' | 'pro' | 'business'>('all');
  const [couponExpires, setCouponExpires] = useState('');
  const [couponTrialDays, setCouponTrialDays] = useState('30');
  const [checkingExpiry, setCheckingExpiry] = useState(false);
  const [creatingCoupon, setCreatingCoupon] = useState(false);
  const [deleteCouponTarget, setDeleteCouponTarget] = useState<CouponCode | null>(null);

  useEffect(() => {
    setPayAcctName(overview.paymentSettings.accountName);
    setPayAcctNum(overview.paymentSettings.accountNumber);
    setPayHandle(overview.paymentSettings.nayapayId);
    setPayRate(String(overview.paymentSettings.pkrPerUsd));
    const drafts: Record<string, PlanDefinition> = {};
    for (const p of overview.plans) drafts[p.id] = { ...p };
    setPlanDrafts(drafts);
  }, [overview]);

  const resolvedAppUrl =
    overview.integrations.appUrl ||
    (typeof window !== 'undefined' ? window.location.origin : 'https://aahora.ahsanali.bond');
  const webhookEndpoint = `${resolvedAppUrl.replace(/\/+$/, '')}/api/payments/apps-script-webhook`;
  const appsScriptCode = useMemo(
    () => generateAppsScriptCode(resolvedAppUrl, overview.paymentSettings.accountNumber || '03346920422'),
    [resolvedAppUrl, overview.paymentSettings.accountNumber]
  );

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return overview.paymentOrders.filter((o) => {
      if (orderFilter === 'pending' && o.status !== 'submitted' && o.status !== 'awaiting_payment') return false;
      if (orderFilter === 'verified' && o.status !== 'verified') return false;
      if (orderFilter === 'rejected' && o.status !== 'rejected' && o.status !== 'expired') return false;
      if (orderFilter === 'refunded' && o.status !== 'refunded') return false;
      if (!q) return true;
      return (
        o.referenceCode.toLowerCase().includes(q) ||
        o.userEmail.toLowerCase().includes(q) ||
        o.userName.toLowerCase().includes(q) ||
        (o.tid || '').toLowerCase().includes(q)
      );
    });
  }, [overview.paymentOrders, orderFilter, orderSearch]);

  if (tab === 'plans') {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold">Subscription Plans & Quotas</h1>
            <p className="text-xs mt-0.5" style={{ color: 'var(--cc-muted)' }}>
              Changes sync immediately to the Pricing checkout page and tool quota enforcement.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {overview.plans.map((p) => {
            const draft = planDrafts[p.id] || p;
            const patchDraft = (patch: Partial<PlanDefinition>) =>
              setPlanDrafts((prev) => ({
                ...prev,
                [p.id]: { ...(prev[p.id] || p), ...patch },
              }));
            return (
              <div key={p.id} className="cc-card rounded-2xl p-5 space-y-4 text-xs">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="font-display text-lg font-bold capitalize">{p.name}</div>
                    <div className="text-[11px]" style={{ color: 'var(--cc-muted)' }}>
                      Tier ID: <span className="font-mono">{p.id}</span>
                    </div>
                  </div>
                  <div className="w-9 h-9 rounded-xl cc-elevated flex items-center justify-center text-[#A78BFA]">
                    <Sliders className="w-4 h-4" />
                  </div>
                </div>

                <div className="cc-divider" />

                <div>
                  <label className="text-[11px] font-medium" style={{ color: 'var(--cc-muted)' }}>
                    Audience Subtitle
                  </label>
                  <input
                    value={draft.audience}
                    onChange={(e) => patchDraft({ audience: e.target.value })}
                    className="cc-input w-full mt-1 h-9 px-3 rounded-xl text-xs"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] font-medium" style={{ color: 'var(--cc-muted)' }}>
                      Monthly (USD)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      value={draft.priceMonthly}
                      onChange={(e) => patchDraft({ priceMonthly: Number(e.target.value) })}
                      className="cc-input w-full mt-1 h-9 px-3 rounded-xl font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-medium" style={{ color: 'var(--cc-muted)' }}>
                      Annual (USD)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      value={draft.priceAnnual}
                      onChange={(e) => patchDraft({ priceAnnual: Number(e.target.value) })}
                      className="cc-input w-full mt-1 h-9 px-3 rounded-xl font-mono text-xs"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="text-[11px] font-medium" style={{ color: 'var(--cc-muted)' }}>
                      Daily Ops
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={draft.dailyOperations}
                      onChange={(e) => patchDraft({ dailyOperations: Number(e.target.value) })}
                      className="cc-input w-full mt-1 h-9 px-2.5 rounded-xl font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-medium" style={{ color: 'var(--cc-muted)' }}>
                      Max MB
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={draft.maxUploadMb}
                      onChange={(e) => patchDraft({ maxUploadMb: Number(e.target.value) })}
                      className="cc-input w-full mt-1 h-9 px-2.5 rounded-xl font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-medium" style={{ color: 'var(--cc-muted)' }}>
                      Batch
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={draft.batchLimit}
                      onChange={(e) => patchDraft({ batchLimit: Number(e.target.value) })}
                      className="cc-input w-full mt-1 h-9 px-2.5 rounded-xl font-mono text-xs"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-medium" style={{ color: 'var(--cc-muted)' }}>
                    Cloud Project Storage Quota (MB)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={draft.storageMb ?? 25}
                    onChange={(e) => patchDraft({ storageMb: Number(e.target.value) })}
                    className="cc-input w-full mt-1 h-9 px-3 rounded-xl font-mono text-xs"
                  />
                </div>

                <div className="cc-divider" />

                <button
                  type="button"
                  disabled={savingPlanId === p.id}
                  onClick={async () => {
                    setSavingPlanId(p.id);
                    try {
                      await api.adminUpdatePlan(p.id, {
                        audience: draft.audience,
                        priceMonthly: draft.priceMonthly,
                        priceAnnual: draft.priceAnnual,
                        dailyOperations: draft.dailyOperations,
                        maxUploadMb: draft.maxUploadMb,
                        batchLimit: draft.batchLimit,
                        storageMb: draft.storageMb,
                      });
                      onChanged();
                      onConfigChanged();
                      onToast('success', `Saved ${p.name} plan settings.`);
                    } catch (err) {
                      onToast('error', err instanceof Error ? err.message : 'Failed to update plan.');
                    } finally {
                      setSavingPlanId(null);
                    }
                  }}
                  className="cc-btn-primary w-full h-9 rounded-xl disabled:opacity-60 font-semibold cursor-pointer"
                >
                  {savingPlanId === p.id ? 'Saving...' : `Save ${p.name} Plan`}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (tab === 'coupons') {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold">Promotional Coupons</h1>
          <p className="text-xs mt-0.5" style={{ color: 'var(--cc-muted)' }}>
            Create percentage (up to 100% free trial) or USD discount codes verified automatically at checkout.
          </p>
        </div>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!couponCode.trim()) return;
            setCreatingCoupon(true);
            try {
              await api.adminCreateCoupon({
                code: couponCode.trim().toUpperCase(),
                type: couponType,
                value: Number(couponValue) || 10,
                maxUses: Number(couponMaxUses) || 50,
                perUserLimit: Number(couponPerUser) || 1,
                planRestriction: couponPlan,
                trialDurationDays:
                  couponType === 'percentage' && Number(couponValue) >= 100
                    ? couponTrialDays === 'lifetime'
                      ? null
                      : Number(couponTrialDays) || 30
                    : undefined,
                expiresAt: couponExpires ? new Date(couponExpires).toISOString() : null,
                active: true,
              });
              setCouponCode('');
              setCouponExpires('');
              setCouponTrialDays('30');
              onChanged();
              onToast('success', `Coupon ${couponCode.trim().toUpperCase()} created.`);
            } catch (err) {
              onToast('error', err instanceof Error ? err.message : 'Failed to create coupon.');
            } finally {
              setCreatingCoupon(false);
            }
          }}
          className="cc-card rounded-2xl p-5 space-y-4 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-display text-sm font-bold">
              <Tag className="w-4 h-4 text-[#A78BFA]" /> Create Coupon Code
            </div>
            <button
              type="button"
              onClick={() => {
                setCouponType('percentage');
                setCouponValue('100');
                setCouponPerUser('1');
                if (!couponCode.trim()) setCouponCode('LAUNCHFREE');
              }}
              className="cc-btn-secondary inline-flex items-center gap-1.5 px-3 h-7.5 rounded-lg text-[11px] font-semibold cursor-pointer text-emerald-600 dark:text-emerald-400"
            >
              100% Free Launch Trial Preset
            </button>
          </div>

          <div className="cc-divider" />

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
            <div className="lg:col-span-2">
              <label className="text-[11px]" style={{ color: 'var(--cc-muted)' }}>
                Coupon Code
              </label>
              <input
                required
                value={couponCode}
                onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                placeholder="LAUNCH25"
                className="cc-input w-full mt-1 h-9 px-3 rounded-xl font-mono uppercase text-xs"
              />
            </div>
            <div>
              <label className="text-[11px]" style={{ color: 'var(--cc-muted)' }}>
                Discount Type
              </label>
              <SelectMenu
                variant="cc"
                size="sm"
                fullWidth
                className="mt-1"
                ariaLabel="Discount Type"
                value={couponType}
                onChange={(v) => setCouponType(v as 'percentage' | 'fixed_usd')}
                options={[
                  { value: 'percentage', label: 'Percentage (%)' },
                  { value: 'fixed_usd', label: 'Fixed (USD)' },
                ]}
              />
            </div>
            <div>
              <label className="text-[11px]" style={{ color: 'var(--cc-muted)' }}>
                Value ({couponType === 'percentage' ? '%' : 'USD'})
              </label>
              <input
                type="number"
                step="0.01"
                min={1}
                max={couponType === 'percentage' ? 100 : 10000}
                required
                value={couponValue}
                onChange={(e) => setCouponValue(e.target.value)}
                className="cc-input w-full mt-1 h-9 px-3 rounded-xl font-mono text-xs"
              />
              {couponType === 'percentage' && Number(couponValue) === 100 && (
                <div className="text-[10px] text-emerald-600 dark:text-emerald-400 mt-1 font-medium">
                  Activates plan instantly free — no payment required.
                </div>
              )}
            </div>
            <div>
              <label className="text-[11px]" style={{ color: 'var(--cc-muted)' }}>
                Plan Restriction
              </label>
              <SelectMenu
                variant="cc"
                size="sm"
                fullWidth
                className="mt-1"
                ariaLabel="Plan Restriction"
                value={couponPlan}
                onChange={(v) => setCouponPlan(v as 'all' | 'pro' | 'business')}
                options={[
                  { value: 'all', label: 'All Paid Plans' },
                  { value: 'pro', label: 'Pro Only' },
                  { value: 'business', label: 'Business Only' },
                ]}
              />
            </div>
            <div>
              <label className="text-[11px]" style={{ color: 'var(--cc-muted)' }}>
                Total Max Uses
              </label>
              <input
                type="number"
                min={1}
                required
                value={couponMaxUses}
                onChange={(e) => setCouponMaxUses(e.target.value)}
                className="cc-input w-full mt-1 h-9 px-3 rounded-xl font-mono text-xs"
              />
            </div>
          </div>

          <div className="cc-divider" />

          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <div>
                <label className="text-[11px]" style={{ color: 'var(--cc-muted)' }}>
                  Per-User Limit
                </label>
                <input
                  type="number"
                  min={1}
                  value={couponPerUser}
                  onChange={(e) => setCouponPerUser(e.target.value)}
                  className="cc-input w-24 mt-1 h-9 px-3 rounded-xl font-mono text-xs block"
                />
              </div>
              <div>
                <label className="text-[11px]" style={{ color: 'var(--cc-muted)' }}>
                  Expiration (Optional)
                </label>
                <input
                  type="date"
                  value={couponExpires}
                  onChange={(e) => setCouponExpires(e.target.value)}
                  className="cc-input mt-1 h-9 px-3 rounded-xl text-xs block"
                />
              </div>
              {couponType === 'percentage' && Number(couponValue) >= 100 && (
                <div>
                  <label className="text-[11px]" style={{ color: 'var(--cc-muted)' }}>
                    Free Trial Duration
                  </label>
                  <SelectMenu
                    variant="cc"
                    size="sm"
                    className="mt-1 min-w-[140px]"
                    ariaLabel="Free Trial Duration"
                    value={couponTrialDays}
                    onChange={setCouponTrialDays}
                    options={[
                      { value: '7', label: '7 Days' },
                      { value: '14', label: '14 Days' },
                      { value: '30', label: '30 Days (Default)' },
                      { value: '90', label: '90 Days' },
                      { value: '365', label: '365 Days (1 Year)' },
                      { value: 'lifetime', label: 'No Expiry (Lifetime)' },
                    ]}
                  />
                </div>
              )}
            </div>
            <button
              type="submit"
              disabled={creatingCoupon}
              className="cc-btn-primary inline-flex items-center gap-1.5 px-4 h-9 rounded-xl disabled:opacity-60 font-semibold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              {creatingCoupon ? 'Creating...' : 'Create Coupon'}
            </button>
          </div>
        </form>

        {overview.coupons.length === 0 ? (
          <EmptyState
            title="No promotional coupons yet"
            description="Create a percentage or fixed-USD coupon code above to incentivize upgrades."
          />
        ) : (
          <div className="cc-card rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="cc-table text-xs">
                <thead>
                  <tr className="text-left">
                    <th className="py-3 px-4">Code</th>
                    <th className="py-3 px-4">Discount</th>
                    <th className="py-3 px-4">Scope</th>
                    <th className="py-3 px-4">Usage</th>
                    <th className="py-3 px-4">Expires</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {overview.coupons.map((c) => (
                    <tr key={c.id}>
                      <td className="py-3 px-4 font-mono font-bold text-[#A78BFA]">{c.code}</td>
                      <td className="py-3 px-4 font-mono tabular-nums">
                        {c.type === 'percentage' && c.value >= 100 ? (
                          <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                            100% FREE ·{' '}
                            {c.trialDurationDays === null ? 'Lifetime' : `${c.trialDurationDays ?? 30}d Trial`}
                          </span>
                        ) : c.type === 'percentage' ? (
                          `${c.value}% OFF`
                        ) : (
                          `$${c.value} USD OFF`
                        )}
                      </td>
                      <td className="py-3 px-4 uppercase">{c.planRestriction}</td>
                      <td className="py-3 px-4 font-mono tabular-nums">
                        {c.usedCount} / {c.maxUses} <span className="opacity-60">(max {c.perUserLimit}/user)</span>
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums" style={{ color: 'var(--cc-muted)' }}>
                        {c.expiresAt ? new Date(c.expiresAt).toLocaleDateString() : 'Never'}
                      </td>
                      <td className="py-3 px-4">
                        <StatusPill label={c.active ? 'Active' : 'Paused'} tone={c.active ? 'success' : 'warning'} />
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await api.adminUpdateCoupon(c.id, { active: !c.active });
                              onChanged();
                              onToast('info', `${c.code} ${!c.active ? 'activated' : 'paused'}.`);
                            } catch (err) {
                              onToast('error', err instanceof Error ? err.message : 'Update failed.');
                            }
                          }}
                          className="cc-btn-secondary px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer"
                        >
                          {c.active ? 'Pause' : 'Activate'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteCouponTarget(c)}
                          className="cc-btn-danger p-1.5 rounded-lg cursor-pointer inline-flex align-middle"
                          title="Delete coupon"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <ConfirmModal
          open={Boolean(deleteCouponTarget)}
          title="Delete Coupon Code"
          description={`Permanently delete coupon "${deleteCouponTarget?.code}"? Existing verified orders retain their historical discount record.`}
          confirmLabel="Delete Coupon"
          danger
          onCancel={() => setDeleteCouponTarget(null)}
          onConfirm={async () => {
            if (!deleteCouponTarget) return;
            try {
              await api.adminDeleteCoupon(deleteCouponTarget.id);
              setDeleteCouponTarget(null);
              onChanged();
              onToast('success', 'Coupon deleted.');
            } catch (err) {
              onToast('error', err instanceof Error ? err.message : 'Delete failed.');
            }
          }}
        />
      </div>
    );
  }

  // Default: Payments & NayaPay Gateway view
  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold">Payments &amp; NayaPay Gateway</h1>
          <p className="text-xs mt-0.5" style={{ color: 'var(--cc-muted)' }}>
            Manage QR checkout orders, process refunds, inspect Gmail webhook alerts, and configure Apps Script automation.
          </p>
        </div>
        <button
          type="button"
          onClick={() => exportOrdersCsv(filteredOrders)}
          className="cc-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" /> Export Orders CSV
        </button>
      </div>

      {/* Plan Expiry & Auto-Reminder Runner */}
      <div className="cc-card rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-sm font-semibold">Plan Expiry &amp; Auto-Renewal Reminders</div>
          <p className="text-xs mt-0.5" style={{ color: 'var(--cc-muted)' }}>
            Automatically downgrades expired trials or paid plans to Free and sends a 3-day reminder email via Resend. Runs every 5 minutes automatically.
          </p>
        </div>
        <button
          type="button"
          disabled={checkingExpiry}
          onClick={async () => {
            setCheckingExpiry(true);
            try {
              const res = await api.adminRunExpiryCheck();
              onChanged();
              onToast(
                'success',
                `Expiry check complete: ${res.downgraded} downgraded, ${res.reminded} reminded (${res.emailsSent} email(s) sent). ${res.expiringSoonCount} expiring within 3 days.`
              );
            } catch (err) {
              onToast('error', err instanceof Error ? err.message : 'Expiry check failed.');
            } finally {
              setCheckingExpiry(false);
            }
          }}
          className="cc-btn-secondary inline-flex items-center gap-1.5 px-3.5 h-9 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-60 shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${checkingExpiry ? 'animate-spin' : ''}`} />
          {checkingExpiry ? 'Checking...' : 'Run Expiry Check'}
        </button>
      </div>

      {/* Integration Status Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="cc-card rounded-2xl p-5 space-y-3.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <MailCheck className="w-4 h-4 text-[#A78BFA]" />
              Resend Email Delivery
            </div>
            <StatusPill
              label={overview.integrations.resendConfigured ? 'Configured' : 'Missing Key'}
              tone={overview.integrations.resendConfigured ? 'success' : 'warning'}
            />
          </div>
          <div className="cc-divider" />
          <div className="text-xs space-y-1.5" style={{ color: 'var(--cc-muted)' }}>
            <div className="flex items-center justify-between gap-3">
              <span>Sender</span>
              <span className="font-mono truncate" style={{ color: 'var(--cc-text)' }}>{overview.integrations.resendFrom}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span>Domain URL</span>
              <span className="font-mono text-[#A78BFA] truncate">{overview.integrations.appUrl}</span>
            </div>
          </div>
          <button
            type="button"
            disabled={testingResend}
            onClick={async () => {
              setTestingResend(true);
              try {
                const res = await api.adminTestResend();
                onToast('success', res.message);
              } catch (err) {
                onToast('error', err instanceof Error ? err.message : 'Test email failed.');
              } finally {
                setTestingResend(false);
              }
            }}
            className="cc-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl disabled:opacity-60 text-xs font-semibold cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" /> {testingResend ? 'Sending...' : 'Send Test Verification Email'}
          </button>
        </div>

        <div className="cc-card rounded-2xl p-5 space-y-3.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <CreditCard className="w-4 h-4 text-[#F09BCB]" />
              Apps Script Gmail Gateway
            </div>
            <StatusPill
              label={
                overview.paymentSettings.lastWebhookPingAt
                  ? 'Connected'
                  : overview.integrations.webhookSecretConfigured
                    ? 'Ready'
                    : 'Missing Secret'
              }
              tone={
                overview.paymentSettings.lastWebhookPingAt
                  ? 'success'
                  : overview.integrations.webhookSecretConfigured
                    ? 'accent'
                    : 'warning'
              }
            />
          </div>
          <div className="cc-divider" />
          <div className="text-xs space-y-2" style={{ color: 'var(--cc-muted)' }}>
            <div className="flex items-center justify-between gap-3">
              <span>Last Activity</span>
              <span className="font-mono truncate" style={{ color: 'var(--cc-text)' }}>
                {overview.paymentSettings.lastWebhookPingAt
                  ? `${new Date(overview.paymentSettings.lastWebhookPingAt).toLocaleString()} (${
                      overview.paymentSettings.lastWebhookStatus || 'OK'
                    })`
                  : 'Waiting for first Apps Script execution'}
              </span>
            </div>
            <div className="flex items-center gap-2 pt-0.5">
              <input
                readOnly
                value={webhookEndpoint}
                className="cc-input flex-1 h-8.5 px-2.5 rounded-lg font-mono text-[11px]"
              />
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(webhookEndpoint).catch(() => {});
                  setCopiedWebhook(true);
                  window.setTimeout(() => setCopiedWebhook(false), 1800);
                }}
                className="cc-btn-secondary px-3 h-8.5 rounded-lg text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
              >
                {copiedWebhook ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                Copy
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* NayaPay QR & Account Settings */}
      <div className="cc-card rounded-2xl p-5 grid grid-cols-1 md:grid-cols-[188px_1px_1fr] gap-5 items-center">
        <div className="cc-elevated flex flex-col items-center p-3.5 rounded-xl">
          <div className="bg-white p-2 rounded-xl shadow-sm">
            <img src={overview.paymentSettings.qrUrl} alt="NayaPay QR" className="w-32 h-32 object-contain" />
          </div>
          <div className="mt-2.5 inline-flex items-center gap-1 text-[11px] font-medium" style={{ color: 'var(--cc-muted)' }}>
            <QrCode className="w-3.5 h-3.5 text-[#A78BFA]" /> Active Checkout QR
          </div>
        </div>

        <div className="hidden md:block cc-divider-v" />
        <div className="md:hidden cc-divider" />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
          <div>
            <label style={{ color: 'var(--cc-muted)' }}>Account Holder Name</label>
            <input
              value={payAcctName}
              onChange={(e) => setPayAcctName(e.target.value)}
              className="cc-input w-full mt-1 h-9 px-3 rounded-xl"
            />
          </div>
          <div>
            <label style={{ color: 'var(--cc-muted)' }}>Account Number</label>
            <input
              value={payAcctNum}
              onChange={(e) => setPayAcctNum(e.target.value)}
              className="cc-input w-full mt-1 h-9 px-3 rounded-xl font-mono"
            />
          </div>
          <div>
            <label style={{ color: 'var(--cc-muted)' }}>NayaPay Handle</label>
            <input
              value={payHandle}
              onChange={(e) => setPayHandle(e.target.value)}
              className="cc-input w-full mt-1 h-9 px-3 rounded-xl font-mono"
            />
          </div>
          <div>
            <label style={{ color: 'var(--cc-muted)' }}>PKR per 1 USD Rate</label>
            <input
              type="number"
              min={100}
              max={2000}
              value={payRate}
              onChange={(e) => setPayRate(e.target.value)}
              className="cc-input w-full mt-1 h-9 px-3 rounded-xl font-mono"
            />
          </div>
          <div className="sm:col-span-2 space-y-3 pt-1">
            <div className="cc-divider" />
            <button
              type="button"
              disabled={savingPaySettings}
              onClick={async () => {
                setSavingPaySettings(true);
                try {
                  await api.adminUpdatePaymentSettings({
                    accountName: payAcctName,
                    accountNumber: payAcctNum,
                    nayapayId: payHandle,
                    pkrPerUsd: Number(payRate) || 278,
                  });
                  onChanged();
                  onToast('success', 'Payment receiving settings updated.');
                } catch (err) {
                  onToast('error', err instanceof Error ? err.message : 'Save failed.');
                } finally {
                  setSavingPaySettings(false);
                }
              }}
              className="cc-btn-primary px-4 py-2 rounded-xl disabled:opacity-60 font-semibold cursor-pointer"
            >
              {savingPaySettings ? 'Saving...' : 'Save Payment Account Settings'}
            </button>
          </div>
        </div>
      </div>

      {/* Customer Payment Orders Table */}
      <div className="cc-card rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-2.5">
          <div>
            <span className="text-sm font-semibold">Customer Payment Orders ({filteredOrders.length})</span>
            <p className="text-[11px] mt-0.5" style={{ color: 'var(--cc-muted)' }}>
              Review QR checkout submissions, approve upgrades, issue refunds, or clean up old records.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              value={orderSearch}
              onChange={(e) => setOrderSearch(e.target.value)}
              placeholder="Search ref, email, TID..."
              className="cc-input h-8.5 px-3 rounded-lg text-xs w-48"
            />
            <div className="cc-elevated flex items-center gap-1 p-1 rounded-lg">
              {(['all', 'pending', 'verified', 'rejected', 'refunded'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setOrderFilter(f)}
                  className={`px-2.5 py-1 rounded-md text-xs capitalize cursor-pointer transition-colors ${
                    orderFilter === f ? 'bg-[#7654F6] text-white font-medium' : 'opacity-75 hover:opacity-100'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="cc-divider" />

        <div className="overflow-x-auto">
          <table className="cc-table text-xs">
            <thead>
              <tr className="text-left">
                <th className="py-2.5 px-4">Ref</th>
                <th className="py-2.5 px-4">Customer</th>
                <th className="py-2.5 px-4">Plan</th>
                <th className="py-2.5 px-4">Amount</th>
                <th className="py-2.5 px-4">TID / Sender</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredOrders.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center" style={{ color: 'var(--cc-muted)' }}>
                    No payment orders match this filter.
                  </td>
                </tr>
              ) : (
              filteredOrders.map((o) => (
                <tr key={o.id} className="cc-row">
                  <td className="py-2.5 px-4 font-mono font-semibold">{o.referenceCode}</td>
                  <td className="py-2.5 px-4">
                    <div className="font-medium">{o.userName}</div>
                    <div className="text-[11px] font-mono" style={{ color: 'var(--cc-muted)' }}>
                      {o.userEmail}
                    </div>
                  </td>
                  <td className="py-2.5 px-4 uppercase">
                    {o.plan} · {o.billingCycle}
                    {o.couponCode && (
                      <div className="text-[10px] font-mono text-[#A78BFA]">
                        Coupon: {o.couponCode} (-${o.discountUsd || 0})
                      </div>
                    )}
                  </td>
                  <td className="py-2.5 px-4 font-mono tabular-nums text-[#A78BFA]">
                    {o.amountPkr === 0 && o.verifiedBy === 'coupon' ? (
                      <>
                        <span className="text-emerald-500 font-semibold">FREE</span>
                        <div className="text-[10px]" style={{ color: 'var(--cc-muted)' }}>
                          $0.00 trial
                        </div>
                      </>
                    ) : (
                      <>
                        Rs. {o.amountPkr.toLocaleString()}
                        <div className="text-[10px]" style={{ color: 'var(--cc-muted)' }}>
                          ${o.amountUsd} USD
                        </div>
                      </>
                    )}
                  </td>
                  <td className="py-2.5 px-4 font-mono">
                    {o.tid || '—'}
                    {o.senderAccount && (
                      <div className="text-[11px]" style={{ color: 'var(--cc-muted)' }}>
                        {o.senderAccount}
                      </div>
                    )}
                  </td>
                  <td className="py-2.5 px-4">
                    <StatusPill
                      label={o.status.replace('_', ' ')}
                      tone={
                        o.status === 'verified'
                          ? 'success'
                          : o.status === 'rejected' || o.status === 'expired'
                            ? 'danger'
                            : o.status === 'refunded'
                              ? 'neutral'
                              : 'warning'
                      }
                    />
                    {o.verifiedBy && (
                      <div className="text-[10px] mt-1" style={{ color: 'var(--cc-muted)' }}>
                        via {o.verifiedBy}
                      </div>
                    )}
                    {o.refundReason && (
                      <div className="text-[10px] mt-0.5 text-red-400">{o.refundReason}</div>
                    )}
                  </td>
                  <td className="py-2.5 px-4 text-right whitespace-nowrap space-x-1.5">
                    {o.status !== 'verified' && o.status !== 'refunded' && (
                      <>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await api.adminVerifyPayment(o.id, { action: 'approve' });
                              onChanged();
                              onToast('success', `Approved ${o.referenceCode} and activated ${o.plan.toUpperCase()} for ${o.userEmail}.`);
                            } catch (err) {
                              onToast('error', err instanceof Error ? err.message : 'Approval failed.');
                            }
                          }}
                          className="cc-btn-success px-2.5 py-1 rounded-lg font-medium cursor-pointer"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRejectOrderTarget(o);
                            setRejectReason('');
                          }}
                          className="cc-btn-danger px-2.5 py-1 rounded-lg font-medium cursor-pointer"
                        >
                          <XCircle className="w-3 h-3 inline mr-0.5" />
                          Reject
                        </button>
                      </>
                    )}
                    {o.status === 'verified' && (
                      <button
                        type="button"
                        onClick={() => {
                          setRefundOrderTarget(o);
                          setRefundReason('');
                        }}
                        className="cc-btn-warning inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-medium cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" /> Refund
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setDeleteOrderTarget(o)}
                      title="Delete order"
                      className="cc-btn-danger p-1.5 rounded-lg inline-flex items-center justify-center cursor-pointer align-middle"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Gmail Inspector */}
      <div className="cc-card rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="text-sm font-semibold">Gmail Payment Notification Inspector</span>
            <p className="text-[11px] mt-0.5" style={{ color: 'var(--cc-muted)' }}>
              Live emails forwarded from Google Apps Script — manually match any email to an order or delete logs.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {overview.gmailEvents.some((g) => g.matchStatus === 'unmatched') && (
              <button
                type="button"
                disabled={rescanningEvents}
                onClick={async () => {
                  setRescanningEvents(true);
                  try {
                    const res = await api.adminRescanPaymentEvents();
                    onChanged();
                    onToast(
                      res.upgradedTids > 0 || res.autoMatched > 0 ? 'success' : 'info',
                      `Re-scanned ${res.rescanned} alert${res.rescanned === 1 ? '' : 's'}: ${res.upgradedTids} TID${res.upgradedTids === 1 ? '' : 's'} recovered, ${res.autoMatched} order${res.autoMatched === 1 ? '' : 's'} matched.`
                    );
                  } catch (err) {
                    onToast('error', err instanceof Error ? err.message : 'Failed to re-scan payment alerts.');
                  } finally {
                    setRescanningEvents(false);
                  }
                }}
                className="cc-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-[#A78BFA] ${rescanningEvents ? 'animate-spin' : ''}`} />
                {rescanningEvents ? 'Re-scanning...' : 'Re-scan & Match'}
              </button>
            )}
            {overview.gmailEvents.some((g) => g.matchStatus === 'ping') && (
              <button
                type="button"
                disabled={clearingPings}
                onClick={async () => {
                  setClearingPings(true);
                  try {
                    const res = await api.adminClearPingEvents();
                    onChanged();
                    onToast('info', `Cleared ${res.removed} ping log${res.removed === 1 ? '' : 's'}.`);
                  } catch (err) {
                    onToast('error', err instanceof Error ? err.message : 'Failed to clear ping logs.');
                  } finally {
                    setClearingPings(false);
                  }
                }}
                className="cc-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer disabled:opacity-60"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {clearingPings ? 'Clearing...' : 'Clear Ping Logs'}
              </button>
            )}
          </div>
        </div>
        <div className="cc-divider" />
        <div className="overflow-x-auto">
          <table className="cc-table text-xs">
            <thead>
              <tr className="text-left">
                <th className="py-2.5 px-4">Subject / Sender</th>
                <th className="py-2.5 px-4">Amount</th>
                <th className="py-2.5 px-4">TID / Last 11</th>
                <th className="py-2.5 px-4">Match</th>
                <th className="py-2.5 px-4 text-right">Received / Actions</th>
              </tr>
            </thead>
            <tbody>
              {overview.gmailEvents.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-6 text-center" style={{ color: 'var(--cc-muted)' }}>
                    No Gmail notifications received yet. Run the Apps Script below to connect.
                  </td>
                </tr>
              ) : (
                overview.gmailEvents.map((g) => (
                  <tr key={g.id}>
                    <td className="py-2.5 px-4 max-w-sm">
                      <div className="font-medium truncate">{g.subject}</div>
                      <div className="text-[11px] truncate" style={{ color: 'var(--cc-muted)' }}>
                        {g.from}
                        {g.extractedSender ? ` · ${g.extractedSender}` : ''}
                      </div>
                      {g.snippet && (
                        <div className="text-[11px] line-clamp-2 mt-0.5 opacity-80" style={{ color: 'var(--cc-muted)' }}>
                          {g.snippet}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-[#A78BFA] whitespace-nowrap">
                      {g.extractedAmountPkr ? `Rs. ${g.extractedAmountPkr.toLocaleString()}` : '—'}
                    </td>
                    <td className="py-2.5 px-4 font-mono">
                      <div className="break-all max-w-[200px]">{g.extractedTid || g.extractedReference || '—'}</div>
                      {g.extractedTidLast11 && (
                        <div className="text-[10px] mt-0.5 text-emerald-400">
                          Last 11: {g.extractedTidLast11}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-4">
                      <StatusPill
                        label={g.matchStatus}
                        tone={g.matchStatus === 'matched' ? 'success' : g.matchStatus === 'ping' ? 'accent' : 'warning'}
                      />
                      {g.matchedUserEmail && (
                        <div className="text-[10px] mt-1 font-mono" style={{ color: 'var(--cc-muted)' }}>
                          {g.matchedUserEmail}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <div className="text-[11px] font-mono tabular-nums mb-1.5" style={{ color: 'var(--cc-muted)' }}>
                        {new Date(g.receivedAt).toLocaleString()}
                      </div>
                      <div className="inline-flex items-center gap-1.5">
                        {g.matchStatus !== 'ping' && (
                          <button
                            type="button"
                            onClick={() => {
                              setMatchEventTarget(g);
                              setMatchSearch(g.extractedTidLast11 || g.extractedReference || '');
                            }}
                            className="cc-btn-secondary inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer"
                          >
                            <Link2 className="w-3 h-3 text-[#A78BFA]" />
                            {g.matchStatus === 'matched' ? 'Re-match' : 'Match Order'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setDeleteEventTarget(g)}
                          title="Delete notification"
                          className="cc-btn-danger p-1.5 rounded-lg inline-flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Google Apps Script Code */}
      <div className="cc-card rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Terminal className="w-4 h-4 text-[#A78BFA]" />
              Complete Google Apps Script Code (Gmail -&gt; AAHORA Gateway)
            </div>
            <p className="text-xs mt-1" style={{ color: 'var(--cc-muted)' }}>
              Paste into <span className="font-mono">script.google.com</span>, set{' '}
              <span className="font-mono text-[#A78BFA]">AAHORA_WEBHOOK_SECRET</span> in Script Properties to match{' '}
              <span className="font-mono">PAYMENT_WEBHOOK_SECRET</span> in <span className="font-mono">.env</span>, and run{' '}
              <span className="font-mono font-semibold">setupGateway()</span>.
            </p>
          </div>
          <button
            type="button"
            onClick={async () => {
              await navigator.clipboard.writeText(appsScriptCode).catch(() => {});
              setCopiedScript(true);
              window.setTimeout(() => setCopiedScript(false), 2000);
            }}
            className="cc-btn-primary inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer"
          >
            {copiedScript ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedScript ? 'Copied Code.gs!' : 'Copy Complete Apps Script'}
          </button>
        </div>
        <div className="cc-divider" />
        <pre className="cc-elevated p-4 rounded-xl text-[11px] leading-relaxed font-mono overflow-x-auto max-h-[380px]">
          {appsScriptCode}
        </pre>
      </div>

      {/* Reject Order Modal */}
      {rejectOrderTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setRejectOrderTarget(null)}
        >
          <div
            className="w-full max-w-md cc-card rounded-2xl p-6 space-y-4 shadow-2xl"
            style={{ borderColor: 'var(--cc-border-strong)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-display text-lg font-bold">Reject Payment {rejectOrderTarget.referenceCode}</h3>
              <button
                type="button"
                onClick={() => setRejectOrderTarget(null)}
                className="p-1.5 rounded-lg cc-elevated cursor-pointer opacity-80 hover:opacity-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="cc-divider" />
            <p className="text-xs leading-relaxed" style={{ color: 'var(--cc-muted)' }}>
              Optionally explain why TID {rejectOrderTarget.tid || '(none)'} was rejected so the user can resubmit.
            </p>
            <input
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="e.g. Transaction ID not found or amount mismatch"
              className="cc-input w-full h-10 px-3 rounded-xl text-xs"
            />
            <div className="cc-divider" />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectOrderTarget(null)}
                className="cc-btn-secondary px-4 py-2 rounded-xl text-xs font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={orderActionBusy}
                onClick={async () => {
                  setOrderActionBusy(true);
                  try {
                    await api.adminVerifyPayment(rejectOrderTarget.id, { action: 'reject', reason: rejectReason });
                    setRejectOrderTarget(null);
                    onChanged();
                    onToast('info', 'Payment order rejected.');
                  } catch (err) {
                    onToast('error', err instanceof Error ? err.message : 'Reject failed.');
                  } finally {
                    setOrderActionBusy(false);
                  }
                }}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                Confirm Rejection
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Refund Order Modal */}
      {refundOrderTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setRefundOrderTarget(null)}
        >
          <div
            className="w-full max-w-md cc-card rounded-2xl p-6 space-y-4 shadow-2xl"
            style={{ borderColor: 'var(--cc-border-strong)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-display text-lg font-bold">Refund Order {refundOrderTarget.referenceCode}</h3>
              <button
                type="button"
                onClick={() => setRefundOrderTarget(null)}
                className="p-1.5 rounded-lg cc-elevated cursor-pointer opacity-80 hover:opacity-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="cc-divider" />
            <p className="text-xs leading-relaxed" style={{ color: 'var(--cc-muted)' }}>
              Marks Rs. {refundOrderTarget.amountPkr.toLocaleString()} as refunded and downgrades {refundOrderTarget.userEmail} back to Free.
            </p>
            <input
              value={refundReason}
              onChange={(e) => setRefundReason(e.target.value)}
              placeholder="Refund reason (recorded in audit log)"
              className="cc-input w-full h-10 px-3 rounded-xl text-xs"
            />
            <div className="cc-divider" />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRefundOrderTarget(null)}
                className="cc-btn-secondary px-4 py-2 rounded-xl text-xs font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={orderActionBusy}
                onClick={async () => {
                  setOrderActionBusy(true);
                  try {
                    await api.adminRefundPayment(refundOrderTarget.id, refundReason || 'Refunded by admin');
                    setRefundOrderTarget(null);
                    onChanged();
                    onToast('success', `Order ${refundOrderTarget.referenceCode} refunded.`);
                  } catch (err) {
                    onToast('error', err instanceof Error ? err.message : 'Refund failed.');
                  } finally {
                    setOrderActionBusy(false);
                  }
                }}
                className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                Confirm Refund
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Manual Match Email -> Order Modal */}
      {matchEventTarget && (() => {
        const q = matchSearch.trim().toLowerCase();
        const candidates = overview.paymentOrders
          .filter((o) => o.status !== 'refunded')
          .filter((o) => {
            if (!q) return true;
            return (
              o.referenceCode.toLowerCase().includes(q) ||
              o.userEmail.toLowerCase().includes(q) ||
              o.userName.toLowerCase().includes(q) ||
              (o.tid || '').toLowerCase().includes(q) ||
              (o.tidLast11 || '').toLowerCase().includes(q) ||
              String(o.amountPkr).includes(q)
            );
          })
          .sort((a, b) => {
            const score = (o: PaymentOrder) => {
              let s = 0;
              if (matchEventTarget.extractedAmountPkr && Math.abs(o.amountPkr - matchEventTarget.extractedAmountPkr) <= 1) s += 4;
              if (matchEventTarget.extractedTidLast11 && (o.tidLast11 === matchEventTarget.extractedTidLast11 || (o.tid || '').endsWith(matchEventTarget.extractedTidLast11))) s += 6;
              if (o.status === 'submitted' || o.status === 'awaiting_payment') s += 2;
              return s;
            };
            return score(b) - score(a);
          });

        return (
          <div
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setMatchEventTarget(null)}
          >
            <div
              className="w-full max-w-xl cc-card rounded-2xl p-6 space-y-4 shadow-2xl max-h-[85vh] flex flex-col"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-display text-lg font-bold">Manually Match Payment Alert</h3>
                  <p className="text-xs mt-0.5" style={{ color: 'var(--cc-muted)' }}>
                    Link this received email directly to a customer order and activate their plan.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setMatchEventTarget(null)}
                  className="p-1.5 rounded-lg cc-elevated cursor-pointer opacity-80 hover:opacity-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="cc-elevated rounded-xl p-3 text-xs space-y-1">
                <div className="font-semibold truncate">{matchEventTarget.subject}</div>
                <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-[11px]" style={{ color: 'var(--cc-muted)' }}>
                  <span>
                    Amount:{' '}
                    <strong className="text-[#A78BFA]">
                      {matchEventTarget.extractedAmountPkr ? `Rs. ${matchEventTarget.extractedAmountPkr.toLocaleString()}` : 'N/A'}
                    </strong>
                  </span>
                  <span>
                    Last 11:{' '}
                    <strong className="text-emerald-400">
                      {matchEventTarget.extractedTidLast11 || 'N/A'}
                    </strong>
                  </span>
                </div>
                {matchEventTarget.extractedTid && (
                  <div className="font-mono text-[10px] break-all" style={{ color: 'var(--cc-muted)' }}>
                    TID: {matchEventTarget.extractedTid}
                  </div>
                )}
              </div>

              <input
                value={matchSearch}
                onChange={(e) => setMatchSearch(e.target.value)}
                placeholder="Filter orders by ref, email, amount, or TID..."
                className="cc-input w-full h-9 px-3 rounded-xl text-xs"
              />
              <div className="cc-divider" />

              <div className="overflow-y-auto space-y-2 pr-1 flex-1 min-h-[140px]">
                {candidates.length === 0 ? (
                  <div className="py-8 text-center text-xs" style={{ color: 'var(--cc-muted)' }}>
                    No matching orders found. Clear the filter to view all orders.
                  </div>
                ) : (
                  candidates.map((o) => {
                    const amountMatch =
                      Boolean(matchEventTarget.extractedAmountPkr) &&
                      Math.abs(o.amountPkr - (matchEventTarget.extractedAmountPkr || 0)) <= 1;
                    const tidMatch =
                      Boolean(matchEventTarget.extractedTidLast11) &&
                      (o.tidLast11 === matchEventTarget.extractedTidLast11 ||
                        (o.tid || '').replace(/\D/g, '').endsWith(matchEventTarget.extractedTidLast11 || ''));
                    return (
                      <div
                        key={o.id}
                        className={`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-3 text-xs ${
                          tidMatch || amountMatch
                            ? 'border-[#7654F6]/45 bg-[#7654F6]/8'
                            : 'cc-elevated'
                        }`}
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-bold">{o.referenceCode}</span>
                            <StatusPill
                              label={o.status.replace('_', ' ')}
                              tone={o.status === 'verified' ? 'success' : o.status === 'rejected' ? 'danger' : 'warning'}
                            />
                            {tidMatch && <StatusPill label="TID Match" tone="success" />}
                            {!tidMatch && amountMatch && <StatusPill label="Amount Match" tone="accent" />}
                          </div>
                          <div className="text-[11px]" style={{ color: 'var(--cc-muted)' }}>
                            {o.userName} · <span className="font-mono">{o.userEmail}</span>
                          </div>
                          <div className="text-[11px] font-mono" style={{ color: 'var(--cc-muted)' }}>
                            {o.plan.toUpperCase()} · Rs. {o.amountPkr.toLocaleString()} · TID: {o.tid || '—'}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={orderActionBusy}
                          onClick={async () => {
                            setOrderActionBusy(true);
                            try {
                              await api.adminMatchPaymentEvent(matchEventTarget.id, o.id);
                              setMatchEventTarget(null);
                              onChanged();
                              onToast('success', `Matched email to ${o.referenceCode} (${o.userEmail}) and updated plan.`);
                            } catch (err) {
                              onToast('error', err instanceof Error ? err.message : 'Manual match failed.');
                            } finally {
                              setOrderActionBusy(false);
                            }
                          }}
                          className="cc-btn-primary px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-60 shrink-0"
                        >
                          {orderActionBusy ? 'Matching...' : o.status === 'verified' ? 'Link Email' : 'Match & Activate'}
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        );
      })()}

      <ConfirmModal
        open={Boolean(deleteOrderTarget)}
        title="Delete Payment Order"
        description={`Permanently delete order "${deleteOrderTarget?.referenceCode}" (${deleteOrderTarget?.userEmail})? Any linked payment email will return to unmatched status.`}
        confirmLabel="Delete Order"
        danger
        busy={orderActionBusy}
        onCancel={() => setDeleteOrderTarget(null)}
        onConfirm={async () => {
          if (!deleteOrderTarget) return;
          setOrderActionBusy(true);
          try {
            await api.adminDeletePaymentOrder(deleteOrderTarget.id);
            setDeleteOrderTarget(null);
            onChanged();
            onToast('success', 'Payment order deleted.');
          } catch (err) {
            onToast('error', err instanceof Error ? err.message : 'Delete failed.');
          } finally {
            setOrderActionBusy(false);
          }
        }}
      />

      <ConfirmModal
        open={Boolean(deleteEventTarget)}
        title="Delete Notification Log"
        description={`Remove "${deleteEventTarget?.subject}" from the Gmail Payment Notification Inspector?`}
        confirmLabel="Delete Event"
        danger
        busy={orderActionBusy}
        onCancel={() => setDeleteEventTarget(null)}
        onConfirm={async () => {
          if (!deleteEventTarget) return;
          setOrderActionBusy(true);
          try {
            await api.adminDeletePaymentEvent(deleteEventTarget.id);
            setDeleteEventTarget(null);
            onChanged();
            onToast('success', 'Notification event deleted.');
          } catch (err) {
            onToast('error', err instanceof Error ? err.message : 'Delete failed.');
          } finally {
            setOrderActionBusy(false);
          }
        }}
      />
    </div>
  );
}
