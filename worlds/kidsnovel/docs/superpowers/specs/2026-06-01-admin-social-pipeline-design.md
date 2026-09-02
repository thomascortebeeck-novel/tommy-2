# Admin Social Pipeline Cockpit — Design Spec

> **Date:** 2026-06-01 · **Status:** Approved (brainstorm) → ready for implementation plan
> **Supersedes parts of:** [`docs/superpowers/plans/2026-05-06-admin-social-ai-brief.md`](../plans/2026-05-06-admin-social-ai-brief.md) (see §10 Reconciliation)

## 1. Goal & context

Today there are **two disconnected systems**:

1. **Admin "Social" tab** (`src/components/admin/SocialManager.tsx` + `backend/01-auth-profile/src/routes/social.ts`) — a **built, live manual publisher**: upload a finished image/video → caption → pick IG/TikTok → schedule/publish → metrics. No AI, no generation.
2. **AI content pipeline** — a set of Claude Code skills (`kidsnovel-campaign`, `-asset`, `-copy`, `-video-storyboard`, `-narration`, `-video-stitcher`, `-asset-critic`, `-meta-publish`) orchestrated by Claude in a chat session, with the **Google Sheet** as state and the **paid Higgsfield CLI** as the generator. Not surfaced in the app at all.

**This spec wires the pipeline's human-in-the-loop steps into the Social tab** so the admin runs the whole flow — brief → refine → cost-approve → generate → critic review → promote → publish — from one cockpit, never opening the Sheet.

## 2. Locked decisions

| # | Decision | Rationale |
|---|----------|-----------|
| D1 | **Operator-driven now, autonomous-ready later.** Generation runs in a Claude Code "operator" session using the paid Higgsfield CLI + existing skills. The panel is intake + gates + results. | Paid Higgsfield account is only reachable via the local CLI (device-auth); all generation logic already lives in skills. A server worker can replace the operator later with no UI change. |
| D2 | **Postgres = source of truth; Firestore = realtime read fan-out; Google Sheet = operator scratch + Learnings only.** Panel is the only human surface; humans never open the Sheet; backend never reads it. | One cockpit, one truth. Kills the dual-surface confusion and the Cloud-Run→Sheets auth complexity. |
| D3 | **Full gate chain in the panel:** brief → refine → cost-approve → generate → critic review (approve/regenerate/reject) → promote → publish. | The admin's explicit requirement: all human-in-the-loop steps in the tab. |
| D4 | **Full media scope:** images + Path-A short video + Path-B storyboarded video (narration + ffmpeg stitch). | Operator-driven mode makes ffmpeg/ElevenLabs feasible (they run on the operator machine, as the skills already do). |
| D5 | **New local admin service token** authenticates the operator's writes back to the admin API. | The operator (Claude Code, local) must call `/api/admin/social/*`; needs an admin-scoped credential stored locally, like the Higgsfield creds. |
| D6 | **Promote-to-post wires only IG/TikTok in v1.** Briefs may *target* Facebook/Snapchat for asset specs, but promotion only creates posts for the platforms the existing publisher supports. | The live publisher (`social.ts`) supports IG + TikTok only. FB/Snap publishing is a separate future build. |

## 3. Architecture overview

```
Admin (browser)                Operator (Claude Code, local)            External
─────────────                  ────────────────────────────            ────────
Social tab → Briefs sub-tab    kidsnovel-brief-refiner skill           Higgsfield CLI (PAID)
  BriefForm  ─┐                  + brief_io.py (authed API client)        ElevenLabs (narration)
  BriefList   │                  + kidsnovel-{copy,asset,campaign,        ffmpeg (stitch, local)
  BriefDetail │                    video-storyboard,narration,
              │                    video-stitcher,asset-critic}
              ▼                         ▲    │
   POST/GET /api/admin/social/briefs    │    │ push refined plan, assets,
              │                         │    │ critic verdict (authed)
              ▼                         │    ▼
        Postgres (TRUTH) ◄──────────────┴───────────────
         social_briefs                  GET queued briefs
         social_brief_assets
              │  (mirror on every write)
              ▼
         Firestore  ──onSnapshot──►  panel live updates
              
   Approve asset → Promote → backend copies media to Firebase Storage
                              + INSERT social_posts → EXISTING publisher (unchanged)

   Google Sheet = operator scratch + cross-campaign Learnings (NOT on critical path)
```

## 4. Data model (Postgres — additive to `backend/schema.sql`)

> Column types below are the intent; align exact types with existing `schema.sql` conventions (e.g. Firebase UID columns are `TEXT`, not `UUID`) during planning.

