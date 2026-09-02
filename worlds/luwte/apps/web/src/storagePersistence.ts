/**
 * PRD 5.6 keeps the check-in offline-first: `saveCheckin` writes to
 * Firestore's local IndexedDB cache and returns before the network is
 * involved, which is correct and deliberate. What it cannot cover is the
 * cache itself disappearing before it ever syncs — Firestore has nothing to
 * reject in that case, so the write is just gone, silently.
 *
 * Two independent, sourced mechanisms make that a real risk on iOS Safari
 * rather than a theoretical one:
 *
 * - WebKit's Intelligent Tracking Prevention caps script-writable storage,
 *   including IndexedDB, after seven days without the person interacting
 *   with the site. A home-screen web app used to be exempt from this;
 *   WebKit's own 2023 post ("Updates to Storage Policy",
 *   webkit.org/blog/14403) changed a standalone home-screen app to have "the
 *   same origin quota and overall quota as when it is opened in a browser
 *   app" — the old blanket exemption no longer straightforwardly holds.
 * - Independently of any time-based cap, iOS evicts storage under general
 *   disk-pressure with no prompt, and this has shipped as a real defect:
 *   bugs.webkit.org #266559 describes Safari wiping LocalStorage and
 *   IndexedDB for *all* origins, not just idle ones, due to an
 *   uninitialized quota variable — fixed January 2024, which only means it
 *   is not happening for that exact reason today, not that the mechanism
 *   itself is gone.
 *
 * `navigator.storage.persist()` is the standard, narrow mitigation: it asks
 * the browser to exempt this origin from storage eviction under normal
 * pressure. Support on Safari/iOS arrived in Safari 17 (2023) — before that
 * the API is simply absent, hence the existence check below rather than an
 * assumption. Safari can and does grant it without ever prompting anyone,
 * which matters here: there is no permission UI to design around.
 *
 * This is a best-effort request, not a guarantee — iOS document repeatedly
 * that it offers no *guaranteed* persistent storage the way desktop
 * platforms do, and persistence can still be revoked under severe pressure.
 * It is still worth calling, because it can only improve the odds and never
 * worsen them, and every practitioner write-up on shipping Firestore against
 * Safari names it as the first thing to do. It must never throw into a
 * caller: this runs on the way to signing somebody in, and a rejected or
 * missing Storage API must not become the reason sign-in itself breaks.
 */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (typeof navigator === 'undefined') return false;
    if (!navigator.storage?.persist) return false;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}
