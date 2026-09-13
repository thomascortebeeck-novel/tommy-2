/**
 * NOVA-3865: HMAC-SHA256 signed token helpers for partner booking confirm/decline.
 *
 * Token format: base64url(JSON claims) + "." + 64-char HMAC hex
 * Claims: { b: booking_id, p: partner_id | null, e: unix_seconds_expiry }
 *
 * The raw token is sent to the partner but never stored — only its SHA256 hash
 * is persisted so a DB leak cannot replay confirm actions.
 */
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export const PARTNER_TOKEN_TTL_MS = 72 * 60 * 60 * 1000; // 72 hours

interface TokenClaims {
  bookingId: number;
  partnerId: number | null;
  expiresAt: Date;
}

export function makePartnerToken(
  bookingId: number,
  partnerId: number | null,
  secret: string,
): { token: string; expiresAt: Date; tokenHash: string } {
  const expiresAt = new Date(Date.now() + PARTNER_TOKEN_TTL_MS);
  const claimsJson = JSON.stringify({
    b: bookingId,
    p: partnerId,
    e: Math.floor(expiresAt.getTime() / 1000),
  });
  const claimsB64 = Buffer.from(claimsJson).toString("base64url");
  const sig = createHmac("sha256", secret).update(claimsB64).digest("hex");
  const token = `${claimsB64}.${sig}`;
  const tokenHash = createHash("sha256").update(token).digest("hex");
  return { token, expiresAt, tokenHash };
}

export function verifyPartnerToken(token: string, secret: string): TokenClaims | null {
  const dot = token.lastIndexOf(".");
  if (dot === -1) return null;

  const claimsB64 = token.slice(0, dot);
  const sig = token.slice(dot + 1);

  // HMAC-SHA256 produces exactly 64 hex chars
  if (!/^[0-9a-f]{64}$/.test(sig)) return null;

  const expected = createHmac("sha256", secret).update(claimsB64).digest("hex");
  if (!timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(sig, "hex"))) return null;

  try {
    const parsed = JSON.parse(Buffer.from(claimsB64, "base64url").toString("utf8")) as {
      b: number;
      p: number | null;
      e: number;
    };
    if (typeof parsed.b !== "number" || typeof parsed.e !== "number") return null;
    return {
      bookingId: parsed.b,
      partnerId: typeof parsed.p === "number" ? parsed.p : null,
      expiresAt: new Date(parsed.e * 1000),
    };
  } catch {
    return null;
  }
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
