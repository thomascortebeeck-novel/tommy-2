-- ============================================================================
-- 2026-07-20 — WhatsApp phone verification (OTP) storage.
--
-- Operator decision 2026-07-19/20: the onboarding phone number gets verified
-- with a one-time code sent over WhatsApp (the product's delivery channel —
-- proves reachability, which SMS cannot). users.phone_verified (day-one
-- column, never written until now) is flipped by POST /me/phone/verify-check.
--
-- One row per user, upserted on every (re)send. Codes are stored as SHA-256
-- hashes, never plaintext. Rows are never deleted — expiry is enforced by
-- expires_at at read time, and attempts caps brute force.
--
-- Additive only: no DELETE, no TRUNCATE, no DROP.
--
-- Apply: pnpm db:migrate-prod services/api/src/db/migrations/2026-07-20-phone-otp.sql
-- ============================================================================

CREATE TABLE IF NOT EXISTS phone_otp_codes (
  user_id        BIGINT PRIMARY KEY REFERENCES users(user_id),
  code_hash      TEXT NOT NULL,
  phone          TEXT NOT NULL,
  expires_at     TIMESTAMPTZ NOT NULL,
  attempts       INT NOT NULL DEFAULT 0,
  last_sent_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  sends_today    INT NOT NULL DEFAULT 1,
  sends_day      DATE NOT NULL DEFAULT CURRENT_DATE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
