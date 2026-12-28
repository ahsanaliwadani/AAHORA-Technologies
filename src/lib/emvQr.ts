/**
 * SBP Interoperable P2P Raast QR (TLV) & CRC-16/CCITT-FALSE utilities.
 *
 * Official specification reference:
 *   SBP DI&SD Circular Letter No. 01 of 2022 — Standard for Interoperable P2P QR Codes:
 *     Tag 00 = "02"  (Payload Format Indicator: P2P)            [Mandatory]
 *     Tag 01 = "11"  (Static) or "12" (Dynamic)                 [Mandatory]
 *     Tag 02 = "30"  (Raast P2P) or "31" (1-Link IBFT)          [Mandatory]
 *     Tag 03 = FI Name (optional, up to 25 ASCII chars)         [Optional]
 *     Tag 04 = 24-character Pakistani IBAN                      [Mandatory]
 *     Tag 05 = Amount (numbers only + optional decimal, ≤10 ch) [Conditional]
 *     Tag 06 = Particulars / Reference (optional, ASCII)        [Optional]
 *     Tag 10 = CRC-16/CCITT-FALSE (4 uppercase hex chars)       [Mandatory]
 *
 * Verified decoded static NayaPay QR payload from /public/assets/nayapay-qr.png:
 *   Tag 00 = "02"
 *   Tag 01 = "11"                       (Static)
 *   Tag 02 = "00"                       (NayaPay proprietary static scheme)
 *   Tag 04 = "PK09NAYA1234503346920422" (Beneficiary IBAN)
 *   Tag 11 = "77626734668306793007"     (NayaPay static proprietary token — MUST NOT be copied into dynamic QR)
 *   Tag 10 = "7E2B"                     (CRC-16/CCITT-FALSE checksum)
 */
export const NAYAPAY_STATIC_RAAST_QR =
  '0002020102110202000424PK09NAYA123450334692042211207762673466830679300710047E2B';

export const NAYAPAY_BENEFICIARY_IBAN = 'PK09NAYA1234503346920422';

export type RaastSchemeId = '30' | '31';

export interface TlvEntry {
  tag: string;
  value: string;
}

export interface DynamicRaastQrOptions {
  iban: string;
  amountPkr: number;
  schemeId?: RaastSchemeId;
  fiName?: string;
  particulars?: string;
}

/**
 * Normalizes a Pakistani IBAN (uppercase, no spaces).
 */
export function normalizePakistaniIban(raw: string): string {
  return (raw || '').replace(/\s+/g, '').toUpperCase();
}

/**
 * Validates a 24-character Pakistani IBAN using format + ISO 13616 mod-97 check.
 */
export function isValidPakistaniIban(raw: string): boolean {
  const iban = normalizePakistaniIban(raw);
  if (!/^PK\d{2}[A-Z]{4}[A-Z0-9]{16}$/.test(iban)) return false;
  const rearranged = iban.slice(4) + iban.slice(0, 4);
  let remainder = 0;
  for (let i = 0; i < rearranged.length; i += 1) {
    const ch = rearranged[i];
    const digits = ch >= 'A' && ch <= 'Z' ? String(ch.charCodeAt(0) - 55) : ch;
    for (let j = 0; j < digits.length; j += 1) {
      remainder = (remainder * 10 + Number(digits[j])) % 97;
    }
  }
  return remainder === 1;
}

/**
 * Formats a PKR amount for SBP P2P QR Tag 05:
 *   - Whole numbers use clean integers (e.g. "1387") for maximum banking app compatibility.
 *   - Fractional amounts use 2 decimal places (e.g. "1387.50").
 *   - Enforces the SBP 10-character maximum length for Tag 05.
 */
export function formatRaastAmount(amountPkr: number): string | null {
  if (!Number.isFinite(amountPkr) || amountPkr <= 0 || amountPkr > 99_999_999) return null;
  const rounded = Math.round(amountPkr * 100) / 100;
  if (rounded <= 0) return null;
  const isWhole = Math.abs(rounded - Math.round(rounded)) < 1e-9;
  const formatted = isWhole ? String(Math.round(rounded)) : rounded.toFixed(2);
  if (formatted.length > 10) return null;
  return formatted;
}

/**
 * Computes ISO/IEC 13239 CRC-16/CCITT-FALSE (poly 0x1021, init 0xFFFF).
 */
