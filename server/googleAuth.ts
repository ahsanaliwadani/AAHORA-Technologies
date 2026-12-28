import crypto from 'node:crypto';
import type { CookieOptions, Request } from 'express';
import { OAuth2Client } from 'google-auth-library';
import type { DataStore, StoredUser } from './storeTypes.ts';

export const DEFAULT_GOOGLE_CLIENT_ID =
  '274154552663-fcsoks8qgf8h6kg79n6df5063c78gqi4.apps.googleusercontent.com';
export const STATE_COOKIE_NAME = 'aahora_oauth_nonce';
export const SESSION_COOKIE_NAME = 'aahora_session';
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;
const MAX_OAUTH_STATES = 1000;

export interface GoogleOAuthConfig {
  clientId: string;
  clientSecret: string;
  callbackUrl: string;
  configured: boolean;
}

export interface VerifiedGoogleProfile {
  sub: string;
  email: string;
  emailVerified: boolean;
  name: string;
  avatarUrl?: string;
}

interface PendingOAuthState {
  stateNonceHash: string;
  oidcNonceHash: string;
  mode: 'login' | 'register';
  redirectTo: string;
  expiresAt: number;
}

// Keep pending OAuth states anchored on globalThis so module reloads cannot invalidate active logins.
const globalStore = globalThis as typeof globalThis & {
  __aahoraGoogleOAuthStates?: Map<string, PendingOAuthState>;
};
if (!globalStore.__aahoraGoogleOAuthStates) {
  globalStore.__aahoraGoogleOAuthStates = new Map<string, PendingOAuthState>();
}
const oauthStates = globalStore.__aahoraGoogleOAuthStates;

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function constantTimeHexEqual(aHex: string, bHex: string): boolean {
  const a = Buffer.from(aHex, 'hex');
  const b = Buffer.from(bHex, 'hex');
  if (a.length === 0 || a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function normalizeDisplayName(rawName: unknown, email: string): string {
  const cleaned = String(rawName || '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  if (cleaned.length >= 2) return cleaned;
  const local = email.split('@')[0] || 'AAHORA User';
  return local.slice(0, 80) || 'AAHORA User';
}

function sanitizeAvatarUrl(rawUrl: unknown): string | undefined {
  if (typeof rawUrl !== 'string') return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 512) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return undefined;
    return parsed.toString();
  } catch {
    return undefined;
  }
}

export function resolveRequestOrigin(req: Request): string {
  const protoHeader = req.get('x-forwarded-proto');
  const proto = (protoHeader || req.protocol || 'http').split(',')[0].trim().toLowerCase();
  const hostHeader = req.get('x-forwarded-host') || req.get('host') || '';
  const host = hostHeader.split(',')[0].trim();
  if (!host) return 'https://aahora.ahsanali.bond';
  return `${proto === 'https' ? 'https' : 'http'}://${host}`;
}

export function resolveGoogleOAuthConfig(req?: Request): GoogleOAuthConfig {
  const clientId = (process.env.GOOGLE_CLIENT_ID || '').trim() || DEFAULT_GOOGLE_CLIENT_ID;
  const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || '').trim();
  const explicitCallback = (process.env.GOOGLE_CALLBACK_URL || '').trim();
  const appUrl = (process.env.APP_URL || '').trim();

  let callbackUrl = 'https://aahora.ahsanali.bond/auth/google/callback';
  if (explicitCallback && /^https?:\/\//i.test(explicitCallback)) {
    callbackUrl = explicitCallback;
  } else if (appUrl && appUrl !== 'MY_APP_URL' && /^https?:\/\//i.test(appUrl)) {
    callbackUrl = `${appUrl.replace(/\/+$/, '')}/auth/google/callback`;
  } else if (req) {
    callbackUrl = `${resolveRequestOrigin(req)}/auth/google/callback`;
  }

  return {
    clientId,
    clientSecret,
    callbackUrl,
    configured: Boolean(clientId && clientSecret && !clientSecret.startsWith('MY_')),
  };
}

export function shouldUseSecureCookie(req: Request): boolean {
  if (req.secure) return true;
  const xfProto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
  if (xfProto.split(',')[0].trim() === 'https') return true;
  const host = String(req.get('x-forwarded-host') || req.get('host') || '').toLowerCase();
  const isLocalHost =
    host.startsWith('localhost') || host.startsWith('127.0.0.1') || host.startsWith('[::1]');
  const appUrl = (process.env.APP_URL || '').trim().toLowerCase();
  if (!isLocalHost && appUrl.startsWith('https://')) return true;
  return false;
}

