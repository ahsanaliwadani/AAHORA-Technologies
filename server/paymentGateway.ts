import crypto from 'node:crypto';
import { z } from 'zod';
import {
  extractAmountPkrFromText,
  extractDigitRuns,
  extractDigitRunsLast11,
  extractDigitsLast11,
  extractTransactionIdFromText,
  tidDigitsMatchInSequence,
} from '../src/lib/paymentHelpers.ts';
import { NAYAPAY_BENEFICIARY_IBAN } from '../src/lib/emvQr.ts';
import { normalizePaymentId, verifyHmacWebhookSignature } from './security.ts';
import type { AdminNotification, AdminTabId } from '../src/types/toolnova.ts';
import type { DataStore, StoredGmailEvent, StoredPaymentOrder } from './storeTypes.ts';

export const WEBHOOK_MAX_TIMESTAMP_SKEW_SEC = 300;
const MAX_UNIQUE_INDEX_HISTORY = 5000;

export interface PaymentUniqueIndices {
  seenGmailMessageIds: Set<string>;
  claimedTids: Set<string>;
  receivedEventTids: Set<string>;
}

export const AppsScriptWebhookPayloadSchema = z.object({
  event: z.enum(['ping', 'gmail_payment']).default('gmail_payment'),
  gmailMessageId: z.string().trim().max(180).optional(),
  from: z.string().trim().max(240).optional(),
  subject: z.string().trim().max(300).optional(),
  receivedAt: z.string().trim().max(80).optional(),
  extractedAmountPkr: z.number().nonnegative().nullable().optional(),
  extractedTid: z.string().trim().max(80).optional(),
  extractedTidLast11: z.string().trim().max(20).optional(),
  extractedReference: z.string().trim().max(40).optional(),
  extractedSender: z.string().trim().max(160).optional(),
  snippet: z.string().trim().max(4500).optional(),
});

export type AppsScriptWebhookPayload = z.infer<typeof AppsScriptWebhookPayloadSchema>;

export function getReceiverExcludeNumbersFromStore(store: DataStore): string[] {
  return [
    store.paymentSettings.accountNumber || '',
    store.paymentSettings.iban || NAYAPAY_BENEFICIARY_IBAN,
    NAYAPAY_BENEFICIARY_IBAN,
  ].filter(Boolean);
}

export function getOrderTidLast11(order: Pick<StoredPaymentOrder, 'tid' | 'tidLast11'>): string {
  return order.tidLast11 || extractDigitsLast11(order.tid || '');
}

export function pickStrongerTid(primary: string, fallback: string): string {
  const a = (primary || '').trim().toUpperCase();
  const b = (fallback || '').trim().toUpperCase();
  if (!a) return b;
  if (!b) return a;
  const digitsA = a.replace(/\D/g, '').length;
  const digitsB = b.replace(/\D/g, '').length;
  if (digitsB >= 11 && digitsA < 11) return b;
  if (digitsA >= 11 && digitsB < 11) return a;
  if (digitsB !== digitsA) return digitsB > digitsA ? b : a;
  const aHasLetters = /[A-Z]/.test(a);
  const bHasLetters = /[A-Z]/.test(b);
  if (bHasLetters && !aHasLetters) return b;
  if (aHasLetters && !bHasLetters) return a;
  return b.length > a.length ? b : a;
}

/**
 * Strictly requires a positive finite PKR amount that meets or exceeds orderAmountPkr (within Rs. 5 rounding tolerance).
 * Never approves orders when amount is null, missing, zero, or underpaid.
 */
export function doesPaymentAmountMatch(
  extractedAmountPkr: number | null | undefined,
  orderAmountPkr: number
): boolean {
  if (typeof extractedAmountPkr !== 'number' || !Number.isFinite(extractedAmountPkr) || extractedAmountPkr <= 0) {
    return false;
  }
  if (!Number.isFinite(orderAmountPkr) || orderAmountPkr <= 0) {
    return false;
  }
  return extractedAmountPkr >= orderAmountPkr - 5;
}

