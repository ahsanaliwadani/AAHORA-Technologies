import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';

/**
 * Hash a password using Node's built-in scrypt with a per-user random salt.
 */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

/**
 * Constant-time verification of a plaintext password against a stored scrypt hash.
 */
export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

/**
 * Generate a cryptographically random opaque token.
 */
export function generateToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

/**
 * Determine whether an IPv4 or IPv6 address belongs to a private, loopback,
 * link-local, carrier-grade NAT, multicast, or metadata address block.
 */
export function isPrivateOrReservedIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const octets = ip.split('.').map(Number);
    if (octets.length !== 4 || octets.some((n) => Number.isNaN(n))) return true;
    const [a, b] = octets;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
    if (a >= 224) return true; // multicast & reserved
    return false;
  }

  if (net.isIPv6(ip)) {
    const norm = ip.toLowerCase();
    if (norm === '::' || norm === '::1') return true;
    if (norm.startsWith('fc') || norm.startsWith('fd')) return true; // ULA fc00::/7
    if (norm.startsWith('fe8') || norm.startsWith('fe9') || norm.startsWith('fea') || norm.startsWith('feb')) {
      return true; // link-local fe80::/10
    }
    if (norm.startsWith('::ffff:')) {
      const mapped = norm.slice(7);
      if (net.isIPv4(mapped)) return isPrivateOrReservedIp(mapped);
    }
    if (norm.startsWith('ff')) return true; // multicast
    return false;
  }

  return true;
}

export interface SafeUrlResult {
  ok: boolean;
  url?: URL;
  reason?: string;
}

/**
 * Validate a user-supplied URL against SSRF risks:
 * - Only http: and https: schemes permitted
 * - Rejects credentials in URL
 * - Blocks localhost and internal hostnames
 * - Resolves DNS and blocks any private/loopback/metadata IP addresses
 */
export async function validateSafeExternalUrl(rawUrl: string, skipDns = false): Promise<SafeUrlResult> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false, reason: 'Invalid URL format. Include http:// or https://.' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, reason: 'Only http:// and https:// URLs are allowed.' };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, reason: 'Embedded URL credentials are not allowed.' };
  }

  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    return { ok: false, reason: 'Private and internal hostnames are blocked for security.' };
  }

  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) {
      return { ok: false, reason: 'Private, loopback, and reserved IP ranges are blocked.' };
    }
    return { ok: true, url: parsed };
  }

  if (!skipDns) {
    try {
      const records = await dns.lookup(host, { all: true, verbatim: true });
      if (!records.length) {
        return { ok: false, reason: 'Domain did not resolve to any IP address.' };
      }
      for (const rec of records) {
        if (isPrivateOrReservedIp(rec.address)) {
          return { ok: false, reason: 'Destination resolves to a blocked private or loopback address.' };
        }
      }
    } catch {
      return { ok: false, reason: 'Unable to resolve destination domain.' };
    }
  }

  return { ok: true, url: parsed };
}

/**
 * Simple in-memory sliding-window rate limiter with bounded bucket eviction.
 */
export function createRateLimiter(windowMs: number, maxRequests: number, maxBuckets = 10_000) {
  const buckets = new Map<string, { count: number; resetAt: number }>();

  const prune = (now: number) => {
    for (const [k, v] of buckets) {
      if (v.resetAt <= now) buckets.delete(k);
    }
    while (buckets.size >= maxBuckets) {
      const oldestKey = buckets.keys().next().value;
      if (oldestKey === undefined) break;
      buckets.delete(oldestKey);
    }
  };

  return (key: string): { allowed: boolean; retryAfterSec: number } => {
    const now = Date.now();
    const existing = buckets.get(key);
    if (!existing || existing.resetAt <= now) {
      if (!existing && buckets.size >= Math.floor(maxBuckets * 0.8)) {
        prune(now);
      }
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      return { allowed: true, retryAfterSec: 0 };
    }
    if (existing.count >= maxRequests) {
      return { allowed: false, retryAfterSec: Math.ceil((existing.resetAt - now) / 1000) };
    }
    existing.count += 1;
    return { allowed: true, retryAfterSec: 0 };
  };
}

/**
 * Validate a domain name format safely before passing to DNS APIs.
 */