export function getSessionCookieOptions(req: Request, maxAgeMs = SESSION_TTL_MS): CookieOptions {
  const secure = shouldUseSecureCookie(req);
  return {
    httpOnly: true,
    secure,
    sameSite: secure ? 'none' : 'lax',
    path: '/',
    maxAge: maxAgeMs,
  };
}

export function getStateCookieOptions(req: Request, maxAgeMs = OAUTH_STATE_TTL_MS): CookieOptions {
  const secure = shouldUseSecureCookie(req);
  return {
    httpOnly: true,
    secure,
    sameSite: secure ? 'none' : 'lax',
    path: '/',
    maxAge: maxAgeMs,
  };
}

export function isAllowedMutationOrigin(req: Request): boolean {
  const secFetchSite = String(req.headers['sec-fetch-site'] || '').toLowerCase();
  if (secFetchSite === 'cross-site') return false;

  const allowedOrigins = new Set<string>();
  allowedOrigins.add('https://aahora.ahsanali.bond');

  const appUrl = (process.env.APP_URL || '').trim();
  if (appUrl && /^https?:\/\//i.test(appUrl)) {
    try {
      allowedOrigins.add(new URL(appUrl).origin);
    } catch {
      // Ignore malformed env value
    }
  }

  const reqOrigin = resolveRequestOrigin(req);
  try {
    allowedOrigins.add(new URL(reqOrigin).origin);
  } catch {
    // Ignore
  }

  const directHost = req.get('host');
  if (directHost) {
    allowedOrigins.add(`http://${directHost}`);
    allowedOrigins.add(`https://${directHost}`);
  }

  const originHeader = req.get('origin');
  if (originHeader) {
    try {
      return allowedOrigins.has(new URL(originHeader).origin);
    } catch {
      return false;
    }
  }

  const refererHeader = req.get('referer');
  if (refererHeader) {
    try {
      return allowedOrigins.has(new URL(refererHeader).origin);
    } catch {
      return false;
    }
  }

  return true;
}

export function sanitizeSafeRedirectTarget(raw: unknown): string {
  if (typeof raw !== 'string') return '/#/dashboard/overview';
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 300) return '/#/dashboard/overview';
  if (/[\r\n\t\0\\]/.test(trimmed)) return '/#/dashboard/overview';

  if (trimmed.startsWith('#/')) {
    return `/${trimmed}`;
  }
  if (trimmed.startsWith('/#/')) {
    return trimmed;
  }
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    // Reject protocol-like paths such as /https:
    if (/^\/[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
      return '/#/dashboard/overview';
    }
    return trimmed;
  }
  return '/#/dashboard/overview';
}

export function buildAuthErrorRedirect(message: string): string {
  const safeMsg = message.trim().slice(0, 180) || 'Google sign-in failed.';
  return `/#/login?auth_error=${encodeURIComponent(safeMsg)}`;
}

function pruneExpiredOAuthStates() {
  const now = Date.now();
  for (const [key, entry] of oauthStates.entries()) {
    if (entry.expiresAt <= now) {
      oauthStates.delete(key);
    }
  }
  while (oauthStates.size >= MAX_OAUTH_STATES) {
    const oldestKey = oauthStates.keys().next().value;
    if (!oldestKey) break;
    oauthStates.delete(oldestKey);
  }
}

export function createGoogleOAuthState(
  mode: 'login' | 'register' = 'login',
  redirectTo = '/#/dashboard/overview'
): { state: string; stateNonce: string; oidcNonce: string } {
  pruneExpiredOAuthStates();
  const state = crypto.randomBytes(32).toString('base64url');
  const stateNonce = crypto.randomBytes(32).toString('base64url');
  const oidcNonce = crypto.randomBytes(24).toString('base64url');

  oauthStates.set(state, {
    stateNonceHash: sha256Hex(stateNonce),
    oidcNonceHash: sha256Hex(oidcNonce),
    mode: mode === 'register' ? 'register' : 'login',
    redirectTo: sanitizeSafeRedirectTarget(redirectTo),
    expiresAt: Date.now() + OAUTH_STATE_TTL_MS,
  });

  return { state, stateNonce, oidcNonce };
}

