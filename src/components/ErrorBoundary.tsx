import { Component, lazy, type ComponentType, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, Home, RefreshCw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
  /** Changing this key resets any caught error state (e.g. route change). */
  resetKey?: string;
  /** Optional compact styling when embedded inside a layout shell. */
  compact?: boolean;
  onNavigateHome?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
  isChunkError: boolean;
}

const CHUNK_RELOAD_KEY = 'aahora-chunk-reload-once';
const CHUNK_RELOAD_TS_KEY = 'aahora-chunk-reload-ts';

export function isChunkLoadError(err: unknown): boolean {
  if (!err) return false;
  const msg = String((err as Error)?.message || err);
  return /failed to fetch dynamically imported module|importing a module script failed|loading chunk \d+ failed|loading css chunk|error loading dynamically imported module|unexpected token '<'/i.test(
    msg
  );
}

function triggerSingleChunkReload(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const lastTs = Number(window.sessionStorage.getItem(CHUNK_RELOAD_TS_KEY) || '0');
    const now = Date.now();
    // Allow at most one automatic reload per 15 seconds to avoid any reload loop
    if (lastTs && now - lastTs < 15_000) return false;
    window.sessionStorage.setItem(CHUNK_RELOAD_TS_KEY, String(now));
    window.sessionStorage.setItem(CHUNK_RELOAD_KEY, '1');
    // Bypass stale cached index.html cleanly with reload
    window.location.reload();
    return true;
  } catch {
    return false;
  }
}

/**
 * Wraps any dynamic import() (pdf-lib, jszip, PDF worker, etc.) so stale hashed
 * bundles after a live deploy retry once or trigger a single safe page reload.
 */
export async function importWithChunkRetry<T>(factory: () => Promise<T>): Promise<T> {
  try {
    const mod = await factory();
    if (typeof window !== 'undefined') {
      try {
        window.sessionStorage.removeItem(CHUNK_RELOAD_KEY);
      } catch {
        // Ignore storage restrictions
      }
    }
    return mod;
  } catch (err) {
    if (typeof window !== 'undefined' && isChunkLoadError(err)) {
      // Retry once after brief jitter (handles transient proxy/deploy switch)
      await new Promise((r) => setTimeout(r, 250));
      try {
        return await factory();
      } catch (retryErr) {
        if (isChunkLoadError(retryErr) && triggerSingleChunkReload()) {
          return await new Promise<T>(() => {});
        }
        throw retryErr;
      }
    }
    throw err;
  }
}

let chunkRecoveryInstalled = false;

/**
 * Installs global recovery for Vite preload errors & unhandled dynamic-import rejections.
 */
export function installGlobalChunkErrorRecovery(): void {
  if (typeof window === 'undefined' || chunkRecoveryInstalled) return;
  chunkRecoveryInstalled = true;

  window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault();
    triggerSingleChunkReload();
  });

  window.addEventListener('unhandledrejection', (event) => {
    if (isChunkLoadError(event.reason)) {
      if (triggerSingleChunkReload()) {
        event.preventDefault();
      }
    }
  });
}

/**
 * Wraps React.lazy() so stale hashed chunks after a VPS deploy trigger a single
 * safe hard reload instead of crashing into a blank screen.
 */
export function lazyWithRetry<T extends ComponentType<any>>(
  factory: () => Promise<{ default: T }>
) {
  return lazy(() => importWithChunkRetry(factory));
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    error: null,
    isChunkError: false,
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      error,
      isChunkError: isChunkLoadError(error),
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[AAHORA ErrorBoundary]', error, info.componentStack);
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, error: null, isChunkError: false });
    }
  }

  handleRetry = () => {
    this.setState({ hasError: false, error: null, isChunkError: false });
  };

  handleReload = () => {
    if (typeof window !== 'undefined') {
      try {
        window.sessionStorage.removeItem(CHUNK_RELOAD_KEY);
      } catch {
        // Ignore
      }
      window.location.reload();
    }
  };

  handleGoHome = () => {
    this.setState({ hasError: false, error: null, isChunkError: false });
    if (this.props.onNavigateHome) {
      this.props.onNavigateHome();
    } else if (typeof window !== 'undefined') {
      window.location.hash = '#/';
    }
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const { isChunkError, error } = this.state;
    const containerClass = this.props.compact
      ? 'min-h-[65vh] w-full flex items-center justify-center px-6 py-16 bg-[var(--aa-bg)] text-[var(--aa-text)]'
      : 'min-h-screen w-full flex items-center justify-center px-6 py-16 bg-[var(--aa-bg)] text-[var(--aa-text)]';

    return (
      <div className={containerClass}>
        <div className="w-full max-w-lg rounded-2xl border border-[var(--aa-border-strong)] bg-[var(--aa-surface)] p-7 sm:p-8 shadow-2xl space-y-5">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-[#7654F6]/15 border border-[#7654F6]/30 flex items-center justify-center text-[#7654F6] dark:text-[#A78BFA] shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="space-y-1 min-w-0">
              <h1 className="font-display text-lg sm:text-xl font-bold tracking-tight text-[var(--aa-text)]">
                {isChunkError ? 'A new version of AAHORA is available' : 'Unable to render this workspace'}
              </h1>
              <p className="text-xs sm:text-sm text-[var(--aa-muted)] leading-relaxed">
                {isChunkError
                  ? 'Your browser tried to open an outdated page bundle after an update. Reloading fetches the latest version cleanly.'
                  : 'Something interrupted this view while loading. You can retry, reload the page, or return to the AAHORA home screen.'}
              </p>
            </div>
          </div>

          {error?.message && (
            <div className="rounded-lg border border-[var(--aa-border)] bg-[var(--aa-bg-secondary)] px-3.5 py-2.5 text-[11px] font-mono text-[var(--aa-muted)] break-words">
              {error.message.slice(0, 320)}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#7654F6] hover:bg-[#6644E8] text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Reload Page</span>
            </button>
            {!isChunkError && (
              <button
                type="button"
                onClick={this.handleRetry}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[var(--aa-border-strong)] hover:bg-[var(--aa-hover)] text-[var(--aa-text)] text-xs font-medium transition-colors cursor-pointer"
              >
                <span>Try Again</span>
              </button>
            )}
            <button
              type="button"
              onClick={this.handleGoHome}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[var(--aa-border)] hover:bg-[var(--aa-hover)] text-[var(--aa-muted)] hover:text-[var(--aa-text)] text-xs font-medium transition-colors cursor-pointer"
            >
              <Home className="w-3.5 h-3.5" />
              <span>Return Home</span>
            </button>
          </div>
        </div>
      </div>
    );
  }
}
