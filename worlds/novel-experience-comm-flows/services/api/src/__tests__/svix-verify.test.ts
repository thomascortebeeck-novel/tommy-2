/**
 * Svix signature verification unit tests — Task 8 (marketing-email-core).
 * Pure crypto, no network/DB.
 */
import { createHmac } from "node:crypto";
import { describe, it, expect } from "vitest";
import { verifySvixSignature } from "../lib/svix-verify.js";

const SECRET = "whsec_" + Buffer.from("a-32-byte-test-signing-key-abcd").toString("base64");
const ID = "msg_2abc3def4ghi5jkl";
const TIMESTAMP = "1700000000";
const RAW_BODY = Buffer.from(
  JSON.stringify({
    type: "email.delivered",
    created_at: "2026-07-11T10:00:00.000Z",
    data: { email_id: "email_abc123", to: ["guest@example.com"] },
  }),
);

const fixedNow = () => 1700000000;

function computeSig(secret: string, id: string, timestamp: string, body: Buffer): string {
  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  const signedContent = `${id}.${timestamp}.${body.toString("utf8")}`;
  return createHmac("sha256", key).update(signedContent).digest("base64");
}

describe("verifySvixSignature", () => {
  it("returns true for a correctly signed request", () => {
    const sig = computeSig(SECRET, ID, TIMESTAMP, RAW_BODY);
    const result = verifySvixSignature({
      secret: SECRET,
      id: ID,
      timestamp: TIMESTAMP,
      rawBody: RAW_BODY,
      signatureHeader: `v1,${sig}`,
      now: fixedNow,
    });
    expect(result).toBe(true);
  });

  it("returns false when a byte in the signature is flipped", () => {
    const sig = computeSig(SECRET, ID, TIMESTAMP, RAW_BODY);
    const sigBuf = Buffer.from(sig, "base64");
    sigBuf[0] = sigBuf[0]! ^ 0xff;
    const flipped = sigBuf.toString("base64");

    const result = verifySvixSignature({
      secret: SECRET,
      id: ID,
      timestamp: TIMESTAMP,
      rawBody: RAW_BODY,
      signatureHeader: `v1,${flipped}`,
      now: fixedNow,
    });
    expect(result).toBe(false);
  });

  it("returns false for a stale timestamp (now - 400s, default 300s tolerance)", () => {
    const sig = computeSig(SECRET, ID, TIMESTAMP, RAW_BODY);
    const result = verifySvixSignature({
      secret: SECRET,
      id: ID,
      timestamp: TIMESTAMP,
      rawBody: RAW_BODY,
      signatureHeader: `v1,${sig}`,
      now: () => Number(TIMESTAMP) + 400,
    });
    expect(result).toBe(false);
  });

  it("returns true when the second of multiple space-separated v1 signatures matches", () => {
    const sig = computeSig(SECRET, ID, TIMESTAMP, RAW_BODY);
    const bogus = "v1,AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=";

    const result = verifySvixSignature({
      secret: SECRET,
      id: ID,
      timestamp: TIMESTAMP,
      rawBody: RAW_BODY,
      signatureHeader: `${bogus} v1,${sig}`,
      now: fixedNow,
    });
    expect(result).toBe(true);
  });

  it("returns false for a future-skewed timestamp (now + tolerance + buffer)", () => {
    const sig = computeSig(SECRET, ID, TIMESTAMP, RAW_BODY);
    // The event timestamp sits 310s in the future relative to `now` (default
    // 300s tolerance). |now - ts| = 310 > 300 — locks in the Math.abs branch.
    const result = verifySvixSignature({
      secret: SECRET,
      id: ID,
      timestamp: TIMESTAMP,
      rawBody: RAW_BODY,
      signatureHeader: `v1,${sig}`,
      now: () => Number(TIMESTAMP) - 310,
    });
    expect(result).toBe(false);
  });

  it("returns false for a non-numeric timestamp", () => {
    const badTimestamp = "not-a-number";
    const sig = computeSig(SECRET, ID, badTimestamp, RAW_BODY);
    const result = verifySvixSignature({
      secret: SECRET,
      id: ID,
      timestamp: badTimestamp,
      rawBody: RAW_BODY,
      signatureHeader: `v1,${sig}`,
      now: fixedNow,
    });
    expect(result).toBe(false);
  });

  it("returns false when the secret is wrong", () => {
    const sig = computeSig(SECRET, ID, TIMESTAMP, RAW_BODY);
    const wrongSecret = "whsec_" + Buffer.from("a-completely-different-key-xyz!!").toString("base64");
    const result = verifySvixSignature({
      secret: wrongSecret,
      id: ID,
      timestamp: TIMESTAMP,
      rawBody: RAW_BODY,
      signatureHeader: `v1,${sig}`,
      now: fixedNow,
    });
    expect(result).toBe(false);
  });

  it("returns false when signatureHeader is empty", () => {
    const result = verifySvixSignature({
      secret: SECRET,
      id: ID,
      timestamp: TIMESTAMP,
      rawBody: RAW_BODY,
      signatureHeader: "",
      now: fixedNow,
    });
    expect(result).toBe(false);
  });
});