export function consumeGoogleOAuthState(
  state: unknown,
  stateNonceCookie: unknown
):
  | { ok: true; oidcNonceHash: string; mode: 'login' | 'register'; redirectTo: string }
  | { ok: false; error: string } {
  pruneExpiredOAuthStates();

  if (typeof state !== 'string' || !state.trim()) {
    return { ok: false, error: 'Missing OAuth state parameter.' };
  }
  const entry = oauthStates.get(state);
  // Single-use: always remove regardless of validation outcome
  oauthStates.delete(state);

  if (!entry || entry.expiresAt <= Date.now()) {
    return { ok: false, error: 'Google sign-in session expired. Please try again.' };
  }

  if (typeof stateNonceCookie !== 'string' || !stateNonceCookie.trim()) {
    return { ok: false, error: 'Browser verification cookie missing. Please try signing in again.' };
  }

  if (!constantTimeHexEqual(sha256Hex(stateNonceCookie), entry.stateNonceHash)) {
    return { ok: false, error: 'OAuth security verification failed. Please try again.' };
  }

  return {
    ok: true,
    oidcNonceHash: entry.oidcNonceHash,
    mode: entry.mode,
    redirectTo: entry.redirectTo,
  };
}

export function buildGoogleAuthorizationUrl(
  config: GoogleOAuthConfig,
  params: { state: string; oidcNonce: string }
): string {
  const client = new OAuth2Client(config.clientId, config.clientSecret, config.callbackUrl);
  return client.generateAuthUrl({
    scope: ['openid', 'email', 'profile'],
    state: params.state,
    nonce: params.oidcNonce,
    prompt: 'select_account',
    include_granted_scopes: false,
  });
}

export interface GoogleTokenClientLike {
  getToken: (params: { code: string; redirect_uri?: string }) => Promise<{ tokens: { id_token?: string | null } }>;
  verifyIdToken: (params: {
    idToken: string;
    audience: string;
  }) => Promise<{ getPayload: () => Record<string, unknown> | undefined }>;
}

export async function verifyGoogleIdTokenPayload(
  payload: Record<string, unknown> | undefined,
  expectedClientId: string,
  expectedOidcNonceHash: string
): Promise<{ ok: true; profile: VerifiedGoogleProfile } | { ok: false; error: string }> {
  if (!payload) {
    return { ok: false, error: 'Google ID token payload was empty.' };
  }

  const aud = payload.aud;
  const audValid = Array.isArray(aud) ? aud.includes(expectedClientId) : aud === expectedClientId;
  if (!audValid) {
    return { ok: false, error: 'Google token audience mismatch.' };
  }

  const iss = typeof payload.iss === 'string' ? payload.iss : '';
  if (iss !== 'https://accounts.google.com' && iss !== 'accounts.google.com') {
    return { ok: false, error: 'Invalid Google token issuer.' };
  }

  const exp = typeof payload.exp === 'number' ? payload.exp : Number(payload.exp);
  if (!Number.isFinite(exp) || exp * 1000 <= Date.now()) {
    return { ok: false, error: 'Google authentication token has expired.' };
  }

  const sub = typeof payload.sub === 'string' ? payload.sub.trim() : '';
  if (!sub || sub.length > 128) {
    return { ok: false, error: 'Missing Google account subject identifier.' };
  }

  const emailRaw = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
  if (!emailRaw || !emailRaw.includes('@') || emailRaw.length > 180) {
    return { ok: false, error: 'Google account did not return a valid email address.' };
  }

  if (payload.email_verified !== true) {
    return { ok: false, error: 'Your Google email address must be verified before signing in.' };
  }

  const tokenNonce = typeof payload.nonce === 'string' ? payload.nonce : '';
  if (!tokenNonce || !constantTimeHexEqual(sha256Hex(tokenNonce), expectedOidcNonceHash)) {
    return { ok: false, error: 'Google OpenID nonce verification failed.' };
  }

  return {
    ok: true,
    profile: {
      sub,
      email: emailRaw,
      emailVerified: true,
      name: normalizeDisplayName(payload.name, emailRaw),
      avatarUrl: sanitizeAvatarUrl(payload.picture),
    },
  };
}