### `social_briefs`
| Column | Type | Notes |
|--------|------|-------|
| `id` | UUID PK | `gen_random_uuid()` |
| `created_by_uid` | TEXT | Firebase UID of the admin (from auth) |
| `campaign_slug` | TEXT | e.g. `launch-be-nl` |
| `mode` | TEXT | `custom-prompt` (v1) \| `research-agent` (stubbed) |
| `target_audience_slug` | TEXT | persona slug from `docs/personas.md` (`engaged-parent`…`default`); → `utm_term` |
| `raw_prompt` | TEXT | admin free-text brief |
| `refined_brief` | JSONB | structured refiner output (concepts, hooks, OST, CTA, model picks per row) |
| `platforms` | TEXT[] | v1: `instagram`,`facebook`,`tiktok`,`snapchat` |
| `asset_types` | TEXT[] | `image`,`video` (Path-A or B decided per row by refiner) |
| `aspect_ratios` | TEXT[] | v1: `9:16`,`1:1`,`16:9` |
| `ab_variants` | INT | default 1 |
| `include_logo` | BOOLEAN | default true |
| `reference_media_url` | TEXT | pasted URL |
| `reference_media_storage_path` | TEXT | Firebase Storage path if uploaded |
| `language` | TEXT | default `nl-BE` |
| `estimated_cost_credits` | INT | filled by operator at refine; gates generation |
| `cost_approved_at` / `cost_approved_by` | TIMESTAMPTZ / TEXT | set on Approve cost |
| `status` | TEXT | state machine (§5) |
| `status_error` | TEXT | last failure reason |
| `created_at` / `updated_at` | TIMESTAMPTZ | |

### `social_brief_assets`
| Column | Type | Notes |
|--------|------|-------|
| `id` | UUID PK | |
| `brief_id` | UUID FK → social_briefs ON DELETE CASCADE | |
| `asset_type` | TEXT | `image` \| `video` |
| `video_path` | TEXT NULL | `A` \| `B` for video assets |
| `aspect_ratio` | TEXT | |
| `platform_fit` | TEXT | which platform/placement this row targets |
| `caption` | TEXT | refined copy (used at promote time) |
| `higgs_model` | TEXT | |
| `higgs_job_id` | TEXT | |
| `result_url` | TEXT | Higgsfield CDN URL of the finished asset / stitched master |
| `scenes` | JSONB NULL | Path-B only: read-only per-scene breakdown for panel display |
| `cost_credits` | INT | |
| `critic_verdict` | JSONB | `{verdict: pass\|flag\|reject, checks: [{name, ok, reason}]}` from `kidsnovel-asset-critic` |
| `regenerate_notes` | TEXT NULL | human note on a regenerate request |
| `status` | TEXT | state machine (§5) |
| `status_error` | TEXT | |
| `promoted_to_post_id` | UUID NULL | FK into `social_posts` once promoted |
| `created_at` / `updated_at` | TIMESTAMPTZ | |

### Firestore mirror (read fan-out)
On every Postgres write, mirror to `social_briefs/{brief_id}` and `social_briefs/{brief_id}/assets/{asset_id}` with the display-relevant fields (`status`, `result_url`, `critic_verdict`, `estimated_cost_credits`, `cost_approved_at`, timestamps). Frontend subscribes via `onSnapshot` (mirror the `useRealtimeStories` pattern). **Postgres is write-truth; Firestore is never written by the client.**

## 5. State machines

**Brief.status:** `draft` → `queued` → `refining` → `awaiting_cost_approval` → `approved` → `generating` → `complete` · plus `failed`, `cancelled` (terminal).

**Asset.status:** `pending` → `generating` → `needs_review` → (`approved` | `rejected`). `regenerate` resets `needs_review`→`pending` with `regenerate_notes`. `promoted_to_post_id` is set independently when an `approved` asset is promoted.

## 6. REST API (new, in `social.ts`, admin-only via `ADMIN_EMAILS` / service token)

**Human (browser) endpoints**
| Method + path | Purpose |
|---|---|
| `POST /briefs` | create brief (`status=draft`) |
| `PATCH /briefs/:id` | edit a draft |
| `POST /briefs/:id/upload-reference` | multipart → Firebase Storage `social-briefs/<brief_id>/<file>` |
| `POST /briefs/:id/submit` | `draft → queued` |
| `POST /briefs/:id/approve-cost` | `awaiting_cost_approval → approved` (+ stamp approver) |
| `POST /briefs/:id/cancel` | → `cancelled` |
| `GET /briefs` | list (filter by status, paginated) |
| `GET /briefs/:id` | brief + its assets |
| `POST /brief-assets/:id/approve` \| `/reject` | human review gate |
| `POST /brief-assets/:id/regenerate` | body `{notes}` → asset `pending` |
| `POST /brief-assets/:id/promote-to-post` | copy media → Firebase Storage, `INSERT social_posts`, set `promoted_to_post_id`; existing publisher takes over |

