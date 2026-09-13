# Conversation Flows & Games — Phases 3–4 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Continues docs/superpowers/plans/2026-07-09-flows-games-phase1-2.md (landed as PR #30); spec: docs/superpowers/specs/2026-07-09-conversation-flows-and-games-design.md §5 + §7.

**Goal:** media blocks (image/video/GIF) on flow nodes stored in Firebase Storage (prod) / local disk (dev), sent via the WhatsApp transport; and the FlowCanvas admin editor — segment swim-lanes for day-of flows, theme-flow CRUD, pinned game slots.

**Global constraints:** same as Phase 1–2 (allowlist/template rail, capture transport untouched, zero DELETE SQL, manual novel-db migrations, `pnpm verify` per gate, per-push approval).

### Task 1: Schema — media on messages
- `whatsapp_messages` + `media_url TEXT`, `media_mime TEXT` (ALTER IF NOT EXISTS; apply to novel-db).

### Task 2: API — storage adapter + upload endpoint + node media
- Create `services/api/src/lib/mediaStorage.ts`: `interface MediaStorage { save(buf, mime, ext): Promise<{url, storagePath}> }`; `LocalDiskStorage` (writes `services/api/uploads/{yyyy-mm}/{uuid}.{ext}`, URL `/media/{yyyy-mm}/{file}` served via `express.static`) and `FirebaseStorage` (`@google-cloud/storage` bucket from `FIREBASE_STORAGE_BUCKET`, path `{env}/whatsapp/flow-assets/{yyyy-mm}/{uuid}.{ext}`, `makePublic()` → public URL). `createMediaStorage(env)` picks Firebase when the bucket env is set, else local.
- `POST /admin/media` (requireAuth+requireAdmin, `express.raw` limit 17mb): headers `content-type` ∈ {image/jpeg, image/png, video/mp4}; caps 5MB image / 16MB video (WhatsApp); sha256 dedupe against `media_assets` (existing row → return it); insert row; respond `{asset: {id, url, mime, bytes}}`.
- Zod `FlowNodeInput` + `mediaAssetId` (uuid optional) + `mediaSpoilerSafe` (bool default false); flows.ts node INSERT + detail SELECT include `media_asset_id`, `media_spoiler_safe` (+ joined `media_url`, `media_mime` in detail for previews).

### Task 3: Worker — media through the send paths
- `sendWhatsApp` signature gains optional `media?: {url, mime}`: real client sends `type image|video {link, caption: body}` (buttons win over media if both — buttons message stays text); capture/stub log the URL. `WorkerDeps.sendWhatsApp` + `FlowEngineDeps.sendWhatsApp` updated.
- Day-of sweep: nodes query LEFT JOINs `media_assets`; materialisation writes `media_url/media_mime` onto the whatsapp_messages row. Spoiler gate: `revealStepAt === 0 && !media_spoiler_safe` → drop the media, keep the text, `summary.guardrailBlocked++`.
- Dispatch sweep: pending SELECT + media columns → pass media to sendWhatsApp.
- flowEngine `executeNode`: load node media (join in `loadNode`), same spoiler gate against `state.reveal_step === 0`, pass to sendWhatsApp, log media_url on the whatsapp_messages row.
- Tests: transport payload unit (image/video/gif-as-mp4), dispatch passthrough, sweep spoiler gate.

### Task 4: Editor media UI (minimal, pre-canvas)
- GamesTab node card: file input → POST /admin/media → set `mediaAssetId`, thumbnail/URL chip, spoiler-safe checkbox. i18n keys NL/EN. **Phase-3 gate: full verify.**

### Task 5: Flows tab restructure + theme flows
- Games tab → grouped lists: Custom template / Theme flows / Games (single `/admin/flows` query, group by `kind`). "New theme flow" button: theme select (GET `/admin/themes` — add tiny route if absent), creates kind `dayof_theme` via existing POST.

### Task 6: Day-of canvas editor
- GameEditor generalised: for day-of kinds render **segment swim-lanes** (DAYOF_SEGMENTS order): blocks grouped by segment, per-block card (type select message/buttons/game_slot, NL/EN content, media, `offsetMin` input, buttons+routing as today); game_slot card: mode matched|pinned + pinned-family select (games list); add-block per segment (cap 5); trigger hidden (adhoc). Payload includes segment/offsetMin/slotMode/pinnedFlowFamilyId.
- Editing a day-of flow now allowed from the list (remove `canvasSoon` gate).

### Task 7: i18n + e2e + docs + gate
- e2e: day-of template opens in lanes, add game_slot, save → PATCH payload shape; media upload mocked route. Docs deltas (CLAUDE.md §12(f) append, DATA-MODEL). **Phase-4 gate: full verify + browser proof.**

**Self-review:** spec §5 covered by T1–4 (naming scheme, caps, GIF-as-MP4, spoiler attestation, capture unaffected); §7 by T5–6 (lanes, cards, pinned games, three lists); testing stance per task. Consciously deferred from spec: drag-and-drop reorder + SVG connector lines (offset ordering + "→ step" chips carry the semantics; visual polish later), media dedupe UI.
