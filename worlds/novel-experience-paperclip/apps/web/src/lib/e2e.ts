import type { User } from "firebase/auth";

/**
 * E2E test seam (NOVA-21). Active ONLY when the app is built/served with the
 * `VITE_E2E=true` flag (see `.env.e2e` + `vite --mode e2e`) — it is dead code in
 * every production build. It lets the Playwright suite drive the two pieces the
 * funnel can't reach over plain HTTP — Firebase Auth and the Firestore realtime
 * booking read — deterministically. REST calls (`POST /quiz`, `POST /bookings`)
 * still go through `window.fetch`, so they are stubbed at the network boundary
 * with `page.route` rather than through this seam.
 */
export const IS_E2E = import.meta.env.VITE_E2E === "true";

/** Custom event the test harness dispatches to push a new realtime snapshot. */
export const E2E_BOOKING_EVENT = "e2e:booking";

/** A signed-in stand-in so `ProtectedRoute` lets the funnel through. */
export const E2E_USER = {
  uid: "e2e-user",
  email: "e2e@novel.test",
} as unknown as User;

interface E2EWindow extends Window {
  __E2E_BOOKING__?: unknown;
  /** J8: start the session signed OUT (guest phase of the full journey). */
  __E2E_SIGNED_OUT__?: boolean;
  /** J8: override the uid the API client sends as `Bearer e2e-uid:<uid>`. */
  __E2E_UID__?: string;
}

/** sessionStorage flag set once the harness-driven signup completes, so a full
 *  page load (e.g. the checkout redirect) keeps the session signed in. */
const E2E_SIGNED_IN_KEY = "novel.e2e.signedIn";

/**
 * J8 (spec D9): the user the AuthContext seam boots with. Default: the signed-in
 * E2E_USER (every pre-J8 spec). When the harness sets `__E2E_SIGNED_OUT__` via
 * addInitScript, the session starts as a GUEST until signUp/signIn runs — which
 * marks sessionStorage so later full page loads stay signed in.
 */
export function e2eInitialUser(): User | null {
  if (typeof window === "undefined") return E2E_USER;
  try {
    const startSignedOut =
      (window as E2EWindow).__E2E_SIGNED_OUT__ === true &&
      sessionStorage.getItem(E2E_SIGNED_IN_KEY) !== "1";
    return startSignedOut ? null : E2E_USER;
  } catch {
    return E2E_USER;
  }
}

/** Persist the harness sign-in across full page loads (same tab). */
export function e2eMarkSignedIn(): void {
  try {
    sessionStorage.setItem(E2E_SIGNED_IN_KEY, "1");
  } catch {
    /* storage blocked — the seam just falls back to signed-out on reload */
  }
}

/** The uid the API client authenticates as (`Bearer e2e-uid:<uid>`, J7 bypass).
 *  Overridable per test run via `window.__E2E_UID__` so journeys get a fresh user. */
export function e2eApiUid(): string {
  if (typeof window !== "undefined") {
    const override = (window as E2EWindow).__E2E_UID__;
    if (typeof override === "string" && override.length > 0) return override;
  }
  return (E2E_USER as { uid: string }).uid;
}

/**
 * Read the current booking snapshot the harness has staged on `window`.
 * `undefined` → still loading; `"error"`/`null`/invalid → error; object → data.
 */
export function readE2EBooking(): unknown {
  if (typeof window === "undefined") return undefined;
  return (window as E2EWindow).__E2E_BOOKING__;
}

/** Subscribe to harness-driven snapshot pushes; returns an unsubscribe fn. */
export function subscribeE2EBooking(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(E2E_BOOKING_EVENT, onChange);
  return () => window.removeEventListener(E2E_BOOKING_EVENT, onChange);
}
