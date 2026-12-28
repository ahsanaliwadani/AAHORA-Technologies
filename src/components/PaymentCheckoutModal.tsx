import { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Landmark,
  Loader2,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Wallet,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import {
  buildDynamicRaastQrPayload,
  buildStandardRaastDynamicQrPayload,
  NAYAPAY_BENEFICIARY_IBAN,
  NAYAPAY_STATIC_RAAST_QR,
} from '../lib/emvQr';
import {
  extractDigitsLast11,
  PAYMENT_METHOD_BY_ID,
  PAYMENT_METHODS,
} from '../lib/paymentHelpers';
import type {
  AppRoute,
  PaymentMethodId,
  PaymentOrder,
  PaymentSettings,
  UserProfile,
} from '../types/toolnova';

interface PaymentCheckoutModalProps {
  order: PaymentOrder;
  paymentAccount: PaymentSettings;
  onOrderUpdate: (order: PaymentOrder) => void;
  onUserUpdate: (user: UserProfile) => void;
  onClose: () => void;
  onNavigate: (route: AppRoute) => void;
}

type CheckoutStep = 'method' | 'pay' | 'tid';
type InstructionTab = 'same-device' | 'other-device' | 'manual';

const SYNC_WINDOW_SECONDS = 120;

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function MethodIcon({ id, className = 'w-5 h-5' }: { id: PaymentMethodId; className?: string }) {
  switch (id) {
    case 'nayapay':
      return <QrCode className={className} />;
    case 'raast':
      return <Landmark className={className} />;
    case 'jazzcash':
    case 'easypaisa':
      return <Wallet className={className} />;
    case 'bank':
      return <Building2 className={className} />;
  }
}

export function PaymentCheckoutModal({
  order,
  paymentAccount,
  onOrderUpdate,
  onUserUpdate,
  onClose,
  onNavigate,
}: PaymentCheckoutModalProps) {
  const [selectedMethod, setSelectedMethod] = useState<PaymentMethodId>(
    order.paymentMethod || 'nayapay'
  );
  const [step, setStep] = useState<CheckoutStep>(
    order.status === 'rejected' ? 'tid' : order.paymentMethod ? 'pay' : 'method'
  );
  const [instructionTab, setInstructionTab] = useState<InstructionTab>('same-device');
  const [qrMode, setQrMode] = useState<'static' | 'dynamic'>('static');
  const [dynamicQrDataUrl, setDynamicQrDataUrl] = useState<string>('');
  const [qrError, setQrError] = useState(false);

  const [tidInput, setTidInput] = useState(order.tid || '');
  const [senderInput, setSenderInput] = useState(order.senderAccount || '');
  const [noteInput, setNoteInput] = useState(order.paymentNote || '');
  const [editingTidWhileWaiting, setEditingTidWhileWaiting] = useState(false);

  const [proofBusy, setProofBusy] = useState(false);
  const [proofError, setProofError] = useState('');
  const [copiedKey, setCopiedKey] = useState('');
  const [checkingNow, setCheckingNow] = useState(false);
  const [downloadFeedback, setDownloadFeedback] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);

  const iban = paymentAccount.iban || NAYAPAY_BENEFICIARY_IBAN;
  const activeMethod = PAYMENT_METHOD_BY_ID[selectedMethod];

  const dynamicPayload = useMemo(() => {
    const direct = buildStandardRaastDynamicQrPayload({
      iban,
      amountPkr: order.amountPkr,
      schemeId: '30',
    });
    return direct ?? buildDynamicRaastQrPayload(NAYAPAY_STATIC_RAAST_QR, order.amountPkr);
  }, [iban, order.amountPkr]);

  // Generate high-resolution scannable PNG with ISO 4-module quiet zone for camera & gallery scanners
  useEffect(() => {
    let active = true;
    if (!dynamicPayload) {
      setQrError(true);
      setDynamicQrDataUrl('');
      return;
    }
    setQrError(false);
    QRCode.toDataURL(dynamicPayload, {
      errorCorrectionLevel: 'M',
      margin: 4,
      width: 600,
      color: { dark: '#000000', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setDynamicQrDataUrl(url);
      })
      .catch(() => {
        if (active) {
          setQrError(true);
          setDynamicQrDataUrl('');
        }
      });
    return () => {
      active = false;
    };
  }, [dynamicPayload]);

  // Reset elapsed timer whenever a proof submission begins
  useEffect(() => {
    if (order.status !== 'submitted') {
      setElapsedSec(0);
      return;
    }
    const updatedMs = new Date(order.updatedAt).getTime();
    const initial = Number.isFinite(updatedMs)
      ? Math.max(0, Math.floor((Date.now() - updatedMs) / 1000))
      : 0;
    setElapsedSec(initial);

    const tick = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(tick);
  }, [order.status, order.updatedAt]);

  // Real-time status polling every 2s while verifying + instant check on window focus
  useEffect(() => {
    if (order.status !== 'submitted' && order.status !== 'awaiting_payment') {
      return;
    }
    const runCheck = async () => {
      try {
        const res = await api.getPaymentStatus(order.id);
        onOrderUpdate(res.order);
        if (res.order.status === 'verified') {
          onUserUpdate(res.user);
        }
      } catch {
        // Transient network issues are retried automatically on the next tick
      }
    };
    const intervalMs = order.status === 'submitted' ? 2000 : 8000;
    const poller = window.setInterval(runCheck, intervalMs);
    const onFocus = () => {
      if (document.visibilityState === 'visible') {
        void runCheck();
      }
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      window.clearInterval(poller);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [order.id, order.status, onOrderUpdate, onUserUpdate]);

  // Auto-switch manual tab when direct bank IBAN method is picked
  useEffect(() => {
    if (selectedMethod === 'bank') {
      setInstructionTab('manual');
    } else if (instructionTab === 'manual') {
      setInstructionTab('same-device');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedMethod]);

  const copyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(''), 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  const handleDownloadQr = () => {
    const useDynamic = qrMode === 'dynamic' && Boolean(dynamicQrDataUrl) && !qrError;
    const href = useDynamic ? dynamicQrDataUrl : paymentAccount.qrUrl;
    const a = document.createElement('a');
    a.href = href;
    a.download = `aahora-pay-${order.referenceCode}-${order.amountPkr}pkr.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setDownloadFeedback(true);
    window.setTimeout(() => setDownloadFeedback(false), 2400);
  };

  const handleCheckNow = async () => {
    setCheckingNow(true);
    try {
      const res = await api.getPaymentStatus(order.id);
      onOrderUpdate(res.order);
      if (res.order.status === 'verified') {
        onUserUpdate(res.user);
      }
    } catch {
      // Ignore transient error
    } finally {
      setCheckingNow(false);
    }
  };

  const submitProof = async (e: React.FormEvent) => {
    e.preventDefault();
    setProofBusy(true);
    setProofError('');
    try {
      const res = await api.submitPaymentProof({
        orderId: order.id,
        tid: tidInput.trim(),
        senderAccount: senderInput.trim(),
        note: noteInput.trim(),
        paymentMethod: selectedMethod,
      });
      onOrderUpdate(res.order);
      setEditingTidWhileWaiting(false);
      if (res.autoVerified) {
        onUserUpdate(res.user);
      }
    } catch (err) {
      setProofError(err instanceof Error ? err.message : 'Unable to submit Transaction ID.');
    } finally {
      setProofBusy(false);
    }
  };

  const enteredLast11 = extractDigitsLast11(tidInput);
  const submittedLast11 = order.tidLast11 || extractDigitsLast11(order.tid || '');
  const showDynamicQr = qrMode === 'dynamic' && Boolean(dynamicQrDataUrl) && !qrError;
  const activeQrSrc = showDynamicQr ? dynamicQrDataUrl : paymentAccount.qrUrl;
  const isVerifyingScreen = order.status === 'submitted' && !editingTidWhileWaiting;
  const isVerifiedScreen = order.status === 'verified';
  const isRejectedScreen = order.status === 'rejected' && !editingTidWhileWaiting;

  const progressIndex = isVerifiedScreen
    ? 4
    : isVerifyingScreen
      ? 3
      : step === 'tid' || editingTidWhileWaiting
        ? 2
        : step === 'pay'
          ? 1
          : 0;

  const syncRemaining = Math.max(0, SYNC_WINDOW_SECONDS - elapsedSec);
  const syncProgressPct = Math.min(100, Math.round((elapsedSec / SYNC_WINDOW_SECONDS) * 100));

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="AAHORA Payment Checkout"
    >
      <div
        className="aa-popover-in w-full max-w-3xl rounded-2xl my-4 overflow-hidden bg-[#151222] border border-white/[0.1]"
        style={{ boxShadow: '0 32px 80px -20px rgba(0,0,0,0.85)' }}
      >
        {/* Top Header */}
        <div className="px-5 sm:px-7 py-5 border-b border-white/[0.08] flex items-start justify-between gap-4 bg-[#100D1C]">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-[#A7A2B8]">
              <ShieldCheck className="w-3.5 h-3.5 text-[#A78BFA] shrink-0" />
              <span>AAHORA Secure Checkout</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-[#F8F7FF] tabular-nums">{order.referenceCode}</span>
            </div>
            <h3 className="font-display text-xl sm:text-2xl font-semibold text-[#F8F7FF] mt-1">
              {isVerifiedScreen
                ? `${order.plan.toUpperCase()} Plan Activated`
                : isVerifyingScreen
                  ? 'Verifying Your Payment'
                  : `Upgrade to ${order.plan.toUpperCase()} (${order.billingCycle})`}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8.5 h-8.5 rounded-lg inline-flex items-center justify-center hover:bg-white/[0.08] text-[#A7A2B8] hover:text-[#F8F7FF] cursor-pointer transition-colors shrink-0"
            aria-label="Close checkout"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Stepper Bar */}
        <div className="px-5 sm:px-7 py-3.5 border-b border-white/[0.06] bg-[#0D0B17]">
          <div className="grid grid-cols-4 gap-2 text-xs">
            {[
              { label: '1. Method', idx: 0 },
              { label: '2. Pay & QR', idx: 1 },
              { label: '3. Enter TID', idx: 2 },
              { label: '4. Verify', idx: 3 },
            ].map((item) => {
              const done = progressIndex > item.idx || isVerifiedScreen;
              const current = progressIndex === item.idx && !isVerifiedScreen;
              return (
                <div key={item.label} className="space-y-1.5 min-w-0">
                  <div
                    className={`h-1 rounded-full transition-colors ${
                      done
                        ? 'bg-emerald-500'
                        : current
                          ? 'bg-[#7654F6]'
                          : 'bg-white/[0.1]'
                    }`}
                  />
                  <div
                    className={`truncate font-medium whitespace-nowrap ${
                      done
                        ? 'text-emerald-400'
                        : current
                          ? 'text-white'
                          : 'text-slate-500'
                    }`}
                  >
                    {item.label}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Content Body */}
        <div className="p-5 sm:p-7 space-y-6">
          {/* === VERIFIED SUCCESS SCREEN === */}
          {isVerifiedScreen && (
            <div className="space-y-6 text-center py-2">
              <div className="w-16 h-16 rounded-2xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-9 h-9 text-emerald-400" />
              </div>
              <div className="space-y-2 max-w-md mx-auto">
                <h4 className="font-display text-2xl font-bold text-white">
                  Payment Verified Successfully
                </h4>
                <p className="text-sm text-slate-300 leading-relaxed">
                  Your <span className="font-semibold text-white uppercase">{order.plan}</span> ({order.billingCycle}) subscription is now live with all increased daily limits, file sizes, and batch exports unlocked.
                </p>
              </div>

              <div className="max-w-lg mx-auto rounded-2xl bg-[#0A0D18] border border-white/[0.08] divide-y divide-white/[0.06] text-sm text-left">
                <div className="px-4 py-3 flex items-center justify-between gap-4">
                  <span className="text-slate-400">Order Reference</span>
                  <span className="font-mono font-semibold text-white tabular-nums">{order.referenceCode}</span>
                </div>
                <div className="px-4 py-3 flex items-center justify-between gap-4">
                  <span className="text-slate-400">Amount Paid</span>
                  <span className="font-mono font-semibold text-emerald-400 tabular-nums">
                    Rs. {order.amountPkr.toLocaleString()} (${order.amountUsd.toFixed(2)})
                  </span>
                </div>
                <div className="px-4 py-3 flex items-center justify-between gap-4">
                  <span className="text-slate-400">Transaction ID</span>
                  <span className="font-mono text-white truncate">{order.tid || 'Matched'}</span>
                </div>
                {submittedLast11 && (
                  <div className="px-4 py-3 flex items-center justify-between gap-4">
                    <span className="text-slate-400">Matched Last 11 Digits</span>
                    <span className="font-mono text-[#A78BFA] tabular-nums">{submittedLast11}</span>
                  </div>
                )}
                <div className="px-4 py-3 flex items-center justify-between gap-4">
                  <span className="text-slate-400">Verification</span>
                  <span className="text-slate-200">
                    {order.verifiedBy === 'admin' ? 'Verified by Billing Team' : 'Instant Gateway Verification'}
                  </span>
                </div>
                {order.verifiedAt && (
                  <div className="px-4 py-3 flex items-center justify-between gap-4">
                    <span className="text-slate-400">Confirmed At</span>
                    <span className="font-mono text-xs text-slate-300 tabular-nums">
                      {new Date(order.verifiedAt).toLocaleString()}
                    </span>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap justify-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onNavigate({ page: 'dashboard', tab: 'billing' });
                  }}
                  className="aa-btn-primary px-6 py-2.5 rounded-xl text-sm font-semibold cursor-pointer whitespace-nowrap shrink-0"
                >
                  Open Billing Dashboard
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onNavigate({ page: 'tools', category: 'all' });
                  }}
                  className="aa-btn-secondary px-5 py-2.5 rounded-xl text-sm font-medium cursor-pointer whitespace-nowrap shrink-0"
                >
                  Start Using Tools
                </button>
              </div>
            </div>
          )}

          {/* === REJECTED SCREEN === */}
          {isRejectedScreen && (
            <div className="space-y-5 text-center py-4">
              <div className="w-14 h-14 rounded-2xl bg-red-500/15 border border-red-500/35 flex items-center justify-center mx-auto">
                <AlertCircle className="w-7 h-7 text-red-400" />
              </div>
              <div className="space-y-1.5 max-w-md mx-auto">
                <h4 className="font-display text-xl font-bold text-white">
                  Verification Could Not Be Completed
                </h4>
                <p className="text-sm text-slate-300">
                  {order.rejectionReason ||
                    'We could not match the submitted Transaction ID with an incoming payment for the exact amount.'}
                </p>
                {order.tid && (
                  <div className="text-xs text-slate-400 font-mono pt-1">
                    Submitted TID: {order.tid}
                  </div>
                )}
              </div>
              <div className="flex flex-wrap justify-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setEditingTidWhileWaiting(true);
                    setStep('tid');
                    setProofError('');
                  }}
                  className="aa-btn-primary px-6 py-2.5 rounded-xl text-sm font-semibold cursor-pointer whitespace-nowrap shrink-0"
                >
                  Re-submit Correct TID
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingTidWhileWaiting(false);
                    setStep('pay');
                  }}
                  className="aa-btn-secondary px-5 py-2.5 rounded-xl text-sm font-medium cursor-pointer whitespace-nowrap shrink-0"
                >
                  Review Payment Details
                </button>
              </div>
            </div>
          )}

          {/* === LIVE VERIFYING TIMER SCREEN === */}
          {isVerifyingScreen && (
            <div className="space-y-6">
              <div className="text-center space-y-4 pt-1">
                <div className="relative w-20 h-20 mx-auto flex items-center justify-center">
                  <div className="absolute inset-0 rounded-full border-4 border-white/[0.08]" />
                  <div className="absolute inset-0 rounded-full border-4 border-transparent border-t-[#7654F6] border-r-[#A78BFA] animate-spin" />
                  <span className="font-mono text-sm font-bold text-white tabular-nums">
                    {formatClock(elapsedSec)}
                  </span>
                </div>

                <div className="space-y-1.5 max-w-lg mx-auto">
                  <h4 className="font-display text-xl font-bold text-white">
                    Verifying Transaction Reference
                  </h4>
                  <p className="text-sm text-slate-300 leading-relaxed">
                    Our secure payment gateway is confirming your transaction reference in real time. Most transfers verify automatically within 15–60 seconds, and this screen will unlock your plan the moment it clears.
                  </p>
                </div>
              </div>

              {/* Auto-Sync Window Bar */}
              <div className="max-w-lg mx-auto space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-[#A78BFA]" />
                    <span>Auto-verification window</span>
                  </span>
                  <span className="font-mono tabular-nums text-slate-200">
                    {syncRemaining > 0
                      ? `Est. check window: ${formatClock(syncRemaining)}`
                      : 'Still monitoring automatically'}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-white/[0.08] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#7654F6] to-[#38BDF8] transition-[width] duration-700"
                    style={{ width: `${syncRemaining > 0 ? Math.max(6, syncProgressPct) : 100}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span>Real-time verification active</span>
                  <span>
                    {syncRemaining > 0
                      ? 'Keep this window open for instant confirmation'
                      : 'You can safely close — activation continues in background'}
                  </span>
                </div>
              </div>

              {/* Verification Details Summary */}
              <div className="max-w-lg mx-auto rounded-2xl bg-[#0A0D18] border border-white/[0.08] divide-y divide-white/[0.06] text-xs sm:text-sm">
                <div className="px-4 py-3 flex items-center justify-between gap-4">
                  <span className="text-slate-400">Order Reference</span>
                  <span className="font-mono font-semibold text-white tabular-nums">{order.referenceCode}</span>
                </div>
                <div className="px-4 py-3 flex items-center justify-between gap-4">
                  <span className="text-slate-400">Amount Expected</span>
                  <span className="font-mono font-semibold text-[#38BDF8] tabular-nums">
                    Rs. {order.amountPkr.toLocaleString()}
                  </span>
                </div>
                <div className="px-4 py-3 flex items-center justify-between gap-4">
                  <span className="text-slate-400">Submitted TID</span>
                  <span className="font-mono text-white truncate">{order.tid}</span>
                </div>
                <div className="px-4 py-3 flex items-center justify-between gap-4">
                  <span className="text-slate-400">Matching Tail (Last 11 Digits)</span>
                  <span className="font-mono font-semibold text-[#A78BFA] tabular-nums">
                    {submittedLast11 || 'Full TID match'}
                  </span>
                </div>
                <div className="px-4 py-3 flex items-center justify-between gap-4">
                  <span className="text-slate-400">Payment Method</span>
                  <span className="text-slate-200">{activeMethod.name}</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                <button
                  type="button"
                  disabled={checkingNow}
                  onClick={handleCheckNow}
                  className="aa-btn-primary inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0"
                >
                  <RefreshCw className={`w-4 h-4 ${checkingNow ? 'animate-spin' : ''}`} />
                  {checkingNow ? 'Checking...' : 'Check Status Now'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTidInput(order.tid || '');
                    setEditingTidWhileWaiting(true);
                    setStep('tid');
                  }}
                  className="aa-btn-secondary px-4 py-2.5 rounded-xl text-sm font-medium cursor-pointer whitespace-nowrap shrink-0"
                >
                  Update TID
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onNavigate({ page: 'dashboard', tab: 'billing' });
                  }}
                  className="px-4 py-2.5 rounded-xl text-sm text-slate-400 hover:text-white cursor-pointer whitespace-nowrap shrink-0"
                >
                  Continue in Background
                </button>
              </div>
            </div>
          )}

          {/* === STEP 1: CHOOSE PAYMENT METHOD === */}
          {!isVerifiedScreen && !isVerifyingScreen && !isRejectedScreen && step === 'method' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/[0.06]">
                <div>
                  <h4 className="font-display text-lg font-bold text-white">
                    Choose your payment method
                  </h4>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Select how you want to send payment. All methods support fast automated verification.
                  </p>
                </div>
                <div className="text-right tabular-nums">
                  <div className="text-xs text-slate-400">Total Due</div>
                  <div className="font-display text-xl font-bold text-[#38BDF8]">
                    Rs. {order.amountPkr.toLocaleString()}
                  </div>
                  <div className="text-[11px] text-slate-500">${order.amountUsd.toFixed(2)} USD</div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {PAYMENT_METHODS.map((m) => {
                  const active = selectedMethod === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setSelectedMethod(m.id)}
                      className={`text-left p-4 rounded-2xl border transition-all cursor-pointer flex items-start gap-3.5 ${
                        active
                          ? 'bg-[#7654F6]/14 border-[#7654F6]/70 shadow-[0_0_0_1px_rgba(118,84,246,0.3)]'
                          : 'bg-[#0A0D18] border-white/[0.08] hover:border-white/[0.22]'
                      } ${m.id === 'nayapay' ? 'sm:col-span-2' : ''}`}
                    >
                      <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                          active
                            ? 'bg-[#7654F6] text-white border-[#A78BFA]/40'
                            : 'bg-white/[0.04] text-slate-300 border-white/[0.08]'
                        }`}
                      >
                        <MethodIcon id={m.id} className="w-5 h-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-sm text-white">{m.name}</span>
                          <span className="text-[11px] text-slate-400">
                            {m.badge} · {m.speed}
                          </span>
                        </div>
                        <p className="text-xs text-slate-400 mt-1 leading-relaxed">{m.summary}</p>
                      </div>
                      <div
                        className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 mt-0.5 ${
                          active ? 'border-[#A78BFA] bg-[#7654F6]' : 'border-white/[0.2]'
                        }`}
                      >
                        {active && <Check className="w-3 h-3 text-white" />}
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between gap-3 pt-2 border-t border-white/[0.06]">
                <span className="text-xs text-slate-500">
                  Selected: <span className="text-slate-200 font-medium">{activeMethod.name}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setStep('pay')}
                  className="aa-btn-primary inline-flex items-center gap-2 px-6 py-2.5 rounded-xl text-sm font-semibold cursor-pointer whitespace-nowrap shrink-0"
                >
                  Continue to Payment
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* === STEP 2: QR CODE, DETAILS & ENGLISH INSTRUCTIONS === */}
          {!isVerifiedScreen && !isVerifyingScreen && !isRejectedScreen && step === 'pay' && (
            <div className="space-y-5">
              {/* Order Amount Summary Bar */}
              <div className="p-4 rounded-2xl bg-[#0A0D18] border border-white/[0.08] flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-0.5">
                  <div className="text-xs text-slate-400">
                    {activeMethod.name} · Exact amount to transfer
                  </div>
                  <div className="flex items-baseline gap-2.5">
                    <span className="font-display text-2xl font-bold text-[#38BDF8] tabular-nums">
                      Rs. {order.amountPkr.toLocaleString()}
                    </span>
                    <span className="text-xs text-slate-400 font-mono tabular-nums">
                      (${order.amountUsd.toFixed(2)} USD)
                    </span>
                    {order.couponCode && (
                      <span className="text-xs text-emerald-400">
                        Coupon {order.couponCode} applied
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => copyText('amt', String(order.amountPkr))}
                    className="aa-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {copiedKey === 'amt' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    {copiedKey === 'amt' ? 'Copied' : 'Copy Amount'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setStep('method')}
                    className="px-3 py-2 rounded-lg text-xs text-slate-400 hover:text-white cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Change Method
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-start">
                {/* Left Column: Pre-filled Raast QR + Download */}
                <div className="p-4 rounded-2xl bg-[#0A0D18] border border-white/[0.08] flex flex-col items-center text-center space-y-3.5">
                  {dynamicPayload && !qrError && (
                    <div className="inline-flex p-1 rounded-xl bg-white/[0.04] border border-white/[0.08] text-xs w-full">
                      <button
                        type="button"
                        onClick={() => setQrMode('static')}
                        className={`flex-1 py-1.5 px-2 rounded-lg font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          qrMode === 'static'
                            ? 'bg-[#7654F6] text-white'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        Official QR (Recommended)
                      </button>
                      <button
                        type="button"
                        onClick={() => setQrMode('dynamic')}
                        className={`flex-1 py-1.5 px-2 rounded-lg font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          qrMode === 'dynamic'
                            ? 'bg-[#7654F6] text-white'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        Raast Amount (Beta)
                      </button>
                    </div>
                  )}

                  <div className="bg-white p-3 rounded-2xl shadow-lg">
                    <img
                      src={activeQrSrc}
                      alt={
                        showDynamicQr
                          ? `Raast QR code with Rs. ${order.amountPkr}`
                          : 'Official NayaPay QR code for Ahsan Ali'
                      }
                      className="w-52 h-52 object-contain block"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="text-xs font-semibold text-white">
                      {showDynamicQr
                        ? `Experimental Raast QR — Rs. ${order.amountPkr.toLocaleString()}`
                        : `Official NayaPay QR — send exact Rs. ${order.amountPkr.toLocaleString()}`}
                    </div>
                    <p className="text-[11px] text-slate-400 leading-relaxed">
                      {showDynamicQr ? (
                        <>
                          Some wallets (including NayaPay) reject unsigned dynamic QRs.{' '}
                          <button
                            type="button"
                            onClick={() => setQrMode('static')}
                            className="text-[#A78BFA] hover:text-white underline underline-offset-2 cursor-pointer"
                          >
                            Switch to Official QR
                          </button>{' '}
                          if you see an error.
                        </>
                      ) : (
                        'Verified on NayaPay, JazzCash, EasyPaisa, SadaPay, and all Pakistani banking apps. Scan/upload and enter the exact PKR amount above.'
                      )}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={handleDownloadQr}
                    className="aa-btn-secondary w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-xs font-semibold cursor-pointer whitespace-nowrap"
                  >
                    {downloadFeedback ? (
                      <>
                        <Check className="w-4 h-4 text-emerald-400" />
                        QR Downloaded — Open Your Payment App
                      </>
                    ) : (
                      <>
                        <Download className="w-4 h-4" />
                        Download QR Code (PNG)
                      </>
                    )}
                  </button>
                </div>

                {/* Right Column: Account Details + Step-by-Step Guide */}
                <div className="space-y-4">
                  {/* Account Details */}
                  <div className="p-4 rounded-2xl bg-[#0A0D18] border border-white/[0.08] space-y-2.5 text-xs">
                    <div className="font-semibold text-white pb-1 border-b border-white/[0.06]">
                      Beneficiary Account Details
                    </div>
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
                        {copiedKey === 'acct' ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5 text-slate-400" />
                        )}
                      </button>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-400">NayaPay ID</span>
                      <button
                        type="button"
                        onClick={() => copyText('npid', paymentAccount.nayapayId)}
                        className="inline-flex items-center gap-1.5 font-mono text-[11px] text-slate-200 hover:text-[#38BDF8] cursor-pointer"
                      >
                        <span className="truncate max-w-[160px]">{paymentAccount.nayapayId}</span>
                        {copiedKey === 'npid' ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        ) : (
                          <Copy className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        )}
                      </button>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-400">Raast IBAN</span>
                      <button
                        type="button"
                        onClick={() => copyText('iban', iban)}
                        className="inline-flex items-center gap-1.5 font-mono text-[11px] text-slate-200 hover:text-[#38BDF8] cursor-pointer"
                      >
                        <span className="truncate max-w-[160px]">{iban}</span>
                        {copiedKey === 'iban' ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        ) : (
                          <Copy className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        )}
                      </button>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
                      <span className="text-slate-400">Reference Note</span>
                      <button
                        type="button"
                        onClick={() => copyText('ref', order.referenceCode)}
                        className="inline-flex items-center gap-1.5 font-mono font-bold text-[#A78BFA] hover:text-white cursor-pointer"
                      >
                        {order.referenceCode}
                        {copiedKey === 'ref' ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5 text-slate-400" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* How to Pay Instructions (Clean English) */}
                  <div className="p-4 rounded-2xl bg-[#0A0D18] border border-white/[0.08] space-y-3">
                    <div className="inline-flex p-1 rounded-xl bg-white/[0.04] border border-white/[0.07] text-[11px] w-full">
                      <button
                        type="button"
                        onClick={() => setInstructionTab('same-device')}
                        className={`flex-1 py-1.5 px-2 rounded-lg font-medium inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${
                          instructionTab === 'same-device'
                            ? 'bg-white/[0.12] text-white'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        <Smartphone className="w-3 h-3" />
                        Same Device
                      </button>
                      <button
                        type="button"
                        onClick={() => setInstructionTab('other-device')}
                        className={`flex-1 py-1.5 px-2 rounded-lg font-medium inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${
                          instructionTab === 'other-device'
                            ? 'bg-white/[0.12] text-white'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        <QrCode className="w-3 h-3" />
                        Other Device
                      </button>
                      <button
                        type="button"
                        onClick={() => setInstructionTab('manual')}
                        className={`flex-1 py-1.5 px-2 rounded-lg font-medium cursor-pointer whitespace-nowrap ${
                          instructionTab === 'manual'
                            ? 'bg-white/[0.12] text-white'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        Manual
                      </button>
                    </div>

                    {instructionTab === 'same-device' && (
                      <ol className="space-y-1.5 text-xs text-slate-300 leading-relaxed list-decimal list-inside">
                        <li>Tap <span className="text-white font-medium">Download QR Code</span> to save the image to your phone gallery.</li>
                        <li>{activeMethod.appActionHint}</li>
                        <li>Verify recipient shows <span className="text-white font-medium">{paymentAccount.accountName}</span> and amount is <span className="font-mono text-[#38BDF8]">Rs. {order.amountPkr.toLocaleString()}</span>.</li>
                        <li>Complete the payment, add <span className="font-mono text-[#A78BFA]">{order.referenceCode}</span> in the note if prompted, then copy your <span className="text-white font-medium">Transaction ID (TID)</span>.</li>
                      </ol>
                    )}

                    {instructionTab === 'other-device' && (
                      <ol className="space-y-1.5 text-xs text-slate-300 leading-relaxed list-decimal list-inside">
                        <li>Open {activeMethod.name === 'Direct IBAN Transfer' ? 'your banking app' : activeMethod.name} on your second phone.</li>
                        <li>Tap <span className="text-white font-medium">Scan QR</span> and point the camera directly at the QR code on this screen.</li>
                        <li>Confirm recipient <span className="text-white font-medium">{paymentAccount.accountName}</span> and exact amount <span className="font-mono text-[#38BDF8]">Rs. {order.amountPkr.toLocaleString()}</span>.</li>
                        <li>Send payment and copy the <span className="text-white font-medium">Transaction ID (TID)</span> from your receipt to verify below.</li>
                      </ol>
                    )}

                    {instructionTab === 'manual' && (
                      <ol className="space-y-1.5 text-xs text-slate-300 leading-relaxed list-decimal list-inside">
                        <li>Open your banking or wallet app and select <span className="text-white font-medium">Raast / IBFT / Bank Transfer</span> (select <span className="text-white font-medium">NayaPay</span> as the bank).</li>
                        <li>Paste the IBAN <span className="font-mono text-white">{iban}</span> or account <span className="font-mono text-white">{paymentAccount.accountNumber}</span>.</li>
                        <li>Confirm title shows <span className="text-white font-medium">{paymentAccount.accountName}</span> and send exactly <span className="font-mono text-[#38BDF8]">Rs. {order.amountPkr.toLocaleString()}</span>.</li>
                        <li>Copy the <span className="text-white font-medium">Transaction ID (TID / RRN / Reference)</span> from your confirmation screen.</li>
                      </ol>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/[0.06]">
                <button
                  type="button"
                  onClick={() => setStep('method')}
                  className="aa-btn-secondary inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-medium cursor-pointer whitespace-nowrap shrink-0"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Back
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setProofError('');
                    setStep('tid');
                  }}
                  className="aa-btn-primary inline-flex items-center gap-2 px-6 py-2.5 rounded-xl text-sm font-semibold cursor-pointer whitespace-nowrap shrink-0"
                >
                  I Have Sent Payment — Enter TID
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* === STEP 3: SUBMIT TRANSACTION ID (LAST-11-DIGIT MATCH) === */}
          {!isVerifiedScreen && !isVerifyingScreen && !isRejectedScreen && step === 'tid' && (
            <form onSubmit={submitProof} className="space-y-5 max-w-xl mx-auto">
              <div className="space-y-1">
                <h4 className="font-display text-lg font-bold text-white">
                  Enter your Transaction ID (TID)
                </h4>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Paste the full Transaction ID, Trx ID, RRN, or Reference Number from your receipt. Our gateway automatically verifies the <span className="text-slate-200 font-medium">last 11 numeric digits</span> against our real-time settlement network for fast, accurate activation.
                </p>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="text-xs font-medium text-slate-200 block mb-1.5">
                    Transaction ID (TID / Trx ID / RRN) *
                  </label>
                  <input
                    required
                    minLength={4}
                    maxLength={64}
                    autoFocus
                    value={tidInput}
                    onChange={(e) => setTidInput(e.target.value)}
                    placeholder="e.g. 2026122812345678901 or NP-98421044123"
                    className="aa-field w-full h-11 px-3.5 rounded-xl text-sm font-mono uppercase"
                  />
                  {tidInput.trim().length >= 4 && (
                    <div className="mt-2 px-3 py-2 rounded-lg bg-[#0A0D18] border border-white/[0.08] flex items-center justify-between gap-2 text-xs">
                      <span className="text-slate-400">
                        {enteredLast11
                          ? 'Last 11 digits used for matching:'
                          : 'Matching mode:'}
                      </span>
                      <span className="font-mono font-semibold text-[#A78BFA] tabular-nums">
                        {enteredLast11 || 'Full alphanumeric ID match'}
                      </span>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="text-xs text-slate-400 block mb-1.5">
                      Sender Name or Account (Optional)
                    </label>
                    <input
                      maxLength={80}
                      value={senderInput}
                      onChange={(e) => setSenderInput(e.target.value)}
                      placeholder="e.g. Ali Raza / 0300...1234"
                      className="aa-field w-full h-10 px-3 rounded-xl text-sm"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-slate-400 block mb-1.5">
                      Payment Note (Optional)
                    </label>
                    <input
                      maxLength={240}
                      value={noteInput}
                      onChange={(e) => setNoteInput(e.target.value)}
                      placeholder={`Ref: ${order.referenceCode}`}
                      className="aa-field w-full h-10 px-3 rounded-xl text-sm"
                    />
                  </div>
                </div>
              </div>

              {proofError && (
                <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/35 text-red-300 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{proofError}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/[0.06]">
                <button
                  type="button"
                  onClick={() => {
                    if (editingTidWhileWaiting) {
                      setEditingTidWhileWaiting(false);
                    } else {
                      setStep('pay');
                    }
                  }}
                  className="aa-btn-secondary inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-medium cursor-pointer whitespace-nowrap shrink-0"
                >
                  <ArrowLeft className="w-4 h-4" />
                  {editingTidWhileWaiting ? 'Cancel' : 'Back to QR'}
                </button>
                <button
                  type="submit"
                  disabled={proofBusy}
                  className="aa-btn-primary inline-flex items-center gap-2 px-6 py-2.5 rounded-xl text-sm font-semibold cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0"
                >
                  {proofBusy ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Submitting...
                    </>
                  ) : (
                    <>
                      Submit &amp; Verify Payment
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
