import type { PaymentMethodId } from '../types/toolnova';

export interface PaymentMethodMeta {
  id: PaymentMethodId;
  name: string;
  shortLabel: string;
  badge: string;
  speed: string;
  summary: string;
  appActionHint: string;
  supportsQrGallery: boolean;
}

export const PAYMENT_METHODS: PaymentMethodMeta[] = [
  {
    id: 'nayapay',
    name: 'NayaPay QR',
    shortLabel: 'NayaPay',
    badge: 'Recommended',
    speed: 'Instant verification',
    summary: 'Scan or upload the official NayaPay QR, then enter the exact PKR amount shown.',
    appActionHint: 'Open NayaPay → Tap Scan QR → Tap the gallery icon and select the downloaded QR image.',
    supportsQrGallery: true,
  },
  {
    id: 'raast',
    name: 'Raast / Bank App',
    shortLabel: 'Raast / Bank',
    badge: 'Zero fee',
    speed: 'Instant transfer',
    summary: 'Works with HBL, Meezan, Alfalah, SadaPay, UBL, MCB, Allied, and any Raast app.',
    appActionHint: 'Open your banking app → Tap Raast / QR Pay → Select Upload from Gallery (or enter IBAN manually).',
    supportsQrGallery: true,
  },
  {
    id: 'jazzcash',
    name: 'JazzCash',
    shortLabel: 'JazzCash',
    badge: 'Mobile wallet',
    speed: '1–2 min verification',
    summary: 'Pay via Raast QR upload or transfer directly to the NayaPay IBAN/account.',
    appActionHint: 'Open JazzCash → Tap Raast / QR Payments (or Bank Transfer → NayaPay) → Select the downloaded QR.',
    supportsQrGallery: true,
  },
  {
    id: 'easypaisa',
    name: 'EasyPaisa',
    shortLabel: 'EasyPaisa',
    badge: 'Mobile wallet',
    speed: '1–2 min verification',
    summary: 'Pay from EasyPaisa using Raast QR upload or transfer to NayaPay account.',
    appActionHint: 'Open EasyPaisa → Tap Scan QR / Raast → Choose Upload from Gallery (or Bank Transfer → NayaPay).',
    supportsQrGallery: true,
  },
  {
    id: 'bank',
    name: 'Direct IBAN Transfer',
    shortLabel: 'Bank IBAN',
    badge: 'Manual details',
    speed: '1–2 min verification',
    summary: 'Copy the beneficiary IBAN, account number, and name to send via any banking app.',
    appActionHint: 'Open your bank app → Choose Transfer / Raast IBFT → Paste the NayaPay IBAN & exact PKR amount.',
    supportsQrGallery: false,
  },
];

export const PAYMENT_METHOD_BY_ID: Record<PaymentMethodId, PaymentMethodMeta> = PAYMENT_METHODS.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<PaymentMethodId, PaymentMethodMeta>
);

/**
 * Normalize a transaction ID / reference string for forgiving yet exact comparison.
 */
