-- ============================================================================
-- 2026-07-17 — Branded day-of comm flows (all 4 booking shapes) + Halloween
--              themed experience with its own dayof_theme story flow.
--
-- What this does:
--   1. Registers 8 licensed media assets (Pexels stock, re-hosted in our GCS
--      bucket, never hotlinked): 1 reveal image per custom shape, ONE shared
--      wrap-up video (turning book pages: the "next chapter" send-off) used
--      by all four custom flows, plus Halloween flow image + wrap MP4 +
--      landing/OG image. GIF-style motion ships as MP4 (WhatsApp has no
--      native GIF type).
--   2. Re-versions the custom day-of template per booking shape: deactivates
--      the currently active flow of that shape (starter seeds on local, the
--      live template on prod) and inserts a new rich version modeled on the
--      proven 12-node blueprint (reveal -> fun fact -> game slots per leg ->
--      between handover -> wrap-up), now with brand media nodes and a dormant
--      venue-photo (media_source) node that activates automatically once
--      venues get an image_url.
--   3. Upserts the 'halloween-2026' themed experience (bilingual name +
--      description + SEO, image, active, indexable) linked to venues by
--      venue_key, and inserts its dayof_theme story flow.
--
-- Prerequisites:
--   - Prod schema must already have the flow-engine columns (kind, family_id,
--     custom_shape, segment, offset_min, slot_mode, media_asset_id,
--     media_spoiler_safe, media_source, reveal_time) and the
--     uq_one_active_dayof_custom_shape partial index: apply
--     2026-07-17-flow-engine-ddl-sync.sql FIRST if the column diff says so.
--   - The content catalog migration (2026-07-17-content-catalog.sql) must be
--     applied BEFORE this file: the Halloween theme resolves its venues via
--     venue_key subselects (a_escape / r_camino).
--
-- Media values are FINAL (2026-07-16): bucket verified, files hashed. See the
--   footer note for the asset provenance.
--
-- Idempotency: fixed UUIDs everywhere; INSERT ... ON CONFLICT DO NOTHING for
--   append-only rows; ON CONFLICT (slug) DO UPDATE for the theme (content
--   refresh); the per-shape deactivation UPDATE is guarded with NOT EXISTS
--   (new flow id) so re-runs are complete no-ops and never deactivate a flow
--   an admin activated later. No DELETE, no TRUNCATE, no DROP.
--
-- Copy rules honored (docs/brand/VOICE-AND-TONE.md + worker lint): wordmark
--   novel?, tease-don't-tell, no em/en dashes, no raw YYYY-MM-DD dates,
--   tokens only from packages/shared/src/flow-tokens.ts with minRevealed
--   respected per segment (first_venue_* from reveal, next_venue_* from
--   between; second_venue_* never used before between).
--
-- Apply (after placeholders are filled):
--   DATABASE_URL=... pnpm db:migrate-prod services/api/src/db/migrations/2026-07-17-dayof-flows-and-halloween.sql
-- ============================================================================

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. Brand media assets (generated novel? doodle art, uploaded to the prod
--    bucket under prod/whatsapp/flow-assets/2026-07/). bytes/sha256 PENDING
--    until generation completes.
-- ─────────────────────────────────────────────────────────────────────────────
INSERT INTO media_assets (id, url, storage_path, mime, bytes, sha256) VALUES
  ('be0a0000-0000-4000-8000-000000000001',
   'https://storage.googleapis.com/novel-experience-c405f-novel-prod-assets/prod/whatsapp/flow-assets/2026-07/be0a0000-0000-4000-8000-000000000001.jpg',
   'prod/whatsapp/flow-assets/2026-07/be0a0000-0000-4000-8000-000000000001.jpg',
   'image/jpeg', 392808, '05ab9b15c8620216d3ee60a111b6abfbf44140e03cf4bd4676435706a7710fb6'),
  ('be0a0000-0000-4000-8000-000000000002',
   'https://storage.googleapis.com/novel-experience-c405f-novel-prod-assets/prod/whatsapp/flow-assets/2026-07/be0a0000-0000-4000-8000-000000000002.mp4',
   'prod/whatsapp/flow-assets/2026-07/be0a0000-0000-4000-8000-000000000002.mp4',
   'video/mp4', 9362122, 'f1ab7ed42ee9d821a49aef8a4c010ae062ca4c4a152e9a4a6c63349a205c952a'),
  ('be0b0000-0000-4000-8000-000000000001',
   'https://storage.googleapis.com/novel-experience-c405f-novel-prod-assets/prod/whatsapp/flow-assets/2026-07/be0b0000-0000-4000-8000-000000000001.jpg',
   'prod/whatsapp/flow-assets/2026-07/be0b0000-0000-4000-8000-000000000001.jpg',
   'image/jpeg', 110866, 'b0c17c0a332706927065f7a0c6b63489a2536170b8cd1cf3e17982e23eee85fd'),
  ('be0c0000-0000-4000-8000-000000000001',
   'https://storage.googleapis.com/novel-experience-c405f-novel-prod-assets/prod/whatsapp/flow-assets/2026-07/be0c0000-0000-4000-8000-000000000001.jpg',
   'prod/whatsapp/flow-assets/2026-07/be0c0000-0000-4000-8000-000000000001.jpg',
   'image/jpeg', 392983, 'ae4ba68aa37ee302ffd1e1550692c9a0a1e1370fa24e9996e24d7dc40d83cddc'),
  ('be0d0000-0000-4000-8000-000000000001',
   'https://storage.googleapis.com/novel-experience-c405f-novel-prod-assets/prod/whatsapp/flow-assets/2026-07/be0d0000-0000-4000-8000-000000000001.jpg',
   'prod/whatsapp/flow-assets/2026-07/be0d0000-0000-4000-8000-000000000001.jpg',
   'image/jpeg', 53339, '6164fe0cadf70ac8585c77e7462403860f717781c1ff60eddd09805adaab8c07'),
  ('be0e0000-0000-4000-8000-000000000001',
   'https://storage.googleapis.com/novel-experience-c405f-novel-prod-assets/prod/whatsapp/flow-assets/2026-07/be0e0000-0000-4000-8000-000000000001.jpg',
   'prod/whatsapp/flow-assets/2026-07/be0e0000-0000-4000-8000-000000000001.jpg',
   'image/jpeg', 50466, '8d553b8fd310636ba6c215fe00fd0320271e6d7bfccba3765088ac97808702f6'),
  ('be0e0000-0000-4000-8000-000000000002',
   'https://storage.googleapis.com/novel-experience-c405f-novel-prod-assets/prod/whatsapp/flow-assets/2026-07/be0e0000-0000-4000-8000-000000000002.mp4',
   'prod/whatsapp/flow-assets/2026-07/be0e0000-0000-4000-8000-000000000002.mp4',
   'video/mp4', 2018194, '92fd033d49ce4bdf7ccdb2dee50a58e5c0b5bd7003518b6d11f559069411aa05'),
  ('be0f0000-0000-4000-8000-000000000001',
   'https://storage.googleapis.com/novel-experience-c405f-novel-prod-assets/prod/whatsapp/flow-assets/2026-07/be0f0000-0000-4000-8000-000000000001.jpg',
   'prod/whatsapp/flow-assets/2026-07/be0f0000-0000-4000-8000-000000000001.jpg',
   'image/jpeg', 99732, '954af07e0a878c386e8c88bab99ea73bf66576d533642c5a4b5b074f5f53d7da')