export function isValidDomain(domain: string): boolean {
  const cleaned = domain.trim().toLowerCase();
  if (!cleaned || cleaned.length > 253) return false;
  if (
    cleaned === 'localhost' ||
    cleaned.endsWith('.localhost') ||
    cleaned.endsWith('.local') ||
    cleaned.endsWith('.internal') ||
    cleaned === 'metadata.google.internal'
  ) {
    return false;
  }
  return /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(cleaned);
}

/**
 * Generate a cryptographically random 6-digit numeric OTP code.
 */
export function generateOtpCode(): string {
  return String(crypto.randomInt(100000, 1000000));
}

/**
 * Bind an OTP code to its challengeId using HMAC-SHA256.
 */
export function hashOtpCode(challengeId: string, otp: string, secret: string): string {
  return crypto
    .createHmac('sha256', secret)
    .update(`${challengeId}:${otp.trim()}`)
    .digest('hex');
}

/**
 * Constant-time verification of an OTP against a stored HMAC hex digest.
 */
export function verifyOtpHash(challengeId: string, otp: string, secret: string, expectedHex: string): boolean {
  const actual = Buffer.from(hashOtpCode(challengeId, otp, secret), 'hex');
  const expected = Buffer.from(expectedHex, 'hex');
  if (actual.length !== expected.length || actual.length === 0) return false;
  return crypto.timingSafeEqual(actual, expected);
}

/**
 * Compute hex HMAC-SHA256 signature for webhook payload verification.
 */
export function computeHmacWebhookSignature(timestamp: string, rawBody: string, secret: string): string {
  return crypto
    .createHmac('sha256', secret)
    .update(`${timestamp}.${rawBody}`, 'utf8')
    .digest('hex');
}

/**
 * Verify an incoming webhook timestamp + HMAC-SHA256 signature with replay-window protection.
 */
export function verifyHmacWebhookSignature(
  timestamp: string,
  rawBody: string,
  signatureHex: string,
  secret: string,
  maxSkewSec = 600
): boolean {
  const tsNum = Number(timestamp);
  if (!Number.isFinite(tsNum) || tsNum <= 0) return false;
  const nowSec = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSec - tsNum) > maxSkewSec) return false;
  const expected = Buffer.from(computeHmacWebhookSignature(timestamp, rawBody, secret), 'hex');
  const actual = Buffer.from(signatureHex.trim().toLowerCase(), 'hex');
  if (expected.length !== actual.length || expected.length === 0) return false;
  return crypto.timingSafeEqual(actual, expected);
}

/**
 * Normalize a transaction ID / reference string for forgiving yet exact comparison.
 */
export function normalizePaymentId(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/**
 * Validate a plain IPv4/IPv6 address or CIDR notation (e.g. 203.0.113.5 or 198.51.100.0/24).
 */
export function isValidIpOrCidr(value: string): boolean {
  const trimmed = value.trim().replace(/^::ffff:/i, '');
  if (!trimmed) return false;
  const slashIdx = trimmed.indexOf('/');
  if (slashIdx === -1) {
    return net.isIP(trimmed) !== 0;
  }
  const ipPart = trimmed.slice(0, slashIdx);
  const maskPart = trimmed.slice(slashIdx + 1);
  if (!/^\d{1,3}$/.test(maskPart)) return false;
  const mask = Number(maskPart);
  const family = net.isIP(ipPart);
  if (family === 4) return mask >= 0 && mask <= 32;
  if (family === 6) return mask >= 0 && mask <= 128;
  return false;
}

/**
 * Validate SEO redirect destination targets to prevent open redirects or scriptable URIs.
 */
export function isSafeRedirectTarget(target: string): boolean {
  const trimmed = target.trim();
  if (!trimmed || /[\r\n\0\\]/.test(trimmed)) return false;
  if (trimmed.startsWith('/')) {
    return !trimmed.startsWith('//');
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Shallowly strip prototype-pollution keys from parsed JSON objects before Object.assign.
 */
export function stripDangerousKeys<T extends Record<string, unknown>>(obj: T): Partial<T> {
  const safe: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
    safe[k] = v;
  }
  return safe as Partial<T>;
}


