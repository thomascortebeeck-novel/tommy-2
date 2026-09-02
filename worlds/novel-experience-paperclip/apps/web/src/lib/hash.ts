/**
 * Hashing utils for the GTM `purchase` event (marketing-attribution-gtm).
 *
 * Ad platforms (Meta/Google Enhanced Conversions) require customer identifiers
 * (user_id, email) to leave the browser only as hashes, never in the clear.
 * `hashIdentifier` produces both SHA-256 (the platforms' preferred digest) and MD5
 * (accepted by some legacy integrations) so the caller can attach whichever the
 * downstream tag needs. `normalizeEmail` is the canonicalization contract those
 * hashes are keyed on — callers MUST normalize an email before hashing it so the
 * same address always hashes to the same value regardless of casing/whitespace.
 */
import { md5Hex } from "./md5";

/**
 * SHA-256 digest of a UTF-8 string, as lowercase hex, via the Web Crypto API.
 * `crypto.subtle` is only available in secure contexts (HTTPS/localhost); if it's
 * missing this rejects so callers can catch and skip attribution rather than crash.
 */
export async function sha256Hex(input: string): Promise<string> {
  if (!globalThis.crypto?.subtle) {
    throw new Error("sha256Hex: crypto.subtle is unavailable in this context");
  }
  const bytes = new TextEncoder().encode(input);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

/** Canonicalize an email before hashing: trims whitespace, lowercases. */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** Both digests of a raw identifier (already-normalized caller input), for attribution. */
export async function hashIdentifier(raw: string): Promise<{ sha256: string; md5: string }> {
  return {
    sha256: await sha256Hex(raw),
    md5: md5Hex(raw),
  };
}