export function crc16CcittFalse(input: string): string {
  let crc = 0xffff;
  for (let i = 0; i < input.length; i += 1) {
    crc ^= input.charCodeAt(i) << 8;
    for (let b = 0; b < 8; b += 1) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

/**
 * Parses a flat TLV payload into tag/value pairs. Returns null if malformed.
 */
export function parseRaastTlv(payload: string): TlvEntry[] | null {
  const clean = (payload || '').trim();
  if (clean.length < 12) return null;
  const entries: TlvEntry[] = [];
  let i = 0;
  while (i < clean.length) {
    if (i + 4 > clean.length) return null;
    const tag = clean.slice(i, i + 2);
    const lenStr = clean.slice(i + 2, i + 4);
    if (!/^\d{2}$/.test(tag) || !/^\d{2}$/.test(lenStr)) return null;
    const len = parseInt(lenStr, 10);
    if (i + 4 + len > clean.length) return null;
    const value = clean.slice(i + 4, i + 4 + len);
    entries.push({ tag, value });
    i += 4 + len;
  }
  return entries.length >= 3 ? entries : null;
}

/**
 * Serializes TLV entries into a compact string.
 */
export function serializeRaastTlv(entries: TlvEntry[]): string {
  return entries
    .map((e) => `${e.tag}${String(e.value.length).padStart(2, '0')}${e.value}`)
    .join('');
}

/**
 * Verifies the trailing Tag 10 CRC-16/CCITT-FALSE checksum of an SBP Raast QR string.
 */
export function verifyRaastQrChecksum(payload: string): boolean {
  const clean = (payload || '').trim();
  const idx = clean.lastIndexOf('1004');
  if (idx === -1 || idx + 8 !== clean.length) return false;
  const bodyWithCrcHeader = clean.slice(0, idx + 4);
  const expectedCrc = clean.slice(idx + 4).toUpperCase();
  return crc16CcittFalse(bodyWithCrcHeader) === expectedCrc;
}

/**
 * Builds a clean, standards-compliant SBP P2P Raast Dynamic QR payload
 * with the exact pre-filled PKR amount and a fresh Tag 10 CRC-16/CCITT-FALSE.
 *
 * Intentionally excludes proprietary static issuer tags (such as NayaPay Tag 11)
 * and uses SBP Scheme Identifier "30" (Raast P2P) for full interoperability.
 */
export function buildStandardRaastDynamicQrPayload(options: DynamicRaastQrOptions): string | null {
  const iban = normalizePakistaniIban(options.iban);
  if (!isValidPakistaniIban(iban)) return null;

  const amountStr = formatRaastAmount(options.amountPkr);
  if (!amountStr) return null;

  const schemeId: RaastSchemeId = options.schemeId === '31' ? '31' : '30';
  const entries: TlvEntry[] = [
    { tag: '00', value: '02' },
    { tag: '01', value: '12' },
    { tag: '02', value: schemeId },
  ];

  const fiName = (options.fiName || '')
    .replace(/[^A-Za-z0-9 ]/g, '')
    .trim()
    .slice(0, 25);
  if (fiName) {
    entries.push({ tag: '03', value: fiName });
  }

  entries.push({ tag: '04', value: iban });
  entries.push({ tag: '05', value: amountStr });

  const particulars = (options.particulars || '')
    .replace(/[^A-Za-z0-9 ]/g, '')
    .trim()
    .slice(0, 25);
  if (particulars) {
    entries.push({ tag: '06', value: particulars });
  }

  const body = serializeRaastTlv(entries);
  const payloadForCrc = `${body}1004`;
  return `${payloadForCrc}${crc16CcittFalse(payloadForCrc)}`;
}

/**
 * Converts a verified static SBP P2P QR payload into a clean, standards-compliant
 * dynamic Raast P2P QR payload with the exact pre-filled PKR amount.
 *
 * Fixes interoperability issues by:
 *   1. Stripping proprietary static issuer tokens (e.g. NayaPay Tag 11).
 *   2. Setting SBP Scheme Identifier Tag 02 to "30" (Raast P2P).
 *   3. Formatting whole PKR amounts cleanly without trailing ".00".
 *   4. Recomputing Tag 10 CRC-16/CCITT-FALSE checksum.
 */
export function buildDynamicRaastQrPayload(
  basePayload: string,
  amountPkr: number,
  options?: { schemeId?: RaastSchemeId; fiName?: string; particulars?: string }
): string | null {
  if (!verifyRaastQrChecksum(basePayload)) return null;
  const entries = parseRaastTlv(basePayload);
  if (!entries) return null;

  const tagMap = new Map(entries.map((e) => [e.tag, e.value]));
  if (tagMap.get('00') !== '02') return null;

  const iban = tagMap.get('04');
  if (!iban) return null;

  return buildStandardRaastDynamicQrPayload({
    iban,
    amountPkr,
    schemeId: options?.schemeId ?? '30',
    fiName: options?.fiName,
    particulars: options?.particulars,
  });
}