function pushBoundedUnique(arr: string[], value: string, maxLen = MAX_UNIQUE_INDEX_HISTORY): void {
  if (!value) return;
  if (!arr.includes(value)) {
    arr.unshift(value);
    if (arr.length > maxLen) arr.length = maxLen;
  }
}

export function createPaymentUniqueIndices(store: DataStore): PaymentUniqueIndices {
  const seenGmailMessageIds = new Set<string>();
  const claimedTids = new Set<string>();
  const receivedEventTids = new Set<string>();

  if (Array.isArray(store.seenGmailMessageIds)) {
    for (const id of store.seenGmailMessageIds) {
      if (id) seenGmailMessageIds.add(id);
    }
  }
  if (Array.isArray(store.usedPaymentTids)) {
    for (const tidKey of store.usedPaymentTids) {
      if (tidKey) claimedTids.add(tidKey);
    }
  }

  for (const evt of store.gmailEvents) {
    if (evt.matchStatus === 'ping') continue;
    if (evt.gmailMessageId) seenGmailMessageIds.add(evt.gmailMessageId);
    const normTid = normalizePaymentId(evt.extractedTid || '');
    if (normTid.length >= 4) receivedEventTids.add(normTid);
    const last11 = evt.extractedTidLast11 || extractDigitsLast11(evt.extractedTid || '');
    if (last11) receivedEventTids.add(`L11:${last11}`);
  }

  for (const order of store.paymentOrders) {
    if (order.status !== 'verified') continue;
    const normTid = normalizePaymentId(order.tid || '');
    if (normTid.length >= 4) claimedTids.add(normTid);
    const last11 = getOrderTidLast11(order);
    if (last11) claimedTids.add(`L11:${last11}`);
  }

  return { seenGmailMessageIds, claimedTids, receivedEventTids };
}

export function hasSeenGmailMessageId(
  store: DataStore,
  indices: PaymentUniqueIndices,
  gmailMessageId: string
): boolean {
  if (!gmailMessageId) return false;
  if (indices.seenGmailMessageIds.has(gmailMessageId)) return true;
  return store.gmailEvents.some((g) => g.gmailMessageId === gmailMessageId);
}

export function recordSeenGmailMessageId(
  store: DataStore,
  indices: PaymentUniqueIndices,
  gmailMessageId: string
): void {
  if (!gmailMessageId) return;
  indices.seenGmailMessageIds.add(gmailMessageId);
  if (!Array.isArray(store.seenGmailMessageIds)) {
    store.seenGmailMessageIds = [];
  }
  pushBoundedUnique(store.seenGmailMessageIds, gmailMessageId);
}

export function isTidAlreadyClaimed(
  store: DataStore,
  indices: PaymentUniqueIndices,
  excludeOrderId: string,
  tid: string,
  tidLast11: string
): boolean {
  const normalizedTid = normalizePaymentId(tid || '');
  const cleanLast11 = tidLast11 || extractDigitsLast11(tid || '');
  if (normalizedTid.length < 4 && !cleanLast11) return false;

  const existingOrderClaim = store.paymentOrders.some((o) => {
    if (o.id === excludeOrderId || o.status !== 'verified') return false;
    if (normalizedTid.length >= 4 && normalizePaymentId(o.tid) === normalizedTid) return true;
    const existingLast11 = getOrderTidLast11(o);
    return Boolean(cleanLast11 && existingLast11 && existingLast11 === cleanLast11);
  });
  if (existingOrderClaim) return true;

  // For orders not yet verified (or blank excludeOrderId), enforce persistent unique index
  const excludeOrder = excludeOrderId ? store.paymentOrders.find((o) => o.id === excludeOrderId) : undefined;
  const editingSameVerifiedOrder = Boolean(excludeOrder && excludeOrder.status === 'verified');
  if (!editingSameVerifiedOrder) {
    if (normalizedTid.length >= 4 && indices.claimedTids.has(normalizedTid)) return true;
    if (cleanLast11 && indices.claimedTids.has(`L11:${cleanLast11}`)) return true;
  }

  return false;
}