**Operator (service-token) endpoints**
| Method + path | Purpose |
|---|---|
| `GET /briefs?status=queued` | operator polls for work (reuses list) |
| `POST /briefs/:id/refined` | body `{refined_brief, estimated_cost_credits, asset_stubs[]}` → creates `social_brief_assets` (status `pending`), brief → `awaiting_cost_approval` |
| `POST /briefs/:id/status` | operator status transitions (`refining`, `generating`, `complete`, `failed` + error) |
| `POST /brief-assets/:id/result` | body `{higgs_model, higgs_job_id, result_url, scenes?, cost_credits, critic_verdict}` → asset `needs_review` |

All writes mirror to Firestore. The service token authenticates as an admin identity (no separate role needed); scope/limit it where feasible (§9).

## 7. Frontend (`SocialManager.tsx`)

Add a **"Briefs"** entry to the existing `<Tabs>` alongside Posts/Analytics. New components:
- **`BriefForm`** — free-text prompt + platforms (multi), aspect ratios (multi, `9:16`/`1:1`/`16:9`), asset types, A/B count, **audience persona dropdown** (persona slugs), logo toggle, reference upload-or-URL. Research-agent mode shown disabled ("Coming soon"). Submit → `queued`.
- **`BriefList`** — briefs grouped by status (Queued / Awaiting cost / Generating / Complete), with the cost-approval CTA surfaced on `awaiting_cost_approval`.
- **`BriefDetail`** — asset grid; each asset shows the media, the **critic verdict** (pass/flag/reject + per-check reasons) prominently, and **Approve / Regenerate / Reject**; approved assets show **Promote to post**. Path-B assets show the stitched master with an expandable per-scene breakdown (`scenes` JSONB, read-only).
- Realtime via `onSnapshot` on the Firestore mirror.

## 8. Operator skill — `kidsnovel-brief-refiner`

New project skill that the operator runs. Responsibilities:
1. `brief_io.py get-queued` → fetch `queued` briefs via the admin API (authed by the local service token).
2. Refine: compose `kidsnovel-copy` (voice) + `kidsnovel-asset` (model picker, brand overlay) + `kidsnovel-campaign` (slate schema). Decide Path-A vs Path-B per asset. Draft slate rows in the **Sheet** (scratch). Estimate cost (`higgsfield generate cost`). `brief_io.py push-refined` → `awaiting_cost_approval`.
3. After human cost-approval (poll status), **generate on the paid CLI**: images + Path-A directly; Path-B via `kidsnovel-video-storyboard` → keyframes (`kidsnovel-asset`) → img2vid → `kidsnovel-narration` (ElevenLabs) → `kidsnovel-video-stitcher` (ffmpeg, local). Run `kidsnovel-asset-critic` per finished asset.
4. `brief_io.py push-result` per asset (result URL, job id, cost, critic verdict, Path-B `scenes`). Handle `regenerate` by re-fetching `pending` assets with notes.

**`brief_io.py`** (sibling to `slate_io.py`): `get-queued`, `push-refined`, `push-result`, `set-status`. Reads the admin API base URL + service token from a local `.config.json` (gitignored). Uses the same silent-success / small-payload conventions as `slate_io.py`.

## 9. Security

- **Admin service token (new secret):** store locally only (gitignored), never commit; document as a per-operator credential. Scope to the social endpoints if the auth layer allows; otherwise treat as a full admin token and rotate-able.
- **Higgsfield spend** gated by the explicit cost-approval step; the operator never generates before `approved`. Existing 2-retry cap on regeneration (from `kidsnovel-asset`) still applies.
- **Email policy unaffected** — no user-facing email anywhere in this flow.
- **Brand/safety rules inherited** from `kidsnovel-asset` (real-logo media, no real children, palette lock).
- Reference uploads go to Firebase Storage under a `social-briefs/<brief_id>/` prefix (admin-only read).

## 10. Reconciliation with the May plan

**Superseded:**
- *Old D1 (Sheet canonical)* → **Postgres canonical** (this spec D2). Sheet is operator scratch only.
- *Old D7 (Cloud-Run Sheets SA impersonation)* → **removed**; operator pushes to Postgres via the admin API. No Cloud Run Sheets access.
- *Old D13 (`balance` MCP cost gate)* → **`higgsfield generate cost` on the paid CLI** (the MCP is the unused free account).

**Kept:** Brief sub-tab inside `SocialManager`; `social_briefs` + `social_brief_assets`; Firestore realtime; cost-approval gate; persona-slug audience picker → UTM; promote-to-post into the existing publisher; reference upload-or-URL.

## 11. Out of scope (v1) / deferred

- Server-side autonomous worker (Phase 2) — design-compatible, not built.
- Facebook/Snapchat **publishing** (briefs can target them for specs; promotion is IG/TikTok only).
- Research-agent brief mode (stubbed "Coming soon").

## 12. Open questions

None — all keystone decisions resolved 2026-06-01.