ON CONFLICT (id) DO NOTHING;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2a. Shape: activity (single leg) — flow f10a..., 10 nodes.
--     Deactivate-then-insert; the NOT EXISTS guard makes re-runs no-ops.
-- ─────────────────────────────────────────────────────────────────────────────
UPDATE whatsapp_flows SET active = false
 WHERE kind = 'dayof_custom' AND custom_shape = 'activity' AND active
   AND id <> 'f10a0000-0000-4000-8000-000000000001'
   AND NOT EXISTS (SELECT 1 FROM whatsapp_flows
                    WHERE id = 'f10a0000-0000-4000-8000-000000000001');

INSERT INTO whatsapp_flows (id, family_id, name, trigger, kind, active, custom_shape)
SELECT 'f10a0000-0000-4000-8000-000000000001',
       COALESCE((SELECT family_id FROM whatsapp_flows
                  WHERE kind = 'dayof_custom' AND custom_shape = 'activity'
                    AND id <> 'f10a0000-0000-4000-8000-000000000001'
                  ORDER BY created_at DESC LIMIT 1),
                'f10a0000-0000-4000-8000-000000000001'),
       'Custom evening: activity only (brand v2)', 'adhoc', 'dayof_custom', true, 'activity'
ON CONFLICT (id) DO NOTHING;

INSERT INTO whatsapp_flow_nodes
  (id, flow_id, step_order, type, segment, offset_min,
   content_nl, content_en, slot_mode, media_asset_id, media_source, media_spoiler_safe)
