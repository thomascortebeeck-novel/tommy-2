/**
 * Task 4 (marketing-email-core): one-click unsubscribe token helpers.
 *
 * Token format: "u.<userId>.<hex hmac>"
 *   hmac = HMAC_SHA256(secret, "unsub:" + userId), hex-encoded (64 chars).
 *
 * Stateless — verification needs only the shared secret, no DB round trip.
 * Signature comparison uses crypto.timingSafeEqual to avoid timing side
 * channels. Task 6 mints tokens with makeUnsubscribeToken() when enqueueing
 * marketing sends; routes/unsubscribe.ts verifies them on click.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

function sign(userId: number, secret: string): string {
  return createHmac("sha256", secret).update(`unsub:${userId}`).digest("hex");
}

export function makeUnsubscribeToken(userId: number, secret: string): string {
  return `u.${userId}.${sign(userId, secret)}`;
}

export function verifyUnsubscribeToken(token: string, secret: string): number | null {
  if (typeof token !== "string") return null;

  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "u") return null;

  const [, idStr, sig] = parts;

  // Reject anything but a plain non-negative integer id — guards against
  // NaN/Infinity/exponent-notation surprises from Number() coercion below.
  if (!/^\d+$/.test(idStr!)) return null;
  const userId = Number(idStr);
  if (!Number.isSafeInteger(userId)) return null;

  // HMAC-SHA256 is always exactly 64 hex chars — reject anything else before
  // it reaches timingSafeEqual, which throws on mismatched buffer lengths.
  if (!/^[0-9a-f]{64}$/.test(sig!)) return null;

  const expected = sign(userId, secret);
  if (!timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(sig!, "hex"))) return null;

  return userId;
}