export function recordClaimedTid(
  store: DataStore,
  indices: PaymentUniqueIndices,
  tid: string,
  tidLast11: string
): void {
  const normalizedTid = normalizePaymentId(tid || '');
  const cleanLast11 = tidLast11 || extractDigitsLast11(tid || '');
  if (!Array.isArray(store.usedPaymentTids)) {
    store.usedPaymentTids = [];
  }
  if (normalizedTid.length >= 4) {
    indices.claimedTids.add(normalizedTid);
    indices.receivedEventTids.add(normalizedTid);
    pushBoundedUnique(store.usedPaymentTids, normalizedTid);
  }
  if (cleanLast11) {
    const l11Key = `L11:${cleanLast11}`;
    indices.claimedTids.add(l11Key);
    indices.receivedEventTids.add(l11Key);
    pushBoundedUnique(store.usedPaymentTids, l11Key);
  }
}

export function isTidSeenOnWebhook(
  store: DataStore,
  indices: PaymentUniqueIndices,
  tid: string,
  tidLast11: string
): boolean {
  const normalizedTid = normalizePaymentId(tid || '');
  const cleanLast11 = tidLast11 || extractDigitsLast11(tid || '');
  if (normalizedTid.length < 4 && !cleanLast11) return false;

  if (isTidAlreadyClaimed(store, indices, '', normalizedTid, cleanLast11)) return true;
  if (normalizedTid.length >= 4 && indices.receivedEventTids.has(normalizedTid)) return true;
  if (cleanLast11 && indices.receivedEventTids.has(`L11:${cleanLast11}`)) return true;

  return store.gmailEvents.some((g) => {
    if (g.matchStatus === 'ping') return false;
    if (normalizedTid.length >= 4 && normalizePaymentId(g.extractedTid || '') === normalizedTid) {
      return true;
    }
    const gLast11 = g.extractedTidLast11 || extractDigitsLast11(g.extractedTid || '');
    return Boolean(cleanLast11 && gLast11 && gLast11 === cleanLast11);
  });
}

export function recordWebhookEventTid(
  indices: PaymentUniqueIndices,
  tid: string,
  tidLast11: string
): void {
  const normalizedTid = normalizePaymentId(tid || '');
  const cleanLast11 = tidLast11 || extractDigitsLast11(tid || '');
  if (normalizedTid.length >= 4) indices.receivedEventTids.add(normalizedTid);
  if (cleanLast11) indices.receivedEventTids.add(`L11:${cleanLast11}`);
}

export function verifyWebhookHmacRequest(params: {
  timestampHeader: string;
  signatureHeader: string;
  rawBody: string;
  webhookSecret: string;
  maxSkewSec?: number;
}): { ok: true } | { ok: false; status: 401 | 503; error: string } {
  const secret = (params.webhookSecret || '').trim();
  if (!secret || secret.length < 12) {
    return {
      ok: false,
      status: 503,
      error: 'Payment webhook gateway secret is not configured on the server.',
    };
  }
  const ts = (params.timestampHeader || '').trim();
  const sig = (params.signatureHeader || '').trim();
  if (!ts || !sig) {
    return { ok: false, status: 401, error: 'Unauthorized webhook signature.' };
  }
  const valid = verifyHmacWebhookSignature(
    ts,
    params.rawBody,
    sig,
    secret,
    params.maxSkewSec ?? WEBHOOK_MAX_TIMESTAMP_SKEW_SEC
  );
  if (!valid) {
    return { ok: false, status: 401, error: 'Unauthorized webhook signature.' };
  }
  return { ok: true };
}

