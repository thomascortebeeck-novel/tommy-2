-- ============================================================================
-- 2026-07-18 — Meme media in the day-of comm flows and game intros.
--
-- Operator decision 2026-07-18 (same as the onboarding meme set, PR #62):
-- attach iconic meme clips at the high-energy moments of the WhatsApp
-- experience. WhatsApp has no native GIF type, so clips ship as short
-- self-hosted MP4s (480px, ~3.2s, no audio) under
-- prod/whatsapp/flow-assets/2026-07/ — no third-party CDN, provenance in the
-- media notes below.
--
-- Attachments (message nodes WITHOUT buttons only — the sender's precedence
-- drops media when reply buttons are present):
--   Game intros: Prediction game (Wonka), Photo challenge (Kermit),
--     Stadsquiz (Hangover math), Twee waarheden (Monkey Puppet),
--     Sterrenmoment (Gatsby toast), Memory lane (Homer).
--   Custom flows: f10a during-activity (Snoopy), f10b toast (Gatsby),
--     f10c handover (Indiana Jones), f10d handover (Lady and the Tramp).
--   Halloween flow: f10e stick-together (Monkey Puppet).
--
-- Idempotent: media INSERT is ON CONFLICT DO NOTHING; every node UPDATE is
-- guarded with media_asset_id IS NULL so re-runs and later admin edits win.
-- No DELETE, no TRUNCATE, no DROP.
--
-- Prerequisites: 2026-07-17-content-catalog.sql (game flows/nodes) and
-- 2026-07-17-dayof-flows-and-halloween.sql (f10a..f10e) applied.
--
-- Apply: DATABASE_URL=... pnpm db:migrate-prod services/api/src/db/migrations/2026-07-18-flow-meme-media.sql
-- ============================================================================

INSERT INTO media_assets (id, url, storage_path, mime, bytes, sha256) VALUES
  ('be1e0000-0000-4000-8000-000000000001',
   'https://storage.googleapis.com/novel-experience-c405f-novel-prod-assets/prod/whatsapp/flow-assets/2026-07/be1e0000-0000-4000-8000-000000000001.mp4',
   'prod/whatsapp/flow-assets/2026-07/be1e0000-0000-4000-8000-000000000001.mp4',
   'video/mp4', 29264, '35061d4e52a7da63ebefcc8fc6f2a4afac1ef7db0058faea48a200bbb8aa2db3'),
  ('be1e0000-0000-4000-8000-000000000002',
   'https://storage.googleapis.com/novel-experience-c405f-novel-prod-assets/prod/whatsapp/flow-assets/2026-07/be1e0000-0000-4000-8000-000000000002.mp4',
   'prod/whatsapp/flow-assets/2026-07/be1e0000-0000-4000-8000-000000000002.mp4',
   'video/mp4', 67756, '7857e1c0bb641809f1894b12d4f24acbfb025355d634f7f2d11acfa938625b5a'),
  ('be1e0000-0000-4000-8000-000000000003',
   'https://storage.googleapis.com/novel-experience-c405f-novel-prod-assets/prod/whatsapp/flow-assets/2026-07/be1e0000-0000-4000-8000-000000000003.mp4',
   'prod/whatsapp/flow-assets/2026-07/be1e0000-0000-4000-8000-000000000003.mp4',
   'video/mp4', 99278, '07bd75770f6911e3a536e903d112284e009050f19d580a12b35fd7109ae96138'),
  ('be1e0000-0000-4000-8000-000000000004',
   'https://storage.googleapis.com/novel-experience-c405f-novel-prod-assets/prod/whatsapp/flow-assets/2026-07/be1e0000-0000-4000-8000-000000000004.mp4',
   'prod/whatsapp/flow-assets/2026-07/be1e0000-0000-4000-8000-000000000004.mp4',
   'video/mp4', 89671, 'e60d94eb48e78e6e63546cde0451772ddae431eea7560e33c44373bb66db5445'),
  ('be1e0000-0000-4000-8000-000000000005',
   'https://storage.googleapis.com/novel-experience-c405f-novel-prod-assets/prod/whatsapp/flow-assets/2026-07/be1e0000-0000-4000-8000-000000000005.mp4',
   'prod/whatsapp/flow-assets/2026-07/be1e0000-0000-4000-8000-000000000005.mp4',
   'video/mp4', 132675, '4e7b0d6f1f902a80389be6bc42aeb6a684b5e20bf87c34d8f56c922b0c7cec5e'),
  ('be1e0000-0000-4000-8000-000000000006',
   'https://storage.googleapis.com/novel-experience-c405f-novel-prod-assets/prod/whatsapp/flow-assets/2026-07/be1e0000-0000-4000-8000-000000000006.mp4',
   'prod/whatsapp/flow-assets/2026-07/be1e0000-0000-4000-8000-000000000006.mp4',
   'video/mp4', 27208, '9e4fca1c35cc656219c6ca0181caf6ee6cfc31d95404daac31601144592d738f'),
  ('be1e0000-0000-4000-8000-000000000007',
   'https://storage.googleapis.com/novel-experience-c405f-novel-prod-assets/prod/whatsapp/flow-assets/2026-07/be1e0000-0000-4000-8000-000000000007.mp4',
   'prod/whatsapp/flow-assets/2026-07/be1e0000-0000-4000-8000-000000000007.mp4',
   'video/mp4', 20247, '1a698ec805a9fe09aef4902623fa0c6e441c2403138e7a0cae3e0c60ba2d6339'),
  ('be1e0000-0000-4000-8000-000000000008',
   'https://storage.googleapis.com/novel-experience-c405f-novel-prod-assets/prod/whatsapp/flow-assets/2026-07/be1e0000-0000-4000-8000-000000000008.mp4',
   'prod/whatsapp/flow-assets/2026-07/be1e0000-0000-4000-8000-000000000008.mp4',
   'video/mp4', 68804, 'c9b3732caa71bd941baaa8426cdc4fe9895353b0ecd0c64a8d252eb6e6179789'),
  ('be1e0000-0000-4000-8000-000000000009',
   'https://storage.googleapis.com/novel-experience-c405f-novel-prod-assets/prod/whatsapp/flow-assets/2026-07/be1e0000-0000-4000-8000-000000000009.mp4',
   'prod/whatsapp/flow-assets/2026-07/be1e0000-0000-4000-8000-000000000009.mp4',
   'video/mp4', 58692, '4db0745ae1ae985ce261c807ca096a9d021aaeca08a4923e1397e3afd6f9aaa0')
ON CONFLICT (id) DO NOTHING;

-- Game intros (button-free message nodes; asset provenance in the header).
UPDATE whatsapp_flow_nodes SET media_asset_id = 'be1e0000-0000-4000-8000-000000000003', media_spoiler_safe = true
 WHERE id = '9a3e000a-0000-4000-8000-000000000101' AND media_asset_id IS NULL;  -- Prediction game · Wonka
UPDATE whatsapp_flow_nodes SET media_asset_id = 'be1e0000-0000-4000-8000-000000000002', media_spoiler_safe = true
 WHERE id = '9a3e000a-0000-4000-8000-000000000201' AND media_asset_id IS NULL;  -- Photo challenge · Kermit
UPDATE whatsapp_flow_nodes SET media_asset_id = 'be1e0000-0000-4000-8000-000000000001', media_spoiler_safe = true
 WHERE id = '9a3e000a-0000-4000-8000-000000000301' AND media_asset_id IS NULL;  -- Memory lane · Homer
UPDATE whatsapp_flow_nodes SET media_asset_id = 'be1e0000-0000-4000-8000-000000000004', media_spoiler_safe = true
 WHERE id = '9a3e000b-0000-4000-8000-000000000711' AND media_asset_id IS NULL;  -- Stadsquiz · Hangover math
UPDATE whatsapp_flow_nodes SET media_asset_id = 'be1e0000-0000-4000-8000-000000000006', media_spoiler_safe = true
 WHERE id = '9a3e000b-0000-4000-8000-000000000911' AND media_asset_id IS NULL;  -- Twee waarheden · Monkey Puppet
UPDATE whatsapp_flow_nodes SET media_asset_id = 'be1e0000-0000-4000-8000-000000000005', media_spoiler_safe = true
 WHERE id = '9a3e000b-0000-4000-8000-000000000b11' AND media_asset_id IS NULL;  -- Sterrenmoment · Gatsby toast

-- Custom day-of flows (brand v2 nodes, fixed UUIDs from the 2026-07-17 file).
UPDATE whatsapp_flow_nodes SET media_asset_id = 'be1e0000-0000-4000-8000-000000000007', media_spoiler_safe = true
 WHERE id = 'f10a000a-0000-4000-8000-000000000006' AND media_asset_id IS NULL;  -- activity · during · Snoopy
UPDATE whatsapp_flow_nodes SET media_asset_id = 'be1e0000-0000-4000-8000-000000000005', media_spoiler_safe = true
 WHERE id = 'f10b000a-0000-4000-8000-000000000006' AND media_asset_id IS NULL;  -- restaurant · toast · Gatsby
UPDATE whatsapp_flow_nodes SET media_asset_id = 'be1e0000-0000-4000-8000-000000000008', media_spoiler_safe = true
 WHERE id = 'f10c000a-0000-4000-8000-000000000008' AND media_asset_id IS NULL;  -- rest->act · handover · Indiana
UPDATE whatsapp_flow_nodes SET media_asset_id = 'be1e0000-0000-4000-8000-000000000009', media_spoiler_safe = true
 WHERE id = 'f10d000a-0000-4000-8000-000000000007' AND media_asset_id IS NULL;  -- act->rest · handover · Lady & Tramp

-- Halloween story flow.
UPDATE whatsapp_flow_nodes SET media_asset_id = 'be1e0000-0000-4000-8000-000000000006', media_spoiler_safe = true
 WHERE id = 'f10e000a-0000-4000-8000-000000000005' AND media_asset_id IS NULL;  -- halloween · stick together · Monkey Puppet