VALUES
  ('f10a000a-0000-4000-8000-000000000001', 'f10a0000-0000-4000-8000-000000000001', 1,
   'message', 'reveal', 0,
   E'Goeiemiddag {{user_name}}! ☀️ Vandaag is het zover. Om {{start_time}} start jullie novel? ervaring.\n\nDe plek: {{first_venue_name}}\nAdres: {{first_venue_address}}\nRoute: {{first_venue_maps_url}}\n\nKom met nieuwsgierigheid, de rest is geregeld. Meer verklappen we nog niet. 😉',
   E'Good afternoon {{user_name}}! ☀️ Today is the day. At {{start_time}} your novel? experience begins.\n\nThe place: {{first_venue_name}}\nAddress: {{first_venue_address}}\nDirections: {{first_venue_maps_url}}\n\nBring your curiosity, the rest is handled. That is all we are telling you. 😉',
   NULL, NULL, NULL, false),
  ('f10a000a-0000-4000-8000-000000000002', 'f10a0000-0000-4000-8000-000000000001', 2,
   'message', 'reveal', 1,
   E'Vanavond leest als een goed verhaal: jullie kennen het einde nog niet. Wij wel. 😉',
   E'Tonight reads like a good story: you do not know the ending yet. We do. 😉',
   NULL, 'be0a0000-0000-4000-8000-000000000001', NULL, true),
  ('f10a000a-0000-4000-8000-000000000003', 'f10a0000-0000-4000-8000-000000000001', 3,
   'message', 'reveal', 2,
   NULL, NULL,
   NULL, NULL, 'first_venue', true),
  ('f10a000a-0000-4000-8000-000000000004', 'f10a0000-0000-4000-8000-000000000001', 4,
   'message', 'before_first', 3,
   E'Wist je dit al? 💡\n\n{{fun_fact}}\n\nnovel?',
   E'Did you know? 💡\n\n{{fun_fact}}\n\nnovel?',
   NULL, NULL, NULL, false),
  ('f10a000a-0000-4000-8000-000000000005', 'f10a0000-0000-4000-8000-000000000001', 5,
   'game_slot', 'before_first', 6,
   NULL, NULL, 'matched', NULL, NULL, false),
  ('f10a000a-0000-4000-8000-000000000006', 'f10a0000-0000-4000-8000-000000000001', 6,
   'message', 'during_activity', 10,
   E'Volop bezig? Mooi zo. Neem rustig de tijd, het volgende bericht komt vanzelf.',
   E'In the thick of it? Good. Take your time, the next message will find you.',
   NULL, NULL, NULL, false),
  ('f10a000a-0000-4000-8000-000000000007', 'f10a0000-0000-4000-8000-000000000001', 7,
   'game_slot', 'during_activity', 25,
   NULL, NULL, 'matched', NULL, NULL, false),
  ('f10a000a-0000-4000-8000-000000000008', 'f10a0000-0000-4000-8000-000000000001', 8,
   'message', 'wrap_up', 0,
   E'Het einde van dit verhaal schrijven jullie zelf... 💜 Bedankt om er met novel? op uit te trekken. Kom veilig thuis!',
   E'The ending of this story is yours to write... 💜 Thank you for heading out with novel?. Get home safe!',
   NULL, NULL, NULL, false),
  ('f10a000a-0000-4000-8000-000000000009', 'f10a0000-0000-4000-8000-000000000001', 9,
   'message', 'wrap_up', 2,
   E'Tot het volgende hoofdstuk. 💜 novel?',
   E'Until the next chapter. 💜 novel?',
   NULL, 'be0a0000-0000-4000-8000-000000000002', NULL, true),
  ('f10a000a-0000-4000-8000-000000000010', 'f10a0000-0000-4000-8000-000000000001', 10,
   'game_slot', 'wrap_up', 5,
   NULL, NULL, 'matched', NULL, NULL, false)
ON CONFLICT (id) DO NOTHING;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2b. Shape: restaurant (single leg) — flow f10b..., 11 nodes.
-- ─────────────────────────────────────────────────────────────────────────────
UPDATE whatsapp_flows SET active = false
 WHERE kind = 'dayof_custom' AND custom_shape = 'restaurant' AND active
   AND id <> 'f10b0000-0000-4000-8000-000000000001'
   AND NOT EXISTS (SELECT 1 FROM whatsapp_flows
                    WHERE id = 'f10b0000-0000-4000-8000-000000000001');

INSERT INTO whatsapp_flows (id, family_id, name, trigger, kind, active, custom_shape)
SELECT 'f10b0000-0000-4000-8000-000000000001',
       COALESCE((SELECT family_id FROM whatsapp_flows
                  WHERE kind = 'dayof_custom' AND custom_shape = 'restaurant'
                    AND id <> 'f10b0000-0000-4000-8000-000000000001'
                  ORDER BY created_at DESC LIMIT 1),
                'f10b0000-0000-4000-8000-000000000001'),
       'Custom evening: restaurant only (brand v2)', 'adhoc', 'dayof_custom', true, 'restaurant'
ON CONFLICT (id) DO NOTHING;

INSERT INTO whatsapp_flow_nodes
  (id, flow_id, step_order, type, segment, offset_min,
   content_nl, content_en, slot_mode, media_asset_id, media_source, media_spoiler_safe)
