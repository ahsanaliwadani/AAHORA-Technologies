import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import type { UserProfile } from '../types/toolnova';

interface GoogleSignInButtonProps {
  mode: 'login' | 'register';
  redirectTo?: string;
  disabled?: boolean;
  onSuccess: (user: UserProfile, redirectTo?: string) => void;
  onError: (message: string) => void;
}

export function GoogleSignInButton({
  mode,
  redirectTo = '/#/dashboard/overview',
  disabled = false,
  onSuccess,
  onError,
}: GoogleSignInButtonProps) {
  const [loading, setLoading] = useState(false);
  const activeRef = useRef(false);
  const cleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      cleanupRef.current?.();
    };
  }, []);

  const handleClick = async () => {
    if (disabled || loading || activeRef.current) return;
    activeRef.current = true;
    setLoading(true);
    onError('');

    let popup: Window | null = null;
    try {
      popup = window.open(
        '',
        'aahora_google_auth',
        'width=500,height=640,menubar=no,toolbar=no,location=yes,status=no,resizable=yes,scrollbars=yes'
      );
    } catch {
      popup = null;
    }

    if (!popup || popup.closed) {
      const inIframe = (() => {
        try {
          return window.self !== window.top;
        } catch {
          return true;
        }
      })();

      if (!inIframe) {
        const directUrl = `/auth/google?mode=${encodeURIComponent(mode)}&redirect=${encodeURIComponent(redirectTo)}`;
        window.location.assign(directUrl);
        return;
      }

      activeRef.current = false;
      setLoading(false);
      onError('Popup was blocked by your browser. Please allow popups for AAHORA and try again.');
      return;
    }

    let settled = false;
    let pollTimer: number | null = null;

    const cleanup = () => {
      window.removeEventListener('message', onMessage);
      if (pollTimer !== null) {
        window.clearInterval(pollTimer);
        pollTimer = null;
      }
      cleanupRef.current = null;
      activeRef.current = false;
      setLoading(false);
    };

    const onMessage = async (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (event.source && event.source !== popup) return;
      const data = event.data as { type?: string; error?: string; redirectTo?: string } | null;
      if (!data || (data.type !== 'AAHORA_OAUTH_SUCCESS' && data.type !== 'AAHORA_OAUTH_ERROR')) {
        return;
      }

      settled = true;
      try {
        popup?.close();
      } catch {
        // Ignore
      }

      if (data.type === 'AAHORA_OAUTH_ERROR') {
        cleanup();
        onError(data.error || 'Google sign-in could not be completed.');
        return;
      }

      try {
        const status = await api.getGoogleAuthStatus();
        cleanup();
        if (status.authenticated && status.user) {
          onSuccess(status.user, data.redirectTo || redirectTo);
        } else {
          onError('Signed in with Google, but session could not be restored. Please check browser cookie settings.');
        }
      } catch (err) {
        cleanup();
        onError(err instanceof Error ? err.message : 'Unable to finalize Google sign-in.');
      }
    };

    cleanupRef.current = cleanup;
    window.addEventListener('message', onMessage);

    try {
      const { url } = await api.startGoogleAuthPopupUrl({ mode, redirect: redirectTo });
      if (popup.closed) {
        cleanup();
        return;
      }
      popup.location.href = url;

      pollTimer = window.setInterval(async () => {
        if (settled) return;
        if (popup && popup.closed) {
          if (pollTimer !== null) {
            window.clearInterval(pollTimer);
            pollTimer = null;
          }
          try {
            const status = await api.getGoogleAuthStatus();
            cleanup();
            if (status.authenticated && status.user) {
              onSuccess(status.user, redirectTo);
            }
          } catch {
            cleanup();
          }
        }
      }, 450);
    } catch (err) {
      try {
        popup.close();
      } catch {
        // Ignore
      }
      cleanup();
      onError(err instanceof Error ? err.message : 'Google Sign-In is currently unavailable.');
    }
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={disabled || loading}
      aria-busy={loading}
      className="w-full h-11 px-4 rounded-xl border border-[var(--aa-border-strong)] bg-[var(--aa-surface)] hover:bg-[var(--aa-hover)] text-[var(--aa-text)] text-sm font-medium inline-flex items-center justify-center gap-3 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--aa-primary)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--aa-bg)] disabled:opacity-55 disabled:cursor-not-allowed cursor-pointer select-none"
    >
      {loading ? (
        <span
          aria-hidden="true"
          className="w-4 h-4 rounded-full border-2 border-[var(--aa-primary)] border-t-transparent animate-spin shrink-0"
        />
      ) : (
        <svg className="w-[18px] h-[18px] shrink-0" viewBox="0 0 24 24" aria-hidden="true">
          <path
            fill="#4285F4"
            d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
          />
          <path
            fill="#34A853"
            d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
          />
          <path
            fill="#FBBC05"
            d="M5.27 14.29c-.24-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
          />
          <path
            fill="#EA4335"
            d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
          />
        </svg>
      )}
      <span>{loading ? 'Connecting to Google...' : 'Continue with Google'}</span>
    </button>
  );
}
