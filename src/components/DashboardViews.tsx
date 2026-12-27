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
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  LogOut,
  MailCheck,
  RefreshCw,
  Sparkles,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { TOOL_BY_ID } from '../data/toolRegistry';
import { api } from '../lib/api';
import { formatBytes } from '../lib/devUtils';
import type {
  AppRoute,
  PaymentOrder,
  PaymentSettings,
  PlanDefinition,
  PlanTier,
  SavedProject,
  UsageLogEntry,
  UserProfile,
} from '../types/toolnova';
import { BrandEmblem } from './BrandLogo';

// === PRICING & NAYAPAY QR CHECKOUT ===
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
  const [checkoutOrder, setCheckoutOrder] = useState<PaymentOrder | null>(null);
  const [paymentAccount, setPaymentAccount] = useState<PaymentSettings | null>(null);
  const [tidInput, setTidInput] = useState('');
  const [senderInput, setSenderInput] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [couponInput, setCouponInput] = useState('');
  const [proofBusy, setProofBusy] = useState(false);
  const [proofError, setProofError] = useState('');
  const [copiedKey, setCopiedKey] = useState('');

  useEffect(() => {
    api.getPaymentConfig().then(setPaymentAccount).catch(() => {});
  }, []);

  // Real-time status polling while checkout modal is open and awaiting verification
  useEffect(() => {
    if (!checkoutOrder || (checkoutOrder.status !== 'awaiting_payment' && checkoutOrder.status !== 'submitted')) {
      return;
    }
    const timer = window.setInterval(async () => {
      try {
        const res = await api.getPaymentStatus(checkoutOrder.id);
        setCheckoutOrder(res.order);
        if (res.order.status === 'verified') {
          onUserUpdate(res.user);
        }
      } catch {
        // Ignore transient polling failures
      }
    }, 4000);
    return () => window.clearInterval(timer);
  }, [checkoutOrder, onUserUpdate]);

  const copyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(''), 1800);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const selectPlan = async (planId: PlanTier) => {
    if (!user) {
      onNavigate({ page: 'auth', mode: 'register' });
      return;
    }
    setBusy(planId);
    setMsg('');
    setProofError('');
    try {
      if (planId === 'free') {
        const res = await api.changeSubscription('free', cycle);
        onUserUpdate(res.user);
        setMsg(res.note);
      } else {
        const res = await api.createPaymentIntent(planId, cycle, couponInput.trim() || undefined);
        setCheckoutOrder(res.order);
        setPaymentAccount(res.paymentAccount);
        setTidInput(res.order.tid || '');
        setSenderInput(res.order.senderAccount || '');
        setNoteInput(res.order.paymentNote || '');
      }
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Unable to start checkout.');
    } finally {
      setBusy('');
    }
  };

  const submitProof = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkoutOrder) return;
    setProofBusy(true);
    setProofError('');
    try {
      const res = await api.submitPaymentProof({
        orderId: checkoutOrder.id,
        tid: tidInput,
        senderAccount: senderInput,
        note: noteInput,
      });
      setCheckoutOrder(res.order);
      if (res.autoVerified) {
        onUserUpdate(res.user);
      }
    } catch (err) {
      setProofError(err instanceof Error ? err.message : 'Unable to submit payment proof.');
    } finally {
      setProofBusy(false);
    }
  };

  const pkrRate = paymentAccount?.pkrPerUsd || 278;

  return (
    <div className="max-w-[1280px] mx-auto px-6 py-16 space-y-12">
      <div className="text-center max-w-2xl mx-auto">
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-white">
          Pricing built for global creators and teams
        </h1>
        <p className="mt-3 text-sm sm:text-base text-slate-300">
          Start free with essential tools. Upgrade instantly with NayaPay QR verification for higher daily limits and batch exports.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <div className="inline-flex p-1 rounded-xl bg-[#090C16] border border-white/[0.08] text-xs">
            <button onClick={() => setCycle('monthly')} className={`px-4 py-1.5 rounded-lg font-semibold cursor-pointer transition-all ${cycle === 'monthly' ? 'bg-[#7654F6] text-white shadow-sm' : 'text-slate-400 hover:text-white'}`}>Monthly</button>
            <button onClick={() => setCycle('annual')} className={`px-4 py-1.5 rounded-lg font-semibold cursor-pointer transition-all ${cycle === 'annual' ? 'bg-[#7654F6] text-white shadow-sm' : 'text-slate-400 hover:text-white'}`}>Annual (2 months free)</button>
          </div>
          <input
            value={couponInput}
            onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
            placeholder="Promo code (optional)"
            maxLength={32}
            className="aa-input h-9 px-3 rounded-xl text-xs font-mono uppercase w-44"
          />
        </div>
      </div>

      {msg && (
        <div className="max-w-2xl mx-auto p-3.5 rounded-xl border border-[#38BDF8]/40 bg-[#38BDF8]/10 text-xs text-slate-200 text-center">
          {msg}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
        {plans.map((p) => {
          const isCurrent = user?.plan === p.id;
          const highlight = p.id === 'pro';
          const displayPrice = cycle === 'monthly' ? p.priceMonthly : p.priceAnnual;
          const approxPkr = Math.round(displayPrice * pkrRate);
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
                <div className="mt-5 flex items-baseline gap-2 flex-wrap">
                  <span className="font-display text-4xl font-bold tabular-nums text-white tracking-tight">
                    ${displayPrice.toFixed(displayPrice === 0 ? 0 : 2)}
                  </span>
                  <span className="text-xs text-slate-400">/ {cycle === 'monthly' ? 'month' : 'year'}</span>
                  {displayPrice > 0 && (
                    <span className="text-xs font-mono text-[#38BDF8] ml-auto">
                      Rs. {approxPkr.toLocaleString()}
                    </span>
                  )}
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
                {isCurrent
                  ? 'Current Plan'
                  : busy === p.id
                    ? 'Opening Checkout...'
                    : p.id === 'free'
                      ? 'Switch to Free'
                      : `Pay & Activate ${p.name}`}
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

      {/* Live NayaPay QR Checkout Modal */}
      {checkoutOrder && paymentAccount && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-2xl aa-card aa-card-rim rounded-3xl p-6 sm:p-7 space-y-6 my-8">
            <div className="flex items-start justify-between gap-4 border-b border-white/[0.08] pb-4">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#A78BFA]">
                  AAHORA Instant Payment Gateway
                </div>
                <h3 className="font-display text-xl sm:text-2xl font-bold text-white mt-1">
                  Activate {checkoutOrder.plan.toUpperCase()} ({checkoutOrder.billingCycle})
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Scan NayaPay / Raast QR or transfer to account below, then submit your Transaction ID (TID).
                </p>
              </div>
              <button
                onClick={() => setCheckoutOrder(null)}
                className="p-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] text-slate-400 hover:text-white cursor-pointer"
                aria-label="Close checkout"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {checkoutOrder.status === 'verified' ? (
              <div className="p-6 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 text-center space-y-3">
                <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto" />
                <h4 className="font-display text-xl font-bold text-white">
                  Payment Verified &amp; {checkoutOrder.plan.toUpperCase()} Activated!
                </h4>
                <p className="text-xs text-slate-300 max-w-md mx-auto">
                  Order <span className="font-mono text-white">{checkoutOrder.referenceCode}</span> (TID:{' '}
                  <span className="font-mono text-white">{checkoutOrder.tid || 'Matched'}</span>) is confirmed. Your increased limits are live right now.
                </p>
                <div className="pt-2 flex justify-center gap-3">
                  <button
                    onClick={() => {
                      setCheckoutOrder(null);
                      onNavigate({ page: 'dashboard', tab: 'billing' });
                    }}
                    className="px-5 py-2.5 rounded-xl bg-[#7654F6] hover:bg-[#6442e8] text-white text-xs font-semibold cursor-pointer"
                  >
                    Open Dashboard
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
                {/* Left: Cropped Pure NayaPay QR + Transfer Account Details */}
                <div className="space-y-4">
                  <div className="p-4 rounded-2xl bg-[#090B14] border border-white/[0.08] flex flex-col items-center text-center">
                    <div className="bg-white p-3 rounded-2xl shadow-md">
                      <img
                        src={paymentAccount.qrUrl}
                        alt="NayaPay Raast QR Code for Ahsan Ali"
                        className="w-48 h-48 object-contain block"
                      />
                    </div>
                    <div className="mt-3 text-xs font-semibold text-white">
                      Scan with NayaPay, Easypaisa, JazzCash, SadaPay or any Bank App
                    </div>
                    <div className="mt-1 text-[11px] text-slate-400">
                      Amount Due:{' '}
                      <span className="font-mono font-bold text-[#38BDF8]">
                        Rs. {checkoutOrder.amountPkr.toLocaleString()}
                      </span>{' '}
                      (${checkoutOrder.amountUsd.toFixed(2)})
                    </div>
                  </div>

                  <div className="p-4 rounded-2xl bg-[#090B14] border border-white/[0.08] space-y-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-400">Account Name</span>
                      <span className="font-semibold text-white">{paymentAccount.accountName}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-400">Account Number</span>
                      <button
                        type="button"
                        onClick={() => copyText('acct', paymentAccount.accountNumber)}
                        className="inline-flex items-center gap-1.5 font-mono font-semibold text-white hover:text-[#38BDF8] cursor-pointer"
                      >
                        {paymentAccount.accountNumber}
                        {copiedKey === 'acct' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-slate-400" />}
                      </button>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-400">NayaPay ID</span>
                      <button
                        type="button"
                        onClick={() => copyText('npid', paymentAccount.nayapayId)}
                        className="inline-flex items-center gap-1.5 font-mono text-[11px] text-slate-200 hover:text-[#38BDF8] cursor-pointer"
                      >
                        {paymentAccount.nayapayId}
                        {copiedKey === 'npid' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-slate-400" />}
                      </button>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/[0.06]">
                      <span className="text-slate-400">Order Reference</span>
                      <button
                        type="button"
                        onClick={() => copyText('ref', checkoutOrder.referenceCode)}
                        className="inline-flex items-center gap-1.5 font-mono font-bold text-[#A78BFA] hover:text-white cursor-pointer"
                      >
                        {checkoutOrder.referenceCode}
                        {copiedKey === 'ref' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-slate-400" />}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Right: Live TID Submission & Real-Time Status Tracker */}
                <div className="space-y-4">
                  <div className="p-4 rounded-2xl bg-[#090B14] border border-white/[0.08] space-y-2.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-white">Real-Time Verification</span>
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-[#38BDF8]">
                        <RefreshCw className="w-3 h-3 animate-spin" /> Live Sync
                      </span>
                    </div>
                    <div className="space-y-1.5 text-slate-400">
                      <div className="flex items-center gap-2 text-emerald-400">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span>1. Invoice {checkoutOrder.referenceCode} generated</span>
                      </div>
                      <div className={`flex items-center gap-2 ${checkoutOrder.status === 'submitted' ? 'text-[#38BDF8]' : 'text-slate-400'}`}>
                        <Clock className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {checkoutOrder.status === 'submitted'
                            ? `2. TID ${checkoutOrder.tid} submitted — matching Gmail notification...`
                            : '2. Pay Rs. ' + checkoutOrder.amountPkr.toLocaleString() + ' & enter Transaction ID below'}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 text-slate-500">
                        <Sparkles className="w-3.5 h-3.5 shrink-0" />
                        <span>3. Automatic activation upon payment match</span>
                      </div>
                    </div>
                  </div>

                  {checkoutOrder.status === 'rejected' && (
                    <div className="p-3 rounded-xl border border-red-500/40 bg-red-500/10 text-xs text-red-300">
                      Verification rejected: {checkoutOrder.rejectionReason || 'Please check your TID and re-submit.'}
                    </div>
                  )}

                  <form onSubmit={submitProof} className="space-y-3">
                    <div>
                      <label className="text-xs text-slate-300 font-medium block mb-1">
                        Transaction ID (TID / Trx ID / Reference) *
                      </label>
                      <input
                        required
                        minLength={4}
                        maxLength={64}
                        value={tidInput}
                        onChange={(e) => setTidInput(e.target.value)}
                        placeholder="e.g. NP-98421044 or 1234567890"
                        className="aa-input w-full h-10 px-3 rounded-lg text-sm font-mono uppercase"
                      />
                    </div>
                    <div>
                      <label className="text-xs text-slate-400 block mb-1">
                        Sender Name or Account (Optional)
                      </label>
                      <input
                        maxLength={80}
                        value={senderInput}
                        onChange={(e) => setSenderInput(e.target.value)}
                        placeholder="e.g. Ali Raza / 0300...1234"
                        className="aa-input w-full h-10 px-3 rounded-lg text-sm"
                      />
                    </div>
                    <div>
                      <label className="text-xs text-slate-400 block mb-1">
                        Note (Optional)
                      </label>
                      <input
                        maxLength={240}
                        value={noteInput}
                        onChange={(e) => setNoteInput(e.target.value)}
                        placeholder={`Ref: ${checkoutOrder.referenceCode}`}
                        className="aa-input w-full h-10 px-3 rounded-lg text-sm"
                      />
                    </div>

                    {proofError && (
                      <div className="p-2.5 rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 text-xs">
                        {proofError}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={proofBusy}
                      className="w-full h-10 rounded-xl bg-[#7654F6] hover:bg-[#6442e8] text-white text-sm font-semibold cursor-pointer disabled:opacity-60 transition-colors"
                    >
                      {proofBusy
                        ? 'Checking Payment...'
                        : checkoutOrder.status === 'submitted'
                          ? 'Update Transaction ID'
                          : 'Submit & Verify Payment'}
                    </button>
                  </form>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// === AUTH VIEW (With Strict Real-Time Email OTP Verification) ===
export function AuthView({
  mode,
  registrationOpen = true,
  onAuthSuccess,
  onNavigate,
}: {
  mode: 'login' | 'register' | 'forgot';
  registrationOpen?: boolean;
  onAuthSuccess: (token: string, user: UserProfile) => void;
  onNavigate: (r: AppRoute) => void;
}) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [challengeId, setChallengeId] = useState('');
  const [otp, setOtp] = useState('');
  const [cooldownSec, setCooldownSec] = useState(0);
  const [expirySec, setExpirySec] = useState(0);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);

  // Reset OTP step when switching auth modes
  useEffect(() => {
    setChallengeId('');
    setOtp('');
    setError('');
    setInfo('');
    setCooldownSec(0);
    setExpirySec(0);
  }, [mode]);

  useEffect(() => {
    if (cooldownSec <= 0 && expirySec <= 0) return;
    const t = window.setInterval(() => {
      setCooldownSec((c) => Math.max(0, c - 1));
      setExpirySec((e) => Math.max(0, e - 1));
    }, 1000);
    return () => window.clearInterval(t);
  }, [cooldownSec, expirySec]);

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
        if (!challengeId) {
          const res = await api.requestOtp({ name, email, password });
          setChallengeId(res.challengeId);
          setCooldownSec(res.resendCooldownSec);
          setExpirySec(res.expiresInSec);
          setInfo(res.message);
          return;
        }
        const res = await api.verifyOtp({ challengeId, otp });
        onAuthSuccess(res.token, res.user);
        onNavigate({ page: 'dashboard', tab: 'overview' });
      } else {
        const res = await api.login({ email, password });
        onAuthSuccess(res.token, res.user);
        onNavigate({ page: 'dashboard', tab: 'overview' });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleResend = async () => {
    if (!challengeId || cooldownSec > 0) return;
    setBusy(true);
    setError('');
    try {
      const res = await api.resendOtp(challengeId);
      setCooldownSec(res.resendCooldownSec);
      setExpirySec(res.expiresInSec);
      setInfo(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to resend code.');
    } finally {
      setBusy(false);
    }
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  return (
    <div className="max-w-md mx-auto px-6 py-20">
      <div className="aa-card aa-card-rim p-7 rounded-2xl space-y-5">
        <div className="flex flex-col items-center text-center">
          <BrandEmblem className="w-28 h-28 mb-4" alt="AAHORA Technologies" />
          <h1 className="font-display text-2xl font-bold text-white">
            {mode === 'login'
              ? 'Sign in to AAHORA'
              : mode === 'register'
                ? challengeId
                  ? 'Verify your email'
                  : 'Create your account'
                : 'Password recovery'}
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            {mode === 'login'
              ? 'Access saved projects, favorites, usage history, and billing.'
              : mode === 'register'
                ? challengeId
                  ? `Enter the 6-digit code sent to ${email} to finish signup.`
                  : 'Real-time email verification protects your account from unauthorized signups.'
                : 'Reset instructions for your AAHORA account.'}
          </p>
        </div>

        {mode === 'register' && !registrationOpen ? (
          <div className="p-4 rounded-xl border border-amber-500/30 bg-amber-500/10 text-xs text-amber-200 text-center space-y-2">
            <div className="font-semibold">Registrations Temporarily Closed</div>
            <p className="text-slate-300">New account signups have been paused by the platform administrator.</p>
          </div>
        ) : (
        <form onSubmit={submit} className="space-y-3.5">
          {mode === 'register' && challengeId ? (
            <>
              <div className="p-3 rounded-xl bg-[#090B14] border border-[#7654F6]/30 flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 text-slate-300">
                  <MailCheck className="w-4 h-4 text-[#A78BFA]" />
                  {email}
                </span>
                <span className="font-mono text-slate-400">
                  {expirySec > 0 ? formatTimer(expirySec) : 'Expired'}
                </span>
              </div>
              <div>
                <label className="text-xs text-slate-400 block mb-1">6-Digit Verification Code</label>
                <input
                  required
                  inputMode="numeric"
                  pattern="\d{6}"
                  maxLength={6}
                  autoFocus
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="000000"
                  className="aa-input w-full h-12 px-3 rounded-lg text-center font-mono text-xl tracking-[0.45em]"
                />
              </div>
              <div className="flex items-center justify-between text-xs">
                <button
                  type="button"
                  disabled={cooldownSec > 0 || busy}
                  onClick={handleResend}
                  className="text-[#A78BFA] hover:underline disabled:opacity-50 cursor-pointer"
                >
                  {cooldownSec > 0 ? `Resend in ${cooldownSec}s` : 'Resend code'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setChallengeId('');
                    setOtp('');
                    setError('');
                    setInfo('');
                  }}
                  className="text-slate-400 hover:text-white cursor-pointer"
                >
                  Change email
                </button>
              </div>
            </>
          ) : (
            <>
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
            </>
          )}

          {error && <div className="p-2.5 rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 text-xs">{error}</div>}
          {info && <div className="p-2.5 rounded-lg bg-[#38BDF8]/10 border border-[#38BDF8]/30 text-slate-200 text-xs">{info}</div>}

          <button type="submit" disabled={busy} className="w-full h-10 rounded-lg bg-[#7654F6] hover:bg-[#6442e8] text-white text-sm font-semibold cursor-pointer disabled:opacity-60 transition-colors">
            {busy
              ? 'Please wait...'
              : mode === 'login'
                ? 'Sign In'
                : mode === 'register'
                  ? challengeId
                    ? 'Verify & Create Account'
                    : 'Send Verification Code'
                  : 'Request Guidance'}
          </button>
        </form>
        )}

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
  const [myPayments, setMyPayments] = useState<PaymentOrder[]>([]);
  const [profileName, setProfileName] = useState(user?.name || '');
  const [curPass, setCurPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [feedback, setFeedback] = useState('');

  useEffect(() => {
    if (!user) return;
    setProfileName(user.name);
    api.getProjects().then((r) => setProjects(r.projects)).catch(() => {});
    api.getUsage().then((r) => setUsage(r.usage)).catch(() => {});
    api.getMyPayments().then((r) => setMyPayments(r.orders)).catch(() => {});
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
        <div className="space-y-4">
          <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-xs text-slate-500">Active Subscription</div>
                <div className="font-display text-2xl font-bold capitalize">{activePlan?.name} ({user.billingCycle})</div>
                <div className="text-xs text-slate-500 mt-1 tabular-nums">Quota: {activePlan?.dailyOperations} ops/day · {activePlan?.maxUploadMb} MB max file · {activePlan?.batchLimit} batch files</div>
              </div>
              <button onClick={() => onNavigate({ page: 'pricing' })} className="px-4 py-2 rounded-lg bg-[#7654F6] text-white text-xs font-medium cursor-pointer">
                Upgrade / Manage Plan
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-x-auto">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-300">
              Payment Orders &amp; Verification History
            </div>
            <table className="w-full text-xs">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-left text-slate-500">
                <tr>
                  <th className="py-2.5 px-4">Reference</th>
                  <th className="py-2.5 px-4">Plan</th>
                  <th className="py-2.5 px-4">Amount</th>
                  <th className="py-2.5 px-4">TID</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {myPayments.length === 0 ? (
                  <tr><td colSpan={6} className="p-6 text-center text-slate-500">No payment orders yet.</td></tr>
                ) : (
                  myPayments.map((o) => (
                    <tr key={o.id}>
                      <td className="py-2.5 px-4 font-mono text-white">{o.referenceCode}</td>
                      <td className="py-2.5 px-4 uppercase">{o.plan} ({o.billingCycle})</td>
                      <td className="py-2.5 px-4 font-mono">Rs. {o.amountPkr.toLocaleString()}</td>
                      <td className="py-2.5 px-4 font-mono">{o.tid || '—'}</td>
                      <td className="py-2.5 px-4">
                        <span className={`px-2 py-0.5 rounded text-[11px] font-medium capitalize ${
                          o.status === 'verified'
                            ? 'bg-emerald-500/15 text-emerald-400'
                            : o.status === 'rejected' || o.status === 'refunded'
                              ? 'bg-red-500/15 text-red-400'
                              : 'bg-amber-500/15 text-amber-300'
                        }`}>
                          {o.status.replace('_', ' ')}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-slate-500">{new Date(o.createdAt).toLocaleDateString()}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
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