VALUES
  ('f10b000a-0000-4000-8000-000000000001', 'f10b0000-0000-4000-8000-000000000001', 1,
   'message', 'reveal', 0,
   E'Goeiemiddag {{user_name}}! ☀️ Vanavond om {{start_time}} schuiven jullie aan. De reservering staat op "novel".\n\nDe plek: {{first_venue_name}}\nAdres: {{first_venue_address}}\nRoute: {{first_venue_maps_url}}\n\nKom met honger. Meer verklappen we nog niet. 😉',
   E'Good afternoon {{user_name}}! ☀️ Tonight at {{start_time}} your table is waiting. The reservation is under "novel".\n\nThe place: {{first_venue_name}}\nAddress: {{first_venue_address}}\nDirections: {{first_venue_maps_url}}\n\nBring your appetite. That is all we are telling you. 😉',
   NULL, NULL, NULL, false),
  ('f10b000a-0000-4000-8000-000000000002', 'f10b0000-0000-4000-8000-000000000001', 2,
   'message', 'reveal', 1,
   E'De tafel is gezet, het verhaal kan beginnen. Jullie hoeven alleen maar op te dagen.',
   E'The table is set and the story can begin. All you have to do is show up.',
   NULL, 'be0b0000-0000-4000-8000-000000000001', NULL, true),
  ('f10b000a-0000-4000-8000-000000000003', 'f10b0000-0000-4000-8000-000000000001', 3,
   'message', 'reveal', 2,
   NULL, NULL,
   NULL, NULL, 'first_venue', true),
  ('f10b000a-0000-4000-8000-000000000004', 'f10b0000-0000-4000-8000-000000000001', 4,
   'message', 'before_first', 3,
   E'Wist je dit al? 💡\n\n{{fun_fact}}\n\nnovel?',
   E'Did you know? 💡\n\n{{fun_fact}}\n\nnovel?',
   NULL, NULL, NULL, false),
  ('f10b000a-0000-4000-8000-000000000005', 'f10b0000-0000-4000-8000-000000000001', 5,
   'game_slot', 'before_first', 6,
   NULL, NULL, 'matched', NULL, NULL, false),
  ('f10b000a-0000-4000-8000-000000000006', 'f10b0000-0000-4000-8000-000000000001', 6,
   'message', 'during_restaurant', 10,
   E'Lekker gezeten? 🍷 Proost op tijd met elkaar. Wij regelen de rest.',
   E'Settled in? 🍷 Here is to time together. We handle the rest.',
   NULL, NULL, NULL, false),
  ('f10b000a-0000-4000-8000-000000000007', 'f10b0000-0000-4000-8000-000000000001', 7,
   'message', 'during_restaurant', 20,
   E'Eentje voor bij het aperitief 💡\n\n{{fun_fact}}',
   E'One for with your aperitif 💡\n\n{{fun_fact}}',
   NULL, NULL, NULL, false),
  ('f10b000a-0000-4000-8000-000000000008', 'f10b0000-0000-4000-8000-000000000001', 8,
   'game_slot', 'during_restaurant', 30,
   NULL, NULL, 'matched', NULL, NULL, false),
  ('f10b000a-0000-4000-8000-000000000009', 'f10b0000-0000-4000-8000-000000000001', 9,
   'message', 'wrap_up', 0,
   E'Het einde van dit verhaal schrijven jullie zelf... 💜 Bedankt om er met novel? op uit te trekken. Kom veilig thuis!',
   E'The ending of this story is yours to write... 💜 Thank you for heading out with novel?. Get home safe!',
   NULL, NULL, NULL, false),
  ('f10b000a-0000-4000-8000-000000000010', 'f10b0000-0000-4000-8000-000000000001', 10,
   'message', 'wrap_up', 2,
   E'Tot het volgende hoofdstuk. 💜 novel?',
   E'Until the next chapter. 💜 novel?',
   NULL, 'be0a0000-0000-4000-8000-000000000002', NULL, true),
  ('f10b000a-0000-4000-8000-000000000011', 'f10b0000-0000-4000-8000-000000000001', 11,
   'game_slot', 'wrap_up', 5,
   NULL, NULL, 'matched', NULL, NULL, false)
ON CONFLICT (id) DO NOTHING;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2c. Shape: restaurant_activity (two legs, dinner first) — flow f10c..., 15 nodes.
-- ─────────────────────────────────────────────────────────────────────────────
UPDATE whatsapp_flows SET active = false
 WHERE kind = 'dayof_custom' AND custom_shape = 'restaurant_activity' AND active
   AND id <> 'f10c0000-0000-4000-8000-000000000001'
   AND NOT EXISTS (SELECT 1 FROM whatsapp_flows
                    WHERE id = 'f10c0000-0000-4000-8000-000000000001');

INSERT INTO whatsapp_flows (id, family_id, name, trigger, kind, active, custom_shape)
SELECT 'f10c0000-0000-4000-8000-000000000001',
       COALESCE((SELECT family_id FROM whatsapp_flows
                  WHERE kind = 'dayof_custom' AND custom_shape = 'restaurant_activity'
                    AND id <> 'f10c0000-0000-4000-8000-000000000001'
                  ORDER BY created_at DESC LIMIT 1),
                'f10c0000-0000-4000-8000-000000000001'),
       'Custom evening: restaurant then activity (brand v2)', 'adhoc', 'dayof_custom', true, 'restaurant_activity'
ON CONFLICT (id) DO NOTHING;

INSERT INTO whatsapp_flow_nodes
  (id, flow_id, step_order, type, segment, offset_min,
   content_nl, content_en, slot_mode, media_asset_id, media_source, media_spoiler_safe)
