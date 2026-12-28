export interface CookieConsentPreferences {
  version: 1;
  essential: true;
  analytics: boolean;
  functional: boolean;
  marketing: boolean;
  updatedAt: string;
}

const CONSENT_STORAGE_KEY = 'aahora-cookie-consent-v1';
const LEGACY_ACK_KEY = 'aahora-cookie-ack';
export const COOKIE_CONSENT_CHANGED_EVENT = 'aahora:cookie-consent-changed';
export const OPEN_COOKIE_PREFS_EVENT = 'aahora:open-cookie-preferences';

export function getCookieConsent(): CookieConsentPreferences | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(CONSENT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CookieConsentPreferences>;
    if (!parsed || typeof parsed !== 'object' || parsed.version !== 1) return null;
    return {
      version: 1,
      essential: true,
      analytics: Boolean(parsed.analytics),
      functional: Boolean(parsed.functional),
      marketing: Boolean(parsed.marketing),
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function saveCookieConsent(
  prefs: Pick<CookieConsentPreferences, 'analytics' | 'functional' | 'marketing'>
): CookieConsentPreferences {
  const next: CookieConsentPreferences = {
    version: 1,
    essential: true,
    analytics: Boolean(prefs.analytics),
    functional: Boolean(prefs.functional),
    marketing: Boolean(prefs.marketing),
    updatedAt: new Date().toISOString(),
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(next));
      window.localStorage.setItem(LEGACY_ACK_KEY, '1');
    } catch {
      // ignore storage quota errors
    }
    window.dispatchEvent(new CustomEvent<CookieConsentPreferences>(COOKIE_CONSENT_CHANGED_EVENT, { detail: next }));
  }
  return next;
}

export function hasAnalyticsConsent(): boolean {
  return Boolean(getCookieConsent()?.analytics);
}

export function openCookiePreferences() {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(OPEN_COOKIE_PREFS_EVENT));
}