export function findMatchingOrderForGmailEvent(
  store: DataStore,
  indices: PaymentUniqueIndices,
  evt: {
    extractedTid: string;
    extractedTidLast11?: string;
    extractedReference: string;
    extractedAmountPkr: number | null;
    subject: string;
    snippet: string;
  }
): StoredPaymentOrder | undefined {
  // Never match/auto-approve an order without a valid positive PKR amount
  if (typeof evt.extractedAmountPkr !== 'number' || !Number.isFinite(evt.extractedAmountPkr) || evt.extractedAmountPkr <= 0) {
    return undefined;
  }

  const now = Date.now();
  const candidates = store.paymentOrders.filter(
    (o) =>
      (o.status === 'submitted' || o.status === 'awaiting_payment') &&
      new Date(o.expiresAt).getTime() > now &&
      doesPaymentAmountMatch(evt.extractedAmountPkr, o.amountPkr) &&
      !isTidAlreadyClaimed(store, indices, o.id, o.tid || evt.extractedTid, getOrderTidLast11(o) || evt.extractedTidLast11 || '')
  );

  if (candidates.length === 0) return undefined;

  const excludes = getReceiverExcludeNumbersFromStore(store);
  const normEventTid = normalizePaymentId(evt.extractedTid || '');
  const eventLast11 = extractDigitsLast11(evt.extractedTid || '') || evt.extractedTidLast11 || '';
  const combinedHaystack = `${evt.subject}\n${evt.snippet}`.toUpperCase();
  const combinedNormHaystack = normalizePaymentId(combinedHaystack);
  const bodyDigitRuns = extractDigitRuns(combinedHaystack, excludes);
  const bodyLast11Runs = new Set(extractDigitRunsLast11(combinedHaystack, excludes));
  if (eventLast11) bodyLast11Runs.add(eventLast11);
  if (evt.extractedTid) {
    const evtDigits = evt.extractedTid.replace(/\D/g, '');
    if (evtDigits.length >= 11) bodyDigitRuns.push(evtDigits);
  }
  const normEventRef = (evt.extractedReference || '').trim().toUpperCase();

  const evtAmount = evt.extractedAmountPkr;
  const sortedCandidates = [...candidates].sort((a, b) => {
    const aScore = a.status === 'submitted' ? 0 : 1;
    const bScore = b.status === 'submitted' ? 0 : 1;
    if (aScore !== bScore) return aScore - bScore;
    const aDiff = Math.abs(a.amountPkr - evtAmount);
    const bDiff = Math.abs(b.amountPkr - evtAmount);
    if (aDiff !== bDiff) return aDiff - bDiff;
    return b.updatedAt.localeCompare(a.updatedAt);
  });

  // 1. Primary: exact trailing 11 numeric digits match
  if (bodyLast11Runs.size > 0) {
    const last11Match = sortedCandidates.find((o) => {
      const oLast11 = getOrderTidLast11(o);
      return Boolean(oLast11 && bodyLast11Runs.has(oLast11));
    });
    if (last11Match) return last11Match;
  }

  // 2. Sequential 11+ digit match (matches exact digit sequence even if prefix differs or extra trailing digits exist)
  if (bodyDigitRuns.length > 0 || normEventTid.length >= 11) {
    const seqMatch = sortedCandidates.find((o) => {
      if (!o.tid) return false;
      if (evt.extractedTid && tidDigitsMatchInSequence(o.tid, evt.extractedTid)) return true;
      return bodyDigitRuns.some((run) => tidDigitsMatchInSequence(o.tid, run));
    });
    if (seqMatch) return seqMatch;
  }

  // 3. Secondary: exact / substring normalized TID match
  if (normEventTid.length >= 5) {
    const tidMatch = sortedCandidates.find((o) => {
      const orderTid = normalizePaymentId(o.tid || '');
      return (
        orderTid.length >= 5 &&
        (orderTid === normEventTid || normEventTid.includes(orderTid) || orderTid.includes(normEventTid))
      );
    });
    if (tidMatch) return tidMatch;
  }

  const bodyTidMatch = sortedCandidates.find((o) => {
    const orderTid = normalizePaymentId(o.tid || '');
    return orderTid.length >= 5 && combinedNormHaystack.includes(orderTid);
  });
  if (bodyTidMatch) return bodyTidMatch;

  // 3. Exact unique Reference Code (AAH-XXXXXX) match
  if (normEventRef) {
    const refMatch = sortedCandidates.find((o) => o.referenceCode.toUpperCase() === normEventRef);
    if (refMatch) return refMatch;
  }

  return sortedCandidates.find((o) => combinedHaystack.includes(o.referenceCode.toUpperCase()));
}