VALUES
  ('f10c000a-0000-4000-8000-000000000001', 'f10c0000-0000-4000-8000-000000000001', 1,
   'message', 'reveal', 0,
   E'Goeiemiddag {{user_name}}! ☀️ Vandaag is het zover. Om {{start_time}} start jullie novel? ervaring, aan tafel.\n\nEerste stop: {{first_venue_name}}\nAdres: {{first_venue_address}}\nRoute: {{first_venue_maps_url}}\n\nKom met honger en houd wat energie over voor daarna. Meer verklappen we nog niet. 😉',
   E'Good afternoon {{user_name}}! ☀️ Today is the day. At {{start_time}} your novel? experience begins, at the table.\n\nFirst stop: {{first_venue_name}}\nAddress: {{first_venue_address}}\nDirections: {{first_venue_maps_url}}\n\nBring your appetite and save some energy for later. That is all we are telling you. 😉',
   NULL, NULL, NULL, false),
  ('f10c000a-0000-4000-8000-000000000002', 'f10c0000-0000-4000-8000-000000000001', 2,
   'message', 'reveal', 1,
   E'Eerst tafelen, daarna... tja, dat zou het verklappen. 😉',
   E'Dinner first, and then... well, that would be telling. 😉',
   NULL, 'be0c0000-0000-4000-8000-000000000001', NULL, true),
  ('f10c000a-0000-4000-8000-000000000003', 'f10c0000-0000-4000-8000-000000000001', 3,
   'message', 'before_first', 3,
   E'Wist je dit al? 💡\n\n{{fun_fact}}\n\nnovel?',
   E'Did you know? 💡\n\n{{fun_fact}}\n\nnovel?',
   NULL, NULL, NULL, false),
  ('f10c000a-0000-4000-8000-000000000004', 'f10c0000-0000-4000-8000-000000000001', 4,
   'game_slot', 'before_first', 6,
   NULL, NULL, 'matched', NULL, NULL, false),
  ('f10c000a-0000-4000-8000-000000000005', 'f10c0000-0000-4000-8000-000000000001', 5,
   'message', 'during_restaurant', 10,
   E'Lekker gezeten? 🍷 Proost op tijd met elkaar. Geniet rustig, het volgende hoofdstuk loopt niet weg.',
   E'Settled in? 🍷 Here is to time together. Take it easy, the next chapter is not going anywhere.',
   NULL, NULL, NULL, false),
  ('f10c000a-0000-4000-8000-000000000006', 'f10c0000-0000-4000-8000-000000000001', 6,
   'message', 'during_restaurant', 20,
   E'Eentje voor bij het aperitief 💡\n\n{{fun_fact}}',
   E'One for with your aperitif 💡\n\n{{fun_fact}}',
   NULL, NULL, NULL, false),
  ('f10c000a-0000-4000-8000-000000000007', 'f10c0000-0000-4000-8000-000000000001', 7,
   'game_slot', 'during_restaurant', 30,
   NULL, NULL, 'matched', NULL, NULL, false),
  ('f10c000a-0000-4000-8000-000000000008', 'f10c0000-0000-4000-8000-000000000001', 8,
   'message', 'between', 0,
   E'En dat was hoofdstuk één! 👏\n\nVolgende stop: {{next_venue_name}}\nAdres: {{next_venue_address}}\nRoute: {{next_venue_maps_url}}\n\nEen korte wandeling helpt na het eten. Alles staat klaar.',
   E'That was chapter one! 👏\n\nNext stop: {{next_venue_name}}\nAddress: {{next_venue_address}}\nDirections: {{next_venue_maps_url}}\n\nA short walk does wonders after dinner. Everything is ready for you.',
   NULL, NULL, NULL, false),
  ('f10c000a-0000-4000-8000-000000000009', 'f10c0000-0000-4000-8000-000000000001', 9,
   'message', 'between', 2,
   NULL, NULL,
   NULL, NULL, 'next_venue', true),
  ('f10c000a-0000-4000-8000-000000000010', 'f10c0000-0000-4000-8000-000000000001', 10,
   'game_slot', 'between', 5,
   NULL, NULL, 'matched', NULL, NULL, false),
  ('f10c000a-0000-4000-8000-000000000011', 'f10c0000-0000-4000-8000-000000000001', 11,
   'message', 'during_activity', 10,
   E'Volop bezig? Mooi zo. 🎨 Geen haast, wij houden de tijd in de gaten.',
   E'In the thick of it? Good. 🎨 No rush, we are keeping an eye on the clock.',
   NULL, NULL, NULL, false),
  ('f10c000a-0000-4000-8000-000000000012', 'f10c0000-0000-4000-8000-000000000001', 12,
   'game_slot', 'during_activity', 25,
   NULL, NULL, 'matched', NULL, NULL, false),
  ('f10c000a-0000-4000-8000-000000000013', 'f10c0000-0000-4000-8000-000000000001', 13,
   'message', 'wrap_up', 0,
   E'Het einde van dit verhaal schrijven jullie zelf... 💜 Bedankt om er met novel? op uit te trekken. Kom veilig thuis!',
   E'The ending of this story is yours to write... 💜 Thank you for heading out with novel?. Get home safe!',
   NULL, NULL, NULL, false),
  ('f10c000a-0000-4000-8000-000000000014', 'f10c0000-0000-4000-8000-000000000001', 14,
   'message', 'wrap_up', 2,
   E'Tot het volgende hoofdstuk. 💜 novel?',
   E'Until the next chapter. 💜 novel?',
   NULL, 'be0a0000-0000-4000-8000-000000000002', NULL, true),
  ('f10c000a-0000-4000-8000-000000000015', 'f10c0000-0000-4000-8000-000000000001', 15,
   'game_slot', 'wrap_up', 5,
   NULL, NULL, 'matched', NULL, NULL, false)
ON CONFLICT (id) DO NOTHING;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2d. Shape: activity_restaurant (two legs, activity first) — flow f10d...,
--     15 nodes. This REFRESHES the live template (re-version: the previous
--     active flow goes inactive, family_id carried over via COALESCE).
-- ─────────────────────────────────────────────────────────────────────────────
UPDATE whatsapp_flows SET active = false
 WHERE kind = 'dayof_custom' AND custom_shape = 'activity_restaurant' AND active
   AND id <> 'f10d0000-0000-4000-8000-000000000001'
   AND NOT EXISTS (SELECT 1 FROM whatsapp_flows
                    WHERE id = 'f10d0000-0000-4000-8000-000000000001');

INSERT INTO whatsapp_flows (id, family_id, name, trigger, kind, active, custom_shape)
SELECT 'f10d0000-0000-4000-8000-000000000001',
       COALESCE((SELECT family_id FROM whatsapp_flows
                  WHERE kind = 'dayof_custom' AND custom_shape = 'activity_restaurant'
                    AND id <> 'f10d0000-0000-4000-8000-000000000001'
                  ORDER BY created_at DESC LIMIT 1),
                'f10d0000-0000-4000-8000-000000000001'),
       'Custom evening: activity then restaurant (brand v2)', 'adhoc', 'dayof_custom', true, 'activity_restaurant'
