-- KidsNovel Cloud SQL Schema
-- PostgreSQL 15 compatible, no Supabase-specific features
-- Idempotent: safe to run on an existing database

-- =============================================================================
-- Extensions
-- =============================================================================
CREATE EXTENSION IF NOT EXISTS "pgcrypto";   -- for gen_random_uuid()

-- =============================================================================
-- Custom ENUM types
-- =============================================================================
DO $$ BEGIN
  CREATE TYPE story_status_enum AS ENUM (
    'pending',
    'content_generating',
    'content_ready',
    'characters_generating',
    'characters_ready',
    'cover_generating',
    'cover_ready',
    'pages_generating',
    'pages_ready',
    'awaiting_approval',
    'approved',
    'completed',
    'error'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE image_generation_status_enum AS ENUM (
    'pending',
    'generating',
    'completed',
    'failed'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- =============================================================================
-- Tables
-- =============================================================================

-- 1. profiles
CREATE TABLE IF NOT EXISTS public.profiles (
  user_id       UUID PRIMARY KEY,
  first_name    TEXT,
  last_name     TEXT,
  name          TEXT,
  avatar_url    TEXT,
  locale        TEXT DEFAULT 'en',
  gender        TEXT,
  theme_mode    TEXT DEFAULT 'light',
  free_token_granted BOOLEAN DEFAULT false,
  marketing_consent  BOOLEAN DEFAULT false,
  terms_accepted     BOOLEAN DEFAULT false,
  email              TEXT,
  welcome_email_sent BOOLEAN DEFAULT false,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Ensure columns exist (for existing deployments)
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS email TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS welcome_email_sent BOOLEAN DEFAULT false;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS referral_code TEXT UNIQUE;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS referred_by TEXT;

-- 2. character_styles
CREATE TABLE IF NOT EXISTS public.character_styles (
  id          UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  name        TEXT NOT NULL UNIQUE,
  image_url   TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. characters
CREATE TABLE IF NOT EXISTS public.characters (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           UUID NOT NULL,
  name              TEXT NOT NULL,
  style_id          UUID NOT NULL REFERENCES public.character_styles(id),
  target_age        INTEGER NOT NULL CHECK (target_age >= 1 AND target_age <= 99),
  gender            TEXT CHECK (gender IN ('male', 'female')),
  source            TEXT DEFAULT 'user',
  source_image_url  TEXT,
  render_url        TEXT,
  appearance_sheet  TEXT,
  status            TEXT DEFAULT 'pending',
  job_id            UUID,
  request_id        TEXT,
  error_message     TEXT,
  completed_at      TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. stories
CREATE TABLE IF NOT EXISTS public.stories (
  id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                     UUID NOT NULL,
  title                       TEXT,
  summary                     TEXT,
  story_long_summary          TEXT,
  cover_url                   TEXT,
  cover_image_prompt          TEXT,
  language                    TEXT NOT NULL DEFAULT 'en',
  child_age                   INTEGER NOT NULL,
  theme                       TEXT,
  interest                    TEXT,
  custom_prompt               TEXT,
  pages_planned               INTEGER NOT NULL DEFAULT 10,
  with_video                  BOOLEAN DEFAULT false,
  story_status                story_status_enum DEFAULT 'pending',
  story_preview_status        TEXT DEFAULT 'pending'
                                CHECK (story_preview_status IN ('pending','generating','completed','failed')),
  character_generation_status image_generation_status_enum DEFAULT 'pending',
  cover_generation_status     image_generation_status_enum DEFAULT 'pending',
  pages_generation_status     image_generation_status_enum DEFAULT 'pending',
  pages_text_status           image_generation_status_enum DEFAULT 'pending',
  page_images_status          image_generation_status_enum DEFAULT 'pending',
  outline_status              image_generation_status_enum DEFAULT 'pending',
  pdf_generation_status       image_generation_status_enum DEFAULT 'pending',
  story_outline               JSONB,
  story_outline_raw           TEXT,
  character_visual_guide      JSONB,
  pdf_url                     TEXT,
  pdf_generated_at            TIMESTAMPTZ,
  is_public                   BOOLEAN DEFAULT false,
  shared_at                   TIMESTAMPTZ,
  last_error_message          TEXT,
  job_id                      TEXT,
  cover_request_id            TEXT,
  created_at                  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at                  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 5. story_pages
CREATE TABLE IF NOT EXISTS public.story_pages (
  id                        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  story_id                  UUID NOT NULL REFERENCES public.stories(id) ON DELETE CASCADE,
  page_no                   INTEGER NOT NULL,
  text                      TEXT,
  image_url                 TEXT,
  image_prompt              JSONB,
  image_prompt_text         TEXT,
  character_visual_details  TEXT,
  characters                JSONB DEFAULT '[]'::jsonb,
  character_ids             UUID[],
  audio_url                 TEXT,
  video_url                 TEXT,
  status                    TEXT DEFAULT 'pending',
  generation_status         TEXT DEFAULT 'pending',
  error_count               INTEGER DEFAULT 0,
  last_error_at             TIMESTAMPTZ,
  last_error_message        TEXT,
  created_at                TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at                TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(story_id, page_no)
);

-- 6. story_characters
CREATE TABLE IF NOT EXISTS public.story_characters (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  story_id          UUID NOT NULL REFERENCES public.stories(id) ON DELETE CASCADE,
  character_id      UUID REFERENCES public.characters(id) ON DELETE CASCADE,
  role              TEXT,
  name              TEXT,
  description       TEXT,
  age               INTEGER,
  gender            TEXT,
  style             TEXT,
  source            TEXT DEFAULT 'user',
  image_url         TEXT,
  image_status      TEXT DEFAULT 'pending',
  generation_status TEXT DEFAULT 'pending',
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 7. tokens_ledger
CREATE TABLE IF NOT EXISTS public.tokens_ledger (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       UUID NOT NULL,
  change        INTEGER NOT NULL,
  balance_after INTEGER NOT NULL,
  reason        TEXT NOT NULL,
  ref_type      TEXT,
  ref_id        UUID,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 8. purchases
CREATE TABLE IF NOT EXISTS public.purchases (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       UUID NOT NULL,
  amount_cents   INTEGER NOT NULL,
  tokens        INTEGER NOT NULL,
  provider      TEXT DEFAULT 'stripe',
  provider_ref  TEXT,
  status        TEXT DEFAULT 'pending',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 9. tickets
CREATE TABLE IF NOT EXISTS public.tickets (
  id          UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id     UUID NOT NULL,
  title       TEXT NOT NULL,
  description TEXT NOT NULL,
  priority    TEXT NOT NULL DEFAULT 'medium',
  status      TEXT NOT NULL DEFAULT 'open',
  image_url   TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 10. jobs
CREATE TABLE IF NOT EXISTS public.jobs (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID NOT NULL,
  type            TEXT NOT NULL,
  status          TEXT DEFAULT 'pending',
  payload         JSONB,
  error           TEXT,
  callback_secret TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 11. webhook_events
CREATE TABLE IF NOT EXISTS public.webhook_events (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type  TEXT NOT NULL,
  job_id      UUID REFERENCES public.jobs(id),
  payload     JSONB NOT NULL,
  signature   TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 10. story_feedback
CREATE TABLE IF NOT EXISTS public.story_feedback (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  story_id    TEXT NOT NULL,
  user_id     TEXT NOT NULL,
  rating      INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
  review      TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(story_id, user_id)
);

-- 12. referrals
CREATE TABLE IF NOT EXISTS public.referrals (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  referrer_id   TEXT NOT NULL,
  referee_id    TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'pending',
  completed_at  TIMESTAMPTZ,
  purchase_id   UUID,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_referrals_referee_id  ON public.referrals(referee_id);
CREATE INDEX IF NOT EXISTS idx_referrals_referrer_id        ON public.referrals(referrer_id);

-- =============================================================================
-- Indexes
-- =============================================================================
CREATE INDEX IF NOT EXISTS idx_characters_user_id             ON public.characters(user_id);
CREATE INDEX IF NOT EXISTS idx_stories_user_id                ON public.stories(user_id);
CREATE INDEX IF NOT EXISTS idx_story_pages_story_id           ON public.story_pages(story_id);
CREATE INDEX IF NOT EXISTS idx_story_characters_story_id      ON public.story_characters(story_id);
CREATE INDEX IF NOT EXISTS idx_story_characters_character_id   ON public.story_characters(character_id);
CREATE INDEX IF NOT EXISTS idx_tokens_ledger_user_id          ON public.tokens_ledger(user_id);
CREATE INDEX IF NOT EXISTS idx_purchases_user_id              ON public.purchases(user_id);
CREATE INDEX IF NOT EXISTS idx_tickets_user_id                ON public.tickets(user_id);
CREATE INDEX IF NOT EXISTS idx_jobs_user_id                   ON public.jobs(user_id);
CREATE INDEX IF NOT EXISTS idx_webhook_events_job_id          ON public.webhook_events(job_id);
CREATE INDEX IF NOT EXISTS idx_story_characters_story_generation_status
  ON public.story_characters(story_id, generation_status);
CREATE INDEX IF NOT EXISTS idx_story_characters_story_image_status
  ON public.story_characters(story_id, image_status);
CREATE INDEX IF NOT EXISTS idx_stories_character_generation_status
  ON public.stories(character_generation_status);
CREATE INDEX IF NOT EXISTS idx_profiles_referral_code
  ON public.profiles(referral_code);

-- Composite indexes for frequently filtered queries
CREATE INDEX IF NOT EXISTS idx_stories_status_language
  ON public.stories(story_status, language) WHERE cover_url IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_stories_public_completed
  ON public.stories(is_public, story_status) WHERE is_public = true;
CREATE INDEX IF NOT EXISTS idx_story_pages_story_pageno
  ON public.story_pages(story_id, page_no);

-- =============================================================================
-- Functions
-- =============================================================================

-- Auto-set updated_at on UPDATE
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- Get current token balance for a user
CREATE OR REPLACE FUNCTION public.get_token_balance(user_uuid UUID)
RETURNS INTEGER
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  balance INTEGER;
BEGIN
  SELECT COALESCE(SUM(change), 0) INTO balance
  FROM public.tokens_ledger
  WHERE user_id = user_uuid;
  RETURN balance;
END;
$$;

-- Grant a one-time free token to a user
CREATE OR REPLACE FUNCTION public.grant_free_token(user_uuid UUID)
RETURNS VOID
LANGUAGE plpgsql
AS $$
DECLARE
  current_balance INTEGER;
BEGIN
  -- Atomically check and set free_token_granted
  UPDATE public.profiles
  SET free_token_granted = true
  WHERE user_id = user_uuid AND free_token_granted = false;

  -- Only insert token if the UPDATE actually changed a row
  IF FOUND THEN
    SELECT COALESCE(public.get_token_balance(user_uuid), 0) INTO current_balance;

    INSERT INTO public.tokens_ledger (user_id, change, reason, balance_after)
    VALUES (user_uuid, 1, 'Welcome bonus - free token', current_balance + 1);
  END IF;
END;
$$;

-- Enforce that all characters in a story share the same style
CREATE OR REPLACE FUNCTION public.enforce_story_style_lock()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  first_style TEXT;
BEGIN
  -- Get the style of the first character already in this story
  SELECT sc.style INTO first_style
  FROM public.story_characters sc
  WHERE sc.story_id = NEW.story_id
  ORDER BY sc.created_at
  LIMIT 1;

  -- If there is already a character, the new one must match
  IF first_style IS NOT NULL AND NEW.style IS DISTINCT FROM first_style THEN
    RAISE EXCEPTION 'All characters in a story must have the same style. Expected: %, Got: %',
      first_style, NEW.style;
  END IF;

  RETURN NEW;
END;
$$;

-- =============================================================================
-- Triggers
-- =============================================================================

-- updated_at triggers
DROP TRIGGER IF EXISTS update_profiles_updated_at     ON public.profiles;
CREATE TRIGGER update_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS update_characters_updated_at   ON public.characters;
CREATE TRIGGER update_characters_updated_at
  BEFORE UPDATE ON public.characters
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS update_stories_updated_at      ON public.stories;
CREATE TRIGGER update_stories_updated_at
  BEFORE UPDATE ON public.stories
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS update_story_pages_updated_at  ON public.story_pages;
CREATE TRIGGER update_story_pages_updated_at
  BEFORE UPDATE ON public.story_pages
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS update_tickets_updated_at      ON public.tickets;
CREATE TRIGGER update_tickets_updated_at
  BEFORE UPDATE ON public.tickets
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS update_jobs_updated_at         ON public.jobs;
CREATE TRIGGER update_jobs_updated_at
  BEFORE UPDATE ON public.jobs
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Style-lock trigger on story_characters
DROP TRIGGER IF EXISTS enforce_story_style_lock       ON public.story_characters;
CREATE TRIGGER enforce_story_style_lock
  BEFORE INSERT ON public.story_characters
  FOR EACH ROW EXECUTE FUNCTION public.enforce_story_style_lock();

-- =============================================================================
-- Social media publishing
-- =============================================================================

-- Posts created by admins, schedulable, multi-platform (IG feed / IG reel / TikTok)
CREATE TABLE IF NOT EXISTS public.social_posts (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title         TEXT,                            -- internal label only
  caption       TEXT NOT NULL,                   -- shared caption across platforms
  media_url     TEXT NOT NULL,                   -- Firebase Storage download URL
  media_path    TEXT,                            -- storage object path for deletion
  media_type    TEXT NOT NULL,                   -- 'image' | 'video'
  media_width   INTEGER,
  media_height  INTEGER,
  media_duration_seconds NUMERIC,                -- null for images
  platforms     TEXT[] NOT NULL,                 -- subset of {instagram_feed, instagram_reel, tiktok}
  scheduled_at  TIMESTAMPTZ,                     -- null when status='draft'
  status        TEXT NOT NULL DEFAULT 'draft',   -- draft | scheduled | published | failed
  created_by    TEXT NOT NULL,                   -- admin Firebase UID
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS social_posts_status_idx       ON public.social_posts(status);
CREATE INDEX IF NOT EXISTS social_posts_scheduled_at_idx ON public.social_posts(scheduled_at);

DROP TRIGGER IF EXISTS update_social_posts_updated_at ON public.social_posts;
CREATE TRIGGER update_social_posts_updated_at
  BEFORE UPDATE ON public.social_posts
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Per-platform publish results + metrics
CREATE TABLE IF NOT EXISTS public.social_post_results (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id           UUID NOT NULL REFERENCES public.social_posts(id) ON DELETE CASCADE,
  platform          TEXT NOT NULL,               -- 'instagram_feed' | 'instagram_reel' | 'tiktok'
  platform_post_id  TEXT,                        -- external id once published
  platform_post_url TEXT,                        -- deep link to the post on the platform
  published_at      TIMESTAMPTZ,
  error             TEXT,
  -- Metrics: JSONB so new platform fields can be added without schema changes
  -- Expected keys: views, likes, comments, shares, reach, impressions
  metrics           JSONB DEFAULT '{}'::jsonb,
  metrics_updated_at TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(post_id, platform)
);

CREATE INDEX IF NOT EXISTS social_post_results_post_id_idx ON public.social_post_results(post_id);

-- OAuth connections to external platforms (Instagram, TikTok)
-- One row per connected account. Tokens stored as-is for MVP —
-- consider Secret Manager / encryption at rest for long-term hardening.
CREATE TABLE IF NOT EXISTS public.social_connections (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  platform       TEXT NOT NULL UNIQUE,    -- 'instagram' | 'tiktok'
  account_name   TEXT,                    -- display handle (e.g. @kidsnovel)
  external_id    TEXT,                    -- ig business account id / tiktok open_id
  page_id        TEXT,                    -- facebook page id (IG only)
  access_token   TEXT NOT NULL,
  refresh_token  TEXT,
  expires_at     TIMESTAMPTZ,             -- null = never expires (IG long-lived page token)
  scopes         TEXT,                    -- comma-separated granted scopes
  metadata       JSONB DEFAULT '{}'::jsonb,
  connected_by   TEXT NOT NULL,           -- admin Firebase UID
  connected_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS update_social_connections_updated_at ON public.social_connections;
CREATE TRIGGER update_social_connections_updated_at
  BEFORE UPDATE ON public.social_connections
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- =============================================================================
-- Cost tracking: config (unit prices / fixed costs) + snapshots (daily API pulls)
-- =============================================================================

-- Unit prices and fixed-cost constants, editable from the admin panel.
-- value_eur is always EUR — convert at ingest time so the rest of the app
-- never has to think about currencies or exchange rates.
CREATE TABLE IF NOT EXISTS public.cost_config (
  key         TEXT PRIMARY KEY,
  value_eur   NUMERIC(14,6) NOT NULL,
  unit        TEXT,                 -- human label: 'per story', 'per MTok', 'per month'
  description TEXT,
  category    TEXT,                 -- 'fixed' | 'ai' | 'stripe' | 'email' | 'storage'
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by  TEXT
);

-- Daily rollups from real cost APIs (Stripe, OpenRouter, …). One row per
-- (day, provider, metric). Upserted by the refresh job so reruns are safe.
-- raw_payload stores the full API response for audit/debug.
CREATE TABLE IF NOT EXISTS public.cost_snapshots (
  snapshot_date DATE NOT NULL,
  provider      TEXT NOT NULL,      -- 'stripe' | 'openrouter' | 'resend' | 'gcp'
  metric        TEXT NOT NULL,      -- 'fees_eur' | 'revenue_eur' | 'balance_eur' | 'emails_sent'
  value_num     NUMERIC(14,6) NOT NULL,
  raw_payload   JSONB,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (snapshot_date, provider, metric)
);

CREATE INDEX IF NOT EXISTS cost_snapshots_provider_idx ON public.cost_snapshots(provider, snapshot_date DESC);

-- 13. monitoring_runs — stores Playwright smoke-test results from CI
CREATE TABLE IF NOT EXISTS public.monitoring_runs (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  environment  TEXT NOT NULL CHECK (environment IN ('prod', 'dev')),
  triggered_by TEXT NOT NULL DEFAULT 'cron', -- 'cron' | 'manual' | 'admin'
  status       TEXT NOT NULL CHECK (status IN ('pass', 'fail', 'partial')),
  tests        JSONB NOT NULL DEFAULT '[]',  -- [{name, passed, duration_ms, error?}]
  passed       INTEGER NOT NULL DEFAULT 0,
  failed       INTEGER NOT NULL DEFAULT 0,
  duration_ms  INTEGER,
  run_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS monitoring_runs_env_run_at_idx ON public.monitoring_runs(environment, run_at DESC);

-- =============================================================================
-- Migrations: image quality reporting & admin page regeneration
-- =============================================================================

-- Support tickets: optional reference to a specific story page
ALTER TABLE public.tickets ADD COLUMN IF NOT EXISTS story_id UUID REFERENCES public.stories(id) ON DELETE SET NULL;
ALTER TABLE public.tickets ADD COLUMN IF NOT EXISTS page_no  INTEGER;

-- Story pages: preserve previous image when admin regenerates
ALTER TABLE public.story_pages ADD COLUMN IF NOT EXISTS previous_image_url TEXT;

-- Characters: canonical appearance sheet (labelled-line text description
-- generated from the uploaded photo; drives text-to-image fallback and
-- story page/cover consistency)
ALTER TABLE public.characters ADD COLUMN IF NOT EXISTS appearance_sheet TEXT;

-- =============================================================================
-- Seed data: character styles
--
-- Only 4 styles are user-facing. Naming convention:
--
--    DB raw name (backend value)  →  Frontend display (UI label)
--    Pixar-like                   →  3D Cartoon
--    Disney-like                  →  2D Storybook
--    Anime                        →  Anime
--    Watercolor                   →  Watercolor
--
-- The raw value stays inside the backend (used as STYLE_PROMPTS lookup key
-- in 02-characters/routes/characters.ts). The frontend translates it via
-- src/hooks/useCharacterStyles.ts → STYLE_DISPLAY_NAMES so users never see
-- "Pixar" or "Disney" trademarks in the UI.
--
-- Other legacy styles (3D Cartoon, Epic Medieval, Realistic, Comic, Cyberpunk)
-- remain in the table as active=false so existing characters that reference
-- them via style_id still satisfy the FK, but the /api/characters/styles
-- endpoint filters them out of the picker.
-- =============================================================================

-- Idempotent: add the 'active' column if the table was created before this change
ALTER TABLE public.character_styles ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT TRUE;

-- Upsert the 4 user-facing styles (raw backend names, active=true)
INSERT INTO public.character_styles (name, image_url, active) VALUES
  ('Pixar-like',     '/style-examples/pixar_like_new.jpg', TRUE),
  ('Disney-like',    '/style-examples/disney_like.jpg',    TRUE),
  ('Anime',          '/style-examples/anime.jpg',          TRUE),
  ('Watercolor',     '/placeholder.svg',                   TRUE)
ON CONFLICT (name) DO UPDATE SET active = EXCLUDED.active, image_url = EXCLUDED.image_url;

-- Deactivate everything else so the picker only shows the 4 above
UPDATE public.character_styles
SET active = FALSE
WHERE name NOT IN ('Pixar-like', 'Disney-like', 'Anime', 'Watercolor');

-- =============================================================================
-- Seed data: cost_config
--
-- Seed values reflect April 2026 pricing and the db-g1-small Cloud SQL tier.
-- Edit these from the admin panel when rates change — do not hardcode unit
-- prices elsewhere in the app. All values are in EUR.
-- =============================================================================
INSERT INTO public.cost_config (key, value_eur, unit, description, category) VALUES
  -- Fixed monthly infrastructure (prorated to days in current month in queries)
  ('fixed.cloud_sql_monthly',         27.00,  'per month',   'Cloud SQL db-g1-small PostgreSQL (europe-west1) — compute + 10GB SSD', 'fixed'),
  ('fixed.cloud_run_idle_monthly',    4.00,   'per month',   'Cloud Run idle compute across 16 services (scale-to-zero)',           'fixed'),
  ('fixed.cloud_build_monthly',       1.00,   'per month',   'Cloud Build CI minutes for backend + frontend deploys',               'fixed'),
  ('fixed.storage_monthly',           2.00,   'per month',   'Cloud Storage across 6 buckets',                                     'fixed'),
  ('fixed.domain_monthly',            1.00,   'per month',   'Domain registration (kidsnovel.com, amortised)',                      'fixed'),
  ('fixed.apple_dev_monthly',         8.25,   'per month',   'Apple Developer Program (€99/yr amortised)',                          'fixed'),
  ('fixed.resend_monthly',            0.00,   'per month',   'Resend email (currently on free tier)',                              'fixed'),
  ('fixed.cloud_tasks_monthly',       0.00,   'per month',   'Cloud Tasks story-generation queue (1M free ops/mo, ~€0 at current volume)', 'fixed'),

  -- AI unit prices — source of truth for per-story cost estimation.
  -- Rates are the USD→EUR converted OpenRouter prices as of August 2026.
  ('ai.claude_sonnet_input_per_mtok', 1.85,   'per MTok',    'Claude Sonnet 5 input tokens (OpenRouter, EUR)',                     'ai'),
  ('ai.claude_sonnet_output_per_mtok', 9.23,  'per MTok',    'Claude Sonnet 5 output tokens (OpenRouter, EUR)',                    'ai'),
  ('ai.gemini_flash_image_per_call',  0.0028, 'per image',   'Gemini 2.5 Flash Image generation (OpenRouter, EUR)',                 'ai'),
  ('ai.cost_per_story',               0.15,   'per story',   'Blended average cost of one completed 10-page story',                'ai'),
  ('ai.cost_per_character',           0.003,  'per character','Blended average cost of one character illustration',                 'ai'),

  -- Stripe — EU domestic card rate. Non-EU/Amex is higher; we keep this
  -- conservative because the webhook records the actual fee per transaction.
  ('stripe.eu_percent',               0.015,  'fraction',    'Stripe EU card percentage fee (1.5%)',                               'stripe'),
  ('stripe.eu_fixed',                 0.25,   'per tx',      'Stripe EU card fixed fee (€0.25)',                                  'stripe'),

  -- Storage / email — used for variable estimates when the API snapshot is missing
  ('storage.gcs_per_gb_month',        0.02,   'per GB/month','Cloud Storage Standard class (europe-west1)',                        'storage'),
  ('email.resend_per_email_pro',      0.0004, 'per email',   'Resend Pro tier (€0.0004/email, activates when >3k/mo)',             'email'),
  ('alerts.openrouter_low_balance_threshold_eur', 3.00, 'EUR','Fire a Slack alert when OpenRouter balance drops below this value', 'alerts')
ON CONFLICT (key) DO NOTHING;

-- Story text moved from Claude Sonnet 4.6 to Claude Sonnet 5 (Aug 2026).
-- The seed insert above is ON CONFLICT DO NOTHING, so existing databases
-- keep old rates unless we converge them explicitly. Idempotent.
UPDATE public.cost_config SET value_eur = 1.85, description = 'Claude Sonnet 5 input tokens (OpenRouter, EUR)'
  WHERE key = 'ai.claude_sonnet_input_per_mtok' AND description LIKE 'Claude Sonnet 4%';
UPDATE public.cost_config SET value_eur = 9.23, description = 'Claude Sonnet 5 output tokens (OpenRouter, EUR)'
  WHERE key = 'ai.claude_sonnet_output_per_mtok' AND description LIKE 'Claude Sonnet 4%';
