import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { firePurchase, __resetPurchaseGuardForTests } from "../purchaseEvent";
import { __resetGtmForTests } from "../gtm";
import { setConsent, __resetConsentForTests } from "../consent";
import { sha256Hex, normalizeEmail, hashIdentifier } from "../hash";
import { md5Hex } from "../md5";

/**
 * GTM `purchase` event (marketing-attribution-gtm, spec §5). Gated on
 * advertising consent, guarded once-per-transactionId (localStorage), and
 * hashes customer identifiers (SHA-256 + MD5) via hash.ts — email MUST be
 * normalized (trim + lowercase) before hashing per hash.ts's contract, so a
 * mixed-case/whitespace-padded address still matches the canonical hash.
 */
function lastDataLayerEntry(): Record<string, unknown> | undefined {
  const dl = (window as { dataLayer?: Record<string, unknown>[] }).dataLayer;
  return dl?.[dl.length - 1];
}

beforeEach(() => {
  localStorage.clear();
  __resetConsentForTests();
  __resetGtmForTests();
  __resetPurchaseGuardForTests();
  delete (window as { dataLayer?: unknown[] }).dataLayer;
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("firePurchase", () => {
  it("pushes a purchase event with both hashed id pairs when consent + ids are present", async () => {
    setConsent(true, true);
    const result = await firePurchase({
      transactionId: "tx_1",
      value: 49.99,
      currency: "EUR",
      plan: "date-night-monthly",
      userId: 42,
      email: "Foo@Bar.com",
    });

    expect(result).toBe(true);
    const entry = lastDataLayerEntry();
    expect(entry).toMatchObject({
      event: "purchase",
      transaction_id: "tx_1",
      value: 49.99,
      currency: "EUR",
      plan: "date-night-monthly",
    });

    const expectedUserId = await hashIdentifier(String(42));
    expect(entry?.["user_id_sha256"]).toBe(expectedUserId.sha256);
    expect(entry?.["user_id_md5"]).toBe(expectedUserId.md5);

    const expectedEmail = await hashIdentifier(normalizeEmail("Foo@Bar.com"));
    expect(entry?.["email_sha256"]).toBe(expectedEmail.sha256);
    expect(entry?.["email_md5"]).toBe(expectedEmail.md5);
  });

  it("hashes the NORMALIZED email — mixed case/whitespace yields the same hash as the canonical form", async () => {
    setConsent(true, true);
    await firePurchase({
      transactionId: "tx_norm",
      plan: "p",
      email: "  Foo@Bar.COM  ",
    });

    const entry = lastDataLayerEntry();
    expect(entry?.["email_sha256"]).toBe(await sha256Hex("foo@bar.com"));
    expect(entry?.["email_md5"]).toBe(md5Hex("foo@bar.com"));
  });

  it("omits hashed keys when userId and email are absent", async () => {
    setConsent(true, true);
    await firePurchase({ transactionId: "tx_2", plan: "p" });
    const entry = lastDataLayerEntry();
    expect(entry).not.toHaveProperty("user_id_sha256");
    expect(entry).not.toHaveProperty("user_id_md5");
    expect(entry).not.toHaveProperty("email_sha256");
    expect(entry).not.toHaveProperty("email_md5");
  });

  it("omits hashed keys when userId/email are explicitly null", async () => {
    setConsent(true, true);
    await firePurchase({ transactionId: "tx_3", plan: "p", userId: null, email: null });
    const entry = lastDataLayerEntry();
    expect(entry).not.toHaveProperty("user_id_sha256");
    expect(entry).not.toHaveProperty("email_sha256");
  });

  it("treats an empty userId and a whitespace-only email as absent (never hashes the empty string)", async () => {
    setConsent(true, true);
    await firePurchase({ transactionId: "tx_empty", plan: "p", userId: "", email: "   " });
    const entry = lastDataLayerEntry();
    expect(entry).not.toHaveProperty("user_id_sha256");
    expect(entry).not.toHaveProperty("user_id_md5");
    expect(entry).not.toHaveProperty("email_sha256");
    expect(entry).not.toHaveProperty("email_md5");
    // Never send the constant hash-of-empty-string that could match unrelated users.
    expect(entry?.["email_sha256"]).not.toBe(await sha256Hex(""));
  });

  it("dedupes two CONCURRENT calls for the same transactionId: exactly one true, one dataLayer entry", async () => {
    setConsent(true, true);
    // Start both before awaiting either — the atomic pre-await reservation must
    // let only the first past the guard (TOCTOU: the localStorage write alone
    // lands after the hash awaits, so a Set claimed before the first await is
    // what actually prevents a double-fire).
    const p1 = firePurchase({ transactionId: "tx_race", plan: "p", userId: 7, email: "a@b.com" });
    const p2 = firePurchase({ transactionId: "tx_race", plan: "p", userId: 7, email: "a@b.com" });
    const [r1, r2] = await Promise.all([p1, p2]);

    expect([r1, r2].filter(Boolean)).toHaveLength(1);
    const purchaseEntries = (window.dataLayer ?? []).filter(
      (e) => (e as Record<string, unknown>)["event"] === "purchase",
    );
    expect(purchaseEntries).toHaveLength(1);
  });

  it("guards once-per-transaction: a second call for the same transactionId returns false and pushes nothing further", async () => {
    setConsent(true, true);
    const first = await firePurchase({ transactionId: "tx_dup", plan: "p" });
    expect(first).toBe(true);
    const lengthAfterFirst = window.dataLayer?.length ?? 0;

    const second = await firePurchase({ transactionId: "tx_dup", plan: "p" });
    expect(second).toBe(false);
    expect(window.dataLayer?.length ?? 0).toBe(lengthAfterFirst);
  });

  it("returns false and pushes nothing without advertising consent", async () => {
    setConsent(false, false);
    const result = await firePurchase({ transactionId: "tx_4", plan: "p" });
    expect(result).toBe(false);
    expect(window.dataLayer).toBeUndefined();
  });

  it("returns false when consent is undecided (default deny)", async () => {
    const result = await firePurchase({ transactionId: "tx_5", plan: "p" });
    expect(result).toBe(false);
    expect(window.dataLayer).toBeUndefined();
  });
});