ON CONFLICT (id) DO NOTHING;

INSERT INTO whatsapp_flow_nodes
  (id, flow_id, step_order, type, segment, offset_min,
   content_nl, content_en, slot_mode, media_asset_id, media_source, media_spoiler_safe)
VALUES
  ('f10d000a-0000-4000-8000-000000000001', 'f10d0000-0000-4000-8000-000000000001', 1,
   'message', 'reveal', 0,
   E'Goeiemiddag {{user_name}}! ☀️ Vandaag is het zover. Om {{start_time}} start jullie novel? ervaring.\n\nEerste stop: {{first_venue_name}}\nAdres: {{first_venue_address}}\nRoute: {{first_venue_maps_url}}\n\nKom met honger en nieuwsgierigheid. Meer verklappen we nog niet. 😉',
   E'Good afternoon {{user_name}}! ☀️ Today is the day. At {{start_time}} your novel? experience begins.\n\nFirst stop: {{first_venue_name}}\nAddress: {{first_venue_address}}\nDirections: {{first_venue_maps_url}}\n\nBring your appetite and your curiosity. That is all we are telling you. 😉',
   NULL, NULL, NULL, false),
  ('f10d000a-0000-4000-8000-000000000002', 'f10d0000-0000-4000-8000-000000000001', 2,
   'message', 'reveal', 1,
   E'Hoofdstuk één begint zo. Hoofdstuk twee houden we nog even geheim. 😉',
   E'Chapter one starts soon. Chapter two stays our little secret. 😉',
   NULL, 'be0d0000-0000-4000-8000-000000000001', NULL, true),
  ('f10d000a-0000-4000-8000-000000000003', 'f10d0000-0000-4000-8000-000000000001', 3,
   'message', 'before_first', 3,
   E'Wist je dit al? 💡\n\n{{fun_fact}}\n\nnovel?',
   E'Did you know? 💡\n\n{{fun_fact}}\n\nnovel?',
   NULL, NULL, NULL, false),
  ('f10d000a-0000-4000-8000-000000000004', 'f10d0000-0000-4000-8000-000000000001', 4,
   'game_slot', 'before_first', 6,
   NULL, NULL, 'matched', NULL, NULL, false),
  ('f10d000a-0000-4000-8000-000000000005', 'f10d0000-0000-4000-8000-000000000001', 5,
   'message', 'during_activity', 10,
   E'Volop bezig? Mooi zo. Neem rustig de tijd voor elke stap. Het volgende bericht komt vanzelf.',
   E'In full swing? Good. Take your time with every step. The next message will find you.',
   NULL, NULL, NULL, false),
  ('f10d000a-0000-4000-8000-000000000006', 'f10d0000-0000-4000-8000-000000000001', 6,
   'game_slot', 'during_activity', 25,
   NULL, NULL, 'matched', NULL, NULL, false),
  ('f10d000a-0000-4000-8000-000000000007', 'f10d0000-0000-4000-8000-000000000001', 7,
   'message', 'between', 0,
   E'En dat was hoofdstuk één! 👏\n\nVolgende stop: {{next_venue_name}}\nAdres: {{next_venue_address}}\nRoute: {{next_venue_maps_url}}\n\nEen korte wandeling. Jullie tafel staat klaar en de reservering staat op "novel".',
   E'That was chapter one! 👏\n\nNext stop: {{next_venue_name}}\nAddress: {{next_venue_address}}\nDirections: {{next_venue_maps_url}}\n\nA short walk. Your table is ready and the reservation is under "novel".',
   NULL, NULL, NULL, false),
  ('f10d000a-0000-4000-8000-000000000008', 'f10d0000-0000-4000-8000-000000000001', 8,
   'message', 'between', 2,
   NULL, NULL,
   NULL, NULL, 'next_venue', true),
  ('f10d000a-0000-4000-8000-000000000009', 'f10d0000-0000-4000-8000-000000000001', 9,
   'game_slot', 'between', 5,
   NULL, NULL, 'matched', NULL, NULL, false),
  ('f10d000a-0000-4000-8000-000000000010', 'f10d0000-0000-4000-8000-000000000001', 10,
   'message', 'during_restaurant', 10,
   E'Lekker gezeten? 🍷 Proost op tijd met elkaar. Wij regelen de rest.',
   E'Settled in? 🍷 Here is to time together. We handle the rest.',
   NULL, NULL, NULL, false),
  ('f10d000a-0000-4000-8000-000000000011', 'f10d0000-0000-4000-8000-000000000001', 11,
   'message', 'during_restaurant', 20,
   E'Eentje voor bij het aperitief 💡\n\n{{fun_fact}}',
   E'One for with your aperitif 💡\n\n{{fun_fact}}',
   NULL, NULL, NULL, false),
  ('f10d000a-0000-4000-8000-000000000012', 'f10d0000-0000-4000-8000-000000000001', 12,
   'game_slot', 'during_restaurant', 30,
   NULL, NULL, 'matched', NULL, NULL, false),
  ('f10d000a-0000-4000-8000-000000000013', 'f10d0000-0000-4000-8000-000000000001', 13,
   'message', 'wrap_up', 0,
   E'Het einde van dit verhaal schrijven jullie zelf... 💜 Bedankt om er met novel? op uit te trekken. Kom veilig thuis!',
   E'The ending of this story is yours to write... 💜 Thank you for heading out with novel?. Get home safe!',
   NULL, NULL, NULL, false),
  ('f10d000a-0000-4000-8000-000000000014', 'f10d0000-0000-4000-8000-000000000001', 14,
   'message', 'wrap_up', 2,
   E'Tot het volgende hoofdstuk. 💜 novel?',
   E'Until the next chapter. 💜 novel?',
   NULL, 'be0a0000-0000-4000-8000-000000000002', NULL, true),
  ('f10d000a-0000-4000-8000-000000000015', 'f10d0000-0000-4000-8000-000000000001', 15,
   'game_slot', 'wrap_up', 5,
   NULL, NULL, 'matched', NULL, NULL, false)
