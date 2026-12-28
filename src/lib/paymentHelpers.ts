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
 * Extracts a PKR amount from free-form transaction notification text.
 * Supports formats like "PKR 1,387.00", "Rs. 1387", "Rs1,387", "1,387 PKR", "1,387/-".
 */
export function extractAmountPkrFromText(text: string): number | null {
  const src = text || '';
  const patterns = [
    /(?:PKR|Rs\.?)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i,
    /([0-9][0-9,]*(?:\.[0-9]{1,2})?)\s*(?:PKR|Rs\.?|\/-)/i,
    /(?:amount|received|credited|sum)\s*[:\-]?\s*(?:PKR|Rs\.?)?\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i,
  ];
  for (const re of patterns) {
    const m = src.match(re);
    if (m && m[1]) {
      const val = parseFloat(m[1].replace(/,/g, ''));
      if (Number.isFinite(val) && val > 0 && val <= 99_999_999) {
        return Math.round(val * 100) / 100;
      }
    }
  }
  return null;
}
