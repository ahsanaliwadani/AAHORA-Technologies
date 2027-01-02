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
  LogOut,
  Mail,
  MailCheck,
  Star,
  Trash2,
  User,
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
import { GoogleSignInButton } from './GoogleSignInButton';
import { PaymentCheckoutModal } from './PaymentCheckoutModal';
import {
  Button,
  DataTableShell,
  DataTd,
  DataTh,
  DataThead,
  DataTr,
  Input,
  PasswordInput,
  Tabs,
} from './ui';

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
  const [couponInput, setCouponInput] = useState('');
  const [checkingCoupon, setCheckingCoupon] = useState(false);
  const [appliedCoupon, setAppliedCoupon] = useState<{
    code: string;
    isFree: boolean;
    discountUsd: number;
    finalUsd: number;
    finalPkr: number;
    planRestriction: 'all' | 'pro' | 'business';
    billingCycle: 'monthly' | 'annual';
    value: number;
    type: 'percentage' | 'fixed_usd';
  } | null>(null);
  const [couponError, setCouponError] = useState('');
  const [msgTone, setMsgTone] = useState<'info' | 'success' | 'error'>('info');

  useEffect(() => {
    api.getPaymentConfig().then(setPaymentAccount).catch(() => {});
  }, []);

  useEffect(() => {
    setAppliedCoupon(null);
    setCouponError('');
  }, [cycle]);

  const handleApplyCoupon = async (targetPlan: 'pro' | 'business' = 'pro') => {
    const code = couponInput.trim().toUpperCase();
    if (!code) {
      setAppliedCoupon(null);
      setCouponError('');
      return;
    }
    if (!user) {
      onNavigate({ page: 'auth', mode: 'register' });
      return;
    }
    setCheckingCoupon(true);
    setCouponError('');
    setMsg('');
    try {
      const check = await api.checkCoupon(targetPlan, cycle, code);
      setAppliedCoupon({
        code: check.code,
        isFree: check.isFree,
        discountUsd: check.discountUsd,
        finalUsd: check.finalUsd,
        finalPkr: check.finalPkr,
        planRestriction: check.planRestriction,
        billingCycle: cycle,
        value: check.value,
        type: check.type,
      });
    } catch (err) {
      // If code is restricted to business, automatically verify against business so users get smooth feedback
      if (targetPlan === 'pro' && err instanceof Error && err.message.includes('BUSINESS')) {
        try {
          const bCheck = await api.checkCoupon('business', cycle, code);
          setAppliedCoupon({
            code: bCheck.code,
            isFree: bCheck.isFree,
            discountUsd: bCheck.discountUsd,
            finalUsd: bCheck.finalUsd,
            finalPkr: bCheck.finalPkr,
            planRestriction: bCheck.planRestriction,
            billingCycle: cycle,
            value: bCheck.value,
            type: bCheck.type,
          });
          setCheckingCoupon(false);
          return;
        } catch (bErr) {
          setAppliedCoupon(null);
          setCouponError(bErr instanceof Error ? bErr.message : 'Invalid promo code.');
          setCheckingCoupon(false);
          return;
        }
      }
      setAppliedCoupon(null);
      setCouponError(err instanceof Error ? err.message : 'Invalid promo code.');
    } finally {
      setCheckingCoupon(false);
    }
  };

  const selectPlan = async (planId: PlanTier) => {
    if (!user) {
      onNavigate({ page: 'auth', mode: 'register' });
      return;
    }
    setBusy(planId);
    setMsg('');
    setCouponError('');
    try {
      if (planId === 'free') {
        const res = await api.changeSubscription('free', cycle);
        onUserUpdate(res.user);
        setMsgTone('info');
        setMsg(res.note);
      } else {
        const res = await api.createPaymentIntent(planId, cycle, couponInput.trim() || undefined);
        if (res.activated && res.user) {
          onUserUpdate(res.user);
          setAppliedCoupon(null);
          setCouponInput('');
          setMsgTone('success');
          setMsg(
            `Coupon ${res.order.couponCode || ''} applied! Your AAHORA ${planId.toUpperCase()} (${cycle}) free trial is now active — no payment required.`
          );
        } else {
          setCheckoutOrder(res.order);
          setPaymentAccount(res.paymentAccount);
        }
      }
    } catch (err) {
      setMsgTone('error');
      setMsg(err instanceof Error ? err.message : 'Unable to start checkout.');
    } finally {
      setBusy('');
    }
  };

  const pkrRate = paymentAccount?.pkrPerUsd || 278;

  return (
    <div className="max-w-[1280px] mx-auto px-6 py-16 space-y-14 aa-animate-in">
      <div className="text-center max-w-2xl mx-auto">
        <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-[-0.025em] text-[var(--aa-text)]">
          Pricing built for creators and teams
        </h1>
        <p className="mt-3 text-sm sm:text-base text-[var(--aa-muted)] leading-relaxed">
          Start free with essential tools. Upgrade in minutes via NayaPay, Raast, JazzCash, EasyPaisa, or bank transfer with automated TID verification.
        </p>
        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          <Tabs
            variant="segmented"
            value={cycle}
            onChange={(v) => setCycle(v as 'monthly' | 'annual')}
            ariaLabel="Billing cycle"
            items={[
              { id: 'monthly', label: 'Monthly' },
              { id: 'annual', label: 'Annual · 2 months free' },
            ]}
          />
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleApplyCoupon('pro');
            }}
            className="flex items-center gap-1.5"
          >
            <input
              value={couponInput}
              onChange={(e) => {
                setCouponInput(e.target.value.toUpperCase());
                setAppliedCoupon(null);
                setCouponError('');
              }}
              placeholder="Promo code"
              maxLength={32}
              className="aa-field h-9.5 px-3.5 rounded-lg text-xs font-mono uppercase w-40"
            />
            <Button
              type="submit"
              variant="secondary"
              size="sm"
              loading={checkingCoupon}
              disabled={!couponInput.trim()}
            >
              Apply
            </Button>
          </form>
        </div>

        {couponError && (
          <p className="mt-3 text-xs text-rose-500 font-medium">{couponError}</p>
        )}
        {appliedCoupon && (
          <p className="mt-3 text-xs text-emerald-600 dark:text-emerald-400 font-medium">
            {appliedCoupon.isFree
              ? `${appliedCoupon.code} applied — 100% Free Trial ($0.00 / Rs. 0). Select your plan below to activate instantly.`
              : `${appliedCoupon.code} applied — ${
                  appliedCoupon.type === 'percentage'
                    ? `${appliedCoupon.value}% OFF`
                    : `$${appliedCoupon.value} USD OFF`
                } (Rs. ${appliedCoupon.finalPkr.toLocaleString()} due after discount).`}
          </p>
        )}
      </div>

      {msg && (
        <div
          className={`max-w-2xl mx-auto px-4 py-3 rounded-lg border text-xs text-center ${
            msgTone === 'success'
              ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-medium'
              : msgTone === 'error'
                ? 'border-rose-500/35 bg-rose-500/10 text-rose-600 dark:text-rose-300'
                : 'border-[var(--aa-primary)]/30 bg-[var(--aa-primary)]/10 text-[var(--aa-text)]'
          }`}
        >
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
              className={`p-7 sm:p-8 rounded-2xl flex flex-col justify-between ${
                highlight ? 'aa-card-featured' : 'aa-card'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-[var(--aa-muted)]">{p.audience}</span>
                  {highlight && (
                    <span className="font-medium text-[var(--aa-primary)]">Recommended</span>
                  )}
                </div>
                <h2 className="font-display text-2xl font-semibold text-[var(--aa-text)] mt-2">
                  {p.name}
                </h2>
                <div className="mt-5 flex items-baseline gap-2 flex-wrap">
                  <span className="font-display text-4xl font-bold tabular-nums text-[var(--aa-text)] tracking-tight">
                    ${displayPrice.toFixed(displayPrice === 0 ? 0 : 2)}
                  </span>
                  <span className="text-xs text-[var(--aa-subtle)]">
                    / {cycle === 'monthly' ? 'month' : 'year'}
                  </span>
                  {displayPrice > 0 && (
                    <span className="text-xs font-mono text-[var(--aa-primary)] ml-auto tabular-nums">
                      Rs. {approxPkr.toLocaleString()}
                    </span>
                  )}
                </div>
                <div className="mt-5 pt-4 border-t border-[var(--aa-border)] grid grid-cols-3 gap-2 text-xs tabular-nums">
                  <div>
                    <div className="font-semibold text-[var(--aa-text)] font-mono">
                      {p.dailyOperations}
                    </div>
                    <div className="text-[var(--aa-subtle)] mt-0.5">ops/day</div>
                  </div>
                  <div>
                    <div className="font-semibold text-[var(--aa-text)] font-mono">
                      {p.maxUploadMb} MB
                    </div>
                    <div className="text-[var(--aa-subtle)] mt-0.5">max file</div>
                  </div>
                  <div>
                    <div className="font-semibold text-[var(--aa-text)] font-mono">
                      {p.batchLimit}
                    </div>
                    <div className="text-[var(--aa-subtle)] mt-0.5">batch</div>
                  </div>
                </div>
                <ul className="mt-6 space-y-2.5 text-sm text-[var(--aa-muted)]">
                  {p.features.map((f) => (
                    <li key={f} className="flex items-start gap-2.5">
                      <Check className="w-4 h-4 text-[var(--aa-primary)] shrink-0 mt-0.5" />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <Button
                variant={highlight ? 'primary' : 'secondary'}
                size="lg"
                disabled={isCurrent && user?.billingCycle === cycle}
                loading={busy === p.id}
                onClick={() => selectPlan(p.id)}
                className="mt-8 w-full"
              >
                {isCurrent && user?.billingCycle === cycle
                  ? 'Current plan'
                  : p.id === 'free'
                    ? 'Switch to Free'
                    : appliedCoupon?.isFree &&
                        (appliedCoupon.planRestriction === 'all' || appliedCoupon.planRestriction === p.id)
                      ? `Activate ${p.name} Free Trial`
                      : `Pay & activate ${p.name}`}
              </Button>
            </div>
          );
        })}
      </div>

      {/* Clean Enterprise Comparison Table */}
      <DataTableShell>
        <DataThead>
          <tr>
            <DataTh>Resource quota</DataTh>
            {plans.map((p) => (
              <DataTh key={p.id} className="text-right">
                {p.name}
              </DataTh>
            ))}
          </tr>
        </DataThead>
        <tbody className="tabular-nums">
          <DataTr>
            <DataTd className="text-[var(--aa-muted)]">Daily operations</DataTd>
            {plans.map((p) => (
              <DataTd key={p.id} className="text-right font-mono">
                {p.dailyOperations}
              </DataTd>
            ))}
          </DataTr>
          <DataTr>
            <DataTd className="text-[var(--aa-muted)]">Max file upload size</DataTd>
            {plans.map((p) => (
              <DataTd key={p.id} className="text-right font-mono">
                {p.maxUploadMb} MB
              </DataTd>
            ))}
          </DataTr>
          <DataTr>
            <DataTd className="text-[var(--aa-muted)]">Batch job limit</DataTd>
            {plans.map((p) => (
              <DataTd key={p.id} className="text-right font-mono">
                {p.batchLimit} files
              </DataTd>
            ))}
          </DataTr>
        </tbody>
      </DataTableShell>

      {checkoutOrder && paymentAccount && (
        <PaymentCheckoutModal
          order={checkoutOrder}
          paymentAccount={paymentAccount}
          onOrderUpdate={setCheckoutOrder}
          onUserUpdate={onUserUpdate}
          onClose={() => setCheckoutOrder(null)}
          onNavigate={onNavigate}
        />
      )}
    </div>
  );
}

// === AUTH VIEW (With Strict Real-Time Email OTP Verification & Google OAuth) ===
export function AuthView({
  mode,
  registrationOpen = true,
  redirectTo = '/#/dashboard/overview',
  initialError = '',
  contactEmail = 'aahora@ahsanali.bond',
  onAuthSuccess,
  onNavigate,
}: {
  mode: 'login' | 'register' | 'forgot';
  registrationOpen?: boolean;
  redirectTo?: string;
  initialError?: string;
  contactEmail?: string;
  onAuthSuccess: (token: string, user: UserProfile, redirectTo?: string) => void;
  onNavigate: (r: AppRoute) => void;
}) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [challengeId, setChallengeId] = useState('');
  const [otp, setOtp] = useState('');
  const [cooldownSec, setCooldownSec] = useState(0);
  const [expirySec, setExpirySec] = useState(0);
  const [error, setError] = useState(initialError);
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setChallengeId('');
    setOtp('');
    setError(initialError || '');
    setInfo('');
    setCooldownSec(0);
    setExpirySec(0);
  }, [mode, initialError]);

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
      const supportEmail = contactEmail.trim() || 'aahora@ahsanali.bond';
      setInfo(`Please reach out via the Contact page or email ${supportEmail} to request a password reset.`);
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
        onAuthSuccess(res.token, res.user, redirectTo);
      } else {
        const res = await api.login({ email, password });
        onAuthSuccess(res.token, res.user, redirectTo);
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
    <div className="max-w-md mx-auto px-6 py-20 aa-animate-in">
      <div className="aa-card p-8 rounded-2xl space-y-6">
        <div className="flex flex-col items-center text-center">
          <BrandEmblem className="w-20 h-20 mb-4" alt="AAHORA Technologies" />
          <h1 className="font-display text-2xl font-semibold text-[var(--aa-text)]">
            {mode === 'login'
              ? 'Sign in to AAHORA'
              : mode === 'register'
                ? challengeId
                  ? 'Verify your email'
                  : 'Create your account'
                : 'Password recovery'}
          </h1>
          <p className="text-xs text-[var(--aa-muted)] mt-1.5 leading-relaxed max-w-xs">
            {mode === 'login'
              ? 'Access saved projects, favorites, usage history, and billing.'
              : mode === 'register'
                ? challengeId
                  ? `Enter the 6-digit code sent to ${email} to activate your account.`
                  : 'Real-time email verification protects your account from unauthorized signups.'
                : 'Guidance for recovering access to your AAHORA account.'}
          </p>
        </div>

        {mode === 'register' && !registrationOpen ? (
          <div className="p-4 rounded-xl border border-amber-500/30 bg-amber-500/10 text-xs text-amber-800 dark:text-amber-200 text-center space-y-1.5">
            <div className="font-semibold">Registrations temporarily paused</div>
            <p className="opacity-85">New account signups have been paused by the platform administrator.</p>
          </div>
        ) : (
          <div className="space-y-4">
            {(mode === 'login' || (mode === 'register' && !challengeId)) && (
              <>
                <GoogleSignInButton
                  mode={mode === 'register' ? 'register' : 'login'}
                  redirectTo={redirectTo}
                  disabled={busy}
                  onSuccess={(googleUser, target) => onAuthSuccess('', googleUser, target || redirectTo)}
                  onError={(msg) => {
                    setInfo('');
                    setError(msg);
                  }}
                />
                <div className="relative flex items-center py-0.5">
                  <div className="flex-1 h-px bg-[var(--aa-border)]" />
                  <span className="px-3 text-[11px] font-medium text-[var(--aa-subtle)]">
                    or continue with email
                  </span>
                  <div className="flex-1 h-px bg-[var(--aa-border)]" />
                </div>
              </>
            )}

            <form onSubmit={submit} className="space-y-4">
              {mode === 'register' && challengeId ? (
                <>
                  <div className="px-3.5 py-2.5 rounded-lg bg-[var(--aa-bg-secondary)] border border-[var(--aa-border)] flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-2 text-[var(--aa-text)] truncate">
                      <MailCheck className="w-4 h-4 text-[var(--aa-primary)] shrink-0" />
                      <span className="truncate">{email}</span>
                    </span>
                    <span className="font-mono text-[var(--aa-muted)] tabular-nums shrink-0 ml-2">
                      {expirySec > 0 ? formatTimer(expirySec) : 'Expired'}
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-[var(--aa-muted)] block">
                      6-digit verification code
                    </label>
                    <input
                      required
                      inputMode="numeric"
                      pattern="\d{6}"
                      maxLength={6}
                      autoFocus
                      value={otp}
                      onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="000000"
                      className="aa-field w-full h-12 px-3 rounded-lg text-center font-mono text-xl tracking-[0.45em]"
                    />
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <button
                      type="button"
                      disabled={cooldownSec > 0 || busy}
                      onClick={handleResend}
                      className="text-[var(--aa-primary)] hover:underline disabled:opacity-50 cursor-pointer"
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
                      className="text-[var(--aa-muted)] hover:text-[var(--aa-text)] cursor-pointer"
                    >
                      Change email
                    </button>
                  </div>
                </>
              ) : (
                <>
                  {mode === 'register' && (
                    <Input
                      label="Full name"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Ahsan Ali"
                      leftIcon={<User className="w-4 h-4" />}
                    />
                  )}
                  <Input
                    label="Email address"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    leftIcon={<Mail className="w-4 h-4" />}
                  />
                  {mode !== 'forgot' && (
                    <PasswordInput
                      label="Password"
                      required
                      minLength={mode === 'register' ? 8 : 1}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={mode === 'register' ? 'Minimum 8 characters' : 'Enter password'}
                    />
                  )}
                </>
              )}

              {error && (
                <div className="px-3.5 py-2.5 rounded-lg bg-rose-500/10 border border-rose-500/25 text-rose-700 dark:text-rose-300 text-xs">
                  {error}
                </div>
              )}
              {info && (
                <div className="px-3.5 py-2.5 rounded-lg bg-[var(--aa-primary)]/10 border border-[var(--aa-primary)]/25 text-[var(--aa-text)] text-xs">
                  {info}
                </div>
              )}

              <Button type="submit" variant="primary" size="lg" loading={busy} className="w-full">
                {mode === 'login'
                  ? 'Sign in'
                  : mode === 'register'
                    ? challengeId
                      ? 'Verify & create account'
                      : 'Send verification code'
                    : 'Request guidance'}
              </Button>
            </form>
          </div>
        )}

        <div className="pt-4 border-t border-[var(--aa-border)] flex items-center justify-between text-xs text-[var(--aa-muted)]">
          {mode === 'login' ? (
            <>
              <button
                type="button"
                onClick={() => onNavigate({ page: 'auth', mode: 'register' })}
                className="text-[var(--aa-primary)] hover:underline font-medium cursor-pointer"
              >
                Create account
              </button>
              <button
                type="button"
                onClick={() => onNavigate({ page: 'auth', mode: 'forgot' })}
                className="hover:text-[var(--aa-text)] hover:underline cursor-pointer"
              >
                Forgot password?
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate({ page: 'auth', mode: 'login' })}
              className="text-[var(--aa-primary)] hover:underline font-medium cursor-pointer"
            >
              Back to sign in
            </button>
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
      <div className="aa-card p-12 rounded-2xl text-center max-w-lg mx-auto my-12 space-y-4">
        <h1 className="font-display text-2xl font-semibold text-[var(--aa-text)]">
          Sign in to view your dashboard
        </h1>
        <p className="text-sm text-[var(--aa-muted)]">
          Save projects, track recent tools, manage subscriptions, and sync favorites.
        </p>
        <div className="pt-2 flex justify-center gap-3">
          <Button variant="primary" size="md" onClick={() => onNavigate({ page: 'auth', mode: 'login' })}>
            Sign in
          </Button>
          <Button variant="secondary" size="md" onClick={() => onNavigate({ page: 'auth', mode: 'register' })}>
            Create account
          </Button>
        </div>
      </div>
    );
  }

  const activePlan = plans.find((p) => p.id === user.plan) || plans[0];
  const hasPassword = user.hasPassword !== false;

  return (
    <div className="space-y-6 aa-animate-in">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          {user.avatarUrl ? (
            <img
              src={user.avatarUrl}
              alt={user.name}
              referrerPolicy="no-referrer"
              className="w-11 h-11 rounded-full object-cover border border-[var(--aa-border-strong)] shrink-0"
            />
          ) : (
            <div className="w-11 h-11 rounded-full bg-[var(--aa-primary)]/15 text-[var(--aa-primary)] flex items-center justify-center font-display font-semibold text-base shrink-0">
              {user.name.slice(0, 1).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--aa-text)] truncate">
              Welcome, {user.name}
            </h1>
            <div className="text-xs text-[var(--aa-muted)] mt-1 truncate">
              {user.email} · {user.plan.toUpperCase()} plan · {user.billingCycle}
              {user.googleLinked ? ' · Google linked' : ''}
            </div>
          </div>
        </div>
        <Button
          variant="secondary"
          size="sm"
          leftIcon={<LogOut className="w-3.5 h-3.5" />}
          onClick={onLogout}
        >
          Sign out
        </Button>
      </div>

      <Tabs
        variant="underline"
        value={tab}
        onChange={setTab}
        ariaLabel="Dashboard sections"
        items={[
          { id: 'overview', label: 'Overview' },
          { id: 'projects', label: 'Projects', count: projects.length },
          { id: 'history', label: 'History', count: usage.length },
          { id: 'favorites', label: 'Favorites', count: user.favorites.length },
          { id: 'billing', label: 'Billing' },
          { id: 'settings', label: 'Settings' },
        ]}
      />

      {feedback && (
        <div className="px-4 py-2.5 rounded-lg border border-[var(--aa-primary)]/30 bg-[var(--aa-primary)]/10 text-xs text-[var(--aa-text)]">
          {feedback}
        </div>
      )}

      {tab === 'overview' && (
        <div className="space-y-8">
          {/* Open Hairline KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 border-y border-[var(--aa-border)] divide-y lg:divide-y-0 lg:divide-x divide-[var(--aa-border)]">
            <div className="py-5 pr-4 lg:px-5 lg:first:pl-0">
              <div className="text-xs text-[var(--aa-muted)]">Current plan</div>
              <div className="font-display text-2xl font-semibold capitalize text-[var(--aa-text)] mt-1">
                {user.plan}
              </div>
            </div>
            <div className="py-5 pl-4 lg:px-5">
              <div className="text-xs text-[var(--aa-muted)]">Saved projects</div>
              <div className="font-display text-2xl font-semibold tabular-nums text-[var(--aa-text)] mt-1">
                {projects.length}
              </div>
            </div>
            <div className="py-5 pr-4 lg:px-5">
              <div className="text-xs text-[var(--aa-muted)]">Recorded runs</div>
              <div className="font-display text-2xl font-semibold tabular-nums text-[var(--aa-text)] mt-1">
                {usage.length}
              </div>
            </div>
            <div className="py-5 pl-4 lg:px-5">
              <div className="text-xs text-[var(--aa-muted)]">Favorite tools</div>
              <div className="font-display text-2xl font-semibold tabular-nums text-[var(--aa-text)] mt-1">
                {user.favorites.length}
              </div>
            </div>
          </div>

          <div className="aa-card p-6 rounded-2xl">
            <h2 className="font-display font-semibold text-sm text-[var(--aa-text)] mb-4">
              Most used tools
            </h2>
            {chartData.length === 0 ? (
              <div className="h-48 flex items-center justify-center text-xs text-[var(--aa-muted)]">
                Run tools while signed in to populate your usage chart.
              </div>
            ) : (
              <div className="h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(120,114,142,0.18)" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#A7A2B8' }} axisLine={false} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#A7A2B8' }} axisLine={false} tickLine={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--aa-surface)',
                        border: '1px solid var(--aa-border-strong)',
                        borderRadius: '10px',
                        color: 'var(--aa-text)',
                        fontSize: 12,
                      }}
                    />
                    <Bar dataKey="runs" fill="#7654F6" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'projects' && (
        <div className="rounded-xl border border-[var(--aa-border)] bg-[var(--aa-surface)] divide-y divide-[var(--aa-border)]">
          {projects.length === 0 ? (
            <div className="p-12 text-center text-sm text-[var(--aa-muted)]">
              No saved projects yet. Open any developer tool and click Save.
            </div>
          ) : (
            projects.map((p) => (
              <div key={p.id} className="px-5 py-4 flex items-center justify-between gap-4 hover:bg-[var(--aa-hover)] transition-colors">
                <div className="min-w-0">
                  <div className="font-medium text-sm text-[var(--aa-text)] truncate">{p.title}</div>
                  <div className="text-xs text-[var(--aa-subtle)] mt-0.5 tabular-nums">
                    {p.toolId} · {formatBytes(p.sizeBytes)} · {new Date(p.updatedAt).toLocaleString()}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await api.deleteProject(p.id);
                    setProjects((prev) => prev.filter((x) => x.id !== p.id));
                  }}
                  aria-label="Delete project"
                  className="p-2 text-rose-500 hover:bg-rose-500/10 rounded-lg cursor-pointer transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'history' && (
        <DataTableShell>
          <DataThead>
            <tr>
              <DataTh>Tool</DataTh>
              <DataTh>Mode</DataTh>
              <DataTh>Status</DataTh>
              <DataTh className="text-right">Time</DataTh>
            </tr>
          </DataThead>
          <tbody>
            {usage.length === 0 ? (
              <tr>
                <td colSpan={4} className="p-10 text-center text-xs text-[var(--aa-muted)]">
                  No recorded tool runs yet.
                </td>
              </tr>
            ) : (
              usage.map((u) => (
                <DataTr key={u.id}>
                  <DataTd className="font-medium text-xs">{u.toolName}</DataTd>
                  <DataTd className="capitalize text-xs text-[var(--aa-muted)]">{u.processing}</DataTd>
                  <DataTd className="text-xs capitalize text-[var(--aa-muted)]">{u.status}</DataTd>
                  <DataTd className="text-right font-mono text-xs tabular-nums text-[var(--aa-subtle)]">
                    {new Date(u.createdAt).toLocaleString()}
                  </DataTd>
                </DataTr>
              ))
            )}
          </tbody>
        </DataTableShell>
      )}

      {tab === 'favorites' && (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 border-t border-[var(--aa-border)]">
          {user.favorites.length === 0 ? (
            <div className="sm:col-span-2 lg:col-span-3 p-12 text-center text-sm text-[var(--aa-muted)] border-b border-[var(--aa-border)]">
              Save any tool in the directory to pin it here.
            </div>
          ) : (
            user.favorites.map((id) => {
              const t = TOOL_BY_ID[id];
              if (!t) return null;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() =>
                    onNavigate(
                      id === 'pdf-studio'
                        ? { page: 'pdf-studio' }
                        : id === 'humanizer-studio'
                          ? { page: 'humanizer-studio' }
                          : { page: 'tool', toolId: id }
                    )
                  }
                  className="text-left p-5 border-b border-[var(--aa-border)] hover:bg-[var(--aa-hover)] cursor-pointer transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-sm text-[var(--aa-text)]">{t.name}</span>
                    <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500 shrink-0" />
                  </div>
                  <div className="text-xs text-[var(--aa-subtle)] mt-1">{t.subcategory}</div>
                </button>
              );
            })
          )}
        </div>
      )}

      {tab === 'billing' && (
        <div className="space-y-6">
          <div className="aa-card p-6 rounded-2xl flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="text-xs text-[var(--aa-muted)]">Active subscription</div>
              <div className="font-display text-2xl font-semibold capitalize text-[var(--aa-text)] mt-0.5">
                {activePlan?.name} ({user.billingCycle})
              </div>
              <div className="text-xs text-[var(--aa-subtle)] mt-1 tabular-nums">
                {activePlan?.dailyOperations} ops/day · {activePlan?.maxUploadMb} MB max file · {activePlan?.batchLimit} batch files
              </div>
              {user.plan !== 'free' && user.planExpiresAt && (() => {
                const expMs = new Date(user.planExpiresAt).getTime();
                const daysLeft = Math.ceil((expMs - Date.now()) / 86_400_000);
                const urgent = daysLeft <= 3;
                return (
                  <div
                    className={`text-xs mt-1.5 font-medium tabular-nums ${
                      urgent ? 'text-amber-500' : 'text-[var(--aa-muted)]'
                    }`}
                  >
                    {daysLeft <= 0
                      ? 'Plan expired — switching to Free shortly'
                      : `Renews / ends on ${new Date(expMs).toLocaleDateString()} (${daysLeft} day${daysLeft === 1 ? '' : 's'} remaining)`}
                  </div>
                );
              })()}
            </div>
            <Button variant="primary" size="sm" onClick={() => onNavigate({ page: 'pricing' })}>
              Upgrade or manage plan
            </Button>
          </div>

          <DataTableShell>
            <div className="px-4 py-3 border-b border-[var(--aa-border)] text-xs font-medium text-[var(--aa-text)]">
              Payment orders &amp; verification history
            </div>
            <table className="w-full text-xs border-collapse">
              <DataThead>
                <tr>
                  <DataTh>Reference</DataTh>
                  <DataTh>Plan</DataTh>
                  <DataTh>Method</DataTh>
                  <DataTh>Amount</DataTh>
                  <DataTh>TID (Last 11)</DataTh>
                  <DataTh>Status</DataTh>
                  <DataTh className="text-right">Date</DataTh>
                </tr>
              </DataThead>
              <tbody>
                {myPayments.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-8 text-center text-[var(--aa-muted)]">
                      No payment orders yet.
                    </td>
                  </tr>
                ) : (
                  myPayments.map((o) => (
                    <DataTr key={o.id}>
                      <DataTd className="font-mono tabular-nums">{o.referenceCode}</DataTd>
                      <DataTd className="uppercase">{o.plan} ({o.billingCycle})</DataTd>
                      <DataTd className="capitalize text-[var(--aa-muted)]">{o.paymentMethod || 'nayapay'}</DataTd>
                      <DataTd className="font-mono tabular-nums">Rs. {o.amountPkr.toLocaleString()}</DataTd>
                      <DataTd className="font-mono text-[var(--aa-muted)] tabular-nums">{o.tidLast11 || o.tid || '—'}</DataTd>
                      <DataTd>
                        <span
                          className={`text-xs font-medium capitalize ${
                            o.status === 'verified'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : o.status === 'rejected' || o.status === 'refunded'
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-amber-600 dark:text-amber-300'
                          }`}
                        >
                          {o.status.replace('_', ' ')}
                        </span>
                      </DataTd>
                      <DataTd className="text-right font-mono tabular-nums text-[var(--aa-subtle)]">
                        {new Date(o.createdAt).toLocaleDateString()}
                      </DataTd>
                    </DataTr>
                  ))
                )}
              </tbody>
            </table>
          </DataTableShell>
        </div>
      )}

      {tab === 'settings' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="aa-card p-6 rounded-2xl space-y-4">
            <h3 className="font-display font-semibold text-sm text-[var(--aa-text)]">
              Profile settings
            </h3>
            <Input
              label="Display name"
              value={profileName}
              onChange={(e) => setProfileName(e.target.value)}
              leftIcon={<User className="w-4 h-4" />}
            />
            <Button
              variant="primary"
              size="sm"
              onClick={async () => {
                try {
                  const res = await api.updateProfile(profileName);
                  onUserUpdate(res.user);
                  setFeedback('Profile updated.');
                } catch (err) {
                  setFeedback(err instanceof Error ? err.message : 'Update failed.');
                }
              }}
            >
              Save profile
            </Button>
          </div>

          <div className="aa-card p-6 rounded-2xl space-y-4">
            <h3 className="font-display font-semibold text-sm text-[var(--aa-text)]">
              {hasPassword ? 'Change password' : 'Set account password'}
            </h3>
            {!hasPassword && (
              <p className="text-xs text-[var(--aa-muted)] leading-relaxed">
                Your account uses Google Sign-In. Add a password if you also want to sign in with email and password.
              </p>
            )}
            {hasPassword && (
              <PasswordInput
                label="Current password"
                value={curPass}
                onChange={(e) => setCurPass(e.target.value)}
                placeholder="Enter current password"
              />
            )}
            <PasswordInput
              label="New password"
              value={newPass}
              onChange={(e) => setNewPass(e.target.value)}
              placeholder="Minimum 8 characters"
            />
            <Button
              variant="primary"
              size="sm"
              onClick={async () => {
                try {
                  const res = await api.changePassword(hasPassword ? curPass : undefined, newPass);
                  if (res.user) onUserUpdate(res.user);
                  setCurPass('');
                  setNewPass('');
                  setFeedback(
                    hasPassword
                      ? 'Password updated and other sessions revoked.'
                      : 'Password set. You can now sign in with Google or email & password.'
                  );
                } catch (err) {
                  setFeedback(err instanceof Error ? err.message : 'Password update failed.');
                }
              }}
            >
              {hasPassword ? 'Update password' : 'Set password'}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
