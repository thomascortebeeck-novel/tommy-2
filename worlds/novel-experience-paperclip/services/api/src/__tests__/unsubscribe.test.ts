/**
 * Unsubscribe token tests (Task 4, marketing-email-core).
 *
 * Token format: "u.<userId>.<hex hmac>" where hmac = HMAC_SHA256(secret,
 * "unsub:" + userId), hex-encoded. Verification uses crypto.timingSafeEqual
 * so signature comparison is constant-time. Pure functions — no DB, no app.
 */
import { createHmac } from "node:crypto";
import { describe, it, expect } from "vitest";
import { makeUnsubscribeToken, verifyUnsubscribeToken } from "../lib/unsubscribe.js";

const SECRET = "test-unsubscribe-secret-32bytes";

describe("makeUnsubscribeToken / verifyUnsubscribeToken", () => {
  it("round-trips: verify(make(42)) === 42", () => {
    const token = makeUnsubscribeToken(42, SECRET);
    expect(token).toMatch(/^u\.42\.[0-9a-f]{64}$/);
    expect(verifyUnsubscribeToken(token, SECRET)).toBe(42);
  });

  it("rejects a tampered user id (hmac still for the original id)", () => {
    const { token: tokenFor42 } = { token: makeUnsubscribeToken(42, SECRET) };
    const hmacFor42 = tokenFor42.split(".")[2];
    const tampered = `u.43.${hmacFor42}`;
    expect(verifyUnsubscribeToken(tampered, SECRET)).toBeNull();
  });

  it("rejects garbage input", () => {
    expect(verifyUnsubscribeToken("", SECRET)).toBeNull();
    expect(verifyUnsubscribeToken("not-a-token", SECRET)).toBeNull();
    expect(verifyUnsubscribeToken("u.abc.notahexhmac", SECRET)).toBeNull();
    expect(verifyUnsubscribeToken("u.42", SECRET)).toBeNull();
    expect(verifyUnsubscribeToken("x.42." + "a".repeat(64), SECRET)).toBeNull();
  });

  it("rejects a token signed with the wrong secret", () => {
    const token = makeUnsubscribeToken(42, SECRET);
    expect(verifyUnsubscribeToken(token, "a-completely-different-secret")).toBeNull();
  });

  it("rejects a hand-crafted token with a correctly-hex-but-wrong hmac", () => {
    const wrongSig = createHmac("sha256", SECRET).update("unsub:99").digest("hex");
    const forged = `u.42.${wrongSig}`;
    expect(verifyUnsubscribeToken(forged, SECRET)).toBeNull();
  });
});
