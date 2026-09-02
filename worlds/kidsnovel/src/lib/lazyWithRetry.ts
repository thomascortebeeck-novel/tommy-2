import { lazy, ComponentType } from 'react';

/**
 * Drop-in replacement for React.lazy() that recovers from stale-chunk errors
 * after a deploy.
 *
 * The problem: Vite emits hash-named chunks (SignIn-ABCD1234.js). The
 * currently-loaded index.html references them directly. After a new deploy,
 * those exact filenames no longer exist on Firebase Hosting — the new index.html
 * points at a new hash. If a user keeps their tab open across the deploy and
 * then navigates to a route whose chunk hadn't loaded yet, React.lazy() tries
 * to import('/assets/SignIn-ABCD1234.js'), gets a 404 → Firebase SPA fallback
 * serves index.html → browser rejects it ("Expected JS, got text/html") →
 * blank page.
 *
 * The fix: wrap the dynamic import. On failure we force a full-page reload
 * so the browser picks up the fresh index.html (and its fresh chunk hashes).
 * A sessionStorage flag ensures we only reload ONCE per chunk per session so
 * we can't end up in a reload loop if the failure has some other cause
 * (offline, corporate firewall, real bug).
 *
 * Usage is identical to lazy():
 *   const SignIn = lazyWithRetry(() => import('./pages/auth/SignIn'));
 */
export function lazyWithRetry<T extends ComponentType<any>>(
  importFn: () => Promise<{ default: T }>,
): React.LazyExoticComponent<T> {
  return lazy(async () => {
    const STORAGE_KEY = 'chunk-reload-attempts';
    const MAX_ATTEMPTS = 1;

    try {
      const mod = await importFn();
      // Success — clear the reload counter so a later failure in this same
      // session (e.g. another deploy lands while the tab is still open) still
      // gets its one free reload. We deliberately do NOT reset at module load
      // because that runs before the first lazy import resolves, which would
      // turn a real stale-chunk failure into an infinite reload loop.
      try {
        sessionStorage.removeItem(STORAGE_KEY);
      } catch {
        // sessionStorage unavailable — ignore
      }
      return mod;
    } catch (err) {
      // Narrow: only treat dynamic-import / network failures as stale chunks.
      // Real runtime errors inside the imported module will still propagate.
      const msg = (err as Error)?.message || String(err);
      const isChunkLoadError =
        /Failed to fetch dynamically imported module/i.test(msg) ||
        /error loading dynamically imported module/i.test(msg) ||
        /Loading chunk .* failed/i.test(msg) ||
        /Importing a module script failed/i.test(msg) ||
        /Expected a JavaScript-or-Wasm module script/i.test(msg);

      if (!isChunkLoadError) throw err;

      let attempts = 0;
      try {
        attempts = Number(sessionStorage.getItem(STORAGE_KEY) || '0');
      } catch {
        // sessionStorage can throw in private mode / sandboxed iframes — fall through
      }

      if (attempts >= MAX_ATTEMPTS) {
        // Already reloaded once and still failing. Surface the real error so
        // the error boundary (or a support-contact fallback) can show something.
        console.error('[lazyWithRetry] chunk still failing after reload:', msg);
        throw err;
      }

      try {
        sessionStorage.setItem(STORAGE_KEY, String(attempts + 1));
      } catch {
        // Non-fatal
      }

      console.warn('[lazyWithRetry] stale chunk detected, reloading page:', msg);
      // Force a full navigation to pick up the fresh index.html. location.reload()
      // would sometimes keep the cached index, so we use assign() to the same
      // URL — equivalent to a hard navigation.
      window.location.assign(window.location.href);

      // Return a never-resolving promise so React doesn't try to render an
      // error state in the split-second before the navigation kicks in.
      return new Promise<{ default: T }>(() => { /* never resolves */ });
    }
  });
}

/**
 * Clear the reload-attempts counter. Call this after a successful navigation
 * or at app startup so a second failure (hours later, after another deploy)
 * is treated as fresh rather than "already tried".
 */
export function resetChunkRetryCounter(): void {
  try {
    sessionStorage.removeItem('chunk-reload-attempts');
  } catch {
    // no-op
  }
}