export function findMatchingGmailEventForOrder(
  store: DataStore,
  indices: PaymentUniqueIndices,
  order: StoredPaymentOrder
): StoredGmailEvent | undefined {
  const orderTid = normalizePaymentId(order.tid || '');
  const orderLast11 = getOrderTidLast11(order);
  if (isTidAlreadyClaimed(store, indices, order.id, orderTid, orderLast11)) {
    return undefined;
  }

  const orderRef = order.referenceCode.toUpperCase();
  const excludedNumbers = getReceiverExcludeNumbersFromStore(store);
  const candidates = store.gmailEvents.filter((g) => g.matchStatus === 'unmatched');

  return candidates.find((g) => {
    if (!doesPaymentAmountMatch(g.extractedAmountPkr, order.amountPkr)) return false;

    const evtTid = normalizePaymentId(g.extractedTid || '');
    const evtLast11 = g.extractedTidLast11 || extractDigitsLast11(g.extractedTid || '');
    if (isTidAlreadyClaimed(store, indices, order.id, evtTid, evtLast11)) return false;

    const fullText = `${g.subject}\n${g.snippet}`;
    if (orderLast11) {
      if (evtLast11 && evtLast11 === orderLast11) return true;
      const runs = extractDigitRunsLast11(fullText, excludedNumbers);
      if (runs.includes(orderLast11)) return true;
    }
    if (order.tid) {
      if (g.extractedTid && tidDigitsMatchInSequence(order.tid, g.extractedTid)) return true;
      const digitRuns = extractDigitRuns(fullText, excludedNumbers);
      if (digitRuns.some((run) => tidDigitsMatchInSequence(order.tid, run))) return true;
    }

    const gHaystack = normalizePaymentId(fullText);
    const tidHit =
      orderTid.length >= 5 &&
      ((evtTid.length >= 5 && (evtTid === orderTid || evtTid.includes(orderTid) || orderTid.includes(evtTid))) ||
        gHaystack.includes(orderTid));
    const refHit =
      (g.extractedReference && g.extractedReference.toUpperCase() === orderRef) ||
      fullText.toUpperCase().includes(orderRef);
    return tidHit || refHit;
  });
}

export interface WebhookProcessHooks {
  activatePaidOrder: (
    order: StoredPaymentOrder,
    verifiedBy: 'gmail_apps_script' | 'admin',
    gmailEventId?: string
  ) => unknown;
  addAudit: (actor: string, action: string, target: string, result?: 'ok' | 'error') => void;
  addNotification: (
    category: AdminNotification['category'],
    title: string,
    body: string,
    targetSection?: AdminTabId
  ) => void;
  dispatchOutboundWebhooks: (event: string, payload: Record<string, unknown>) => Promise<void> | void;
  saveStore: (data: DataStore) => void;
}