export async function exchangeAndVerifyGoogleCode(
  config: GoogleOAuthConfig,
  code: string,
  expectedOidcNonceHash: string,
  customClient?: GoogleTokenClientLike
): Promise<{ ok: true; profile: VerifiedGoogleProfile } | { ok: false; error: string }> {
  const client: GoogleTokenClientLike =
    customClient ||
    (new OAuth2Client(config.clientId, config.clientSecret, config.callbackUrl) as unknown as GoogleTokenClientLike);

  const tokenResp = await client.getToken({
    code,
    redirect_uri: config.callbackUrl,
  });
  const idToken = tokenResp?.tokens?.id_token;
  if (!idToken || typeof idToken !== 'string') {
    return { ok: false, error: 'Google did not return an ID token.' };
  }

  const ticket = await client.verifyIdToken({
    idToken,
    audience: config.clientId,
  });
  const payload = ticket.getPayload();
  return verifyGoogleIdTokenPayload(payload, config.clientId, expectedOidcNonceHash);
}

export interface GoogleUserResolutionHooks {
  addAudit: (actor: string, action: string, target: string, result?: 'ok' | 'error') => void;
  addNotification: (
    category: 'registration' | 'payment' | 'failed_payment' | 'ticket' | 'security' | 'system' | 'subscription',
    title: string,
    body: string,
    targetSection?: 'users'
  ) => void;
  dispatchOutboundWebhooks: (event: string, payload: Record<string, unknown>) => void;
}

export function resolveOrCreateGoogleUser(
  store: DataStore,
  profile: VerifiedGoogleProfile,
  hooks: GoogleUserResolutionHooks
):
  | { ok: true; user: StoredUser; action: 'login_google' | 'linked_existing' | 'registered_google' }
  | { ok: false; status: number; error: string } {
  const nowIso = new Date().toISOString();

  // 1. Lookup by linked Google subject ID
  const byGoogleId = store.users.find((u) => u.googleId === profile.sub);
  if (byGoogleId) {
    if (byGoogleId.deletedAt) {
      return { ok: false, status: 403, error: 'This account is no longer active.' };
    }
    if (byGoogleId.banned) {
      return {
        ok: false,
        status: 403,
        error: byGoogleId.banReason
          ? `Account suspended: ${byGoogleId.banReason}`
          : 'This account has been suspended by an administrator.',
      };
    }

    byGoogleId.lastLoginAt = nowIso;
    byGoogleId.emailVerified = true;
    const providers = new Set<'password' | 'google'>(
      Array.isArray(byGoogleId.authProviders)
        ? byGoogleId.authProviders
        : byGoogleId.passwordHash
          ? ['password']
          : []
    );
    providers.add('google');
    byGoogleId.authProviders = Array.from(providers);

    if (profile.avatarUrl && (!byGoogleId.avatarUrl || byGoogleId.avatarUrl.includes('googleusercontent.com'))) {
      byGoogleId.avatarUrl = profile.avatarUrl;
    }

    return { ok: true, user: byGoogleId, action: 'login_google' };
  }

  // 2. Lookup by verified normalized email -> secure linking without overwriting password/plan/role
  const byEmail = store.users.find((u) => u.email.toLowerCase() === profile.email);
  if (byEmail) {
    if (byEmail.deletedAt) {
      return { ok: false, status: 403, error: 'This account is no longer active.' };
    }
    if (byEmail.banned) {
      return {
        ok: false,
        status: 403,
        error: byEmail.banReason
          ? `Account suspended: ${byEmail.banReason}`
          : 'This account has been suspended by an administrator.',
      };
    }
    if (byEmail.googleId && byEmail.googleId !== profile.sub) {
      return {
        ok: false,
        status: 409,
        error: 'This email address is already linked to another Google account.',
      };
    }
    if (byEmail.emailVerified === false) {
      return {
        ok: false,
        status: 409,
        error: 'Please verify your existing account email before linking Google Sign-In.',
      };
    }

    byEmail.googleId = profile.sub;
    byEmail.googleLinkedAt = nowIso;
    byEmail.emailVerified = true;
    byEmail.lastLoginAt = nowIso;

    const providers = new Set<'password' | 'google'>(
      Array.isArray(byEmail.authProviders) ? byEmail.authProviders : []
    );
    if (byEmail.passwordHash) providers.add('password');
    providers.add('google');
    byEmail.authProviders = Array.from(providers);

    if (!byEmail.name || byEmail.name.trim().length < 2) {
      byEmail.name = profile.name;
    }
    if (!byEmail.avatarUrl && profile.avatarUrl) {
      byEmail.avatarUrl = profile.avatarUrl;
    }

    hooks.addAudit(byEmail.email, 'user.google_linked', byEmail.id);
    return { ok: true, user: byEmail, action: 'linked_existing' };
  }

  // 3. New Google user creation
  if (store.siteSettings.registrationOpen === false) {
    return {
      ok: false,
      status: 403,
      error: 'New account registrations are temporarily closed by the administrator.',
    };
  }

  const newUser: StoredUser = {
    id: crypto.randomUUID(),
    email: profile.email,
    name: profile.name,
    passwordHash: '',
    googleId: profile.sub,
    authProviders: ['google'],
    ...(profile.avatarUrl ? { avatarUrl: profile.avatarUrl } : {}),
    googleLinkedAt: nowIso,
    role: 'user',
    plan: 'free',
    billingCycle: 'monthly',
    emailVerified: true,
    lastLoginAt: nowIso,
    createdAt: nowIso,
    favorites: [],
    storageUsedBytes: 0,
  };

  store.users.push(newUser);
  hooks.addAudit(newUser.email, 'user.register_google', newUser.id);
  hooks.addNotification(
    'registration',
    'New Google User Registered',
    `${newUser.name} (${newUser.email}) joined AAHORA with Google.`,
    'users'
  );
  hooks.dispatchOutboundWebhooks('user.registered', {
    userId: newUser.id,
    email: newUser.email,
    name: newUser.name,
    provider: 'google',
  });

  return { ok: true, user: newUser, action: 'registered_google' };
}