ON CONFLICT (id) DO NOTHING;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3a. Halloween themed experience (slug halloween-2026). Venues resolved via
--     venue_key; content refresh on re-apply via DO UPDATE. Eligible for the
--     sitemap: active, not noindex, image_url + both descriptions present.
-- ─────────────────────────────────────────────────────────────────────────────
INSERT INTO themed_experiences
  (name, name_en, slug, activity_id, restaurant_id, description, description_en,
   theme_tags, image_asset_id, image_url, og_image_url,
   seo_title_nl, seo_title_en, seo_description_nl, seo_description_en,
   active, noindex)
SELECT
  'Halloween: het duistere hoofdstuk',
  'Halloween: the dark chapter',
  'halloween-2026',
  (SELECT activity_id   FROM activities  WHERE venue_key = 'a_escape'),
  (SELECT restaurant_id FROM restaurants WHERE venue_key = 'r_camino'),
  E'Eén avond per jaar mag Antwerpen een beetje griezelen. Wij plannen een avond met een duister randje: een ervaring die jullie scherp houdt en een tafel waar jullie op adem komen. Waar het heengaat, blijft geheim. Durven jullie?',
  E'One night a year, Antwerp gets to be a little spooky. We plan an evening with a dark edge: an experience that keeps you sharp and a table to catch your breath. Where it goes stays secret. Feeling brave?',
  '{halloween,spooky,autumn}',
  'be0f0000-0000-4000-8000-000000000001',
  'https://storage.googleapis.com/novel-experience-c405f-novel-prod-assets/prod/whatsapp/flow-assets/2026-07/be0f0000-0000-4000-8000-000000000001.jpg',
  'https://storage.googleapis.com/novel-experience-c405f-novel-prod-assets/prod/whatsapp/flow-assets/2026-07/be0f0000-0000-4000-8000-000000000001.jpg',
  'Halloween avond uit in Antwerpen | novel?',
  'Halloween night out in Antwerp | novel?',
  'Een Halloween ervaring in Antwerpen met een duister randje. Wij plannen alles, jullie dagen op. Waar het heengaat blijft een verrassing.',
  'A Halloween experience in Antwerp with a dark edge. We plan everything, you just show up. Where it goes stays a surprise.',
  true, false
ON CONFLICT (slug) DO UPDATE SET
  name = EXCLUDED.name,
  name_en = EXCLUDED.name_en,
  activity_id = EXCLUDED.activity_id,
  restaurant_id = EXCLUDED.restaurant_id,
  description = EXCLUDED.description,
  description_en = EXCLUDED.description_en,
  theme_tags = EXCLUDED.theme_tags,
  image_asset_id = EXCLUDED.image_asset_id,
  image_url = EXCLUDED.image_url,
  og_image_url = EXCLUDED.og_image_url,
  seo_title_nl = EXCLUDED.seo_title_nl,
  seo_title_en = EXCLUDED.seo_title_en,
  seo_description_nl = EXCLUDED.seo_description_nl,
  seo_description_en = EXCLUDED.seo_description_en,
  active = EXCLUDED.active,
  noindex = EXCLUDED.noindex;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3b. Halloween dayof_theme story flow (13 nodes). The worker prefers a
--     theme flow over the shape template when the booking carries theme_id.
-- ─────────────────────────────────────────────────────────────────────────────
INSERT INTO whatsapp_flows (id, family_id, name, trigger, kind, active, theme_id)
SELECT 'f10e0000-0000-4000-8000-000000000001',
       'f10e0000-0000-4000-8000-000000000001',
       'Halloween: het duistere hoofdstuk (story)', 'adhoc', 'dayof_theme', true, t.theme_id
  FROM themed_experiences t
 WHERE t.slug = 'halloween-2026'
ON CONFLICT (id) DO NOTHING;

INSERT INTO whatsapp_flow_nodes
  (id, flow_id, step_order, type, segment, offset_min,
   content_nl, content_en, slot_mode, media_asset_id, media_source, media_spoiler_safe)
