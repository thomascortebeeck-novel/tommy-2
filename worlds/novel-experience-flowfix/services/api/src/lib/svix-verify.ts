/**
 * Svix signature verification (used by Resend webhooks) — Task 8 (marketing-email-core).
 *
 * Svix signs `${id}.${timestamp}.${rawBody}` with HMAC-SHA256 keyed by the
 * base64-decoded secret (stripped of its `whsec_` prefix), base64-encodes the
 * digest, and sends it in `svix-signature` as one or more space-separated
 * `v1,<base64sig>` candidates (multiple = secret rotation in flight — any
 * match is valid). `svix-timestamp` is unix seconds; requests older than
 * `toleranceSeconds` (default 300) are rejected to bound replay risk.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

const WHSEC_PREFIX = "whsec_";
const DEFAULT_TOLERANCE_SECONDS = 300;

export interface VerifySvixSignatureArgs {
  /** Webhook signing secret, "whsec_<base64>". */
  secret: string;
  /** svix-id header. */
  id: string;
  /** svix-timestamp header (unix seconds, as a string). */
  timestamp: string;
  /** Raw request body bytes (must be the exact bytes Svix signed). */
  rawBody: Buffer;
  /** svix-signature header — space-separated "v1,<base64sig>" entries. */
  signatureHeader: string;
  /** Max allowed |now - timestamp| in seconds. Default 300. */
  toleranceSeconds?: number;
  /** Injectable clock (unix seconds). Defaults to the real clock. */
  now?: () => number;
}

/** Decode the signing key from a "whsec_<base64>" secret. */
function decodeSecret(secret: string): Buffer | null {
  const encoded = secret.startsWith(WHSEC_PREFIX) ? secret.slice(WHSEC_PREFIX.length) : secret;
  if (!encoded) return null;
  try {
    return Buffer.from(encoded, "base64");
  } catch {
    return null;
  }
}

/** Timing-safe compare of two base64 signature strings; false on any mismatch
 *  (including length mismatch, which would otherwise throw). */
function safeEqualBase64(expected: Buffer, candidate: string): boolean {
  let candidateBuf: Buffer;
  try {
    candidateBuf = Buffer.from(candidate, "base64");
  } catch {
    return false;
  }
  if (candidateBuf.length !== expected.length) return false;
  return timingSafeEqual(expected, candidateBuf);
}

export function verifySvixSignature(args: VerifySvixSignatureArgs): boolean {
  const {
    secret,
    id,
    timestamp,
    rawBody,
    signatureHeader,
    toleranceSeconds = DEFAULT_TOLERANCE_SECONDS,
    now = () => Math.floor(Date.now() / 1000),
  } = args;

  if (!secret || !id || !timestamp || !signatureHeader) return false;

  const ts = Number(timestamp);
  if (!Number.isFinite(ts)) return false;
  if (Math.abs(now() - ts) > toleranceSeconds) return false;

  const key = decodeSecret(secret);
  if (!key || key.length === 0) return false;

  const signedContent = `${id}.${timestamp}.${rawBody.toString("utf8")}`;
  const expected = createHmac("sha256", key).update(signedContent).digest("base64");
  const expectedBuf = Buffer.from(expected, "base64");

  const candidates = signatureHeader.split(" ").filter(Boolean);
  for (const candidate of candidates) {
    const commaIdx = candidate.indexOf(",");
    if (commaIdx === -1) continue;
    const version = candidate.slice(0, commaIdx);
    const sig = candidate.slice(commaIdx + 1);
    if (version !== "v1" || !sig) continue;
    if (safeEqualBase64(expectedBuf, sig)) return true;
  }

  return false;
}