function escapeHtmlText(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderGoogleCallbackHtml(params: {
  ok: boolean;
  redirectTo: string;
  errorMessage?: string;
}): string {
  const safeRedirect = params.ok
    ? sanitizeSafeRedirectTarget(params.redirectTo)
    : buildAuthErrorRedirect(params.errorMessage || 'Google sign-in failed.');
  const payload = params.ok
    ? { type: 'AAHORA_OAUTH_SUCCESS', redirectTo: safeRedirect }
    : { type: 'AAHORA_OAUTH_ERROR', error: params.errorMessage || 'Google sign-in failed.', redirectTo: safeRedirect };
  const serializedPayload = JSON.stringify(payload).replace(/</g, '\\u003c');
  const serializedRedirect = JSON.stringify(safeRedirect).replace(/</g, '\\u003c');
  const heading = params.ok ? 'Signed in to AAHORA' : 'Sign-in could not be completed';
  const body = params.ok
    ? 'Returning you to your AAHORA workspace...'
    : escapeHtmlText(params.errorMessage || 'Please close this window and try again.');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtmlText(heading)} — AAHORA</title>
  <style>
    body {
      margin: 0;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      font-family: Inter, -apple-system, BlinkMacSystemFont, sans-serif;
      background: #090811;
      color: #F8F7FF;
      padding: 24px;
    }
    .card {
      max-width: 400px;
      width: 100%;
      background: #100D1C;
      border: 1px solid rgba(167, 139, 250, 0.22);
      border-radius: 16px;
      padding: 28px;
      text-align: center;
    }
    h1 { margin: 0 0 10px; font-size: 18px; font-weight: 600; }
    p { margin: 0 0 18px; font-size: 13px; color: #A7A2B8; line-height: 1.5; }
    a {
      display: inline-block;
      padding: 10px 18px;
      border-radius: 10px;
      background: #7654F6;
      color: #FFFFFF;
      text-decoration: none;
      font-size: 13px;
      font-weight: 600;
    }
  </style>
</head>
<body>
  <div class="card">
    <h1>${escapeHtmlText(heading)}</h1>
    <p>${body}</p>
    <a href="${escapeHtmlText(safeRedirect)}">Continue to AAHORA</a>
  </div>
  <script>
    (function () {
      var msg = ${serializedPayload};
      var fallbackUrl = ${serializedRedirect};
      var sentToOpener = false;
      try {
        if (window.opener && !window.opener.closed) {
          window.opener.postMessage(msg, window.location.origin);
          sentToOpener = true;
          window.setTimeout(function () { window.close(); }, 120);
        }
      } catch (e) {}
      if (!sentToOpener) {
        window.location.replace(fallbackUrl);
      }
    })();
  </script>
</body>
</html>`;
}