VALUES
  ('f10e000a-0000-4000-8000-000000000001', 'f10e0000-0000-4000-8000-000000000001', 1,
   'message', 'reveal', 0,
   E'Dag {{user_name}}... 🎃 Vanavond om {{start_time}} begint {{theme_name}}. Er hangt iets in de lucht, en het is niet alleen herfst.\n\nEerste stop: {{first_venue_name}}\nAdres: {{first_venue_address}}\nRoute: {{first_venue_maps_url}}\n\nDurven jullie? Meer verklappen we nog niet. 😉',
   E'Hello {{user_name}}... 🎃 Tonight at {{start_time}} {{theme_name}} begins. There is something in the air, and it is not just autumn.\n\nFirst stop: {{first_venue_name}}\nAddress: {{first_venue_address}}\nDirections: {{first_venue_maps_url}}\n\nFeeling brave? That is all we are telling you. 😉',
   NULL, NULL, NULL, false),
  ('f10e000a-0000-4000-8000-000000000002', 'f10e0000-0000-4000-8000-000000000001', 2,
   'message', 'reveal', 1,
   E'Vanavond schrijven we een iets duister hoofdstuk. Niet bang zijn. Of toch een beetje. 🎃',
   E'Tonight we are writing a slightly darker chapter. Do not be scared. Well, maybe a little. 🎃',
   NULL, 'be0e0000-0000-4000-8000-000000000001', NULL, true),
  ('f10e000a-0000-4000-8000-000000000003', 'f10e0000-0000-4000-8000-000000000001', 3,
   'message', 'before_first', 3,
   E'Klein weetje voor onderweg, bij kaarslicht te lezen 🕯️\n\n{{fun_fact}}\n\nnovel?',
   E'A little something for the road, best read by candlelight 🕯️\n\n{{fun_fact}}\n\nnovel?',
   NULL, NULL, NULL, false),
  ('f10e000a-0000-4000-8000-000000000004', 'f10e0000-0000-4000-8000-000000000001', 4,
   'game_slot', 'before_first', 6,
   NULL, NULL, 'matched', NULL, NULL, false),
  ('f10e000a-0000-4000-8000-000000000005', 'f10e0000-0000-4000-8000-000000000001', 5,
   'message', 'during_activity', 10,
   E'Volop in het verhaal? Mooi zo. 🦇 Blijf bij elkaar. Gewoon omdat het gezelliger is, uiteraard.',
   E'Deep in the story? Good. 🦇 Stick together. Purely because it is cosier that way, of course.',
   NULL, NULL, NULL, false),
  ('f10e000a-0000-4000-8000-000000000006', 'f10e0000-0000-4000-8000-000000000001', 6,
   'game_slot', 'during_activity', 25,
   NULL, NULL, 'matched', NULL, NULL, false),
  ('f10e000a-0000-4000-8000-000000000007', 'f10e0000-0000-4000-8000-000000000001', 7,
   'message', 'between', 0,
   E'Hoofdstuk één: overleefd. 👏\n\nVolgende stop: {{next_venue_name}}\nAdres: {{next_venue_address}}\nRoute: {{next_venue_maps_url}}\n\nDe tafel is gedekt en de reservering staat op "novel". Volg de schaduwen.',
   E'Chapter one: survived. 👏\n\nNext stop: {{next_venue_name}}\nAddress: {{next_venue_address}}\nDirections: {{next_venue_maps_url}}\n\nThe table is set and the reservation is under "novel". Follow the shadows.',
   NULL, NULL, NULL, false),
  ('f10e000a-0000-4000-8000-000000000008', 'f10e0000-0000-4000-8000-000000000001', 8,
   'message', 'between', 2,
   NULL, NULL,
   NULL, NULL, 'next_venue', true),
  ('f10e000a-0000-4000-8000-000000000009', 'f10e0000-0000-4000-8000-000000000001', 9,
   'game_slot', 'between', 5,
   NULL, NULL, 'matched', NULL, NULL, false),
  ('f10e000a-0000-4000-8000-000000000010', 'f10e0000-0000-4000-8000-000000000001', 10,
   'message', 'during_restaurant', 10,
   E'Goed gezeten? 🕸️ Proost op de durvers. Wij regelen de rest van deze avond.',
   E'Settled in? 🕸️ Here is to the brave. We handle the rest of this evening.',
   NULL, NULL, NULL, false),
  ('f10e000a-0000-4000-8000-000000000011', 'f10e0000-0000-4000-8000-000000000001', 11,
   'game_slot', 'during_restaurant', 25,
   NULL, NULL, 'matched', NULL, NULL, false),
  ('f10e000a-0000-4000-8000-000000000012', 'f10e0000-0000-4000-8000-000000000001', 12,
   'message', 'wrap_up', 0,
   E'Het duistere hoofdstuk zit erop... of toch bijna. De weg naar huis telt ook. 💜 Bedankt om er met novel? op uit te trekken. Kom veilig thuis. Echt.',
   E'The dark chapter is over... or almost. The way home still counts. 💜 Thank you for heading out with novel?. Get home safe. Really.',
   NULL, NULL, NULL, false),
  ('f10e000a-0000-4000-8000-000000000013', 'f10e0000-0000-4000-8000-000000000001', 13,
   'message', 'wrap_up', 2,
   E'Dat was het duistere hoofdstuk. Slaap zacht... 🎃💜',
   E'That was the dark chapter. Sleep tight... 🎃💜',
   NULL, 'be0e0000-0000-4000-8000-000000000002', NULL, true)
ON CONFLICT (id) DO NOTHING;

-- ============================================================================
-- Media finalized 2026-07-16: bucket novel-experience-c405f-novel-prod-assets,
-- all 8 assets downloaded (Pexels license), sha256-hashed and size-checked
-- (images under 5 MB, videos under 16 MB). Public read is bucket-level
-- (allUsers objectViewer, admin-granted); objects live under
-- prod/whatsapp/flow-assets/2026-07/.
-- ============================================================================
