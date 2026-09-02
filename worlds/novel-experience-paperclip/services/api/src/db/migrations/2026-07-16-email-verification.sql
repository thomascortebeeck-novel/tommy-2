-- ============================================================================
-- PRODUCTION MIGRATION — NOVA-316 branded email verification
-- Date: 2026-07-16
--
-- Feature: adds email_verified_at column to users table and creates a
-- transactional email template for email verification flow.
--
-- Source of truth: this DDL is copied verbatim from the corresponding blocks
-- in services/api/src/db/schema.sql. schema.sql remains the dev source of
-- truth, applied via `pnpm --filter @novel/db seed` — but that script ALSO
-- upserts Antwerp dev fixtures (packages/db/src/seed.ts), so it must NEVER
-- be run against the production database. This file contains ONLY this
-- feature's DDL + backfill. No fixture/seed data.
--
-- Idempotent: every statement uses IF NOT EXISTS / ADD COLUMN IF NOT EXISTS /
-- ON CONFLICT DO NOTHING, so re-running this file is always safe. No DROP,
-- no DELETE, no TRUNCATE.
--
-- Apply to production:
--   psql "$DATABASE_URL" -f services/api/src/db/migrations/2026-07-16-email-verification.sql
--
-- Run this once, before deploying the email-verification release.
-- ============================================================================

ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified_at TIMESTAMPTZ;

INSERT INTO marketing_templates
  (template_key, channel, kind, name, subject_nl, subject_en, body_md_nl, body_md_en,
   cta_label_nl, cta_label_en, cta_url, utm_campaign, goal, status)
VALUES
  ('email_verification', 'email', 'transactional', 'Email verification',
   'Bevestig je e-mailadres',
   'Confirm your email address',
   E'Hoi {{first_name}},\n\nNog één klik en je account is klaar. Bevestig hieronder je e-mailadres.\n\nWas jij dit niet? Dan mag je deze mail rustig negeren.',
   E'Hi {{first_name}},\n\nOne click and your account is ready. Confirm your email address below.\n\nWasn''t you? You can safely ignore this mail.',
   'Bevestig mijn e-mailadres', 'Confirm my email address',
   'https://app.novel-experience.com/verify-email', 'email_verification', NULL, 'active')
ON CONFLICT (template_key) DO NOTHING;
