import './i18n';
import { createRoot } from 'react-dom/client'
import { HelmetProvider } from 'react-helmet-async';
import App from './App.tsx'
import './index.css'

// Auto-reload on stale chunk errors after a deploy.
// When we ship a new build, the user's cached index.html references JS filenames
// that no longer exist. Their browser gets a 404 (rewritten to index.html by
// Firebase Hosting, causing a MIME mismatch) and fails to import the chunk.
// We detect the failure and do a one-shot hard reload so they get the fresh
// index.html and the new chunk hashes.
const RELOAD_KEY = 'chunk_reload_attempted';

// Known error messages that originate from browser extensions, not our code.
// These frequently pollute the console as "Uncaught (in promise)" entries —
// we swallow them via event.preventDefault() so real errors stand out.
const EXTENSION_NOISE_PATTERNS = [
  // Fires when a Chrome extension content script's async message handler
  // disconnects (LastPass, Grammarly, Honey, Google Translate, etc.)
  'A listener indicated an asynchronous response',
  'message channel closed before a response was received',
  // Some extensions inject ResizeObserver hooks that loop
  'ResizeObserver loop',
];

function isExtensionNoise(error: any): boolean {
  const message = String(error?.message || error || '');
  return EXTENSION_NOISE_PATTERNS.some((p) => message.includes(p));
}

function handleChunkError(error: any): boolean {
  const message = String(error?.message || error || '');
  const isChunkError =
    message.includes('Failed to fetch dynamically imported module') ||
    message.includes('Importing a module script failed') ||
    message.includes('error loading dynamically imported module') ||
    message.includes('Failed to load module script') ||
    (message.includes('MIME type') && message.includes('text/html'));

  if (!isChunkError) return false;

  // Prevent infinite reload loops — but expire the guard after 60s so a
  // second real chunk failure later in the session can still recover.
  const raw = sessionStorage.getItem(RELOAD_KEY);
  const prev = raw ? parseInt(raw, 10) : 0;
  if (prev && Date.now() - prev < 60_000) return false;
  sessionStorage.setItem(RELOAD_KEY, String(Date.now()));

  console.warn('[App] Stale chunk detected — hard-reloading for fresh build...');
  // Use a cache-busting query param so any CDN edge returns a fresh response.
  // We strip it again after load so it doesn't pollute history.
  const url = new URL(window.location.href);
  url.searchParams.set('_reload', String(Date.now()));
  window.location.replace(url.toString());
  return true;
}

window.addEventListener('error', (event) => {
  // Fires for <script> load failures (tag injected for dynamic imports)
  if (event.target instanceof HTMLScriptElement || event.target instanceof HTMLLinkElement) {
    handleChunkError(new Error(`Failed to fetch dynamically imported module: ${(event.target as any).src || (event.target as any).href}`));
  }
});

window.addEventListener('unhandledrejection', (event) => {
  // Silence known extension noise so it doesn't pollute the console
  if (isExtensionNoise(event.reason)) {
    event.preventDefault();
    return;
  }
  handleChunkError(event.reason);
});

// Strip the _reload cache-busting param from the URL after a successful boot.
window.addEventListener('load', () => {
  try {
    if (window.location.search.includes('_reload=')) {
      const url = new URL(window.location.href);
      url.searchParams.delete('_reload');
      window.history.replaceState({}, '', url.toString());
    }
  } catch { /* noop */ }
});

createRoot(document.getElementById("root")!).render(
  <HelmetProvider>
    <App />
  </HelmetProvider>
);

// Clear the reload guard immediately after React successfully mounted —
// this runs synchronously on the microtask queue right after createRoot.
// If a later chunk error fires, the guard won't block the next reload.
Promise.resolve().then(() => {
  try { sessionStorage.removeItem(RELOAD_KEY); } catch { /* noop */ }
});
