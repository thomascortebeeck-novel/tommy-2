const KEY = 'luwte.pendingInvite';

/**
 * An invite link opened by someone who is not signed in yet sends them
 * through sign-in and possibly onboarding first. The code has to survive that
 * detour, or the link only works for people who already have an account —
 * which is the opposite of what an invite is for.
 *
 * **localStorage, not sessionStorage — changed 2026-08-07.** sessionStorage
 * is scoped to one tab, and this population routinely loses tabs to iOS
 * reclaiming backgrounded Safari tabs under memory pressure: the phone locks
 * on the train, Safari is asked for RAM back, and the tab holding the code is
 * gone on return — nothing to do with installing anything. localStorage
 * survives that, at no cost: an invite is read-only until `redeemInvite`
 * actually claims it (verified, sourced and unsourced, in
 * `.superpowers/sdd/pilot-durability-report.md`), so a code sitting in
 * storage for longer than one tab's life grants nothing by itself, and a
 * half-finished invite is found and offered again rather than silently
 * forgotten — `Join.tsx` clears it the moment the detour actually concludes.
 *
 * **What this does not, and cannot, fix:** iOS gives a web app added to the
 * home screen its own storage partition, isolated from every Safari tab —
 * confirmed independently, not assumed — and neither localStorage nor
 * sessionStorage crosses that boundary. Nor can the manifest's `start_url`
 * carry a per-invite code; it is fixed at build time and iOS launches the
 * home-screen icon at exactly that URL regardless of which page was open
 * when it was added. No client-side storage choice closes this gap.
 *
 * What still holds: the invite itself lives in Firestore, keyed by its code,
 * valid for `INVITE_TTL_DAYS`, and is never consumed by any of this — only by
 * `redeemInvite`. So the recovery is the original link, not memory of any
 * kind: iOS opens a tapped link in Safari always, never in an installed
 * standalone app, so re-opening the link someone was sent — from the same
 * message, days later if need be — lands back in the one place that can
 * still resolve it, carrying the code in the URL rather than in storage.
 *
 * Reading never consumes. The code is cleared once the join screen has
 * actually reached a conclusion, so a double render cannot swallow it.
 */
export function rememberInvite(code: string): void {
  try {
    localStorage.setItem(KEY, code);
  } catch {
    // Private browsing with storage refused. The link still works for anyone
    // already signed in, which is the common case.
  }
}

export function peekPendingInvite(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function clearPendingInvite(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nothing was stored, so nothing to clear.
  }
}
