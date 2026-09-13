/**
 * WhatsApp phone verification codes (operator decision 2026-07-19/20).
 *
 * The whole product is delivered over WhatsApp, so the onboarding phone
 * number is verified over WhatsApp itself — a 6-digit one-time code sent to
 * the number the user just saved. Proves the number is real AND
 * WhatsApp-reachable, which an SMS code cannot.
 *
 * Storage: one phone_otp_codes row per user (PK user_id), upserted on every
 * (re)send. Only the SHA-256 hash of the code is stored. Rows are never
 * deleted (hard rail §24.2) — expiry is enforced by expires_at at check time
 * and MAX_ATTEMPTS caps brute force (6 digits × 5 tries ≈ 0.0005% guess odds).
 *
 * Delivery note: a plain-text WhatsApp send only reaches users inside Meta's
 * 24h customer-service window. Until the "Authentication" template is
 * approved in WhatsApp Manager, first-contact delivery can fail — which is
 * why the web funnel enforces the OTP step only behind
 * VITE_REQUIRE_PHONE_VERIFY (flip after the template is live).
 */
import { createHash, randomInt } from "node:crypto";

export const OTP_TTL_MIN = 10;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_RESEND_COOLDOWN_S = 60;
export const OTP_DAILY_CAP = 8;

/** 6-digit code, crypto-random, zero-padded ("042137" is valid). */
export function generateOtpCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

export function hashOtpCode(code: string): string {
  return createHash("sha256").update(code).digest("hex");
}

/** The WhatsApp message body. Novel voice: short, warm, no dashes. */
export function otpMessageBody(code: string, lang: "nl" | "en"): string {
  return lang === "nl"
    ? `Hey, Cas hier van novel? Je code is ${code}. Vul hem in op de site en we zijn vertrokken. Geldig voor ${OTP_TTL_MIN} minuten.`
    : `Hey, Cas here from novel? Your code is ${code}. Pop it into the site and we are good to go. Valid for ${OTP_TTL_MIN} minutes.`;
}
