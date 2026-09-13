/**
 * GTM `purchase` event (marketing-attribution-gtm, spec §5) — the conversion
 * signal ad platforms (Meta/Google Enhanced Conversions) use for ROAS/CPA
 * optimization. Gated on advertising consent (consent.ts, GDPR/ePrivacy
 * default-deny) and guarded once-per-transaction so a page reload, a retried
 * success callback, React StrictMode's double-effect, or two concurrent calls
 * for the same order never double-count a sale.
 *
 * The guard is TWO layers, both claimed SYNCHRONOUSLY before the first `await`
 * (the atomicity that matters — JS runs the pre-await prefix to completion
 * before any other call can interleave): an in-memory module-level Set (dedupes
 * within the page session, works even when storage is blocked) AND a
 * localStorage key (dedupes across reloads). A conversion is reserved once and
 * NEVER un-reserved on a later failure — a missed retry is far better than a
 * double-counted sale.
 *
 * Customer identifiers (user_id, email) leave the browser as SHA-256 + MD5
 * hashes ONLY, never in the clear — email is normalized (hash.ts's
 * `normalizeEmail`) before hashing so casing/whitespace never fragments
 * platform-side matching. An identifier that is absent OR empty (a blank
 * user_id, an email that normalizes to "") is OMITTED rather than hashed:
 * hashing the empty string yields a constant pseudo-identifier that would
 * spuriously match unrelated users, so it must never be sent.
 */
import { isAdvertisingAllowed } from "./consent";
import { pushDataLayer } from "./gtm";
import { hashIdentifier, normalizeEmail } from "./hash";
import { notifyCritical } from "./notify";

export interface PurchaseInput {
  transactionId: string;
  value?: number;
  currency?: string;
  plan: string;
  userId?: string | number | null;
  email?: string | null;
}

/** localStorage key guarding a single push per transaction (survives reloads). */
function firedKey(transactionId: string): string {
  return `novel_purchase_fired:${transactionId}`;
}

/**
 * In-memory guard: transaction ids fired in THIS page session. Claimed
 * synchronously before any await, so two concurrent `firePurchase` calls for
 * the same id can't both slip past the check (the localStorage layer alone
 * can't dedupe concurrent calls — its write lands after the hash awaits, and
 * is a no-op when storage is blocked).
 */
const firedTransactions = new Set<string>();

/**
 * Build and push the `purchase` dataLayer event. Returns `false` (nothing
 * pushed) when advertising consent is absent, or when this `transactionId`
 * was already reserved (in-memory Set OR localStorage). Returns `true` only
 * when the event was actually pushed.
 *
 * A blocked/corrupt localStorage READ degrades to "not yet fired" (reported
 * via notifyCritical, never thrown) — losing the cross-reload guard is
 * preferable to silently dropping a real conversion, and the in-memory Set
 * still dedupes within this page session.
 */
export async function firePurchase(p: PurchaseInput): Promise<boolean> {
  if (!isAdvertisingAllowed()) return false;

  const key = firedKey(p.transactionId);

  // --- Reservation (all SYNCHRONOUS, before the first await) ---
  // In-memory guard first: dedupes concurrent calls + a blocked-storage session.
  if (firedTransactions.has(p.transactionId)) return false;
  try {
    if (localStorage.getItem(key)) {
      firedTransactions.add(p.transactionId);
      return false;
    }
  } catch (err) {
    // Blocked/corrupt storage READ — fail open (favor firing the conversion).
    // The in-memory Set claimed just below still dedupes within this session.
    notifyCritical("purchaseEvent.guardRead", err, { transactionId: p.transactionId });
  }

  // Claim the reservation NOW, before any await, so a concurrent caller for the
  // same id sees it and bails. Never cleared on a later failure.
  firedTransactions.add(p.transactionId);
  try {
    localStorage.setItem(key, new Date().toISOString());
  } catch (err) {
    notifyCritical("purchaseEvent.guardWrite", err, { transactionId: p.transactionId });
  }

  const event: Record<string, unknown> = {
    event: "purchase",
    transaction_id: p.transactionId,
    ...(p.value !== undefined ? { value: p.value } : {}),
    ...(p.currency !== undefined ? { currency: p.currency } : {}),
    plan: p.plan,
  };

  // Absent OR empty → omit. Never hash the empty string (constant pseudo-id).
  const userIdStr = p.userId === undefined || p.userId === null ? "" : String(p.userId);
  if (userIdStr !== "") {
    const { sha256, md5 } = await hashIdentifier(userIdStr);
    event.user_id_sha256 = sha256;
    event.user_id_md5 = md5;
  }

  const normalizedEmail =
    p.email === undefined || p.email === null ? "" : normalizeEmail(p.email);
  if (normalizedEmail !== "") {
    const { sha256, md5 } = await hashIdentifier(normalizedEmail);
    event.email_sha256 = sha256;
    event.email_md5 = md5;
  }

  pushDataLayer(event);

  return true;
}

/** Test seam: clear the in-memory once-per-tx guard between tests. */
export function __resetPurchaseGuardForTests(): void {
  firedTransactions.clear();
}