export function processAppsScriptWebhookPayload(
  store: DataStore,
  indices: PaymentUniqueIndices,
  payload: AppsScriptWebhookPayload,
  hooks: WebhookProcessHooks
): { status: number; body: Record<string, unknown> } {
  const nowIso = new Date().toISOString();
  store.paymentSettings.lastWebhookPingAt = nowIso;

  if (payload.event === 'ping') {
    store.paymentSettings.lastWebhookStatus = 'Connected via Google Apps Script';
    store.gmailEvents.unshift({
      id: crypto.randomUUID(),
      gmailMessageId: `ping-${Date.now()}`,
      from: 'Google Apps Script',
      subject: 'Gateway Connection Check',
      receivedAt: nowIso,
      extractedAmountPkr: null,
      extractedTid: '',
      extractedTidLast11: '',
      extractedReference: '',
      extractedSender: 'System',
      snippet: 'Handshake verified with HMAC-SHA256 signature.',
      matchStatus: 'ping',
      createdAt: nowIso,
    });
    if (store.gmailEvents.length > 200) store.gmailEvents.length = 200;
    hooks.addAudit('apps-script', 'payment.webhook_ping', 'connected');
    hooks.saveStore(store);
    return {
      status: 200,
      body: { ok: true, status: 'connected', message: 'Connected to AAHORA Payment Verification Gateway!' },
    };
  }

  const msgId = (payload.gmailMessageId || '').trim();
  if (!msgId) {
    return { status: 400, body: { error: 'Missing gmailMessageId for payment event.' } };
  }

  // Unique index check 1: accept each gmailMessageId only once
  if (hasSeenGmailMessageId(store, indices, msgId)) {
    const existingEvt = store.gmailEvents.find((g) => g.gmailMessageId === msgId);
    hooks.addAudit('apps-script', 'payment.webhook_duplicate_msg', msgId);
    hooks.saveStore(store);
    return {
      status: 200,
      body: {
        ok: true,
        accepted: false,
        status: 'duplicate',
        duplicate: true,
        matchStatus: existingEvt?.matchStatus || 'duplicate',
        matchedOrderId: existingEvt?.matchedOrderId || null,
        extractedTid: existingEvt?.extractedTid || '',
      },
    };
  }

  // Record gmailMessageId immediately in unique index so replays cannot proceed
  recordSeenGmailMessageId(store, indices, msgId);

  const excludes = getReceiverExcludeNumbersFromStore(store);
  const combinedText = `${payload.subject || ''}\n${payload.snippet || ''}`;
  const serverRecoveredTid = extractTransactionIdFromText(combinedText, excludes);
  const cleanExtractedTid = pickStrongerTid(payload.extractedTid || '', serverRecoveredTid);
  const derivedLast11 =
    extractDigitsLast11(cleanExtractedTid) ||
    extractDigitsLast11(payload.extractedTidLast11 || '') ||
    extractDigitRunsLast11(combinedText, excludes)[0] ||
    '';
  const derivedAmountPkr =
    typeof payload.extractedAmountPkr === 'number' && payload.extractedAmountPkr > 0
      ? payload.extractedAmountPkr
      : extractAmountPkrFromText(combinedText);

  // Unique index check 2: accept each TID only once (prevents replay across different gmailMessageIds)
  if (isTidSeenOnWebhook(store, indices, cleanExtractedTid, derivedLast11)) {
    const dupEvt: StoredGmailEvent = {
      id: crypto.randomUUID(),
      gmailMessageId: msgId,
      from: payload.from || 'Unknown Sender',
      subject: payload.subject || 'Duplicate Payment Notification',
      receivedAt: payload.receivedAt || nowIso,
      extractedAmountPkr: derivedAmountPkr,
      extractedTid: cleanExtractedTid,
      extractedTidLast11: derivedLast11 || undefined,
      extractedReference: (payload.extractedReference || '').trim().toUpperCase(),
      extractedSender: payload.extractedSender || '',
      snippet: payload.snippet || '',
      matchStatus: 'duplicate',
      createdAt: nowIso,
    };
    store.gmailEvents.unshift(dupEvt);
    if (store.gmailEvents.length > 200) store.gmailEvents.length = 200;
    hooks.addAudit('apps-script', 'payment.webhook_duplicate_tid', cleanExtractedTid || derivedLast11 || msgId);
    hooks.saveStore(store);
    return {
      status: 200,
      body: {
        ok: true,
        accepted: false,
        status: 'duplicate_tid',
        duplicate: true,
        matchStatus: 'duplicate',
        matchedOrderId: null,
        referenceCode: null,
      },
    };
  }

  recordWebhookEventTid(indices, cleanExtractedTid, derivedLast11);

  const evtData = {
    extractedTid: cleanExtractedTid,
    extractedTidLast11: derivedLast11,
    extractedReference: (payload.extractedReference || '').trim().toUpperCase(),
    extractedAmountPkr: derivedAmountPkr,
    subject: payload.subject || '',
    snippet: payload.snippet || '',
  };

  const matchedOrder = findMatchingOrderForGmailEvent(store, indices, evtData);
  const gmailEvt: StoredGmailEvent = {
    id: crypto.randomUUID(),
    gmailMessageId: msgId,
    from: payload.from || 'Unknown Sender',
    subject: evtData.subject || 'Payment Notification',
    receivedAt: payload.receivedAt || nowIso,
    extractedAmountPkr: evtData.extractedAmountPkr,
    extractedTid: evtData.extractedTid,
    extractedTidLast11: evtData.extractedTidLast11 || undefined,
    extractedReference: evtData.extractedReference,
    extractedSender: payload.extractedSender || '',
    snippet: evtData.snippet,
    matchStatus: matchedOrder ? 'matched' : 'unmatched',
    matchedOrderId: matchedOrder?.id,
    matchedUserEmail: matchedOrder?.userEmail,
    createdAt: nowIso,
  };

  if (
    matchedOrder &&
    doesPaymentAmountMatch(evtData.extractedAmountPkr, matchedOrder.amountPkr) &&
    !isTidAlreadyClaimed(
      store,
      indices,
      matchedOrder.id,
      matchedOrder.tid || evtData.extractedTid,
      getOrderTidLast11(matchedOrder) || evtData.extractedTidLast11
    )
  ) {
    if (!matchedOrder.tid && evtData.extractedTid) {
      matchedOrder.tid = evtData.extractedTid;
    }
    if (!matchedOrder.tidLast11 && evtData.extractedTidLast11) {
      matchedOrder.tidLast11 = evtData.extractedTidLast11;
    }
    hooks.activatePaidOrder(matchedOrder, 'gmail_apps_script', gmailEvt.id);
    store.paymentSettings.lastWebhookStatus = `Auto-verified ${matchedOrder.referenceCode}`;
    hooks.addAudit('apps-script', 'payment.verified_gmail', `${matchedOrder.referenceCode}:${matchedOrder.userEmail}`);
    hooks.addNotification(
      'payment',
      'Payment Verified via Gmail',
      `${matchedOrder.referenceCode} verified automatically for ${matchedOrder.userEmail}`,
      'payments'
    );
    void hooks.dispatchOutboundWebhooks('payment.verified', {
      orderId: matchedOrder.id,
      referenceCode: matchedOrder.referenceCode,
      userEmail: matchedOrder.userEmail,
      plan: matchedOrder.plan,
      amountPkr: matchedOrder.amountPkr,
      via: 'gmail_apps_script',
    });
  } else {
    gmailEvt.matchStatus = 'unmatched';
    gmailEvt.matchedOrderId = undefined;
    gmailEvt.matchedUserEmail = undefined;
    store.paymentSettings.lastWebhookStatus = 'Received notification (awaiting manual/TID match)';
    hooks.addAudit('apps-script', 'payment.gmail_unmatched', evtData.extractedTid || gmailEvt.subject.slice(0, 40));
    hooks.addNotification('payment', 'Unmatched Gmail Payment Alert', `${gmailEvt.subject.slice(0, 80)}`, 'payments');
  }

  store.gmailEvents.unshift(gmailEvt);
  if (store.gmailEvents.length > 200) store.gmailEvents.length = 200;
  hooks.saveStore(store);

  return {
    status: 200,
    body: {
      ok: true,
      matchStatus: gmailEvt.matchStatus,
      matchedOrderId: gmailEvt.matchedOrderId || null,
      referenceCode: matchedOrder?.referenceCode || null,
    },
  };
}
