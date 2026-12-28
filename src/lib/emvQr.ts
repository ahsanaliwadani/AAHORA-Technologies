/**
 * SBP Interoperable P2P Raast QR (TLV) & CRC-16/CCITT-FALSE utilities.
 *
 * Verified decoded static NayaPay Raast payload from /public/assets/nayapay-qr.png:
 *   Tag 00 = "02"                       (Payload Format Indicator: P2P v2)
 *   Tag 01 = "11"                       (Point of Initiation: 11 = Static, 12 = Dynamic)
 *   Tag 02 = "00"                       (Scheme Identifier)
 *   Tag 04 = "PK09NAYA1234503346920422" (Beneficiary IBAN)
 *   Tag 11 = "77626734668306793007"     (NayaPay Wallet / Alias Reference)
 *   Tag 10 = "7E2B"                     (CRC-16/CCITT-FALSE checksum)
 */
export const NAYAPAY_STATIC_RAAST_QR =
  '0002020102110202000424PK09NAYA123450334692042211207762673466830679300710047E2B';

export const NAYAPAY_BENEFICIARY_IBAN = 'PK09NAYA1234503346920422';

export interface TlvEntry {
  tag: string;
  value: string;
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
 * Converts a verified static SBP Raast P2P QR payload into a dynamic QR payload
 * with the exact PKR transaction amount embedded in Tag 05 and a fresh Tag 10 CRC.
 *
 * Returns null if the base payload is invalid or fails CRC verification.
 */
export function buildDynamicRaastQrPayload(basePayload: string, amountPkr: number): string | null {
  if (!Number.isFinite(amountPkr) || amountPkr <= 0 || amountPkr > 99_999_999) return null;
  if (!verifyRaastQrChecksum(basePayload)) return null;

  const entries = parseRaastTlv(basePayload);
  if (!entries) return null;

  const formattedAmount = amountPkr.toFixed(2);
  const tagMap = new Map<string, string>();
  for (const e of entries) {
    if (e.tag === '10') continue; // CRC recomputed at the end
    tagMap.set(e.tag, e.value);
  }

  // Must carry SBP P2P payload indicator and beneficiary IBAN
  if (tagMap.get('00') !== '02' || !tagMap.get('04')) return null;

  // Set dynamic initiation flag (12) and exact transaction amount (Tag 05)
  tagMap.set('01', '12');
  tagMap.set('05', formattedAmount);

  // Maintain deterministic tag order, preserving alias/wallet reference tag 11 before CRC tag 10
  const orderedTags = Array.from(tagMap.keys()).sort((a, b) => Number(a) - Number(b));
  const body = serializeRaastTlv(orderedTags.map((tag) => ({ tag, value: tagMap.get(tag)! })));
  const payloadForCrc = `${body}1004`;
  const crc = crc16CcittFalse(payloadForCrc);
  return `${payloadForCrc}${crc}`;
}