export function normalizePaymentId(value: string): string {
  return (value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/**
 * Extracts only numeric digits from a Transaction ID and returns the trailing 11 digits.
 * Returns empty string if fewer than 11 numeric digits exist.
 */
export function extractDigitsLast11(raw: string): string {
  const digits = (raw || '').replace(/\D/g, '');
  return digits.length >= 11 ? digits.slice(-11) : '';
}

/**
 * Scans free-form email text for candidate numeric transaction IDs (11+ digits,
 * allowing internal spaces/hyphens) and returns unique trailing 11-digit strings.
 * Excludes known receiver phone/IBAN numbers to prevent false matches.
 */
export function extractDigitRunsLast11(text: string, excludeRawValues: string[] = []): string[] {
  const excludedTails = new Set<string>();
  for (const val of excludeRawValues) {
    const tail = extractDigitsLast11(val);
    if (tail) excludedTails.add(tail);
    const stripped = (val || '').replace(/\D/g, '');
    if (stripped.length >= 10) {
      excludedTails.add(stripped.slice(-10));
      if (stripped.startsWith('0') && stripped.length === 11) {
        excludedTails.add(stripped);
      }
    }
  }

  const results = new Set<string>();
  const matches = (text || '').match(/\d(?:[\d\s-]{9,38}\d)/g) || [];
  for (const m of matches) {
    const digits = m.replace(/\D/g, '');
    if (digits.length < 11) continue;
    const tail11 = digits.slice(-11);
    if (excludedTails.has(tail11) || excludedTails.has(digits.slice(-10))) continue;
    results.add(tail11);
  }
  return Array.from(results);
}

/**
 * Checks whether a user-submitted TID matches a candidate TID from a payment alert.
 * Priority: exact trailing 11 numeric digits when both have >= 11 digits.
 */
export function tidMatchesByLast11(submittedTid: string, candidateTid: string): boolean {
  const subLast11 = extractDigitsLast11(submittedTid);
  const candLast11 = extractDigitsLast11(candidateTid);
  if (subLast11 && candLast11) {
    return subLast11 === candLast11;
  }
  return false;
}

/**
 * Normalizes email/alert text by removing invisible zero-width characters,
 * normalizing non-breaking spaces, and cleaning markdown emphasis around labels.
 */
export function normalizePaymentAlertText(text: string): string {
  return (text || '')
    .replace(/[\u200B-\u200D\uFEFF\u00AD]/g, '')
    .replace(/\u00A0/g, ' ')
    .replace(/\*([^*]{2,48})\*/g, '$1');
}

function buildExcludedNumberSet(excludeRawValues: string[] = []): Set<string> {
  const excluded = new Set<string>();
  for (const val of excludeRawValues) {
    const cleanAlnum = normalizePaymentId(val);
    if (cleanAlnum) excluded.add(cleanAlnum);
    const digits = (val || '').replace(/\D/g, '');
    if (digits.length >= 10) {
      excluded.add(digits);
      excluded.add(digits.slice(-10));
      if (digits.length >= 11) excluded.add(digits.slice(-11));
    }
  }
  return excluded;
}

function isExcludedPaymentCandidate(candidate: string, excluded: Set<string>): boolean {
  const norm = normalizePaymentId(candidate);
  if (!norm || norm.length < 6) return true;
  if (/^AAH[A-Z0-9]{4,10}$/i.test(norm)) return true; // AAHORA order reference code, not bank TID
  if (/^PK\d{2}[A-Z]{4}\d{16}$/i.test(norm)) return true; // Pakistani IBAN, not a TID
  if (excluded.has(norm)) return true;
  const digits = norm.replace(/\D/g, '');
  if (!digits) return true;
  if (excluded.has(digits)) return true;
  if (digits.length >= 10 && excluded.has(digits.slice(-10))) return true;
  if (digits.length >= 11 && excluded.has(digits.slice(-11))) return true;
  return false;
}

/**
 * Extracts the primary bank / wallet Transaction ID (e.g. TMICFBPK281227060811215038,
 * wrapped multi-line TMICFBPK2812270607926\n80374, NP-..., RAAST..., or numeric TIDs)
 * while strictly ignoring Raast ID / IBAN fields and receiver account numbers.
 */
export function extractTransactionIdFromText(text: string, excludeRawValues: string[] = []): string {
  const clean = normalizePaymentAlertText(text);
  const excluded = buildExcludedNumberSet(excludeRawValues);

  // Tier 1: Explicit label match (word boundary + non-consuming lookahead)
  const labelRe =
    /\b(?:Transaction\s*(?:ID|No\.?|Number|Ref(?:erence)?)|Trx\s*(?:ID|No\.?)|Txn\s*(?:ID|No\.?)|Transfer\s*ID|Payment\s*ID|TID|RRN|STAN|Ref(?:erence)?\s*(?:ID|No\.?|Number|#))(?![\s/]*IBAN)[\s:*#_|\-\]\[]{0,16}(?=([\s\S]{1,200}))/gi;

  let m: RegExpExecArray | null;
  while ((m = labelRe.exec(clean)) !== null) {
    const windowText = (m[1] || '')
      .split(
        /\b(?:ADDITIONAL\s+INFORMATION|AMOUNT\s+DETAILS|TRANSACTION\s+DETAILS|SOURCE\s+ACC|SOURCE\s+BANK|RAAST\s+ID|DESTINATION|CHANNEL|VIEW\s+YOUR|SERVICE\s+FEE|TOTAL\s+AMOUNT|AMOUNT\s+RECEIVED|DATE|STATUS)\b/i
      )[0]
      .trim();
    if (!windowText) continue;

    const lines = windowText
      .split(/\r?\n/)
      .map((ln) => ln.replace(/^[\s:*#_\-\[\]()|]+|[\s:*#_\-\[\]()|]+$/g, '').trim())
      .filter(Boolean);

    let candidate = '';
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (!candidate) {
        // Direct single token (e.g., TMICFBPK281227060811215038 or NP-2026...)
        const firstTokenMatch = line.match(/^([A-Z0-9][A-Z0-9\-]{5,42})(?:\s|$)/i);
        if (firstTokenMatch && /\d{4,}/.test(firstTokenMatch[1])) {
          const tok = firstTokenMatch[1].toUpperCase();
          if (!isExcludedPaymentCandidate(tok, excluded)) {
            candidate = tok;
            // If line ended cleanly at token boundary, check subsequent wrapped fragment on next line
            if (line.length === tok.length) continue;
            break;
          }
        }
        // Space-separated numeric TID on one line (e.g., 2026 1228 98765432109)
        if (/^[\d\-\s]{11,38}$/.test(line)) {
          const compact = line.replace(/[\s\-]+/g, '');
          if (compact.length >= 11 && !isExcludedPaymentCandidate(compact, excluded)) {
            candidate = compact;
            break;
          }
        }
      } else {
        // Append wrapped numeric/digit-bearing continuation (e.g., NayaPay "80374" on next line)
        const nextChunk = line.replace(/\s+/g, '').toUpperCase();
        if (
          (/^\d{2,18}$/.test(nextChunk) || (/^[A-Z0-9\-]{2,18}$/.test(nextChunk) && /\d/.test(nextChunk))) &&
          candidate.length + nextChunk.length <= 44
        ) {
          candidate += nextChunk;
        } else {
          break;
        }
      }
    }

    if (candidate && !isExcludedPaymentCandidate(candidate, excluded)) {
      return candidate;
    }
  }

  // Tier 2: High-confidence NayaPay / Raast prefixed IDs anywhere in text
  // Matches e.g. TMICFBPK281227060811215038 or wrapped TMICFBPK2812270607926\n80374
  const prefixedRe = /\b([A-Z]{4,12}\d{8,24})(?:[\r\n\s]{1,4}(\d{2,14}))?\b/g;
  const upperClean = clean.toUpperCase();
  while ((m = prefixedRe.exec(upperClean)) !== null) {
    const combined = `${m[1]}${m[2] || ''}`;
    if (!isExcludedPaymentCandidate(combined, excluded) && combined.length <= 44) {
      return combined;
    }
  }

  return '';
}

/**
 * Extracts a PKR amount from free-form transaction notification text.
 * Supports formats like "PKR 1,387.00", "Rs. 1387", "Rs1,387", "1,387 PKR", "1,387/-".
 */
export function extractAmountPkrFromText(text: string): number | null {
  const src = normalizePaymentAlertText(text);
  const priorityPatterns = [
    /Amount\s+Received[\s:*\-]{0,18}(?:PKR|Rs\.?)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i,
    /Total\s+Amount[\s:*\-]{0,18}(?:PKR|Rs\.?)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i,
    /(?:amount|received|credited|sum)\s*[:\-]?\s*(?:PKR|Rs\.?)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i,
    /You\s+got\s+Rs\.?\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)\s+from\s+.+?(?:\s*🎉|$)/im,
  ];
  for (const re of priorityPatterns) {
    const m = src.match(re);
    if (m && m[1]) {
      const val = parseFloat(m[1].replace(/,/g, ''));
      if (Number.isFinite(val) && val > 0 && val <= 99_999_999) {
        return Math.round(val * 100) / 100;
      }
    }
  }

  const lines = src.split(/\r?\n/);
  for (const line of lines) {
    if (!line || /service\s*fee|incl\.?\s*tax|\btax\b|\bvat\b|\bfee\b/i.test(line)) continue;
    const m =
      line.match(/(?:PKR|Rs\.?)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i) ||
      line.match(/([0-9][0-9,]*(?:\.[0-9]{1,2})?)\s*(?:PKR|Rs\.?|\/-)/i);
    if (m && m[1]) {
      const val = parseFloat(m[1].replace(/,/g, ''));
      if (Number.isFinite(val) && val > 0 && val <= 99_999_999) {
        return Math.round(val * 100) / 100;
      }
    }
  }
  return null;
}

