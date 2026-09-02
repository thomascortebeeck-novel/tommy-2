-- Novel Experience — database schema (PRD §4). Postgres 15.
-- Idempotent DDL: safe to run repeatedly. Money is NUMERIC(10,2); time is TIMESTAMPTZ.

-- ========================= 4.1 Users & taste =========================
CREATE TABLE IF NOT EXISTS users (
  user_id        BIGSERIAL PRIMARY KEY,
  firebase_uid   TEXT UNIQUE NOT NULL,
  first_name     TEXT,
  last_name      TEXT,
  email          TEXT,
  phone_verified BOOLEAN NOT NULL DEFAULT FALSE,
  home_address   TEXT,
  home_lat       DOUBLE PRECISION,
  home_lng       DOUBLE PRECISION,
  language       TEXT NOT NULL DEFAULT 'nl',
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS user_taste_profile (
  user_id                 BIGINT PRIMARY KEY REFERENCES users(user_id),
  axis_active_calm        REAL NOT NULL DEFAULT 0,
  axis_handson_spectator  REAL NOT NULL DEFAULT 0,
  axis_novelty_comfort    REAL NOT NULL DEFAULT 0,
  axis_heady_sensory      REAL NOT NULL DEFAULT 0,
  axis_lively_intimate    REAL NOT NULL DEFAULT 0,
  category_vector         JSONB NOT NULL DEFAULT '{}'::jsonb,
  preferred_occasion      TEXT,
  preferred_theme_tags    TEXT[] NOT NULL DEFAULT '{}',
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS user_restrictions (
  user_id     BIGINT NOT NULL REFERENCES users(user_id),
  restriction TEXT NOT NULL,
  PRIMARY KEY (user_id, restriction)
);

CREATE TABLE IF NOT EXISTS user_cuisine_blocklist (
  user_id   BIGINT NOT NULL REFERENCES users(user_id),
  food_type TEXT NOT NULL,
  PRIMARY KEY (user_id, food_type)
);

CREATE TABLE IF NOT EXISTS user_experience_history (
  id          BIGSERIAL PRIMARY KEY,
  user_id     BIGINT NOT NULL REFERENCES users(user_id),
  entity_type TEXT NOT NULL,
  entity_id   BIGINT NOT NULL,
  partner_id  BIGINT,
  category    TEXT,
  done_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  booking_seq INT
);
CREATE INDEX IF NOT EXISTS idx_history_user ON user_experience_history(user_id, done_at);

-- ====================== 4.2 Partners & inventory =====================
CREATE TABLE IF NOT EXISTS partners (
  partner_id    BIGSERIAL PRIMARY KEY,
  company_name  TEXT NOT NULL,
  contact_first TEXT,
  contact_last  TEXT,
  phone         TEXT,
  whatsapp      TEXT,
  email         TEXT,
  website       TEXT,
  description   TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS activities (
  activity_id        BIGSERIAL PRIMARY KEY,
  partner_id         BIGINT NOT NULL REFERENCES partners(partner_id),
  name               TEXT NOT NULL,
  lat                DOUBLE PRECISION NOT NULL,
  lng                DOUBLE PRECISION NOT NULL,
  price_tier         INT NOT NULL,
  duration_min       INT,
  capacity_min       INT NOT NULL DEFAULT 1,
  capacity_max       INT NOT NULL DEFAULT 99,
  indoor_outdoor     TEXT,
  weather_sensitive  BOOLEAN NOT NULL DEFAULT FALSE,
  language           TEXT,
  accessibility_flags TEXT[] NOT NULL DEFAULT '{}',
  axis_scores        JSONB NOT NULL DEFAULT '{}'::jsonb,
  category_vector    JSONB NOT NULL DEFAULT '{}'::jsonb,
  theme_tags         TEXT[] NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS restaurants (
  restaurant_id        BIGSERIAL PRIMARY KEY,
  partner_id           BIGINT NOT NULL REFERENCES partners(partner_id),
  name                 TEXT NOT NULL,
  lat                  DOUBLE PRECISION NOT NULL,
  lng                  DOUBLE PRECISION NOT NULL,
  price_tier           INT NOT NULL,
  capacity_max         INT NOT NULL DEFAULT 99,
  -- Full 5-axis feel profile (2026-07-08): restaurants score on the SAME five
  -- taste-quiz axes as activities so partner experiences match on every axis.
  -- 0 = neutral, so pre-existing rows keep their old 2-axis behaviour.
  axis_active_calm       REAL NOT NULL DEFAULT 0,
  axis_handson_spectator REAL NOT NULL DEFAULT 0,
  axis_novelty_comfort   REAL NOT NULL DEFAULT 0,
  axis_heady_sensory     REAL NOT NULL DEFAULT 0,
  axis_lively_intimate   REAL NOT NULL DEFAULT 0,
  accessibility_flags  TEXT[] NOT NULL DEFAULT '{}',
  theme_tags           TEXT[] NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS activity_has_category (
  activity_id BIGINT NOT NULL REFERENCES activities(activity_id),
  category    TEXT NOT NULL,
  weight      REAL NOT NULL DEFAULT 0.5,
  PRIMARY KEY (activity_id, category)
);

CREATE TABLE IF NOT EXISTS restaurant_has_food_type (
  restaurant_id BIGINT NOT NULL REFERENCES restaurants(restaurant_id),
  food_type     TEXT NOT NULL,
  PRIMARY KEY (restaurant_id, food_type)
);

CREATE TABLE IF NOT EXISTS themed_experiences (
  theme_id      BIGSERIAL PRIMARY KEY,
  name          TEXT NOT NULL,
  slug          TEXT UNIQUE NOT NULL,
  activity_id   BIGINT REFERENCES activities(activity_id),
  restaurant_id BIGINT REFERENCES restaurants(restaurant_id),
  story_ref     TEXT,
  price_tier    TEXT NOT NULL DEFAULT 'themed',
  theme_tags    TEXT[] NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS occasions (
  occasion_id BIGSERIAL PRIMARY KEY,
  name        TEXT NOT NULL,
  slug        TEXT UNIQUE
);

-- ============================ 4.3 Bookings ===========================
CREATE TABLE IF NOT EXISTS bookings (
  booking_id         BIGSERIAL PRIMARY KEY,
  user_id            BIGINT NOT NULL REFERENCES users(user_id),
  booking_seq        INT,
  type               TEXT NOT NULL CHECK (type IN ('single','multi','themed')),
  group_size         INT NOT NULL CHECK (group_size BETWEEN 2 AND 6),
  budget_tier        INT NOT NULL CHECK (budget_tier BETWEEN 1 AND 4),
  date               DATE NOT NULL,
  start_time_pref    TEXT,
  start_time_exact   TIMESTAMPTZ,
  occasion_id        BIGINT REFERENCES occasions(occasion_id),
  occasion           TEXT,
  -- Theme evenings (2026-07-08): the picked themed_experiences preset. NULL for
  -- custom (single/multi) bookings. The preset's activity/restaurant become the
  -- slots' preferred entities at creation time.
  theme_id           BIGINT REFERENCES themed_experiences(theme_id),
  language           TEXT NOT NULL DEFAULT 'nl',
  accessibility_needs TEXT[] NOT NULL DEFAULT '{}',
  notes              TEXT,
  home_lat           DOUBLE PRECISION,
  home_lng           DOUBLE PRECISION,
  max_distance_km    REAL,
  travel_mode        TEXT CHECK (travel_mode IN ('car','public','walk')),
  status             TEXT NOT NULL DEFAULT 'queued',
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_bookings_user ON bookings(user_id);
CREATE INDEX IF NOT EXISTS idx_bookings_status ON bookings(status);

CREATE TABLE IF NOT EXISTS booking_slots (
  slot_id          BIGSERIAL PRIMARY KEY,
  booking_id       BIGINT NOT NULL REFERENCES bookings(booking_id),
  slot_type        TEXT NOT NULL CHECK (slot_type IN ('activity','restaurant')),
  -- chosen_category narrows the mystery pool (activity category or restaurant
  -- food type); NULL = "surprise me". The old mystery_mode column was removed
  -- 2026-07-08 — surprise level is expressed solely by this field now.
  chosen_category  TEXT,
  matched_entity_id BIGINT,
  confirmed_time   TIMESTAMPTZ,
  slot_status      TEXT NOT NULL DEFAULT 'pending'
);
CREATE INDEX IF NOT EXISTS idx_slots_booking ON booking_slots(booking_id);

CREATE TABLE IF NOT EXISTS match_candidates (
  id              BIGSERIAL PRIMARY KEY,
  booking_id      BIGINT NOT NULL REFERENCES bookings(booking_id),
  slot_type       TEXT NOT NULL,
  entity_id       BIGINT NOT NULL,
  score           REAL NOT NULL,
  rank            INT NOT NULL,
  excluded_reason TEXT
);
CREATE INDEX IF NOT EXISTS idx_candidates_booking ON match_candidates(booking_id, rank);

-- ====================== 4.4 Messaging & reviews ======================
CREATE TABLE IF NOT EXISTS partner_messages (
  id          BIGSERIAL PRIMARY KEY,
  booking_id  BIGINT NOT NULL REFERENCES bookings(booking_id),
  slot_id     BIGINT REFERENCES booking_slots(slot_id),
  partner_id  BIGINT REFERENCES partners(partner_id),
  direction   TEXT NOT NULL CHECK (direction IN ('outbound','inbound')),
  channel     TEXT NOT NULL CHECK (channel IN ('whatsapp','email','sms')),
  body        TEXT,
  template_id TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS whatsapp_messages (
  id           BIGSERIAL PRIMARY KEY,
  booking_id   BIGINT NOT NULL REFERENCES bookings(booking_id),
  user_id      BIGINT NOT NULL REFERENCES users(user_id),
  step_key     TEXT,
  body         TEXT,
  template_id  TEXT,
  scheduled_for TIMESTAMPTZ,
  sent_at      TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_wa_scheduled ON whatsapp_messages(scheduled_for) WHERE sent_at IS NULL;

CREATE TABLE IF NOT EXISTS reviews (
  review_id     BIGSERIAL PRIMARY KEY,
  booking_id    BIGINT NOT NULL REFERENCES bookings(booking_id),
  slot_type     TEXT,
  overall_score INT NOT NULL CHECK (overall_score BETWEEN 1 AND 5),
  more_or_less  TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- NOVA-10: post-experience review & feedback loop (FR-REVIEW). Append-only:
-- one review per booking (UNIQUE), never UPDATE/DELETE. Rating 1-5 + free text
-- captured in the booking's language. Aggregates feed matching + an admin view.
CREATE TABLE IF NOT EXISTS experience_review (
  review_id   BIGSERIAL PRIMARY KEY,
  booking_id  BIGINT NOT NULL UNIQUE REFERENCES bookings(booking_id),
  user_id     BIGINT NOT NULL REFERENCES users(user_id),
  rating      INT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment     TEXT,
  language    TEXT NOT NULL DEFAULT 'nl' CHECK (language IN ('nl','en')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_experience_review_user ON experience_review(user_id);

-- Aggregate venue/experience ratings per matched entity (NOVA-10). A review
-- attaches to a booking; the matched activity/restaurant lives on its slots, so
-- we roll ratings up by (slot_type, matched_entity_id). Read by the matching
-- layer (small additive nudge, outside the locked §6.2 weights) + the admin view.
CREATE OR REPLACE VIEW entity_rating_aggregate AS
SELECT bs.slot_type                       AS slot_type,
       bs.matched_entity_id               AS entity_id,
       count(er.review_id)                AS review_count,
       round(avg(er.rating)::numeric, 3)  AS avg_rating
FROM experience_review er
JOIN booking_slots bs ON bs.booking_id = er.booking_id
WHERE bs.matched_entity_id IS NOT NULL
GROUP BY bs.slot_type, bs.matched_entity_id;

-- ===================== 4.5 Billing (append-only) =====================
-- NEVER UPDATE/DELETE. Refunds are new rows (PRD §4.5, §15.3).
CREATE TABLE IF NOT EXISTS billing_ledger (
  id           BIGSERIAL PRIMARY KEY,
  user_id      BIGINT NOT NULL REFERENCES users(user_id),
  booking_id   BIGINT NOT NULL REFERENCES bookings(booking_id),
  type         TEXT NOT NULL CHECK (type IN ('charge','refund','reversal','adjustment')),
  amount_eur   NUMERIC(10,2) NOT NULL CHECK (amount_eur >= 0),
  provider_ref TEXT UNIQUE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_ledger_booking ON billing_ledger(booking_id);

-- ============ NOVA-16: occasions + themed-experience taxonomy ============
-- Idempotent column adds for DBs created before NOVA-16.
ALTER TABLE occasions          ADD COLUMN IF NOT EXISTS slug TEXT UNIQUE;
ALTER TABLE activities         ADD COLUMN IF NOT EXISTS theme_tags TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE restaurants        ADD COLUMN IF NOT EXISTS theme_tags TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE themed_experiences ADD COLUMN IF NOT EXISTS theme_tags TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE bookings           ADD COLUMN IF NOT EXISTS occasion   TEXT;
ALTER TABLE user_taste_profile ADD COLUMN IF NOT EXISTS preferred_occasion   TEXT;
ALTER TABLE user_taste_profile ADD COLUMN IF NOT EXISTS preferred_theme_tags TEXT[] NOT NULL DEFAULT '{}';

-- Canonical occasion taxonomy (additive; no deletes — hard rail §24.2).
INSERT INTO occasions (name, slug) VALUES
  ('Anniversary',    'anniversary'),
  ('Birthday',       'birthday'),
  ('First date',     'first-date'),
  ('Reconciliation', 'reconciliation'),
  ('Just because',   'just-because')
ON CONFLICT (slug) DO NOTHING;

-- Backfill experience theme tags from existing category/cuisine signals.
-- Only fills rows that have no tags yet, so re-running is a no-op.
UPDATE activities SET theme_tags = ARRAY['artsy']
  WHERE theme_tags = '{}' AND (category_vector ? 'art' OR category_vector ? 'creative');
UPDATE activities SET theme_tags = array_append(theme_tags, 'adventurous')
  WHERE NOT ('adventurous' = ANY(theme_tags))
    AND (category_vector ? 'adventure' OR category_vector ? 'outdoor' OR category_vector ? 'active');
UPDATE activities SET theme_tags = array_append(theme_tags, 'nightlife')
  WHERE NOT ('nightlife' = ANY(theme_tags)) AND category_vector ? 'music';
UPDATE activities SET theme_tags = ARRAY['cozy']
  WHERE theme_tags = '{}';

UPDATE restaurants r SET theme_tags = ARRAY['foodie']
  WHERE r.theme_tags = '{}';
UPDATE restaurants r SET theme_tags = array_append(r.theme_tags, 'cozy')
  WHERE NOT ('cozy' = ANY(r.theme_tags)) AND r.axis_lively_intimate < 0;
UPDATE restaurants r SET theme_tags = array_append(r.theme_tags, 'nightlife')
  WHERE NOT ('nightlife' = ANY(r.theme_tags)) AND r.axis_lively_intimate > 0.4;

-- ====== 2026-07-08: custom-vs-theme booking model (operator direction) ======
-- Mystery level is gone: a slot's surprise is expressed solely by
-- chosen_category (NULL = full surprise). The free-floating themed-vibes tags
-- on bookings are gone too — theme evenings reference a themed_experiences
-- preset (theme_id) whose activity/restaurant seed the slots' preferred
-- entities. Idempotent for DBs created either side of the change.
ALTER TABLE booking_slots DROP COLUMN IF EXISTS mystery_mode;
ALTER TABLE bookings      DROP COLUMN IF EXISTS theme_tags;
ALTER TABLE bookings      ADD COLUMN IF NOT EXISTS theme_id BIGINT REFERENCES themed_experiences(theme_id);

-- == 2026-07-08: restaurants score on all five taste-quiz axes (operator ask) ==
-- Existing rows default the three new axes to 0 (neutral) — identical matching
-- behaviour to before, until a partner/admin sets real values per experience.
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS axis_active_calm       REAL NOT NULL DEFAULT 0;
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS axis_handson_spectator REAL NOT NULL DEFAULT 0;
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS axis_heady_sensory     REAL NOT NULL DEFAULT 0;

-- ============ NOVA-17: weather-aware day-of contingency ============
-- The worker /tasks/contingency sweep re-checks confirmed/day-of bookings whose
-- matched activity is outdoor + weather_sensitive against the live Fri/Sat-evening
-- forecast. When poor weather is forecast it records ONE row per booking for admin
-- review (the locked state machine is untouched; no auto-swap, no auto-contact —
-- hard rails §15/§24.2). `recommended_entity_id` carries the best indoor
-- alternative from the booking's ranked candidates when one exists. UNIQUE
-- booking_id + ON CONFLICT DO NOTHING makes re-runs of the sweep idempotent.
CREATE TABLE IF NOT EXISTS booking_contingency (
  id                    BIGSERIAL PRIMARY KEY,
  booking_id            BIGINT NOT NULL UNIQUE REFERENCES bookings(booking_id),
  slot_id               BIGINT REFERENCES booking_slots(slot_id),
  matched_entity_id     BIGINT,
  recommended_entity_id BIGINT,
  rain_probability      INT,
  windspeed             REAL,
  status                TEXT NOT NULL DEFAULT 'needs_review'
                          CHECK (status IN ('needs_review','resolved')),
  note                  TEXT,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_contingency_status
  ON booking_contingency(status) WHERE status = 'needs_review';

-- ============ NOVA-22: GDPR retention (anonymize, never delete) ============
-- PII past the retention window (PII_RETENTION_DAYS) is scrubbed in place by the
-- worker /tasks/retention sweep — no row deletes (hard rail §24.2). anonymized_at
-- marks scrubbed rows so the sweep is idempotent and skips them on re-run.
-- Lawful basis + the full data map live in docs/gdpr-data-map.md.
ALTER TABLE users    ADD COLUMN IF NOT EXISTS anonymized_at TIMESTAMPTZ;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS anonymized_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS idx_bookings_retention ON bookings(date) WHERE anonymized_at IS NULL;

-- ============ NOVA-63: "coming soon" city waitlist (append-only) ============
-- Demand capture from the landing Cities section. Public POST /waitlist inserts
-- here; reads are admin-only. Append-only: a repeat (email, city) is a no-op via
-- ON CONFLICT DO NOTHING and rows are NEVER deleted (hard rail §24.2). NO email is
-- sent from this flow — outreach stays admin-triggered (hard rail §15).
CREATE TABLE IF NOT EXISTS waitlist (
  id          BIGSERIAL PRIMARY KEY,
  email       TEXT NOT NULL,
  city        TEXT NOT NULL,
  locale      TEXT NOT NULL DEFAULT 'nl' CHECK (locale IN ('nl','en')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (email, city)
);
CREATE INDEX IF NOT EXISTS idx_waitlist_city ON waitlist(city);

-- ============ NOVA-75: weekend slot inventory & conflict-safe capacity ============
-- Fri/Sat evening start windows hold a finite number of couples. A booking reserves
-- ONE unit of (date, start_time) capacity inside the booking-create transaction.
-- The reserve is a single conditional UPDATE (`booked_count < capacity`) that takes
-- the row lock, so two couples racing the last unit serialize: the loser
-- re-evaluates against the committed count, matches no row, and is told the window
-- is fully booked. Window rows are auto-created on first booking
-- (INSERT … ON CONFLICT DO NOTHING) and pre-seeded for upcoming weekends. The count
-- only ever increments here (no row deletes — hard rail §24.2); the
-- `booked_count <= capacity` CHECK is a defense-in-depth backstop against overbooking.
CREATE TABLE IF NOT EXISTS slot_inventory (
  slot_inventory_id BIGSERIAL PRIMARY KEY,
  date         DATE NOT NULL,
  start_time   TEXT NOT NULL,
  capacity     INT  NOT NULL DEFAULT 8 CHECK (capacity >= 0),   -- DEFAULT_SLOT_CAPACITY
  booked_count INT  NOT NULL DEFAULT 0 CHECK (booked_count >= 0),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT slot_inventory_not_overbooked CHECK (booked_count <= capacity),
  UNIQUE (date, start_time)
);
CREATE INDEX IF NOT EXISTS idx_slot_inventory_window ON slot_inventory(date, start_time);

-- Link a booking to the window it reserved (NOVA-75). Idempotent add for older DBs.
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS slot_inventory_id
  BIGINT REFERENCES slot_inventory(slot_inventory_id);

-- ============ NOVA-301: user channel preferences (WhatsApp opt-in) ============
-- One row per user; upserted at booking time when the user opts in/out of playful
-- WhatsApp engagement. Append-only semantics don't apply here — the user can change
-- their preference on each booking, and the latest booking's choice wins.
-- The engagement layer checks whatsapp_enabled before sending any WhatsApp messages.
CREATE TABLE IF NOT EXISTS user_channel_prefs (
  user_id          BIGINT PRIMARY KEY REFERENCES users(user_id),
  whatsapp_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============ NOVA-297: WhatsApp inbound webhook ============
-- Inbound messages from customers via Meta WhatsApp Cloud API.
-- Append-only; provider_message_id UNIQUE enforces idempotency across retries.
CREATE TABLE IF NOT EXISTS whatsapp_inbound_messages (
  id                  BIGSERIAL PRIMARY KEY,
  provider_message_id TEXT UNIQUE NOT NULL,
  from_phone          TEXT NOT NULL,
  message_type        TEXT NOT NULL,  -- 'text', 'interactive', 'image', etc.
  body                TEXT,           -- text body or interactive button title
  button_id           TEXT,           -- set for interactive/button_reply messages
  raw_payload         JSONB NOT NULL,
  received_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_wa_inbound_phone
  ON whatsapp_inbound_messages(from_phone, received_at);

-- 24-hour customer-service window per phone number.
-- Upserted on every new inbound message; window_expires_at = now() + 24h.
-- Allows free-form replies within the window (WhatsApp platform rule).
CREATE TABLE IF NOT EXISTS whatsapp_conversations (
  id                BIGSERIAL PRIMARY KEY,
  from_phone        TEXT UNIQUE NOT NULL,
  window_expires_at TIMESTAMPTZ NOT NULL,
  last_inbound_id   BIGINT NOT NULL REFERENCES whatsapp_inbound_messages(id),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_wa_conv_window
  ON whatsapp_conversations(window_expires_at);

-- Themed bundles inherit the union of their activity + restaurant tags.
UPDATE themed_experiences te SET theme_tags = sub.tags
  FROM (
    SELECT te2.theme_id,
           ARRAY(SELECT DISTINCT unnest(COALESCE(a.theme_tags,'{}') || COALESCE(r.theme_tags,'{}')))  AS tags
    FROM themed_experiences te2
    LEFT JOIN activities  a ON a.activity_id   = te2.activity_id
    LEFT JOIN restaurants r ON r.restaurant_id = te2.restaurant_id
  ) sub
  WHERE te.theme_id = sub.theme_id AND te.theme_tags = '{}';

-- ============ NOVA-296: Conversations + messages data model ============
-- Foundational for the WhatsApp engagement layer (PRD §messaging).
-- conversations groups messages for a (user, booking, channel) thread.
-- messages is append-only (hard rail §24.2) — never UPDATE or DELETE rows.

CREATE TABLE IF NOT EXISTS conversations (
  id                BIGSERIAL PRIMARY KEY,
  user_id           BIGINT NOT NULL REFERENCES users(user_id),
  booking_id        BIGINT REFERENCES bookings(booking_id),
  channel           TEXT NOT NULL CHECK (channel IN ('whatsapp','email','sms')),
  status            TEXT NOT NULL DEFAULT 'active'
                      CHECK (status IN ('active','closed','expired')),
  window_expires_at TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_conversations_user
  ON conversations(user_id, channel, status);
CREATE INDEX IF NOT EXISTS idx_conversations_booking
  ON conversations(booking_id) WHERE booking_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_conversations_window
  ON conversations(window_expires_at) WHERE status = 'active';

CREATE TABLE IF NOT EXISTS messages (
  id              BIGSERIAL PRIMARY KEY,
  conversation_id BIGINT NOT NULL REFERENCES conversations(id),
  direction       TEXT NOT NULL CHECK (direction IN ('in','out')),
  type            TEXT NOT NULL CHECK (type IN ('text','template','interactive')),
  payload         JSONB NOT NULL DEFAULT '{}'::jsonb,
  template_id     TEXT,
  button_payload  TEXT,
  provider_ref    TEXT,
  status          TEXT NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending','sent','delivered','read','failed')),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_messages_conversation
  ON messages(conversation_id, created_at);
CREATE INDEX IF NOT EXISTS idx_messages_provider_ref
  ON messages(provider_ref) WHERE provider_ref IS NOT NULL;

-- ============ NOVA-18: Real Antwerp venue dataset enrichment ============
-- Idempotent column additions for stable venue key + enriched metadata.
-- venue_key is the stable upsert key (e.g. "a_paint", "r_bistro").
ALTER TABLE partners    ADD COLUMN IF NOT EXISTS venue_key      TEXT UNIQUE;
ALTER TABLE activities  ADD COLUMN IF NOT EXISTS venue_key      TEXT UNIQUE;
ALTER TABLE activities  ADD COLUMN IF NOT EXISTS address        TEXT;
ALTER TABLE activities  ADD COLUMN IF NOT EXISTS opening_hours  JSONB;
ALTER TABLE activities  ADD COLUMN IF NOT EXISTS price_band     TEXT;
ALTER TABLE activities  ADD COLUMN IF NOT EXISTS description_nl TEXT;
ALTER TABLE activities  ADD COLUMN IF NOT EXISTS description_en TEXT;
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS venue_key      TEXT UNIQUE;
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS address        TEXT;
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS opening_hours  JSONB;
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS price_band     TEXT;
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS description_nl TEXT;
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS description_en TEXT;

-- Per-category channel opt-in prefs (extends the simpler NOVA-301 whatsapp_enabled flag).
-- Composite PK (user_id, category): one row per user+category, upserted on change.
-- Known categories: booking_confirmation, day_of_reminder, review_request, general.
CREATE TABLE IF NOT EXISTS user_channel_category_prefs (
  user_id    BIGINT NOT NULL REFERENCES users(user_id),
  category   TEXT NOT NULL,
  opted_in   BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, category)
);
CREATE INDEX IF NOT EXISTS idx_channel_category_prefs_user
  ON user_channel_category_prefs(user_id);

-- ============ NOVA-291: score breakdown on match_candidates ============
-- Persists the per-component score breakdown (tasteCosine, axisAlignmentVal,
-- distanceFactor, categoryStrength, freshnessBonus,
-- occasionBonusVal, ratingBonusVal, total) at match time so the admin endpoint
-- can explain WHY each candidate was ranked. NULL for candidates scored before
-- this migration (pre-NOVA-291 rows are backward-compatible).
ALTER TABLE match_candidates ADD COLUMN IF NOT EXISTS breakdown JSONB;

-- ============ NOVA-3871: day-of sequence — per-activity local fun fact ============
-- Optional field for a location-specific fun/historical fact sent in the
-- dayof_post_activity step (step 2 of the day-of WhatsApp sequence). NULL is the
-- normal state; the template degrades gracefully when absent.
ALTER TABLE activities ADD COLUMN IF NOT EXISTS fun_fact TEXT;

-- ============ NOVA-3865: partner booking-confirm webhook ============
-- Partners receive a 72-hour HMAC-SHA256 signed URL to accept/decline a booking
-- in the contacting state, removing the admin bottleneck. The token is single-use
-- (used_at non-null = consumed) and the original token is never stored — only its
-- SHA256 hash — so a DB leak cannot replay confirm actions. Append-only: no
-- UPDATE/DELETE on the action once written (hard rail §24.2).
ALTER TABLE partners ADD COLUMN IF NOT EXISTS webhook_url TEXT;
-- created_at was added to the partners CREATE block after early DBs were seeded;
-- CREATE TABLE IF NOT EXISTS skips existing tables, so migrate it idempotently here.
ALTER TABLE partners ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now();

CREATE TABLE IF NOT EXISTS partner_confirm_tokens (
  id          BIGSERIAL PRIMARY KEY,
  booking_id  BIGINT NOT NULL REFERENCES bookings(booking_id),
  partner_id  BIGINT REFERENCES partners(partner_id),
  token_hash  TEXT UNIQUE NOT NULL,
  expires_at  TIMESTAMPTZ NOT NULL,
  used_at     TIMESTAMPTZ,
  action      TEXT CHECK (action IN ('partner_accept','partner_decline')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_partner_confirm_tokens_booking
  ON partner_confirm_tokens(booking_id);

-- ============ NOVA-3859: Profile page — extended user attributes ============
-- phone/dob/city add identity completeness; interests replaces the
-- free-text hobbies field with a typed array (chip suggestions on frontend).
-- All columns are nullable / empty-default so existing rows are unaffected.
ALTER TABLE users ADD COLUMN IF NOT EXISTS phone     TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS dob       DATE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS city      TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS interests TEXT[] NOT NULL DEFAULT '{}';

-- ============ NOVA-3870: Communication preferences — marketing opt-in ============
-- Editable any time from the profile page (PATCH /me/consent).
-- FALSE by default (opt-in required; transactional messages are governed separately
-- by the messaging-policy allowlist and are not stored here).
ALTER TABLE users ADD COLUMN IF NOT EXISTS marketing_opt_in BOOLEAN NOT NULL DEFAULT FALSE;

-- ============ NOVA-299: WhatsApp flow engine ============
-- Data-driven flows: admins define nodes in the DB; no code deploy needed.
-- GUARDRAIL: whatsapp_flow_state.reveal_step enforces the Activity→Restaurant
-- reveal schedule — the engine rejects any node that leaks an unrevealed venue.

CREATE TABLE IF NOT EXISTS whatsapp_flows (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name       TEXT NOT NULL,
  trigger    TEXT NOT NULL CHECK (trigger IN (
               'booking_confirmed','time_offset','inbound_keyword','adhoc')),
  active     BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS whatsapp_flow_nodes (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  flow_id       UUID NOT NULL REFERENCES whatsapp_flows(id) ON DELETE CASCADE,
  step_order    INT NOT NULL,
  type          TEXT NOT NULL CHECK (type IN ('message','buttons','delay','branch')),
  content_nl    TEXT,
  content_en    TEXT,
  -- [{id, title_nl, title_en}] — quick-reply buttons for buttons-type nodes
  buttons       JSONB,
  -- [{condition: 'default'|'keyword'|'button_id', match, next_node_id}]
  next_rules    JSONB,
  delay_seconds INT,         -- seconds before auto-advance (delay nodes only)
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (flow_id, step_order)
);
CREATE INDEX IF NOT EXISTS idx_flow_nodes_flow
  ON whatsapp_flow_nodes(flow_id, step_order);

CREATE TABLE IF NOT EXISTS whatsapp_flow_state (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id      BIGINT NOT NULL REFERENCES bookings(booking_id),
  flow_id         UUID NOT NULL REFERENCES whatsapp_flows(id),
  from_phone      TEXT NOT NULL,
  current_node_id UUID REFERENCES whatsapp_flow_nodes(id),
  status          TEXT NOT NULL DEFAULT 'active'
                    CHECK (status IN ('active','completed','paused')),
  -- 0=nothing revealed, 1=activity revealed, 2=restaurant revealed
  reveal_step     INT NOT NULL DEFAULT 0,
  started_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (booking_id, flow_id)
);
CREATE INDEX IF NOT EXISTS idx_flow_state_booking
  ON whatsapp_flow_state(booking_id) WHERE status = 'active';
CREATE INDEX IF NOT EXISTS idx_flow_state_phone
  ON whatsapp_flow_state(from_phone) WHERE status = 'active';

-- ============ NOVA-SE: admin-authored interactive content / story engine ============
-- Admins author reusable day-of content (facts / games / instructions / prompts)
-- with rich multi-parameter targeting. The system only SELECTS + SENDS on the four
-- existing, allowlisted day-of triggers (packages/shared/src/messaging-policy.ts) —
-- NO new sends, NO AI-authored copy. Selection logic lives in
-- packages/shared/src/content-engine.ts (pure, unit-tested). Tables are additive
-- and archive-not-delete, mirroring the house style (billing_ledger, reviews).

-- One reusable, admin-authored unit of day-of communication. Bilingual (NL+EN).
-- `payload` carries interactive-component config (WHATSAPP_INTERACTIVE_KINDS),
-- validated by Zod before insert; never rendered raw / never free-form.
CREATE TABLE IF NOT EXISTS content_item (
  content_id       BIGSERIAL PRIMARY KEY,
  kind             TEXT NOT NULL CHECK (kind IN ('fact','game','instruction','prompt')),
  -- Which day-of sequence step this item may serve. CHECK keeps it on the
  -- messaging-policy allowlist — adding a 5th trigger is still a §15 change.
  sequence_trigger TEXT NOT NULL CHECK (sequence_trigger IN
    ('day_of_reveal','dayof_post_activity','dayof_dinner_game_offer','dayof_dinner_game')),
  channel          TEXT NOT NULL DEFAULT 'whatsapp' CHECK (channel IN ('whatsapp')),
  wa_component     TEXT CHECK (wa_component IN ('text','cta_url','reply_buttons','list','location')),
  body_nl          TEXT NOT NULL,
  body_en          TEXT NOT NULL,
  payload          JSONB NOT NULL DEFAULT '{}'::jsonb,
  priority         INT  NOT NULL DEFAULT 0,          -- admin EDITORIAL WEIGHT (how important the admin rates it)
  is_default       BOOLEAN NOT NULL DEFAULT FALSE,   -- fallback when no rule matches
  status           TEXT NOT NULL DEFAULT 'draft'
                     CHECK (status IN ('draft','approved','archived')),
  approved_by      BIGINT REFERENCES users(user_id),
  approved_at      TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_content_trigger ON content_item(sequence_trigger, status);

-- A named AND-group of predicates. An item can have several rule-sets; the item
-- matches a booking if ANY rule-set matches (OR across sets, AND within a set).
-- `weight` is the base score a matched set contributes (higher = better-targeted).
CREATE TABLE IF NOT EXISTS content_rule_set (
  rule_set_id BIGSERIAL PRIMARY KEY,
  content_id  BIGINT NOT NULL REFERENCES content_item(content_id),
  label       TEXT,                                  -- admin note, e.g. "rainy romance"
  weight      INT NOT NULL DEFAULT 10,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_ruleset_content ON content_rule_set(content_id);

-- One predicate: (param, operator, value). Grouped (AND) by rule_set_id.
-- `is_gate` predicates MUST match or the whole rule-set is ineligible (so an
-- entity-scoped fact never leaks to the wrong venue). Non-gate predicates are
-- soft: they must match for the set to fire but also drive the couple-fit nudge.
CREATE TABLE IF NOT EXISTS content_predicate (
  predicate_id BIGSERIAL PRIMARY KEY,
  rule_set_id  BIGINT NOT NULL REFERENCES content_rule_set(rule_set_id),
  param        TEXT NOT NULL CHECK (param IN (
                 'activity_id','restaurant_id','category','theme_tag','occasion',
                 'slot_type','city','geo_radius','weather','temp_band','indoor_outdoor',
                 'time_of_day','taste_axis','group_size','language')),
  operator     TEXT NOT NULL CHECK (operator IN
                 ('eq','in','contains','within_km','gte','lte','between','is_true')),
  value        JSONB NOT NULL,   -- 42 | ["romance"] | {"lat":..,"lng":..,"km":0.5} | {"axis":"active_calm","value":0.3}
  is_gate      BOOLEAN NOT NULL DEFAULT FALSE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_predicate_ruleset ON content_predicate(rule_set_id);

-- Append-only audit of what was chosen + sent per booking/step. DOUBLES AS THE
-- UNIQUENESS LEDGER: selection excludes any content_id already delivered to this
-- user in any prior booking (rule e — "every experience must be unique").
-- `provider_ref` (content:{booking}:{trigger}) is the idempotent send-once key,
-- same pattern as billing_ledger.provider_ref. content_id NULL = fell back to the
-- static template (zero-regression dark ship).
CREATE TABLE IF NOT EXISTS content_delivery (
  id               BIGSERIAL PRIMARY KEY,
  booking_id       BIGINT NOT NULL REFERENCES bookings(booking_id),
  user_id          BIGINT NOT NULL REFERENCES users(user_id),
  sequence_trigger TEXT NOT NULL,
  content_id       BIGINT REFERENCES content_item(content_id),
  matched_score    REAL,
  language         TEXT NOT NULL,
  provider_ref     TEXT UNIQUE,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_content_delivery_booking ON content_delivery(booking_id);
CREATE INDEX IF NOT EXISTS idx_content_delivery_user_content
  ON content_delivery(user_id, content_id);

-- Append-only feedback on a delivered content item (rule d — rank by feedback).
-- Populated from the post-experience WhatsApp asks (messaging-policy triggers
-- dayof_feedback_*): the ACTIVITY / RESTAURANT 1–5 scores land in `reviews`
-- (slot_type) and the OVERALL Novel Experience score in `experience_review`; that
-- overall "how good was the engagement" score is then attributed to every content
-- item the booking delivered (one row per item — see content-engine
-- attributeExperienceScoreToContent). Aggregates form a quality prior; needs
-- MIN_CONTENT_FEEDBACK reviews before it nudges ranking. UNIQUE per (item,booking)
-- so re-processing a booking's feedback is idempotent.
CREATE TABLE IF NOT EXISTS content_feedback (
  id          BIGSERIAL PRIMARY KEY,
  content_id  BIGINT NOT NULL REFERENCES content_item(content_id),
  booking_id  BIGINT REFERENCES bookings(booking_id),
  user_id     BIGINT REFERENCES users(user_id),
  score       INT NOT NULL CHECK (score BETWEEN 1 AND 5),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (content_id, booking_id)
);
CREATE INDEX IF NOT EXISTS idx_content_feedback_item ON content_feedback(content_id);

-- Aggregate content feedback per item (feeds the rule-d quality prior).
CREATE OR REPLACE VIEW content_feedback_aggregate AS
SELECT content_id,
       count(*)                        AS feedback_count,
       round(avg(score)::numeric, 3)   AS avg_score
FROM content_feedback
GROUP BY content_id;

-- ============ NOVA-3867: Consent capture — T&C + marketing opt-in at signup ============
-- terms_accepted_at: timestamp of the user's last T&C acceptance. NULL = not yet accepted
-- (account creation is gated on this via POST /me/consent).
-- terms_version: the T&C version string accepted; enables re-consent when terms change.
ALTER TABLE users ADD COLUMN IF NOT EXISTS terms_accepted_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS terms_version     TEXT;

-- NOVA-316: branded email verification. Nullable timestamp, presence = verified
-- (mirrors terms_accepted_at rather than phone_verified's boolean: the timestamp
-- is free and audit-useful). This column is a MIRROR of Firebase Auth, written
-- only after a server-side getUser() re-read confirms it — never from a client
-- claim, and never from the ID token (whose email_verified claim stays cached
-- for up to an hour after the user actually verifies).
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified_at TIMESTAMPTZ;

-- Append-only audit log of every consent event. POST /me/consent writes
-- change_source='signup'; PATCH /me/consent (profile page edits) writes
-- change_source='profile'. Rows are NEVER updated or deleted (hard rail §24.2).
CREATE TABLE IF NOT EXISTS user_consent_log (
  id                BIGSERIAL PRIMARY KEY,
  user_id           BIGINT NOT NULL REFERENCES users(user_id),
  terms_accepted_at TIMESTAMPTZ NOT NULL,
  terms_version     TEXT,
  marketing_opt_in  BOOLEAN NOT NULL,
  change_source     TEXT NOT NULL DEFAULT 'signup'
                      CHECK (change_source IN ('signup', 'profile')),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_consent_log_user ON user_consent_log(user_id, created_at);

-- ============ NOVA-3861: Venue image pipeline — WebP + blurhash ============
-- Admin-triggered upload script generates 400/800/1200px WebP variants and a
-- 28-char blurhash string per venue. image_urls JSONB: {"400":"<url>","800":"<url>","1200":"<url>"}.
-- NULL means no image uploaded yet — browse API and BrowseCard degrade gracefully.
ALTER TABLE activities  ADD COLUMN IF NOT EXISTS image_blurhash TEXT;
ALTER TABLE activities  ADD COLUMN IF NOT EXISTS image_urls     JSONB;
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS image_blurhash TEXT;
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS image_urls     JSONB;

-- ============ NOVA-300: engagement track sessions ============
-- Tracks opt-in / mute status and game progress per booking per track.
-- Three tracks: couples_game (21 Questions), route_tips, landmark_facts.
-- Each starts 'active' (opted in) unless the user presses the Mute button,
-- which upserts status='muted' here and writes user_channel_category_prefs.
-- The question game also stores branch + question_index for resume across 24h.
-- Append-only-safe: status transitions are UPDATE-only (active → muted / completed);
-- rows are never deleted (hard rail §24.2).
CREATE TABLE IF NOT EXISTS engagement_sessions (
  id              BIGSERIAL PRIMARY KEY,
  booking_id      BIGINT NOT NULL REFERENCES bookings(booking_id),
  track           TEXT NOT NULL CHECK (track IN ('couples_game','route_tips','landmark_facts')),
  -- couples_game only: which branch the couple chose
  branch          TEXT CHECK (branch IN ('new_flame','long_term')),
  -- couples_game only: next question to send (0-based; 21 = game complete)
  question_index  INT NOT NULL DEFAULT 0,
  status          TEXT NOT NULL DEFAULT 'active'
                    CHECK (status IN ('active','muted','completed')),
  started_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (booking_id, track)
);
CREATE INDEX IF NOT EXISTS idx_engagement_sessions_booking
  ON engagement_sessions(booking_id) WHERE status = 'active';

-- ============ NOVA-659: DB-level overbooking guard ============
-- Prevents the same matched entity from appearing in two active (non-cancelled,
-- non-refunded) booking slots simultaneously. The partial index fires only when
-- matched_entity_id is set (i.e. after the admin attaches a venue), so pending
-- slots with NULL entity are unaffected. The application layer (send-confirmation)
-- also uses an atomic UPDATE WHERE status='contacting' RETURNING to serialize
-- concurrent confirm calls before this index is reached.
CREATE UNIQUE INDEX IF NOT EXISTS booking_slots_active_entity_uniq
  ON booking_slots(matched_entity_id)
  WHERE matched_entity_id IS NOT NULL
    AND slot_status NOT IN ('cancelled', 'refunded');

-- ============ NOVA-295: WhatsApp send client — provider message tracking ============
-- Add provider_message_id + delivery_status to outbound message tables so the
-- send client can record Graph API message ids and delivery state.
-- delivery_status: 'pending' → 'sent' / 'failed' after Graph API response.
ALTER TABLE whatsapp_messages ADD COLUMN IF NOT EXISTS provider_message_id TEXT;
ALTER TABLE whatsapp_messages ADD COLUMN IF NOT EXISTS delivery_status      TEXT NOT NULL DEFAULT 'pending';
ALTER TABLE partner_messages  ADD COLUMN IF NOT EXISTS provider_message_id TEXT;
ALTER TABLE partner_messages  ADD COLUMN IF NOT EXISTS delivery_status      TEXT NOT NULL DEFAULT 'pending';

-- ============ NOVA-39: gift voucher purchase & redemption ============
-- Append-only insert on purchase; UPDATE sets paid_at (webhook) and redeemed_* (redeem
-- endpoint) — rows are NEVER deleted (hard rail §24.2). UNIQUE code enforces single-use.
-- buyer_user_id + user-scoped parameterized SQL at every endpoint (§15.4).
-- stripe_session_id is the idempotency key for the Stripe webhook (ON CONFLICT DO NOTHING
-- equivalent: UPDATE ... WHERE paid_at IS NULL).
CREATE TABLE IF NOT EXISTS vouchers (
  id                BIGSERIAL     PRIMARY KEY,
  code              TEXT          NOT NULL UNIQUE,
  buyer_user_id     BIGINT        NOT NULL REFERENCES users(user_id),
  budget_tier       SMALLINT      NOT NULL CHECK (budget_tier BETWEEN 1 AND 4),
  gift_message      TEXT,
  amount_eur        NUMERIC(10,2) NOT NULL,
  stripe_session_id TEXT          UNIQUE,
  paid_at           TIMESTAMPTZ,
  redeemed_by       BIGINT        REFERENCES users(user_id),
  redeemed_at       TIMESTAMPTZ,
  created_at        TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_vouchers_code  ON vouchers(code);
CREATE INDEX IF NOT EXISTS idx_vouchers_buyer ON vouchers(buyer_user_id);

-- ============ NOVA-655: weather-aware venue ranking ============
-- Stores the weather hint derived at match time so it can be surfaced on the
-- booking status page. Values: 'rain' | 'cold' | NULL (clear / unavailable).
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS weather_hint TEXT;

-- ============ NOVA-303: Marketing automation model ============
-- audiences: named, reusable audience segment definitions.
-- filter_expr is evaluated server-side into parameterized SQL (no raw-SQL injection risk);
-- supported fields: language, city, createdAfter, createdBefore, hasBooked (see routes/marketing.ts).
-- marketing_opt_in=true is ALWAYS implied when querying for marketing sends.
-- Task 5: every query built by buildAudienceFilter also excludes active
-- email_suppressions (lifted_at IS NULL), unconditionally.
CREATE TABLE IF NOT EXISTS audiences (
  id             BIGSERIAL PRIMARY KEY,
  name           TEXT NOT NULL,
  description    TEXT,
  filter_expr    JSONB NOT NULL DEFAULT '{}'::jsonb,
  estimated_size INT,
  created_by     BIGINT REFERENCES users(user_id),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_audiences_created ON audiences(created_at DESC);

-- automations: campaign rules, either triggered (event-based) or adhoc (admin-run).
-- Triggered automations fire automatically on a lifecycle event (trigger_event must
-- be a valid OutboundTrigger or booking lifecycle event). Adhoc automations are run
-- manually by an admin against an audience segment.
CREATE TABLE IF NOT EXISTS automations (
  id            BIGSERIAL PRIMARY KEY,
  name          TEXT NOT NULL,
  kind          TEXT NOT NULL CHECK (kind IN ('triggered', 'adhoc')),
  trigger_event TEXT,
  audience_id   BIGINT REFERENCES audiences(id),
  channel       TEXT NOT NULL CHECK (channel IN ('whatsapp', 'email')),
  template_id   TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'active'
                  CHECK (status IN ('active', 'paused', 'archived')),
  created_by    BIGINT REFERENCES users(user_id),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_automations_kind    ON automations(kind, status);
CREATE INDEX IF NOT EXISTS idx_automations_trigger ON automations(trigger_event) WHERE trigger_event IS NOT NULL;

-- campaign_runs: append-only audit log of every admin-triggered broadcast.
-- Never deleted (hard rail §24.2). run_status transitions: pending → running → done|failed.
CREATE TABLE IF NOT EXISTS campaign_runs (
  id              BIGSERIAL PRIMARY KEY,
  automation_id   BIGINT NOT NULL REFERENCES automations(id),
  triggered_by    BIGINT REFERENCES users(user_id),
  booking_id      BIGINT REFERENCES bookings(booking_id),
  recipient_count INT NOT NULL DEFAULT 0,
  run_status      TEXT NOT NULL DEFAULT 'pending'
                    CHECK (run_status IN ('pending', 'running', 'done', 'failed')),
  started_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at    TIMESTAMPTZ,
  summary         JSONB NOT NULL DEFAULT '{}'::jsonb,
  error_message   TEXT
);
CREATE INDEX IF NOT EXISTS idx_campaign_runs_automation
  ON campaign_runs(automation_id, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_campaign_runs_status
  ON campaign_runs(run_status) WHERE run_status IN ('pending', 'running');

-- ============ NOVA-3866: Consent data model — full audit trail + transactional guard ============
-- marketing_opt_in_at: timestamp of the user's last marketing opt-in change.
-- Denormalized on the user row for fast audience queries; the authoritative audit
-- trail is in user_consent_log (see below).
ALTER TABLE users ADD COLUMN IF NOT EXISTS marketing_opt_in_at TIMESTAMPTZ;

-- Extend user_consent_log (created in NOVA-3867) to support granular per-kind rows
-- so T&C acceptance and marketing opt-in/out are audited as separate events.
--   kind = 'terms'     → T&C acceptance; terms_accepted_at carries the timestamp.
--   kind = 'marketing' → marketing opt-in toggle; marketing_opt_in carries the value.
--   NULL kind          → legacy combined row created before NOVA-3866 (backward-compat).
ALTER TABLE user_consent_log ADD COLUMN IF NOT EXISTS kind
  TEXT CHECK (kind IN ('terms', 'marketing'));

-- terms_accepted_at was NOT NULL in NOVA-3867. Marketing-kind rows have no terms
-- timestamp, so we allow NULL. DROP NOT NULL is idempotent in Postgres 15 (no-op
-- if the column is already nullable; never touches row data).
ALTER TABLE user_consent_log ALTER COLUMN terms_accepted_at DROP NOT NULL;

-- Document the transactional-category invariant for DBAs / future migrations.
-- Enforcement lives in packages/shared/src/messaging-policy.ts
-- assertCategoryOptInAllowed() — a schema CHECK is omitted because the list of
-- transactional categories is authoritative in the shared package, not SQL.
COMMENT ON COLUMN user_channel_category_prefs.opted_in IS
  'May be set FALSE only for NON-TRANSACTIONAL categories (general, review_request, etc.). '
  'TRANSACTIONAL categories — booking_confirmation, day_of_reminder, day_of_reveal, '
  'dayof_post_activity, dayof_dinner_game_offer, dayof_dinner_game — MUST remain '
  'opted_in=TRUE; they are the service the user contracted for and are not opt-out-able '
  'on a per-category basis. Enforced at write time by assertCategoryOptInAllowed() in '
  'packages/shared/src/messaging-policy.ts.';

-- ============ NOVA-292: Booking slot entity attachment audit log ============
-- Append-only record of every admin manual attach action on a booking slot.
-- Rows are NEVER updated or deleted (hard rail §24.2).
CREATE TABLE IF NOT EXISTS booking_slot_audit (
  id          BIGSERIAL PRIMARY KEY,
  booking_id  BIGINT NOT NULL REFERENCES bookings(booking_id),
  slot_id     BIGINT NOT NULL REFERENCES booking_slots(slot_id),
  entity_id   BIGINT NOT NULL,
  admin_uid   TEXT NOT NULL,
  action      TEXT NOT NULL DEFAULT 'attach',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_slot_audit_booking ON booking_slot_audit(booking_id, created_at);

-- ============ NOVA-289: Partners CRM — archive flag (append-only; never DELETE §24.2) ============
-- Admins set active=false to "archive" a partner/venue instead of deleting rows.
ALTER TABLE partners    ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE activities  ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT TRUE;

-- ============ J4 (spec D6): email_outbox — capture transport for rails-safe testing ============
-- Append-only sink for rendered emails when MAIL_TRANSPORT=capture: the mailer
-- INSERTs the rendered message here instead of calling Resend, so tests/E2E can
-- assert on rows without any real email ever leaving the system (hard rail §24.2).
-- Rows are NEVER updated or deleted. Real sends stay admin-configured via
-- RESEND_API_KEY + MAIL_TRANSPORT=resend.
CREATE TABLE IF NOT EXISTS email_outbox (
  id          BIGSERIAL PRIMARY KEY,
  booking_id  BIGINT REFERENCES bookings(booking_id),
  to_email    TEXT NOT NULL,
  subject     TEXT NOT NULL,
  html        TEXT NOT NULL,
  template_id TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_email_outbox_booking ON email_outbox(booking_id);

-- ============ J2 (spec D2): preferred-entity pinning ============
-- When a visitor picks a specific venue on a public detail page before booking,
-- the chosen entity id is persisted on the slot of the matching type. The worker
-- match task pins an ELIGIBLE preferred entity at rank 1 (breakdown.pinned=true,
-- real score, never a faked bonus); an ineligible one is silently ignored and
-- normal ranking applies. Nullable: most bookings stay full-mystery.
ALTER TABLE booking_slots ADD COLUMN IF NOT EXISTS preferred_entity_id BIGINT;

-- ============ J6 (spec D7): variable day-of sequencing plan ============
-- Admin-editable per-booking plan for the day-of WhatsApp sequence. Shape is
-- validated by the shared Zod schema (packages/shared DayofPlan): positional
-- legs (ordered by booking_slots.confirmed_time — restaurant-first and
-- activity-first both work) each carrying { beforeFacts: 0..3,
-- afterGameOffer: boolean }. NULL → the default plan (1 fact before leg 1,
-- game offer after leg 1). Interstitials are capped at 3 per position and every
-- message stays template-only (messaging governance, hard rail §15/§24.2).
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS dayof_plan JSONB;
-- Restaurant legs can now carry fun-fact interstitials too (activities already
-- have fun_fact from NOVA-3871).
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS fun_fact TEXT;

-- ============ Ops runtime flags (admin console) ============
-- Small key/value store for flags the operator flips at runtime from the Ops
-- console (never secrets — credentials stay in env). First user: the
-- booking_date_rules_bypass flag that relaxes the MIN_LEAD_DAYS + Fri/Sat
-- weekday guards so the operator can exercise the real booking flow on any
-- date without enabling E2E test mode.
CREATE TABLE IF NOT EXISTS app_settings (
  key        TEXT PRIMARY KEY,
  value      JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============ 2026-07-09: flows v2 — kinds, families, segments, game profiles ============
-- Spec: docs/superpowers/specs/2026-07-09-conversation-flows-and-games-design.md
-- One engine for games, the custom day-of template and per-theme day-of flows.
-- family_id groups append-only versions of the same flow: "played before",
-- media attachment and analytics all aggregate per family, not per version.
ALTER TABLE whatsapp_flows ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'game'
  CHECK (kind IN ('game','dayof_custom','dayof_theme'));
ALTER TABLE whatsapp_flows ADD COLUMN IF NOT EXISTS theme_id BIGINT REFERENCES themed_experiences(theme_id);
ALTER TABLE whatsapp_flows ADD COLUMN IF NOT EXISTS family_id UUID;
UPDATE whatsapp_flows SET family_id = id WHERE family_id IS NULL;
ALTER TABLE whatsapp_flows ALTER COLUMN family_id SET NOT NULL;
-- Exactly one active custom day-of template at any moment. Superseded by the
-- shape-scoped uq_one_active_dayof_custom_shape index 15 lines down (2026-07-11
-- comm-flow redesign), which DROPs this one right after creating it — so this
-- CREATE is only ever needed on a DB that hasn't run that migration yet.
-- Guarded (not just IF NOT EXISTS) because NOVA-315 seeds more than one active
-- dayof_custom flow (one per shape): on a re-apply where the shape index
-- already exists, unconditionally trying this kind-scoped unique index again
-- would fail on the >1 active rows it was designed to forbid.
-- 2026-07-22: the audience-scoped successor (which DROPs the shape index in
-- turn) joins the guard for the same reason — any successor's existence means
-- this historical index must never be rebuilt over the seeded flows.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_indexes WHERE indexname IN
      ('uq_one_active_dayof_custom_shape', 'uq_one_active_dayof_custom_audience_shape')) THEN
    CREATE UNIQUE INDEX IF NOT EXISTS uq_one_active_dayof_custom
      ON whatsapp_flows(kind) WHERE kind = 'dayof_custom' AND active;
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS idx_flows_family ON whatsapp_flows(family_id);

-- Comm-flow redesign (2026-07-11): custom templates split by booking shape.
-- Every non-themed booking is exactly one of four shapes; the worker picks
-- the template matching the booking's resolved shape (strict, no fallback).
ALTER TABLE whatsapp_flows ADD COLUMN IF NOT EXISTS custom_shape TEXT
  CHECK (custom_shape IS NULL OR custom_shape IN
    ('activity','restaurant','activity_restaurant','restaurant_activity'));
-- Seed the pre-split template onto the fullest 2-leg shape; admins author the
-- other three from the Custom sub-tab.
UPDATE whatsapp_flows SET custom_shape = 'activity_restaurant'
  WHERE kind = 'dayof_custom' AND custom_shape IS NULL;
-- One active custom template PER shape (replaces the single-active rule).
-- 2026-07-22: guarded like its predecessor above — once the audience-scoped
-- successor exists (it DROPs this index), a re-apply must not rebuild the
-- shape-only index: two audience variants of one shape would violate it.
DROP INDEX IF EXISTS uq_one_active_dayof_custom;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_indexes
      WHERE indexname = 'uq_one_active_dayof_custom_audience_shape') THEN
    CREATE UNIQUE INDEX IF NOT EXISTS uq_one_active_dayof_custom_shape
      ON whatsapp_flows(custom_shape) WHERE kind = 'dayof_custom' AND active;
  END IF;
END $$;

-- Theme CRUD (2026-07-11): admin-authored themed experiences need a
-- description for their public /browse/theme/:slug page, and an active flag
-- so "delete" archives (no-DELETE rule §24.2; bookings FK theme_id).
ALTER TABLE themed_experiences ADD COLUMN IF NOT EXISTS description TEXT;
ALTER TABLE themed_experiences ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT true;

-- ====== 2026-07-08: seed 'Couple challenge' game (operator-approved) ======
-- Suggest → approve → challenge: offered automatically when a booking
-- confirms (trigger booking_confirmed). Fixed UUIDs keep the seed idempotent.
-- Lives BELOW the family_id DDL: Postgres checks NOT NULL before ON CONFLICT,
-- so re-running this file (CI does) would fail if this INSERT ran while the
-- column already exists but the row predates the backfill.
INSERT INTO whatsapp_flows (id, name, trigger, active, family_id)
VALUES ('a11ce000-0000-4000-8000-00000000cc01', 'Couple challenge', 'booking_confirmed', true,
        'a11ce000-0000-4000-8000-00000000cc01')
ON CONFLICT (id) DO NOTHING;

INSERT INTO whatsapp_flow_nodes
  (id, flow_id, step_order, type, content_nl, content_en, buttons, next_rules, delay_seconds)
VALUES
  ('a11ce000-0000-4000-8000-00000000cc02', 'a11ce000-0000-4000-8000-00000000cc01', 1, 'buttons',
   'Terwijl wij de verrassing bewaren... zin in een kleine couple challenge? Twee minuten, geen voorbereiding, maximale opschepperij. 🎲',
   'While we keep the surprise safe... fancy a little couple challenge? Two minutes, zero prep, maximum bragging rights. 🎲',
   '[{"id":"cc_yes","title_nl":"Ja, wij doen mee!","title_en":"Yes, we''re in!"},{"id":"cc_no","title_nl":"Nu even niet","title_en":"Not now"}]'::jsonb,
   '[{"condition":"button_id","match":"cc_yes","next_node_id":"a11ce000-0000-4000-8000-00000000cc03"},{"condition":"button_id","match":"cc_no","next_node_id":"a11ce000-0000-4000-8000-00000000cc04"}]'::jsonb,
   NULL),
  ('a11ce000-0000-4000-8000-00000000cc03', 'a11ce000-0000-4000-8000-00000000cc01', 2, 'message',
   'Challenge geaccepteerd 💜 Bestel vanavond voor elkaar — jij kiest hun gerecht, zij kiezen dat van jou. Geen veto''s. Vertel ons morgen wie het beste koos!',
   'Challenge accepted 💜 At dinner tonight, order for each other — you pick their dish, they pick yours. No vetoes. Tell us tomorrow who nailed it!',
   NULL,
   '[{"condition":"default","match":null,"next_node_id":null}]'::jsonb,
   NULL),
  ('a11ce000-0000-4000-8000-00000000cc04', 'a11ce000-0000-4000-8000-00000000cc01', 3, 'message',
   'Geen stress — de challenge blijft hier klaarstaan als jullie je bedenken. Geniet van de avond! ✨',
   'No stress — the challenge stays right here if you change your mind. Enjoy the evening! ✨',
   NULL,
   '[{"condition":"default","match":null,"next_node_id":null}]'::jsonb,
   NULL)
ON CONFLICT (id) DO NOTHING;

-- Media library (Phase 3 uploads land here; referenced by flow nodes).
CREATE TABLE IF NOT EXISTS media_assets (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  url          TEXT NOT NULL,
  storage_path TEXT NOT NULL,
  mime         TEXT NOT NULL,
  bytes        INT  NOT NULL,
  sha256       TEXT NOT NULL,
  created_by   BIGINT REFERENCES users(user_id),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Day-of nodes anchor to a typed segment of the evening's computed timeline;
-- during_activity/during_restaurant resolve to whichever leg has that slot type.
-- Segments that don't exist for a booking are skipped (one template, 1-2 legs).
ALTER TABLE whatsapp_flow_nodes ADD COLUMN IF NOT EXISTS segment TEXT
  CHECK (segment IS NULL OR segment IN
    ('reveal','before_first','during_first_leg','during_activity','during_restaurant',
     'between','during_second_leg','wrap_up'));
ALTER TABLE whatsapp_flow_nodes ADD COLUMN IF NOT EXISTS offset_min INT NOT NULL DEFAULT 0;
ALTER TABLE whatsapp_flow_nodes ADD COLUMN IF NOT EXISTS slot_mode TEXT
  CHECK (slot_mode IS NULL OR slot_mode IN ('matched','pinned'));
ALTER TABLE whatsapp_flow_nodes ADD COLUMN IF NOT EXISTS pinned_flow_family_id UUID;
ALTER TABLE whatsapp_flow_nodes ADD COLUMN IF NOT EXISTS media_asset_id UUID REFERENCES media_assets(id);
ALTER TABLE whatsapp_flow_nodes ADD COLUMN IF NOT EXISTS media_spoiler_safe BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE whatsapp_flow_nodes DROP CONSTRAINT IF EXISTS whatsapp_flow_nodes_type_check;
ALTER TABLE whatsapp_flow_nodes ADD CONSTRAINT whatsapp_flow_nodes_type_check
  CHECK (type IN ('message','buttons','delay','branch','game_slot','directions'));

-- Comm-flow plan Phases 4-5 (2026-07-11): negative offsets ("N min BEFORE
-- the anchor", floor -120), directions nodes (Maps cta_url per venue), and
-- a bike travel mode for the NL market.
ALTER TABLE whatsapp_flow_nodes DROP CONSTRAINT IF EXISTS whatsapp_flow_nodes_offset_min_check;
ALTER TABLE whatsapp_flow_nodes ADD CONSTRAINT whatsapp_flow_nodes_offset_min_check
  CHECK (offset_min BETWEEN -120 AND 600);
ALTER TABLE whatsapp_flow_nodes ADD COLUMN IF NOT EXISTS directions_target TEXT
  CHECK (directions_target IS NULL OR directions_target IN ('first_venue','second_venue','next_venue'));
ALTER TABLE bookings DROP CONSTRAINT IF EXISTS bookings_travel_mode_check;
ALTER TABLE bookings ADD CONSTRAINT bookings_travel_mode_check
  CHECK (travel_mode IS NULL OR travel_mode IN ('car','public','walk','bike'));

-- Comm-flow canvas redesign (2026-07-11): the day-of flow's first message
-- ("day begins") fires at an admin-editable time instead of the fixed 09:00
-- constant. Stored HH:MM (Brussels wall time); NULL falls back to the
-- worker's MORNING_REVEAL_HOUR default.
ALTER TABLE whatsapp_flows ADD COLUMN IF NOT EXISTS reveal_time TEXT
  CHECK (reveal_time IS NULL OR reveal_time ~ '^[0-2][0-9]:[0-5][0-9]$');

-- Matching metadata for kind='game' flows — same 5 axes as partner experiences.
-- attached_* pins a game to one venue: it is ONLY eligible there and wins that
-- slot outright (location suggestions). Copied forward on re-version.
CREATE TABLE IF NOT EXISTS game_profiles (
  flow_id                UUID PRIMARY KEY REFERENCES whatsapp_flows(id) ON DELETE CASCADE,
  axis_active_calm       NUMERIC(3,2) NOT NULL DEFAULT 0 CHECK (axis_active_calm BETWEEN -1 AND 1),
  axis_handson_spectator NUMERIC(3,2) NOT NULL DEFAULT 0 CHECK (axis_handson_spectator BETWEEN -1 AND 1),
  axis_novelty_comfort   NUMERIC(3,2) NOT NULL DEFAULT 0 CHECK (axis_novelty_comfort BETWEEN -1 AND 1),
  axis_heady_sensory     NUMERIC(3,2) NOT NULL DEFAULT 0 CHECK (axis_heady_sensory BETWEEN -1 AND 1),
  axis_lively_intimate   NUMERIC(3,2) NOT NULL DEFAULT 0 CHECK (axis_lively_intimate BETWEEN -1 AND 1),
  timing_tags            TEXT[] NOT NULL DEFAULT '{}',
  priority               SMALLINT NOT NULL DEFAULT 5 CHECK (priority BETWEEN 0 AND 10),
  attached_activity_id   BIGINT REFERENCES activities(activity_id),
  attached_restaurant_id BIGINT REFERENCES restaurants(restaurant_id),
  game_type              TEXT NOT NULL DEFAULT 'quiz' CHECK (game_type IN
    ('quiz','fun_fact','location_suggestion','photo_challenge','prediction',
     'this_or_that','two_truths','menu_roulette','memory_lane')),
  CHECK (attached_activity_id IS NULL OR attached_restaurant_id IS NULL)
);

-- Engagement signals for game feedback scoring: accepted flips true when the
-- couple advances via a button marked sentiment=positive; advanced_count counts
-- every successful advance (responded-at-all signal).
ALTER TABLE whatsapp_flow_state ADD COLUMN IF NOT EXISTS accepted BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE whatsapp_flow_state ADD COLUMN IF NOT EXISTS advanced_count INT NOT NULL DEFAULT 0;

-- One row per resolved game slot per booking: the pick, or why it was skipped
-- (admin visibility in the booking detail). UNIQUE = lazy resolution runs once.
CREATE TABLE IF NOT EXISTS game_slot_picks (
  id             BIGSERIAL PRIMARY KEY,
  booking_id     BIGINT NOT NULL REFERENCES bookings(booking_id),
  node_id        UUID NOT NULL REFERENCES whatsapp_flow_nodes(id),
  picked_family  UUID,
  skipped_reason TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (booking_id, node_id)
);

-- ── Flows v2 seed: the default custom day-of template ───────────────────────
-- Legacy-equivalent copy of the hardcoded sequence (reveal → fact → handover →
-- dinner-game offer) as an admin-editable dayof_custom flow. Two deliberate
-- improvements via typed segments: restaurant-only bookings get the game offer
-- DURING dinner (not after it ended) and activity-only bookings get none.
-- ON CONFLICT DO NOTHING also swallows the one-active-custom partial-index
-- conflict if an admin already authored their own template.
INSERT INTO whatsapp_flows (id, family_id, name, trigger, kind, active)
VALUES ('d0f10000-0000-4000-8000-000000000001',
        'd0f10000-0000-4000-8000-000000000001',
        'Custom evening — default', 'adhoc', 'dayof_custom', true)
ON CONFLICT DO NOTHING;

INSERT INTO whatsapp_flow_nodes
  (id, flow_id, step_order, type, segment, offset_min, content_nl, content_en, buttons, next_rules)
VALUES
  ('d0f1000a-0000-4000-8000-000000000001',
   'd0f10000-0000-4000-8000-000000000001', 1, 'message', 'reveal', 0,
   E'Hoi {{user_name}}! \U0001F389\n\nVandaag is het zover. Jullie novel? ervaring start om {{start_time}}.\n\nEerste stop: {{first_venue_name}}\nAdres: {{first_venue_address}}\nRoute: {{first_venue_maps_url}}\n\nDaarna: {{second_venue_name}}. Meer verklappen we nog niet.\n\nAlles is geregeld. Jullie hoeven alleen maar op te dagen.\n\nnovel?',
   E'Hey {{user_name}}! \U0001F389\n\nToday''s the day. Your novel? experience starts at {{start_time}}.\n\nFirst stop: {{first_venue_name}}\nAddress: {{first_venue_address}}\nDirections: {{first_venue_maps_url}}\n\nThen: {{second_venue_name}}. That''s all we''re saying for now.\n\nEverything''s sorted. All you have to do is show up.\n\nnovel?',
   NULL, NULL),
  ('d0f1000a-0000-4000-8000-000000000002',
   'd0f10000-0000-4000-8000-000000000001', 2, 'message', 'before_first', 10,
   E'Wist je dit?\n\n{{fun_fact}}\n\nnovel?',
   E'Did you know?\n\n{{fun_fact}}\n\nnovel?',
   NULL, NULL),
  ('d0f1000a-0000-4000-8000-000000000003',
   'd0f10000-0000-4000-8000-000000000001', 3, 'message', 'between', 0,
   E'Dat was stop één! ✅\n\nVolgende stop: {{next_venue_name}}.\nAdres: {{next_venue_address}}\nRoute: {{next_venue_maps_url}}\n\nTot zo!\n\nnovel?',
   E'That''s stop one done! ✅\n\nNext up: {{next_venue_name}}.\nAddress: {{next_venue_address}}\nDirections: {{next_venue_maps_url}}\n\nSee you there!\n\nnovel?',
   NULL, NULL),
  ('d0f1000a-0000-4000-8000-000000000004',
   'd0f10000-0000-4000-8000-000000000001', 4, 'message', 'during_restaurant', 20,
   E'Zitten jullie goed?\n\nWij hebben een spelletje voor bij het eten. Zin in?',
   E'Settled in?\n\nWe have a little dinner game for you. Want to play?',
   NULL, NULL)
ON CONFLICT (id) DO NOTHING;

-- Flows v2: engagement sentiment on the Couple challenge offer buttons —
-- 'Ja, wij doen mee!' marks the run accepted (game feedback score input).
UPDATE whatsapp_flow_nodes
   SET buttons = (
     SELECT jsonb_agg(
       CASE WHEN elem->>'id' = 'cc_yes' THEN elem || '{"sentiment":"positive"}'::jsonb
            WHEN elem->>'id' = 'cc_no'  THEN elem || '{"sentiment":"negative"}'::jsonb
            ELSE elem END)
       FROM jsonb_array_elements(buttons) elem)
 WHERE id = 'a11ce000-0000-4000-8000-00000000cc02' AND buttons IS NOT NULL;

-- ── Flows v2 seed: game profiles + starter games ─────────────────────────────
-- The Couple challenge gets its matching profile (it already exists as a
-- booking_confirmed flow). Three starter games ship INACTIVE — admins review,
-- edit and activate them from the Games tab. ON CONFLICT keeps re-runs no-ops.
INSERT INTO game_profiles (flow_id, timing_tags, priority, game_type,
  axis_active_calm, axis_handson_spectator, axis_novelty_comfort, axis_heady_sensory, axis_lively_intimate)
VALUES ('a11ce000-0000-4000-8000-00000000cc01', '{at_confirmation}', 7, 'quiz', 0, 0, 0.3, 0.4, -0.2)
ON CONFLICT (flow_id) DO NOTHING;

-- Starter 1: Prediction game (before the first stop — plays into the surprise).
INSERT INTO whatsapp_flows (id, family_id, name, trigger, kind, active)
VALUES ('9a3e0000-0000-4000-8000-000000000101', '9a3e0000-0000-4000-8000-000000000101',
        'Prediction game', 'adhoc', 'game', false)
ON CONFLICT DO NOTHING;
INSERT INTO whatsapp_flow_nodes (id, flow_id, step_order, type, content_nl, content_en, buttons, next_rules)
VALUES
  ('9a3e000a-0000-4000-8000-000000000101', '9a3e0000-0000-4000-8000-000000000101', 1, 'message',
   E'Voorspellingsspel! 🔮 Jullie weten nog niet waar het vanavond heen gaat… Fluister elkaar in één woord toe wat jullie denken: chic, avontuurlijk, knus of gek?',
   E'Prediction game! 🔮 You don''t know where tonight leads yet… Whisper one word to each other: fancy, adventurous, cosy or wild?',
   NULL, '[{"condition":"default","match":null,"next_node_id":"9a3e000a-0000-4000-8000-000000000102"}]'::jsonb),
  ('9a3e000a-0000-4000-8000-000000000102', '9a3e0000-0000-4000-8000-000000000101', 2, 'message',
   E'Wie het dichtst zit, mag straks het dessert kiezen. Deal? 🍰',
   E'Whoever guesses closest picks dessert later. Deal? 🍰',
   NULL, '[{"condition":"default","match":null,"next_node_id":null}]'::jsonb)
ON CONFLICT (id) DO NOTHING;
INSERT INTO game_profiles (flow_id, timing_tags, priority, game_type,
  axis_active_calm, axis_handson_spectator, axis_novelty_comfort, axis_heady_sensory, axis_lively_intimate)
VALUES ('9a3e0000-0000-4000-8000-000000000101', '{before_first}', 6, 'prediction', 0.2, 0, 0.6, 0.2, 0)
ON CONFLICT (flow_id) DO NOTHING;

-- Starter 2: Photo challenge (during the activity).
INSERT INTO whatsapp_flows (id, family_id, name, trigger, kind, active)
VALUES ('9a3e0000-0000-4000-8000-000000000201', '9a3e0000-0000-4000-8000-000000000201',
        'Photo challenge', 'adhoc', 'game', false)
ON CONFLICT DO NOTHING;
INSERT INTO whatsapp_flow_nodes (id, flow_id, step_order, type, content_nl, content_en, buttons, next_rules)
VALUES
  ('9a3e000a-0000-4000-8000-000000000201', '9a3e0000-0000-4000-8000-000000000201', 1, 'message',
   E'Foto-uitdaging! 📸 Maak samen één foto die deze ervaring perfect samenvat, zonder de locatie te verklappen. Stuur hem hier terug; de mooiste inzendingen delen we (met jullie toestemming).',
   E'Photo challenge! 📸 Take one photo together that captures this experience, without giving the location away. Send it back here; the best ones get featured (with your permission).',
   NULL, '[{"condition":"default","match":null,"next_node_id":null}]'::jsonb)
ON CONFLICT (id) DO NOTHING;
INSERT INTO game_profiles (flow_id, timing_tags, priority, game_type,
  axis_active_calm, axis_handson_spectator, axis_novelty_comfort, axis_heady_sensory, axis_lively_intimate)
VALUES ('9a3e0000-0000-4000-8000-000000000201', '{during_activity}', 5, 'photo_challenge', 0.5, 0.6, 0.2, -0.3, 0.3)
ON CONFLICT (flow_id) DO NOTHING;

-- Starter 3: Memory lane (wrap-up, calm + intimate).
INSERT INTO whatsapp_flows (id, family_id, name, trigger, kind, active)
VALUES ('9a3e0000-0000-4000-8000-000000000301', '9a3e0000-0000-4000-8000-000000000301',
        'Memory lane', 'adhoc', 'game', false)
ON CONFLICT DO NOTHING;
INSERT INTO whatsapp_flow_nodes (id, flow_id, step_order, type, content_nl, content_en, buttons, next_rules)
VALUES
  ('9a3e000a-0000-4000-8000-000000000301', '9a3e0000-0000-4000-8000-000000000301', 1, 'message',
   E'Nog één vraag voor onderweg naar huis: wat was jullie allereerste indruk van elkaar? En klopte die? 💛',
   E'One last question for the ride home: what was your very first impression of each other? And was it right? 💛',
   NULL, '[{"condition":"default","match":null,"next_node_id":null}]'::jsonb)
ON CONFLICT (id) DO NOTHING;
INSERT INTO game_profiles (flow_id, timing_tags, priority, game_type,
  axis_active_calm, axis_handson_spectator, axis_novelty_comfort, axis_heady_sensory, axis_lively_intimate)
VALUES ('9a3e0000-0000-4000-8000-000000000301', '{after_last}', 5, 'memory_lane', -0.6, -0.3, -0.2, 0.3, -0.7)
ON CONFLICT (flow_id) DO NOTHING;

-- ── Flows v2 Phase 3: media on outbound WhatsApp messages ────────────────────
ALTER TABLE whatsapp_messages ADD COLUMN IF NOT EXISTS media_url  TEXT;
ALTER TABLE whatsapp_messages ADD COLUMN IF NOT EXISTS media_mime TEXT;

-- ── Comm-flow Phase 5: directions nodes ride the outbox as a cta_url hint ─────
-- When set, the dispatch sweep sends an interactive cta_url message (Maps
-- deep link button) instead of plain text; capture transport logs it.
ALTER TABLE whatsapp_messages ADD COLUMN IF NOT EXISTS cta_url TEXT;

-- ============ 2026-07-09: booking_slots uniqueness scoped per slot type ============
-- The original NOVA-659 index was on matched_entity_id ALONE, so an activity and
-- a restaurant that happen to share the same numeric id (they come from different
-- tables/sequences!) blocked each other — e.g. activity 1 + restaurant 1 in one
-- booking violated it. Scope the guard to (slot_type, matched_entity_id).
-- DROP+CREATE keeps the historical name so the partner-confirm 23505 handling
-- and code comments stay accurate.
DROP INDEX IF EXISTS booking_slots_active_entity_uniq;
CREATE UNIQUE INDEX IF NOT EXISTS booking_slots_active_entity_uniq
  ON booking_slots(slot_type, matched_entity_id)
  WHERE matched_entity_id IS NOT NULL
    AND slot_status NOT IN ('cancelled', 'refunded');

-- ============ 2026-07-10: hot-path indexes (review findings) ============
-- whatsapp_messages and reviews are append-only and unbounded; the day-of
-- sweep, partner-confirm idempotency guards, feedback capture and the admin
-- thread view all filter on these columns and were seq-scanning.
CREATE INDEX IF NOT EXISTS idx_wa_messages_booking_step ON whatsapp_messages(booking_id, step_key);
CREATE INDEX IF NOT EXISTS idx_wa_messages_user ON whatsapp_messages(user_id);
CREATE INDEX IF NOT EXISTS idx_reviews_booking_slot ON reviews(booking_id, slot_type);
-- Inbound webhook looks users up by phone on every message.
CREATE INDEX IF NOT EXISTS idx_users_phone ON users(phone);
-- Game-matcher engagement aggregates join flow_state by flow version.
CREATE INDEX IF NOT EXISTS idx_flow_state_flow ON whatsapp_flow_state(flow_id);

-- ============ NOVA-310: Marketing email core (Phase 1) ============
-- See docs/superpowers/specs/2026-07-10-marketing-email-core-design.md §3.1-3.4
-- for the full data model rationale.

-- 3.1 marketing_templates
CREATE TABLE IF NOT EXISTS marketing_templates (
  id           BIGSERIAL PRIMARY KEY,
  template_key TEXT NOT NULL UNIQUE,          -- referenced by automations.template_id
  channel      TEXT NOT NULL DEFAULT 'email' CHECK (channel IN ('email')), -- 'push' arrives in Phase 3
  kind         TEXT NOT NULL CHECK (kind IN ('marketing', 'transactional')),
  name         TEXT NOT NULL,
  subject_nl   TEXT NOT NULL,
  subject_en   TEXT NOT NULL,
  body_md_nl   TEXT NOT NULL,                 -- markdown, rendered into branded layout
  body_md_en   TEXT NOT NULL,
  cta_label_nl TEXT,
  cta_label_en TEXT,
  cta_url      TEXT,                          -- UTM params appended at render
  utm_campaign TEXT,                          -- defaults to template_key when NULL
  goal         TEXT,                          -- e.g. 'purchase'; counted in Phase 2
  status       TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','active','archived')),
  created_by   BIGINT REFERENCES users(user_id),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3.2 email_messages — the real outbox (queue). This is a queue, not an
-- append-only audit log: rows MAY be updated (dispatch marks sent_at/
-- delivery_status; the retention sweep scrubs to_email/html/subject).
CREATE TABLE IF NOT EXISTS email_messages (
  id                  BIGSERIAL PRIMARY KEY,
  user_id             BIGINT REFERENCES users(user_id),
  to_email            TEXT NOT NULL,
  subject             TEXT NOT NULL,
  html                TEXT NOT NULL,          -- snapshot rendered at enqueue
  headers             JSONB NOT NULL DEFAULT '{}'::jsonb, -- e.g. List-Unsubscribe; rendered at
                                              -- enqueue (token is per-user) and passed to the
                                              -- transport verbatim at dispatch
  template_key        TEXT,
  kind                TEXT NOT NULL CHECK (kind IN ('marketing','transactional')),
  campaign_run_id     BIGINT REFERENCES campaign_runs(id),
  automation_id       BIGINT REFERENCES automations(id),
  booking_id          BIGINT REFERENCES bookings(booking_id),
  dedupe_key          TEXT UNIQUE,            -- idempotent enqueue (see below)
  scheduled_for       TIMESTAMPTZ NOT NULL DEFAULT now(),
  sent_at             TIMESTAMPTZ,
  delivery_status     TEXT NOT NULL DEFAULT 'pending' CHECK (delivery_status IN
                        ('pending','sent','failed','suppressed',
                         'delivered','bounced','complained')),
  provider_message_id TEXT,
  error_message       TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_email_messages_pending
  ON email_messages(scheduled_for) WHERE sent_at IS NULL AND delivery_status = 'pending';
CREATE UNIQUE INDEX IF NOT EXISTS idx_email_messages_provider
  ON email_messages(provider_message_id) WHERE provider_message_id IS NOT NULL;

-- 3.3 email_events — provider events. Append-only: rows are NEVER updated or
-- deleted (hard rail §24.2). Terminal events also denormalize onto
-- email_messages.delivery_status (delivered/bounced/complained) for cheap
-- list queries; opened/clicked live only here.
CREATE TABLE IF NOT EXISTS email_events (
  id                  BIGSERIAL PRIMARY KEY,
  provider_event_id   TEXT UNIQUE,            -- svix message id → idempotent ingest
  provider_message_id TEXT NOT NULL,
  event_type          TEXT NOT NULL CHECK (event_type IN
                        ('sent','delivered','delivery_delayed',
                         'bounced','complained','opened','clicked')),
  clicked_url         TEXT,
  payload             JSONB NOT NULL DEFAULT '{}'::jsonb,
  occurred_at         TIMESTAMPTZ NOT NULL,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_email_events_message ON email_events(provider_message_id);

-- 3.4 email_suppressions — deliverability (separate from consent/opt-in).
-- Marketing sends exclude all active suppressions; transactional sends
-- exclude only reason='bounce'.
CREATE TABLE IF NOT EXISTS email_suppressions (
  email      TEXT PRIMARY KEY,                -- stored lowercased
  reason     TEXT NOT NULL CHECK (reason IN ('bounce','complaint','manual')),
  detail     TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  lifted_at  TIMESTAMPTZ                      -- manual un-suppression, keeps history
);

-- One-click unsubscribe (Task 4) audits its consent rows with their own
-- change_source; extend the NOVA-3867 CHECK (signup/profile) to allow it.
-- DROP IF EXISTS immediately before ADD keeps the pair idempotent on re-apply.
ALTER TABLE user_consent_log DROP CONSTRAINT IF EXISTS user_consent_log_change_source_check;
ALTER TABLE user_consent_log ADD CONSTRAINT user_consent_log_change_source_check
  CHECK (change_source IN ('signup', 'profile', 'unsubscribe'));

-- ============ Taxonomy admin + SEO (2026-07-11) ============
-- Promote free-text category / food_type tags into first-class, admin-editable
-- records with bilingual content + SEO for public /browse landing pages.
-- No-DELETE rule §24.2: archive via active=false. Idempotent (safe to re-run).

CREATE TABLE IF NOT EXISTS activity_categories (
  category_id        BIGSERIAL PRIMARY KEY,
  key                TEXT UNIQUE NOT NULL,
  slug               TEXT UNIQUE NOT NULL,
  name_nl            TEXT NOT NULL,
  name_en            TEXT NOT NULL,
  description_nl     TEXT,
  description_en     TEXT,
  tags               TEXT[] NOT NULL DEFAULT '{}',
  image_asset_id     UUID REFERENCES media_assets(id),
  image_url          TEXT,
  seo_title_nl       TEXT,
  seo_title_en       TEXT,
  seo_description_nl TEXT,
  seo_description_en TEXT,
  og_image_url       TEXT,
  noindex            BOOLEAN NOT NULL DEFAULT false,
  active             BOOLEAN NOT NULL DEFAULT true,
  sort_order         INT NOT NULL DEFAULT 0,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS food_types (
  food_type_id       BIGSERIAL PRIMARY KEY,
  key                TEXT UNIQUE NOT NULL,
  slug               TEXT UNIQUE NOT NULL,
  name_nl            TEXT NOT NULL,
  name_en            TEXT NOT NULL,
  description_nl     TEXT,
  description_en     TEXT,
  tags               TEXT[] NOT NULL DEFAULT '{}',
  image_asset_id     UUID REFERENCES media_assets(id),
  image_url          TEXT,
  seo_title_nl       TEXT,
  seo_title_en       TEXT,
  seo_description_nl TEXT,
  seo_description_en TEXT,
  og_image_url       TEXT,
  noindex            BOOLEAN NOT NULL DEFAULT false,
  active             BOOLEAN NOT NULL DEFAULT true,
  sort_order         INT NOT NULL DEFAULT 0,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Themes gain the same content surface as categories (edited in comm-flows).
-- Existing themed_experiences.description is the NL copy.
ALTER TABLE themed_experiences ADD COLUMN IF NOT EXISTS description_en     TEXT;
ALTER TABLE themed_experiences ADD COLUMN IF NOT EXISTS image_asset_id     UUID REFERENCES media_assets(id);
ALTER TABLE themed_experiences ADD COLUMN IF NOT EXISTS image_url          TEXT;
ALTER TABLE themed_experiences ADD COLUMN IF NOT EXISTS seo_title_nl       TEXT;
ALTER TABLE themed_experiences ADD COLUMN IF NOT EXISTS seo_title_en       TEXT;
ALTER TABLE themed_experiences ADD COLUMN IF NOT EXISTS seo_description_nl TEXT;
ALTER TABLE themed_experiences ADD COLUMN IF NOT EXISTS seo_description_en TEXT;
ALTER TABLE themed_experiences ADD COLUMN IF NOT EXISTS og_image_url       TEXT;
ALTER TABLE themed_experiences ADD COLUMN IF NOT EXISTS noindex            BOOLEAN NOT NULL DEFAULT false;

-- Backfill one lookup row per distinct existing tag. name defaults to a
-- humanised key; content/SEO left NULL so the content-gate keeps pages noindex
-- until an admin fills them in. initcap(replace(key,'-',' ')) humanises slugs.
INSERT INTO activity_categories (key, slug, name_nl, name_en)
SELECT DISTINCT ahc.category,
       ahc.category,
       initcap(replace(ahc.category, '-', ' ')),
       initcap(replace(ahc.category, '-', ' '))
FROM activity_has_category ahc
WHERE ahc.category IS NOT NULL AND ahc.category <> ''
ON CONFLICT (key) DO NOTHING;

INSERT INTO food_types (key, slug, name_nl, name_en)
SELECT DISTINCT rft.food_type,
       rft.food_type,
       initcap(replace(rft.food_type, '-', ' ')),
       initcap(replace(rft.food_type, '-', ' '))
FROM restaurant_has_food_type rft
WHERE rft.food_type IS NOT NULL AND rft.food_type <> ''
ON CONFLICT (key) DO NOTHING;

-- Bilingual theme name (2026-07-12): themed_experiences.name is the NL name;
-- add name_en so themes match categories/food-types (bilingual). Idempotent.
ALTER TABLE themed_experiences ADD COLUMN IF NOT EXISTS name_en TEXT;

-- ============ NOVA-311: Marketing attribution + advertising consent (Phase 2) ============
-- Spec: docs/superpowers/specs/2026-07-11-marketing-attribution-gtm-design.md §3.1-§3.2

-- 3.1 conversions — server-side, first-party, transaction-tied conversion records for
-- the Phase 1 marketing dashboard. Append-only: rows are NEVER updated or deleted
-- (hard rail §24.2). utm_campaign is the join key back to
-- marketing_templates.utm_campaign (Phase 1 sets it to the campaign, defaulting to
-- template_key).
CREATE TABLE IF NOT EXISTS conversions (
  id           BIGSERIAL PRIMARY KEY,
  booking_id   BIGINT REFERENCES bookings(booking_id),
  user_id      BIGINT REFERENCES users(user_id),
  goal         TEXT NOT NULL DEFAULT 'purchase',
  amount_eur   NUMERIC(10,2),
  currency     TEXT NOT NULL DEFAULT 'EUR',
  utm_source   TEXT,
  utm_medium   TEXT,
  utm_campaign TEXT,
  provider_ref TEXT UNIQUE,   -- Stripe session id → idempotent (mirrors billing_ledger)
  occurred_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_conversions_campaign ON conversions(utm_campaign) WHERE utm_campaign IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_conversions_goal ON conversions(goal, occurred_at DESC);

-- 3.2 Advertising consent columns
ALTER TABLE users ADD COLUMN IF NOT EXISTS advertising_opt_in BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS advertising_opt_in_at TIMESTAMPTZ;
-- user_consent_log gains the advertising kind + a value column for it (marketing rows
-- keep using marketing_opt_in; advertising rows use advertising_opt_in, terms rows use
-- terms_*). Mirror the NOVA-3866 pattern.
ALTER TABLE user_consent_log DROP CONSTRAINT IF EXISTS user_consent_log_kind_check;
ALTER TABLE user_consent_log ADD CONSTRAINT user_consent_log_kind_check
  CHECK (kind IN ('terms','marketing','advertising'));
ALTER TABLE user_consent_log ADD COLUMN IF NOT EXISTS advertising_opt_in BOOLEAN;

-- ============ NOVA-312: Five essential marketing email seeds ============
-- See docs/superpowers/specs/2026-07-11-marketing-email-ux-design.md §6.
-- Idempotent: templates use ON CONFLICT (template_key) DO NOTHING; automations
-- have no natural unique key, so each is guarded by its own WHERE NOT EXISTS.
-- Safe to re-run schema.sql any number of times.

-- 6.1 Templates (skipped for any template_key already present, e.g. 'welcome'
-- created ahead of this migration keeps its existing copy).
INSERT INTO marketing_templates
  (template_key, channel, kind, name, subject_nl, subject_en, body_md_nl, body_md_en,
   cta_label_nl, cta_label_en, cta_url, utm_campaign, goal, status)
VALUES
  ('welcome', 'email', 'marketing', 'Welcome email',
   'Welkom bij novel?, {{first_name}}',
   'Welcome to novel?, {{first_name}}',
   E'Hoi {{first_name}},\n\nJe bent binnen. Vanaf nu regelen wij het uitzoekwerk: de plek, het moment, het gevoel. Jij hoeft alleen te verschijnen.\n\nHou je mailbox in de gaten. De eerste verrassing komt eraan.',
   E'Hi {{first_name}},\n\nYou''re in. From here on, we handle the figuring out: the place, the moment, the feeling. All you have to do is show up.\n\nKeep an eye on your inbox. The first surprise is on its way.',
   'Bekijk de mogelijkheden', 'See what''s possible',
   'https://novelexperience.be/book', 'welcome', 'activation', 'active'),

  ('payment_thank_you', 'email', 'transactional', 'Payment thank you',
   'Betaling ontvangen, {{first_name}}',
   'Payment received, {{first_name}}',
   E'Hoi {{first_name}},\n\nJe betaling is binnen. Dat was het laatste praktische ding op je lijst, de rest laten we aan ons over.\n\nWe zijn volop aan het plannen. Meer volgt zodra het zover is.',
   E'Hi {{first_name}},\n\nYour payment came through. That was the last practical thing on your list, we''ve got the rest.\n\nWe''re already planning behind the scenes. More soon.',
   'Bekijk je boeking', 'View your booking',
   'https://novelexperience.be/account', 'payment_thank_you', NULL, 'active'),

  ('booking_confirmed', 'email', 'transactional', 'Booking confirmed',
   'Je ervaring staat vast, {{first_name}}',
   'Your experience is locked in, {{first_name}}',
   E'Hoi {{first_name}},\n\nJe plek is bevestigd. We hebben alles geregeld, jij hoeft alleen te verschijnen.\n\nWe houden de details nog even geheim. Trek goede schoenen aan en hou je mailbox in de gaten voor de laatste instructies.',
   E'Hi {{first_name}},\n\nYour spot is confirmed. We''ve handled everything, all that''s left is to show up.\n\nWe''re keeping the details a secret for now. Wear good shoes and keep an eye on your inbox for the final instructions.',
   'Bekijk je boeking', 'View your booking',
   'https://novelexperience.be/account', 'booking_confirmed', NULL, 'active'),

  ('newsletter', 'email', 'marketing', 'Newsletter (example)',
   'Nieuw deze maand bij novel?',
   'New this month at novel?',
   E'Hoi {{first_name}},\n\nEen kort overzicht van wat er speelt bij novel?. Nieuwe plekken, nieuwe ervaringen, en een paar dingen die we normaal geheim houden tot je ze boekt.\n\nAls je zin hebt in iets nieuws, we hebben genoeg opties.',
   E'Hi {{first_name}},\n\nA quick look at what''s new at novel?. New venues, new experiences, and a few things we usually keep secret until you book them.\n\nIf you''re in the mood for something new, we''ve got plenty of options.',
   'Bekijk wat er nieuw is', 'See what''s new',
   'https://novelexperience.be/book', 'newsletter', 'engagement', 'active'),

  ('new_feature', 'email', 'marketing', 'New feature announcement (example)',
   'Iets nieuws in je account, {{first_name}}',
   'Something new in your account, {{first_name}}',
   E'Hoi {{first_name}},\n\nWe hebben iets nieuws toegevoegd aan je account. Kleine toevoeging, groot verschil: plannen wordt weer wat makkelijker.\n\nNeem gerust een kijkje.',
   E'Hi {{first_name}},\n\nWe''ve added something new to your account. Small addition, real difference: planning just got a little easier.\n\nTake a look whenever you like.',
   'Ontdek het', 'Check it out',
   'https://novelexperience.be/account', 'new_feature', 'engagement', 'active'),

  ('email_verification', 'email', 'transactional', 'Email verification',
   'Bevestig je e-mailadres',
   'Confirm your email address',
   E'Hoi {{first_name}},\n\nNog één klik en je account is klaar. Bevestig hieronder je e-mailadres.\n\nWas jij dit niet? Dan mag je deze mail rustig negeren.',
   E'Hi {{first_name}},\n\nOne click and your account is ready. Confirm your email address below.\n\nWasn''t you? You can safely ignore this mail.',
   'Bevestig mijn e-mailadres', 'Confirm my email address',
   'https://app.novel-experience.com/verify-email', 'email_verification', NULL, 'active')
ON CONFLICT (template_key) DO NOTHING;

-- 6.2 Automations. No unique constraint exists on (template_id, kind,
-- trigger_event), so each insert is individually guarded with WHERE NOT
-- EXISTS to stay idempotent across re-applies of this file.
INSERT INTO automations (name, kind, trigger_event, audience_id, channel, template_id, status)
SELECT 'Welcome on account created', 'triggered', 'account_created', NULL, 'email', 'welcome', 'active'
WHERE NOT EXISTS (
  SELECT 1 FROM automations
  WHERE template_id = 'welcome' AND kind = 'triggered' AND trigger_event = 'account_created'
);

INSERT INTO automations (name, kind, trigger_event, audience_id, channel, template_id, status)
SELECT 'Payment thank you on payment succeeded', 'triggered', 'payment_succeeded', NULL, 'email', 'payment_thank_you', 'active'
WHERE NOT EXISTS (
  SELECT 1 FROM automations
  WHERE template_id = 'payment_thank_you' AND kind = 'triggered' AND trigger_event = 'payment_succeeded'
);

INSERT INTO automations (name, kind, trigger_event, audience_id, channel, template_id, status)
SELECT 'Booking confirmed on booking confirmed', 'triggered', 'booking_confirmed', NULL, 'email', 'booking_confirmed', 'active'
WHERE NOT EXISTS (
  SELECT 1 FROM automations
  WHERE template_id = 'booking_confirmed' AND kind = 'triggered' AND trigger_event = 'booking_confirmed'
);

INSERT INTO automations (name, kind, trigger_event, audience_id, channel, template_id, status)
SELECT 'Newsletter send', 'adhoc', NULL, NULL, 'email', 'newsletter', 'active'
WHERE NOT EXISTS (
  SELECT 1 FROM automations
  WHERE template_id = 'newsletter' AND kind = 'adhoc'
);

INSERT INTO automations (name, kind, trigger_event, audience_id, channel, template_id, status)
SELECT 'New feature announcement send', 'adhoc', NULL, NULL, 'email', 'new_feature', 'active'
WHERE NOT EXISTS (
  SELECT 1 FROM automations
  WHERE template_id = 'new_feature' AND kind = 'adhoc'
);

-- ============ NOVA-313: Marketing web push (FCM) — Phase 3 ============
-- Spec: docs/superpowers/specs/2026-07-12-marketing-web-push-design.md §4.
-- Adds web push as a third channel on the Phase 1 marketing pipeline:
-- extend the templates/automations channel CHECKs, add the per-device FCM
-- token registry (push_subscriptions) + the push outbox (push_messages,
-- mirrors email_messages), and the user_channel_prefs.push_enabled flag.
-- Idempotent: safe to re-apply. No hard delete on the push tables (§24.2) —
-- revoke a subscription by stamping revoked_at.

-- §4.1 Channel extensions. Drop the existing single-value CHECKs and re-add
-- the widened ones (idempotent DROP IF EXISTS / ADD). For push templates:
-- subject_{nl,en} = notification title, body_md_{nl,en} = body (plain text),
-- cta_url = deep-link opened on click; kind/status semantics unchanged.
ALTER TABLE marketing_templates DROP CONSTRAINT IF EXISTS marketing_templates_channel_check;
ALTER TABLE marketing_templates ADD CONSTRAINT marketing_templates_channel_check
  CHECK (channel IN ('email','push'));

ALTER TABLE automations DROP CONSTRAINT IF EXISTS automations_channel_check;
ALTER TABLE automations ADD CONSTRAINT automations_channel_check
  CHECK (channel IN ('whatsapp','email','push'));

-- §4.2 push_subscriptions — per-device FCM tokens. Active = revoked_at IS NULL.
-- A user may have several (multi-device). No hard delete (§24.2): revoke by
-- stamping revoked_at (set when FCM reports the token invalid, or user opts out).
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id           BIGSERIAL PRIMARY KEY,
  user_id      BIGINT NOT NULL REFERENCES users(user_id),
  fcm_token    TEXT NOT NULL UNIQUE,
  user_agent   TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked_at   TIMESTAMPTZ            -- set when FCM reports the token invalid, or user opts out
);
CREATE INDEX IF NOT EXISTS idx_push_subs_user ON push_subscriptions(user_id) WHERE revoked_at IS NULL;
COMMENT ON TABLE push_subscriptions IS
  'NOVA-313: per-device FCM push tokens. No hard delete (§24.2); revoke = stamp revoked_at. Active = revoked_at IS NULL.';
-- GDPR retention scrub (NOVA-313, handleRetention): the fcm_token is a device
-- identifier that must be NULLED (not just revoked) for an anonymized user. The
-- token is created NOT NULL above; drop that constraint idempotently so the
-- retention UPDATE can null it (UNIQUE still permits many NULLs). Running this
-- when the column is already nullable is a no-op.
ALTER TABLE push_subscriptions ALTER COLUMN fcm_token DROP NOT NULL;

-- §4.3 push_messages — the push outbox (mirrors email_messages). A queue: rows
-- updated on dispatch, one row per (subscription, message) after fan-out.
-- dedupe_key makes enqueue idempotent (e.g. 'trig:<trigger>:<userId>:<subId>:...').
-- No push_events table — FCM has no rich webhook; delivery_status is set from
-- the send response (sent/failed/revoked). No hard delete (§24.2).
CREATE TABLE IF NOT EXISTS push_messages (
  id                  BIGSERIAL PRIMARY KEY,
  user_id             BIGINT REFERENCES users(user_id),
  subscription_id     BIGINT REFERENCES push_subscriptions(id),
  title               TEXT NOT NULL,
  body                TEXT NOT NULL,
  deep_link           TEXT,
  template_key        TEXT,
  kind                TEXT NOT NULL CHECK (kind IN ('marketing','transactional')),
  campaign_run_id     BIGINT REFERENCES campaign_runs(id),
  automation_id       BIGINT REFERENCES automations(id),
  booking_id          BIGINT REFERENCES bookings(booking_id),
  dedupe_key          TEXT UNIQUE,
  scheduled_for       TIMESTAMPTZ NOT NULL DEFAULT now(),
  sent_at             TIMESTAMPTZ,
  delivery_status     TEXT NOT NULL DEFAULT 'pending'
                        CHECK (delivery_status IN ('pending','sent','failed','suppressed','revoked')),
  provider_message_id TEXT,
  error_message       TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_push_messages_pending
  ON push_messages(scheduled_for) WHERE sent_at IS NULL AND delivery_status = 'pending';
COMMENT ON TABLE push_messages IS
  'NOVA-313: web push outbox (mirrors email_messages). No hard delete (§24.2); PII (title/body/deep_link) scrubbed on retention anonymization. delivery_status set from the FCM send response.';

-- §4.4 Channel pref — push opt-in flag alongside whatsapp_enabled.
ALTER TABLE user_channel_prefs ADD COLUMN IF NOT EXISTS push_enabled BOOLEAN NOT NULL DEFAULT FALSE;
-- ============ end NOVA-313 ============

-- ============ NOVA-314: Admin "view as user" (read-only impersonation) audit ============
-- Append-only trail of when an admin STARTED/STOPPED viewing the platform as a
-- specific user. The impersonation itself is header-based + server-verified in
-- requireAuth (admin-gated, read-only); this table records who viewed whom, when.
-- Never updated or deleted (§24.2 no-DELETE rail).
CREATE TABLE IF NOT EXISTS admin_impersonation_log (
  id             BIGSERIAL PRIMARY KEY,
  admin_uid      TEXT   NOT NULL,
  target_user_id BIGINT NOT NULL REFERENCES users(user_id),
  action         TEXT   NOT NULL CHECK (action IN ('start','stop')),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_impersonation_log_admin ON admin_impersonation_log(admin_uid, created_at);

-- ============ NOVA-315: Venue images as a comm-flow variable ============
-- Admin-uploadable image on the two matched venue types + the partner record,
-- reusing the media_assets library (image_url denormalized for cheap reads at
-- send time, same convention as themed_experiences/categories).
ALTER TABLE activities  ADD COLUMN IF NOT EXISTS image_asset_id UUID REFERENCES media_assets(id);
ALTER TABLE activities  ADD COLUMN IF NOT EXISTS image_url TEXT;
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS image_asset_id UUID REFERENCES media_assets(id);
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS image_url TEXT;
ALTER TABLE partners    ADD COLUMN IF NOT EXISTS image_asset_id UUID REFERENCES media_assets(id);
ALTER TABLE partners    ADD COLUMN IF NOT EXISTS image_url TEXT;

-- Dynamic venue photo in day-of flows: a node whose media is "the matched
-- venue's image", resolved per booking in the sweep (twin of directions_target).
ALTER TABLE whatsapp_flow_nodes
  ADD COLUMN IF NOT EXISTS media_source TEXT
  CHECK (media_source IN ('first_venue','second_venue','next_venue'));
-- ============ end NOVA-315 ============

-- ============ NOVA-315 Task 7: placeholder image + venue-photo seed ============
-- Owned, neutral placeholder (apps/web/public/placeholders/venue-photo.svg),
-- served until an admin uploads a real venue photo. Fixed UUID + ON CONFLICT
-- keeps the row idempotent across re-applies.
INSERT INTO media_assets (id, url, storage_path, mime, bytes, sha256)
VALUES ('d0f50000-0000-4000-8000-000000000001',
        '/placeholders/venue-photo.svg',
        'placeholders/venue-photo.svg',
        'image/svg+xml',
        1012,
        '6864f315190442d5b8a320b7a86e2b000bd6efd5d3b7bc96a0fcdc4dada52840')
ON CONFLICT (id) DO NOTHING;

-- The comm-flow redesign (schema.sql ~1025) seeded only the activity_restaurant
-- custom template (the fullest 2-leg shape) and left the other three shapes
-- for admins to author from the Custom sub-tab. Seed a minimal active template
-- per remaining shape so every shape has a home for a venue-photo node too,
-- respecting uq_one_active_dayof_custom_shape (one active flow per shape).
INSERT INTO whatsapp_flows (id, family_id, name, trigger, kind, active, custom_shape)
VALUES
  ('d0f20000-0000-4000-8000-000000000001', 'd0f20000-0000-4000-8000-000000000001',
   'Custom evening: activity only', 'adhoc', 'dayof_custom', true, 'activity'),
  ('d0f30000-0000-4000-8000-000000000001', 'd0f30000-0000-4000-8000-000000000001',
   'Custom evening: restaurant only', 'adhoc', 'dayof_custom', true, 'restaurant'),
  ('d0f40000-0000-4000-8000-000000000001', 'd0f40000-0000-4000-8000-000000000001',
   'Custom evening: restaurant then activity', 'adhoc', 'dayof_custom', true, 'restaurant_activity')
ON CONFLICT DO NOTHING;

-- One venue-photo node per template (media_source is the exact structural
-- twin of directions_target, resolved per booking in the day-of sweep).
-- Single-venue shapes show the one matched venue's photo at the reveal;
-- two-venue shapes show the second venue's photo at the moment it becomes
-- the topic ('between'). Captions never name a venue, so they stay
-- spoiler-safe no matter the reveal step.
INSERT INTO whatsapp_flow_nodes
  (id, flow_id, step_order, type, segment, offset_min, content_nl, content_en, media_source, media_spoiler_safe)
VALUES
  ('d0f2000a-0000-4000-8000-000000000001', 'd0f20000-0000-4000-8000-000000000001', 1, 'message',
   'reveal', 0,
   'Hier alvast een sfeerbeeld voor vanavond. De rest ontdekken jullie zo.',
   'Here is a mood shot for tonight. You will discover the rest very soon.',
   'first_venue', true),
  ('d0f3000a-0000-4000-8000-000000000001', 'd0f30000-0000-4000-8000-000000000001', 1, 'message',
   'reveal', 0,
   'Hier alvast een sfeerbeeld voor vanavond. De rest ontdekken jullie zo.',
   'Here is a mood shot for tonight. You will discover the rest very soon.',
   'first_venue', true),
  ('d0f4000a-0000-4000-8000-000000000001', 'd0f40000-0000-4000-8000-000000000001', 1, 'message',
   'between', 0,
   'Nog een sfeerbeeld van de volgende stop. Tot zo!',
   'One more mood shot from the next stop. See you there!',
   'next_venue', true),
  ('d0f1000a-0000-4000-8000-000000000005', 'd0f10000-0000-4000-8000-000000000001', 5, 'message',
   'between', 0,
   'Nog een sfeerbeeld van de volgende stop. Tot zo!',
   'One more mood shot from the next stop. See you there!',
   'next_venue', true)
ON CONFLICT (id) DO NOTHING;
-- ============ end NOVA-315 Task 7 ============

-- ============ 2026-07-20: WhatsApp phone verification (OTP) ============
-- Mirrors migrations/2026-07-20-phone-otp.sql (prod). One row per user,
-- upserted on every (re)send; codes stored as SHA-256 hashes only. Verified
-- state lives on users.phone_verified (day-one column, written here first).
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

-- ============ 2026-07-26: Partner discovery/extraction pipeline ============
-- Mirrors migrations/2026-07-26-venue-suggestions.sql (prod).
-- venue_suggestions = admin review queue for discovered/manual venues.
-- Publishing a suggestion creates the real partners + restaurants/activities
-- rows via the existing admin CRUD, then records published_* ids here.
ALTER TABLE partners ADD COLUMN IF NOT EXISTS booking_channel TEXT
  CHECK (booking_channel IN ('api','web_widget','email','phone','walk_in'));
ALTER TABLE partners ADD COLUMN IF NOT EXISTS booking_channel_details JSONB;

CREATE TABLE IF NOT EXISTS venue_suggestions (
  suggestion_id           BIGSERIAL PRIMARY KEY,
  kind                    TEXT NOT NULL CHECK (kind IN ('restaurant','activity')),
  name                    TEXT NOT NULL,
  city                    TEXT NOT NULL DEFAULT 'Antwerp',
  source_type             TEXT NOT NULL CHECK (source_type IN
                            ('instagram','blog','press','maps','curator','manual')),
  source_url              TEXT,
  dedupe_key              TEXT NOT NULL UNIQUE,
  status                  TEXT NOT NULL DEFAULT 'suggested' CHECK (status IN
                            ('suggested','approved','extracting','needs_review',
                             'published','rejected','archived')),
  bookable_online         BOOLEAN,
  upfront_payment         BOOLEAN,
  booking_channel         TEXT CHECK (booking_channel IN
                            ('api','web_widget','email','phone','walk_in')),
  booking_channel_details JSONB,
  discovery_notes         TEXT,
  extracted_payload       JSONB,
  axis_scores             JSONB,
  reviewer_notes          TEXT,
  published_partner_id    BIGINT REFERENCES partners(partner_id),
  published_restaurant_id BIGINT REFERENCES restaurants(restaurant_id),
  published_activity_id   BIGINT REFERENCES activities(activity_id),
  created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  reviewed_at             TIMESTAMPTZ,
  published_at            TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_venue_suggestions_status ON venue_suggestions(status);
CREATE INDEX IF NOT EXISTS idx_venue_suggestions_kind   ON venue_suggestions(kind);
-- ============ end 2026-07-26 pipeline ============

-- ============ 2026-07-27: Phase 6 discovery automation ============
-- Mirrors migrations/2026-07-27-discovery-jobs.sql (prod).
-- discovery_jobs = queue for discovery runs. Admin buttons + the Monday cron
-- enqueue 'pending'; a scheduled Claude routine drains them (runs the
-- partner-discovery skill, POSTs to venue_suggestions, marks done/failed).
CREATE TABLE IF NOT EXISTS discovery_jobs (
  job_id        BIGSERIAL PRIMARY KEY,
  kind          TEXT NOT NULL CHECK (kind IN ('restaurant','activity')),
  count         INT  NOT NULL DEFAULT 10 CHECK (count BETWEEN 1 AND 25),
  city          TEXT NOT NULL DEFAULT 'Antwerp',
  status        TEXT NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending','running','done','failed')),
  trigger       TEXT NOT NULL DEFAULT 'manual' CHECK (trigger IN ('manual','cron')),
  requested_by  TEXT,                 -- admin uid (null for cron)
  result        JSONB,                -- { created, deduped, error? }
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  started_at    TIMESTAMPTZ,
  finished_at   TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_discovery_jobs_status ON discovery_jobs(status);
-- ============ end 2026-07-27 discovery automation ============

-- ============ 2026-08-07: partner outreach + booking-funnel probe ============
-- Mirrors migrations/2026-08-07-partner-outreach.sql (prod applies that file).
-- booking_profile = what a venue's reservation funnel actually ASKS for, from the
-- partner-booking-probe skill (walks the funnel read-only, never submits).
-- partnership_status = the recruit-before-publish lifecycle, INDEPENDENT of
-- `status` (the extraction pipeline) — a self-service venue jumps to 'agreed'.
ALTER TABLE venue_suggestions ADD COLUMN IF NOT EXISTS booking_profile JSONB;
ALTER TABLE venue_suggestions ADD COLUMN IF NOT EXISTS booking_profile_at TIMESTAMPTZ;
ALTER TABLE venue_suggestions ADD COLUMN IF NOT EXISTS reservation_email TEXT;
ALTER TABLE venue_suggestions
  ADD COLUMN IF NOT EXISTS partnership_status TEXT NOT NULL DEFAULT 'unknown';
-- Drop-then-add rather than a DO guard: identical semantics, and it matches the
-- prod migration byte-for-byte (that runner rejects DO blocks).
ALTER TABLE venue_suggestions DROP CONSTRAINT IF EXISTS venue_suggestions_partnership_status_check;
ALTER TABLE venue_suggestions ADD CONSTRAINT venue_suggestions_partnership_status_check
  CHECK (partnership_status IN ('unknown','pitching','agreed','declined','unreachable'));
CREATE INDEX IF NOT EXISTS idx_venue_suggestions_partnership
  ON venue_suggestions(partnership_status);

-- Staging for auto-drafted partner emails. The SEND goes through the existing
-- outbound path (allowlist check + message log stay in one place); this table
-- only holds what an admin has yet to dispatch.
CREATE TABLE IF NOT EXISTS outreach_drafts (
  outreach_id   BIGSERIAL PRIMARY KEY,
  suggestion_id BIGINT REFERENCES venue_suggestions(suggestion_id) ON DELETE CASCADE,
  partner_id    BIGINT REFERENCES partners(partner_id),
  booking_id    BIGINT REFERENCES bookings(booking_id),
  kind          TEXT NOT NULL CHECK (kind IN ('pitch','booking_request')),
  to_email      TEXT,
  template_id   TEXT NOT NULL,          -- allowlisted template; never free-form
  language      TEXT NOT NULL DEFAULT 'nl',
  params        JSONB NOT NULL DEFAULT '{}'::jsonb,
  status        TEXT NOT NULL DEFAULT 'drafted'
                  -- 'approved' = an admin READ the draft and accepted the content.
                  -- Distinct from sending it; both acts are required (2026-08-10).
                  CHECK (status IN ('drafted','approved','queued','sent','bounced','replied','skipped')),
  skip_reason   TEXT,                   -- e.g. 'no_email' — the human's worklist
  approved_by   TEXT,                   -- admin uid who accepted the CONTENT
  approved_at   TIMESTAMPTZ,
  sent_by       TEXT,                   -- admin uid who DISPATCHED it
  sent_at       TIMESTAMPTZ,
  reply_at      TIMESTAMPTZ,
  reply_summary TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_outreach_drafts_status ON outreach_drafts(status);
CREATE INDEX IF NOT EXISTS idx_outreach_drafts_suggestion ON outreach_drafts(suggestion_id);
-- One live draft per (suggestion, kind): re-drafting updates the pending row and
-- can never pile up duplicates that a bulk send would dispatch twice.
CREATE UNIQUE INDEX IF NOT EXISTS idx_outreach_drafts_pending_unique
  ON outreach_drafts(suggestion_id, kind)
  WHERE status IN ('drafted','approved','queued');
-- DB-level half of the admin-initiated rail (API half = requireAdmin on dispatch).
ALTER TABLE outreach_drafts DROP CONSTRAINT IF EXISTS outreach_drafts_sent_by_check;
ALTER TABLE outreach_drafts ADD CONSTRAINT outreach_drafts_sent_by_check
  CHECK (status <> 'sent' OR (sent_by IS NOT NULL AND sent_at IS NOT NULL
                              AND approved_by IS NOT NULL AND approved_at IS NOT NULL));
-- Opt-out suppression. partner_pitch is categorised MARKETING (the venue is not
-- a partner yet), and marketing must be opt-out-able. An address listed here is
-- never written to again, by any outreach path.
CREATE TABLE IF NOT EXISTS outreach_suppressions (
  email       TEXT PRIMARY KEY,
  reason      TEXT NOT NULL CHECK (reason IN ('declined','bounced','complaint','manual')),
  note        TEXT,
  created_by  TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- ============ end 2026-08-07 partner outreach ============

-- ─── 2026-07-22: booking audience (operator — "for who is the evening?") ─────
-- couple / friends / colleagues; couple = universal fallback comm-flow set.
-- Mirrors migrations/2026-07-22-booking-audience.sql (prod applies that file).
ALTER TABLE bookings
  ADD COLUMN IF NOT EXISTS audience_type TEXT NOT NULL DEFAULT 'couple';
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'bookings_audience_type_check'
  ) THEN
    ALTER TABLE bookings
      ADD CONSTRAINT bookings_audience_type_check
      CHECK (audience_type IN ('couple', 'friends', 'colleagues'));
  END IF;
END $$;

-- ─── 2026-07-22: flow audience axis + occasion association (operator) ────────
-- Mirrors migrations/2026-07-22-flow-audience-occasion.sql. couple = fallback
-- flow set; occasion_id is stored-only (not yet a dispatch selector).
ALTER TABLE whatsapp_flows
  ADD COLUMN IF NOT EXISTS audience_type TEXT NOT NULL DEFAULT 'couple';
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'whatsapp_flows_audience_type_check'
  ) THEN
    ALTER TABLE whatsapp_flows
      ADD CONSTRAINT whatsapp_flows_audience_type_check
      CHECK (audience_type IN ('couple', 'friends', 'colleagues'));
  END IF;
END $$;
ALTER TABLE whatsapp_flows
  ADD COLUMN IF NOT EXISTS occasion_id BIGINT REFERENCES occasions(occasion_id);
DROP INDEX IF EXISTS uq_one_active_dayof_custom_shape;
CREATE UNIQUE INDEX IF NOT EXISTS uq_one_active_dayof_custom_audience_shape
  ON whatsapp_flows (audience_type, custom_shape)
  WHERE kind = 'dayof_custom' AND active;
CREATE UNIQUE INDEX IF NOT EXISTS uq_one_active_dayof_theme_audience
  ON whatsapp_flows (audience_type, theme_id)
  WHERE kind = 'dayof_theme' AND active;

-- ─── 2026-07-23: budget/price tiers 5 → 4 (operator, spec G2) ────────────────
-- Mirrors migrations/2026-07-23-budget-4tier.sql (prod applies that file).
-- New bands: 1 = € 0–25 · 2 = €€ 25–50 · 3 = €€€ 50–100 · 4 = €€€€ 100+ p.p.
-- Data remap old→new: 1,2→1 · 3→2 · 4→3 · 5→4  (old ≥ 2 ⇒ new = old − 1).
--
-- Idempotency WITHOUT DO blocks (AI-path additive guard rejects DO): each
-- UPDATE only runs while the *_1_4 CHECK this file adds afterwards is absent.
-- On re-apply (schema.sql replay contract) the constraint exists → remap skips.
-- Statement order matters: remap BEFORE the new CHECK (tier-5 rows would
-- violate it), and each UPDATE's guard is evaluated before its own DROP/ADD pair.

UPDATE activities SET price_tier = price_tier - 1
 WHERE price_tier BETWEEN 2 AND 5
   AND NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'activities_price_tier_1_4');
ALTER TABLE activities DROP CONSTRAINT IF EXISTS activities_price_tier_1_4;
ALTER TABLE activities ADD CONSTRAINT activities_price_tier_1_4 CHECK (price_tier BETWEEN 1 AND 4);

UPDATE restaurants SET price_tier = price_tier - 1
 WHERE price_tier BETWEEN 2 AND 5
   AND NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'restaurants_price_tier_1_4');
ALTER TABLE restaurants DROP CONSTRAINT IF EXISTS restaurants_price_tier_1_4;
ALTER TABLE restaurants ADD CONSTRAINT restaurants_price_tier_1_4 CHECK (price_tier BETWEEN 1 AND 4);

UPDATE bookings SET budget_tier = budget_tier - 1
 WHERE budget_tier BETWEEN 2 AND 5
   AND NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'bookings_budget_tier_1_4');
ALTER TABLE bookings DROP CONSTRAINT IF EXISTS bookings_budget_tier_check;   -- inline 1..5 (auto-named)
ALTER TABLE bookings DROP CONSTRAINT IF EXISTS bookings_budget_tier_1_4;     -- re-apply safety
ALTER TABLE bookings ADD CONSTRAINT bookings_budget_tier_1_4 CHECK (budget_tier BETWEEN 1 AND 4);

UPDATE vouchers SET budget_tier = budget_tier - 1
 WHERE budget_tier BETWEEN 2 AND 5
   AND NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'vouchers_budget_tier_1_4');
ALTER TABLE vouchers DROP CONSTRAINT IF EXISTS vouchers_budget_tier_check;   -- inline 1..5 (auto-named)
ALTER TABLE vouchers DROP CONSTRAINT IF EXISTS vouchers_budget_tier_1_4;     -- re-apply safety
ALTER TABLE vouchers ADD CONSTRAINT vouchers_budget_tier_1_4 CHECK (budget_tier BETWEEN 1 AND 4);

-- ─── 2026-07-23: user avatar (operator, spec G3) ─────────────────────────────
-- Mirrors migrations/2026-07-23-avatar-url.sql (prod applies that file).
-- Public CDN URL of the user's uploaded avatar (unguessable uuid name under
-- <env>/avatars/ in the assets bucket, written by POST /me/avatar).
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url TEXT;

-- ─── 2026-07-23: booking city scope (operator, spec H2) ─────────────────────
-- Mirrors migrations/2026-07-23-booking-city.sql (prod applies that file).
-- Antwerp-only launch; the app-level zod enum is the write-path guard (no
-- CHECK — widens to a real selector at city #2).
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS city TEXT NOT NULL DEFAULT 'antwerp';

-- ─── 2026-07-23: venue essentials for the T-24h send (operator, spec H4) ────
-- Mirrors migrations/2026-07-23-venue-essentials.sql (prod applies that file).
ALTER TABLE activities  ADD COLUMN IF NOT EXISTS dress_code TEXT;
ALTER TABLE activities  ADD COLUMN IF NOT EXISTS essentials_nl TEXT;
ALTER TABLE activities  ADD COLUMN IF NOT EXISTS essentials_en TEXT;
ALTER TABLE activities  ADD COLUMN IF NOT EXISTS min_age INT;
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS dress_code TEXT;
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS essentials_nl TEXT;
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS essentials_en TEXT;
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS min_age INT;

-- ─── 2026-07-23: voucher booking_type (operator, spec G4) ────────────────────
-- Mirrors migrations/2026-07-23-voucher-booking-type.sql (prod applies that file).
ALTER TABLE vouchers ADD COLUMN IF NOT EXISTS booking_type TEXT;
UPDATE vouchers
   SET booking_type = CASE WHEN budget_tier <= 1 THEN 'single'
                           WHEN budget_tier = 2 THEN 'multi'
                           ELSE 'themed' END
 WHERE booking_type IS NULL AND budget_tier IS NOT NULL;
ALTER TABLE vouchers DROP CONSTRAINT IF EXISTS vouchers_booking_type_valid;
ALTER TABLE vouchers ADD CONSTRAINT vouchers_booking_type_valid
  CHECK (booking_type IS NULL OR booking_type IN ('single','multi','themed'));
ALTER TABLE vouchers ALTER COLUMN budget_tier DROP NOT NULL;

-- ─── 2026-07-24: restriction model — venue exposure/dietary/allergy ──────────
-- Mirrors migrations/2026-07-24-restriction-model.sql (prod applies that file).
-- Four-axis restriction matching: exposure (activities) hard-excludes;
-- dietary_options (restaurants) hard-requires; allergy_accommodations
-- (restaurants) soft-prefers. Backfill matches the migration.
ALTER TABLE activities  ADD COLUMN IF NOT EXISTS exposure_tags          TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS dietary_options        TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS allergy_accommodations TEXT[] NOT NULL DEFAULT '{}';
UPDATE restaurants r
   SET dietary_options = sub.opts
  FROM (
    SELECT rht.restaurant_id,
           ARRAY(SELECT DISTINCT food_type
                   FROM restaurant_has_food_type x
                  WHERE x.restaurant_id = rht.restaurant_id
                    AND food_type IN ('vegetarian','vegan','halal','kosher','pescatarian')) AS opts
      FROM restaurant_has_food_type rht
     GROUP BY rht.restaurant_id
  ) sub
 WHERE r.restaurant_id = sub.restaurant_id
   AND array_length(sub.opts, 1) IS NOT NULL
   AND r.dietary_options = '{}';
UPDATE restaurants
   SET dietary_options = array_append(dietary_options, 'vegetarian')
 WHERE NOT ('vegetarian' = ANY(dietary_options));

-- ─── 2026-07-24: post-booking restriction revalidation (Wave 2, A5/A6) ───────
-- Mirrors migrations/2026-07-24-booking-compliance-flags.sql (prod applies that file).
CREATE TABLE IF NOT EXISTS booking_compliance_flags (
  id           BIGSERIAL PRIMARY KEY,
  booking_id   BIGINT NOT NULL REFERENCES bookings(booking_id),
  slot_id      BIGINT NOT NULL REFERENCES booking_slots(slot_id),
  entity_type  TEXT   NOT NULL,
  entity_id    BIGINT NOT NULL,
  reasons      TEXT[] NOT NULL,
  trigger      TEXT   NOT NULL,
  detected_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at  TIMESTAMPTZ,
  resolved_by  TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS booking_compliance_flags_open
  ON booking_compliance_flags (booking_id, slot_id) WHERE resolved_at IS NULL;
CREATE INDEX IF NOT EXISTS booking_compliance_flags_unresolved
  ON booking_compliance_flags (detected_at DESC) WHERE resolved_at IS NULL;

-- ─── 2026-07-24: WhatsApp outbox dedupe (review C2) ──────────────────────────
-- Mirrors migrations/2026-07-24-whatsapp-outbox-dedupe.sql (prod applies that file).
-- Atomic idempotent enqueue: dedupe_key UNIQUE + ON CONFLICT, matching email/push.
ALTER TABLE whatsapp_messages ADD COLUMN IF NOT EXISTS dedupe_key TEXT;
UPDATE whatsapp_messages w
   SET dedupe_key = 'wa:' || w.step_key || ':' || w.booking_id
 WHERE w.dedupe_key IS NULL
   AND w.step_key IS NOT NULL
   AND w.id = (SELECT min(w2.id) FROM whatsapp_messages w2
                WHERE w2.booking_id = w.booking_id AND w2.step_key = w.step_key);
UPDATE whatsapp_messages SET dedupe_key = 'legacy:' || id WHERE dedupe_key IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS whatsapp_messages_dedupe_key
  ON whatsapp_messages (dedupe_key);

-- ─── 2026-07-24: partner outbox dedupe (review F5) ───────────────────────────
-- Mirrors migrations/2026-07-24-partner-outbox-dedupe.sql (prod applies that file).
ALTER TABLE partner_messages ADD COLUMN IF NOT EXISTS dedupe_key TEXT;
UPDATE partner_messages m
   SET dedupe_key = 'partner:' || m.booking_id || ':' || m.slot_id || ':' || m.partner_id || ':' || m.channel
 WHERE m.dedupe_key IS NULL
   AND m.slot_id IS NOT NULL AND m.partner_id IS NOT NULL
   AND m.id = (SELECT min(m2.id) FROM partner_messages m2
                WHERE m2.booking_id = m.booking_id AND m2.slot_id = m.slot_id
                  AND m2.partner_id = m.partner_id AND m2.channel = m.channel);
UPDATE partner_messages SET dedupe_key = 'legacy:' || id WHERE dedupe_key IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS partner_messages_dedupe_key
  ON partner_messages (dedupe_key);

-- ─── 2026-07-24: polymorphic-ref integrity (review B1/B2) ────────────────────
-- Mirrors migrations/2026-07-24-polymorphic-integrity.sql (prod applies that file).
ALTER TABLE match_candidates DROP CONSTRAINT IF EXISTS match_candidates_slot_type_valid;
ALTER TABLE match_candidates ADD CONSTRAINT match_candidates_slot_type_valid
  CHECK (slot_type IN ('activity','restaurant')) NOT VALID;
ALTER TABLE user_experience_history DROP CONSTRAINT IF EXISTS user_experience_history_entity_type_valid;
ALTER TABLE user_experience_history ADD CONSTRAINT user_experience_history_entity_type_valid
  CHECK (entity_type IN ('activity','restaurant')) NOT VALID;
ALTER TABLE user_experience_history DROP CONSTRAINT IF EXISTS user_experience_history_partner_id_fkey;
ALTER TABLE user_experience_history ADD CONSTRAINT user_experience_history_partner_id_fkey
  FOREIGN KEY (partner_id) REFERENCES partners(partner_id) NOT VALID;
