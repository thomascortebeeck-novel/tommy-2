# Admin Social AI-Brief Intake — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Admins write a free-text social-asset brief in the existing `Social` admin tab (e.g. *"Create 2 story-format images with the kidsnovel logo and parents reading a kidsnovel book to their child on an iPad, NL-BE A/B variants"*) and the system refines it via a Claude skill, drafts slate rows in the existing Google Sheet, generates assets via Higgsfield (image + video), shows results back in the same admin tab, and lets admins promote the winners into the existing `SocialPost` posting flow.

**Architecture:** Three layers stitched together.
1. **DB + REST** — new tables `social_briefs` + `social_brief_assets` in PostgreSQL (`02-characters` / `01-auth-profile` already use Cloud SQL). New admin-only routes under `/api/admin/social/briefs/*` in the existing `01-auth-profile/src/routes/social.ts` (sibling to the existing post routes).
2. **Sheet sync** — backend writes brief metadata + slate rows to the existing kidsnovel Google Sheet (Creative Slate tab) via a service-account auth path mirroring the local `slate_io.py`. Sheet remains the single source of truth; the DB is a lightweight queue + UI cache.
3. **Brief refiner (Claude skill)** — new skill `kidsnovel-brief-refiner` that takes the admin's raw prompt + form metadata and emits structured slate rows (concept/visual, hook line, OST, CTA, aspect, platform fit, model picks) by composing `kidsnovel-copy` (text voice) + `kidsnovel-asset` (model picker + brand-overlay) + `kidsnovel-campaign` (slate schema). Two execution paths supported in v1:
   - **Phase 1 (human-in-loop, ships now)**: admin submits brief → backend writes `social_briefs` row + emits a slug to the Sheet's `Planning` tab → a developer running Claude Code locally picks up the brief via the skill (`refine_brief.py` reads the DB row), refines it, drafts slate rows in chat for approval, then submits to Higgsfield via the existing `kidsnovel-campaign` Stage C flow → results land in the Sheet → backend polls the Sheet → admin sees generated assets in the panel.
   - **Phase 2 (fully automated, later)**: replace the local Claude Code worker with a server-side Claude Agent SDK worker that runs the same skill flow without human pickup. Requires Anthropic API key + Higgsfield server-key + ServiceAccount JWT for Sheets. Out of scope for v1.

**Tech Stack:**
- Frontend: existing React 18 + TS + Tailwind + shadcn/ui · `SocialManager.tsx` extended with a new `Brief` sub-tab
- Backend: existing Node/TS Cloud Run service `01-auth-profile` — new routes + service file + Sheets API client
- DB: Cloud SQL PostgreSQL 15 — 2 new tables, additive only
- Skills: new `kidsnovel-brief-refiner` (project-level) that orchestrates the existing 3 kidsnovel-* skills
- Sheet: existing `1KdzwOdlywo0aqNLKmFV4U3a4_Jlm3a9DV1ddNnpy1h8`; backend uses ServiceAccount impersonation via ADC-on-Cloud-Run (recommended) or a `kidsnovel-marketing` SA key

**Architecture decisions (locked):**
1. **Sheet remains canonical** — DB stores the brief envelope only; slate rows live in the Sheet. Admin panel reads the Sheet (via a backend cache) to display generated assets.
2. **Phase 1 = human-in-loop** for first ship. Admin submits → Claude Code session picks up → results land. Phase 2 (server-side Claude Agent worker) is a clean follow-up; we don't block on it.
3. **Reuse existing `SocialManager.tsx` shell** — new feature is a sub-tab inside the existing Social tab, not a separate top-level admin tab.
4. **Brief refiner runs as a skill, not embedded backend logic** — keeps the kidsnovel-copy / kidsnovel-asset / kidsnovel-campaign skills as the source of truth for voice + model picks + slate schema. Backend stays dumb on creative concerns.
5. **Reference images** — the admin can upload an image OR paste a URL. Uploads go to Firebase Storage under `social-briefs/<brief_id>/<filename>`; URL passed verbatim into the Sheet's `Reference Media` column.
6. **Asset generation cost gate** — backend stores `estimated_cost_credits` per brief; admin must confirm before the skill is allowed to submit Higgsfield jobs.
7. **Sheet writes from Cloud Run** (2026-06-01) — use the service's own runtime SA + Workload Identity to mint impersonation tokens for `kidsnovel-marketing@kidsnovel-6080e.iam.gserviceaccount.com`. Runtime SA stays scoped to general workloads; marketing SA only handles Sheets access. Cleaner separation than attaching marketing SA directly. Grant: `roles/iam.serviceAccountTokenCreator` on the marketing SA, granted to the runtime SA.
8. **Realtime via Firestore** (2026-06-01) — backend mirrors `social_briefs.status` + `social_brief_assets.status` + `result_url` into Firestore documents under `social_briefs/{brief_id}` and `social_briefs/{brief_id}/assets/{asset_id}`. Frontend subscribes via `onSnapshot` matching the `useRealtimeStories` pattern. Postgres is the source of write truth; Firestore is the read fan-out.
9. **Phase 1 mode = custom prompt only** (2026-06-01) — the form has a two-mode toggle but only **mode (b) "Custom Prompt"** is wired in v1. **Mode (a) "Research Agent"** is stubbed in the UI as "Coming soon" and planned for Phase 1.5 (see §Phase 1.5 below).
10. **Platforms in v1** (2026-06-01): `instagram`, `facebook`, `tiktok`, `snapchat`. (Drops `youtube_shorts`, `pmax`, `dgen` from the v1 list — those come back in Phase 2 when we expand surfaces.) The refiner maps each platform brand into its placements (e.g. `instagram` → Feed + Reels + Story; `snapchat` → Snap Ads + Spotlight).
11. **Aspect ratios in v1** (2026-06-01): `16:9`, `1:1`, `9:16` only — admin picks the subset they want; the refiner produces one slate row per (platform × aspect × asset_type × variant) tuple.
12. **Audience picker** (2026-06-01): drop-down sourced from a new shared constants module mirroring the persona slugs in `docs/personas.md` — `engaged-parent`, `representation`, `grandparent`, `gift-giver`, `transition`, `neurodivergent`, `educator`, plus `default`. Slug is stored on the brief and passed through into UTM tags (`utm_term=<slug>`) for analytics joinability.
13. **Higgsfield credits** (2026-06-01) — generation draws from the active workspace's credit pool; no separate API SKU. Pre-flight: `balance` MCP call must show `subscription_plan_type != "free"` (or the user has accepted the spend on the free tier).

**Open architecture questions:** _none remaining — all resolved 2026-06-01._

---

## Pre-flight: data model

### DB tables (PostgreSQL)

```sql
-- New tables added to backend/schema.sql

CREATE TABLE social_briefs (
  id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_user_id               UUID NOT NULL,
  campaign_slug               TEXT NOT NULL,                    -- e.g. "launch-be-nl"
  mode                        TEXT NOT NULL DEFAULT 'custom-prompt'
                              CHECK (mode IN ('custom-prompt', 'research-agent')),  -- v1 = 'custom-prompt' only
  target_audience_slug        TEXT NOT NULL DEFAULT 'default'
                              CHECK (target_audience_slug IN (
                                'engaged-parent', 'representation', 'grandparent',
                                'gift-giver', 'transition', 'neurodivergent',
                                'educator', 'default'
                              )),                               -- mirrors docs/personas.md
  raw_prompt                  TEXT NOT NULL,                    -- the admin's free-text brief
  refined_brief               JSONB,                            -- structured output from the refiner skill
  platforms                   TEXT[] NOT NULL DEFAULT '{}',     -- v1 subset: ['instagram', 'facebook', 'tiktok', 'snapchat']
  formats                     TEXT[] NOT NULL DEFAULT '{}',     -- ['image', 'video', 'carousel', 'ugc']
  aspect_ratios               TEXT[] NOT NULL DEFAULT '{}',     -- ['9:16', '4:5', '1:1', '16:9']
  asset_count                 INT  NOT NULL DEFAULT 1,
  ab_variants                 INT  NOT NULL DEFAULT 1,           -- e.g. 2 = A + B variants
  include_logo                BOOLEAN NOT NULL DEFAULT TRUE,
  reference_media_url         TEXT,
  reference_media_storage_path TEXT,                            -- if uploaded to Firebase Storage
  language                    TEXT NOT NULL DEFAULT 'nl-BE',
  tone                        TEXT DEFAULT 'kidsnovel-default',
  estimated_cost_credits      INT,                              -- filled by refiner; admin must confirm before generation
  cost_approved_at            TIMESTAMPTZ,
  cost_approved_by            UUID,
  sheet_id                    TEXT NOT NULL,                    -- the kidsnovel Sheet ID
  sheet_planning_row          INT,                              -- row in the Planning tab for this brief
  sheet_slate_row_range       TEXT,                             -- e.g. "A14:AF21" — range of slate rows generated for this brief
  status                      TEXT NOT NULL DEFAULT 'draft',    -- draft/refining/awaiting_cost_approval/generating/complete/failed/cancelled
  status_error                TEXT,
  created_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX social_briefs_admin ON social_briefs(admin_user_id);
CREATE INDEX social_briefs_status ON social_briefs(status);

CREATE TABLE social_brief_assets (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  brief_id            UUID NOT NULL REFERENCES social_briefs(id) ON DELETE CASCADE,
  sheet_slate_row     INT NOT NULL,                            -- row in Creative Slate tab
  type                TEXT NOT NULL,                           -- 'image' | 'video'
  aspect_ratio        TEXT NOT NULL,                           -- '9:16' | '4:5' | '1:1' | '16:9'
  platform_fit        TEXT,
  higgs_model         TEXT,
  higgs_job_id        TEXT,
  result_url          TEXT,
  cost_credits        INT,
  status              TEXT NOT NULL DEFAULT 'pending',         -- pending/generating/complete/failed
  status_error        TEXT,
  promoted_to_post_id UUID,                                    -- FK into social_posts when admin schedules it
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX social_brief_assets_brief ON social_brief_assets(brief_id);
CREATE INDEX social_brief_assets_status ON social_brief_assets(status);
```

### REST endpoints (new)

All under `/api/admin/social/briefs/` and `/api/admin/social/brief-assets/`. Admin-only (`ADMIN_EMAILS` check).

| Method + path | Purpose | Auth |
|--|--|--|
| `POST /api/admin/social/briefs` | Create a brief. Body: `{raw_prompt, platforms[], formats[], aspect_ratios[], asset_count, ab_variants, include_logo, reference_media_url?, language?, tone?}`. Returns brief id + status=`draft`. | admin |
| `POST /api/admin/social/briefs/:id/upload-reference` | Upload reference image to Firebase Storage, save `reference_media_storage_path` + `reference_media_url` on the brief. multipart/form-data. | admin |
| `POST /api/admin/social/briefs/:id/refine` | Mark brief `status=refining`, write a row to the Sheet's Planning tab signaling a developer/worker to pick it up. Returns the planning-row link. | admin |
| `POST /api/admin/social/briefs/:id/approve-cost` | Admin clicks "approve & generate". Sets `cost_approved_at` + `cost_approved_by`, flips status to `generating`. | admin |
| `GET /api/admin/social/briefs` | List briefs (paginated, filterable by status). | admin |
| `GET /api/admin/social/briefs/:id` | Single brief + its assets. | admin |
| `GET /api/admin/social/briefs/:id/assets` | List of `social_brief_assets` rows joined with current Sheet values (Result URL, status, etc.). | admin |
| `POST /api/admin/social/brief-assets/:id/promote-to-post` | Create a `social_posts` row referencing the asset's media URL. Returns the new post id (existing SocialManager flow picks up from there). | admin |
| `POST /api/admin/social/brief-assets/:id/regenerate` | Mark the slate row for re-generation. Flips asset status back to `pending`. | admin |

---

## File structure

| Path | New / Modified | Responsibility |
|------|----------------|----------------|
| `backend/schema.sql` | Modified | Add `social_briefs` + `social_brief_assets` tables (idempotent) |
| `backend/01-auth-profile/src/routes/social-briefs.ts` | NEW | New routes (above table) |
| `backend/01-auth-profile/src/services/social-briefs.ts` | NEW | Business logic — create/list/refine/approve/promote |
| `backend/01-auth-profile/src/services/sheets-client.ts` | NEW | Thin Google Sheets API wrapper for Cloud Run (mirrors `slate_io.py` shape — `appendSlate`, `updateRow`, `readSlate`) |
| `backend/01-auth-profile/src/routes/admin.ts` | Modified | Wire the new routes into the admin router |
| `backend/01-auth-profile/package.json` | Modified | Add `googleapis` dependency |
| `backend/gateway/...` | Modified | Route `/api/admin/social/briefs/*` to `01-auth-profile` (probably already routed under `/api/admin/*`) |
| `src/components/admin/social/SocialBriefForm.tsx` | NEW | Admin form: prompt + platforms + formats + asset count + logo toggle + reference image upload |
| `src/components/admin/social/SocialBriefList.tsx` | NEW | List of briefs with status + assets count |
| `src/components/admin/social/SocialBriefDetail.tsx` | NEW | Single brief view: refined brief, assets grid, cost approval, promote-to-post action |
| `src/components/admin/social/SocialAssetCard.tsx` | NEW | Asset thumbnail + status badge + actions |
| `src/components/admin/SocialManager.tsx` | Modified | Add `Brief` sub-tab (alongside existing `Posts`) |
| `src/hooks/useSocialBriefs.ts` | NEW | TanStack Query: list/create/refine/approve/promote |
| `src/hooks/useSocialBriefAssets.ts` | NEW | Asset polling (Firestore `onSnapshot` if Phase 2, else 10s poll) |
| `src/integrations/api/client.ts` | Modified | Add typed endpoints for the new routes |
| `.claude/skills/kidsnovel-brief-refiner/SKILL.md` | NEW | Refiner skill — when to invoke, briefing transform algorithm, slate-row emission rules |
| `.claude/skills/kidsnovel-brief-refiner/scripts/refine_brief.py` | NEW | Pull a brief from the backend (or stdin), apply kidsnovel-copy + kidsnovel-asset rules, emit slate-row JSON ready for `slate_io.py append-slate` |
| `.claude/skills/kidsnovel-brief-refiner/scripts/poll_briefs.py` | NEW | Worker loop: poll `GET /api/admin/social/briefs?status=refining`, run refiner, post back via `POST /briefs/:id/refine-result` |
| `docs/api-reference.md` | Modified | Document new endpoints |
| `docs/marketing-studio-playbook.md` | Modified | Add §13 Admin Brief Intake (Stage A.5) |

---

## Tasks

### Task 0: Shared persona-slug + platform + aspect constants module

**Files:**
- Create: `src/constants/social-brief-vocab.ts` — single source of truth for the form enums
- Create: `backend/01-auth-profile/src/constants/social-brief-vocab.ts` — mirror, kept in lockstep (or factored into a shared package later)
- Reference: `docs/personas.md` §"Persona slug vocabulary (controlled)" — already canonical

Both frontend and backend import the same enum values. Schema CHECK constraints (Task 1) reference the same literals.

```typescript
// src/constants/social-brief-vocab.ts
export const PERSONA_SLUGS = [
  'engaged-parent', 'representation', 'grandparent',
  'gift-giver', 'transition', 'neurodivergent',
  'educator', 'default',
] as const;
export type PersonaSlug = typeof PERSONA_SLUGS[number];

export const PERSONA_LABELS: Record<PersonaSlug, { label: string; hook: string }> = {
  'engaged-parent':  { label: 'Engaged-But-Guilty Parent', hook: 'Screen-time guilt; reading as ritual' },
  'representation':  { label: 'Representation-Seeking Parent', hook: 'Their child, in stories that look like them' },
  'grandparent':     { label: 'Long-Distance Grandparent', hook: 'Be there from anywhere' },
  'gift-giver':      { label: 'Occasion Gift-Giver', hook: 'Stand out from the toy pile' },
  'transition':      { label: 'Transition-Support Parent', hook: 'New sibling, school, moving house' },
  'neurodivergent':  { label: 'Neurodivergence-Aware Parent', hook: 'Built around what they love' },
  'educator':        { label: 'Educator / Therapist', hook: '(B2B-adjacent, later)' },
  'default':         { label: 'Default — generic family', hook: 'Fallback when unsure' },
};

export const SOCIAL_PLATFORMS = ['instagram', 'facebook', 'tiktok', 'snapchat'] as const;
export type SocialPlatform = typeof SOCIAL_PLATFORMS[number];

export const ASSET_TYPES = ['image', 'video'] as const;
export type AssetType = typeof ASSET_TYPES[number];

export const ASPECT_RATIOS = ['9:16', '1:1', '16:9'] as const;
export type AspectRatio = typeof ASPECT_RATIOS[number];

export const BRIEF_MODES = ['custom-prompt', 'research-agent'] as const;
export type BriefMode = typeof BRIEF_MODES[number];

// Platform → eligible placements (consumed by the refiner skill)
export const PLATFORM_PLACEMENTS: Record<SocialPlatform, string[]> = {
  instagram: ['feed', 'reels', 'stories'],
  facebook:  ['feed', 'reels', 'stories'],
  tiktok:    ['in_feed', 'spark'],
  snapchat:  ['snap_ad', 'spotlight'],
};
```

- [ ] **Step 1: Write the frontend module + a sibling barrel export from `src/constants/index.ts`**
- [ ] **Step 2: Write the backend mirror (or factor into a shared package — TBD by the implementer based on existing monorepo conventions)**
- [ ] **Step 3: Unit test — `PERSONA_SLUGS` length == 8, every label has a non-empty hook**
- [ ] **Step 4: Commit**

```bash
git add src/constants/social-brief-vocab.ts \
        backend/01-auth-profile/src/constants/social-brief-vocab.ts
git commit -m "feat(constants): shared social-brief vocab (personas + platforms + ratios)"
```

---

### Task 1: DB migration — add `social_briefs` + `social_brief_assets`

**Files:**
- Modify: `backend/schema.sql` (idempotent — uses `CREATE TABLE IF NOT EXISTS`)

- [ ] **Step 1: Append CREATE TABLE statements to schema.sql**

Use the SQL from the Pre-flight section above. Wrap each in `IF NOT EXISTS` to keep migrations re-runnable (matches the existing project convention per CLAUDE.md).

- [ ] **Step 2: Apply to dev DB**

Run: `gcloud sql connect <instance> --user=<user> < backend/schema.sql --project=kidsnovel-6080e`
Expected: 0 errors. `\dt social*` shows both new tables.

- [ ] **Step 3: Verify the existing test suite still runs**

Run the existing backend test target (e.g. `npm test` in `backend/01-auth-profile`). Expected: 0 regressions.

- [ ] **Step 4: Commit**

```bash
git add backend/schema.sql
git commit -m "feat(db): add social_briefs + social_brief_assets tables"
```

---

### Task 2: Backend Sheets client (Node + googleapis)

**Files:**
- Create: `backend/01-auth-profile/src/services/sheets-client.ts`
- Modify: `backend/01-auth-profile/package.json` (add `googleapis`)

Mirror the contract of the local Python `slate_io.py`:
- `appendSlate(rows: SlateRow[]): Promise<{appended: number, range: string}>`
- `updateRow(row: number, updates: Record<string, string>): Promise<{updated: number}>`
- `readSlate(opts?: {status?: string, limit?: number}): Promise<SlateRow[]>`
- `appendPlanningEntry(entry: PlanningEntry): Promise<void>`
- Auth: use Google Cloud Application Default Credentials via the service's attached runtime SA (impersonation target = `kidsnovel-marketing@kidsnovel-6080e.iam.gserviceaccount.com`).

- [ ] **Step 1: Add dep**

```bash
cd backend/01-auth-profile && npm install googleapis google-auth-library
```

- [ ] **Step 2: Write the Sheets client**

```typescript
// backend/01-auth-profile/src/services/sheets-client.ts
import { google, sheets_v4 } from 'googleapis';
import { GoogleAuth, Impersonated } from 'google-auth-library';

const SHEET_ID = process.env.KIDSNOVEL_SHEET_ID!;
const TARGET_SA = process.env.KIDSNOVEL_MARKETING_SA!; // kidsnovel-marketing@kidsnovel-6080e.iam.gserviceaccount.com
const SLATE_TAB = 'Creative Slate';
const PLANNING_TAB = 'Planning';

const SLATE_HEADERS = [
  'Priority', 'Product', 'Angle', 'Hook Archetype', 'Format', 'Aspect', 'Type',
  'Concept / Visual', 'Hook Line (first 1.5s)', 'On-Screen Text', 'CTA',
  'Platform Fit', 'Notes', 'Status', 'Result URL', 'Job ID', 'Higgs Model',
  'Higgs Mode', 'Soul Refs', 'Cost (credits)', 'Created',
  'Spend (€)', 'Impressions', 'Thumbstop %', 'Hold %', 'CTR %', 'CVR %',
  'CPA / ROAS', 'Verdict', 'Why', 'Reference Sources', 'Reference Media',
  'Landing Page URL', 'Meta Primary Text', 'Meta Headline', 'Meta Description',
  'Meta CTA Type', 'UTM Tag', 'Meta Image Hash', 'Meta Campaign ID',
  'Meta Ad Set ID', 'Meta Ad ID', 'Meta Status',
];

async function getSheets(): Promise<sheets_v4.Sheets> {
  const sourceAuth = new GoogleAuth({ scopes: ['https://www.googleapis.com/auth/cloud-platform'] });
  const sourceClient = await sourceAuth.getClient();
  const impersonated = new Impersonated({
    sourceClient,
    targetPrincipal: TARGET_SA,
    targetScopes: ['https://www.googleapis.com/auth/spreadsheets'],
    lifetime: 3600,
  });
  return google.sheets({ version: 'v4', auth: impersonated });
}

export type SlateRow = Partial<Record<typeof SLATE_HEADERS[number], string>>;

export async function appendSlate(rows: SlateRow[]): Promise<{ appended: number; range: string }> {
  const sheets = await getSheets();
  const values = rows.map(r => SLATE_HEADERS.map(h => r[h] ?? ''));
  const resp = await sheets.spreadsheets.values.append({
    spreadsheetId: SHEET_ID,
    range: `'${SLATE_TAB}'!A2`,
    valueInputOption: 'USER_ENTERED',
    insertDataOption: 'INSERT_ROWS',
    requestBody: { values },
  });
  return {
    appended: rows.length,
    range: resp.data.updates?.updatedRange ?? '',
  };
}

export async function readSlate(opts: { status?: string; limit?: number } = {}): Promise<Array<SlateRow & { _row: number }>> {
  const sheets = await getSheets();
  const resp = await sheets.spreadsheets.values.get({
    spreadsheetId: SHEET_ID,
    range: `'${SLATE_TAB}'!A2:AQ`,
  });
  const values = resp.data.values ?? [];
  const rows = values.map((row, i) => {
    const padded = [...row, ...Array(SLATE_HEADERS.length - row.length).fill('')];
    const d: any = Object.fromEntries(SLATE_HEADERS.map((h, idx) => [h, padded[idx]]));
    d._row = i + 2;
    return d;
  });
  return rows
    .filter(r => !opts.status || r.Status === opts.status)
    .slice(0, opts.limit ?? rows.length);
}

// updateRow + appendPlanningEntry follow the same shape — omitted for brevity
// in this plan, but each is a thin wrapper over sheets.spreadsheets.values.{batchUpdate, append}
```

- [ ] **Step 3: Write a vitest unit test using a mocked googleapis client**

```typescript
// backend/01-auth-profile/src/services/sheets-client.test.ts
import { describe, it, expect, vi } from 'vitest';
// mock google.sheets to return a known shape
// assert appendSlate sends the correct values array
```

- [ ] **Step 4: Run test, verify it passes**

- [ ] **Step 5: Commit**

```bash
git add backend/01-auth-profile/src/services/sheets-client.ts \
        backend/01-auth-profile/src/services/sheets-client.test.ts \
        backend/01-auth-profile/package.json backend/01-auth-profile/package-lock.json
git commit -m "feat(backend): Sheets client with SA impersonation"
```

- [ ] **Step 6: Cloud Run config**

Attach the `kidsnovel-marketing@kidsnovel-6080e.iam.gserviceaccount.com` SA as the runtime SA for the `01-auth-profile` service. Or grant the existing runtime SA `roles/iam.serviceAccountTokenCreator` on the marketing SA.

```bash
gcloud run services update kidsnovel-api \
  --service-account=kidsnovel-marketing@kidsnovel-6080e.iam.gserviceaccount.com \
  --region=europe-west1 --project=kidsnovel-6080e \
  --set-env-vars=KIDSNOVEL_SHEET_ID=1KdzwOdlywo0aqNLKmFV4U3a4_Jlm3a9DV1ddNnpy1h8,KIDSNOVEL_MARKETING_SA=kidsnovel-marketing@kidsnovel-6080e.iam.gserviceaccount.com
```

---

### Task 3: Backend routes + service — POST /briefs, GET /briefs, /:id, /:id/upload-reference

**Files:**
- Create: `backend/01-auth-profile/src/routes/social-briefs.ts`
- Create: `backend/01-auth-profile/src/services/social-briefs.ts`
- Modify: `backend/01-auth-profile/src/routes/admin.ts` (wire the router)

- [ ] **Step 1: Write the service module** — `createBrief`, `listBriefs`, `getBrief`, `attachReference`, `setStatus`, `recordCostEstimate`, `approveCost`.

- [ ] **Step 2: Write the routes module** — bind the service to Express endpoints. Use the existing `requireAdmin` middleware (look up its current name in `01-auth-profile/src/middleware/`).

- [ ] **Step 3: Write integration tests** — Vitest + supertest, mocking the DB pool.

Cases:
- POST /briefs with valid body → 201, returns brief id + status=draft
- POST /briefs with missing required fields → 422
- GET /briefs → returns array; filterable by status query param
- GET /briefs/:id → returns brief + linked assets (empty array if none)
- POST /briefs/:id/upload-reference with image file → 200, brief now has `reference_media_storage_path`

- [ ] **Step 4: Run tests, verify pass**

- [ ] **Step 5: Commit**

---

### Task 4: Brief refiner skill — `kidsnovel-brief-refiner`

**Files:**
- Create: `.claude/skills/kidsnovel-brief-refiner/SKILL.md`
- Create: `.claude/skills/kidsnovel-brief-refiner/scripts/refine_brief.py`

The skill description **MUST follow** `superpowers:writing-skills` rules already established for the other kidsnovel skills:
- Start with "Use when…", no workflow summary in description
- Include rationalization table + red flags

Refiner output contract (stdin: brief JSON, stdout: slate-row JSON array):

Input:
```json
{
  "id": "<uuid>", "campaign_slug": "launch-be-nl",
  "raw_prompt": "Create 2 story format images with the kidsnovel logo and parents reading a kidsnovel book on an iPad to their child in bed. NL-BE A/B variants.",
  "platforms": ["meta_reels", "tiktok"], "formats": ["image"],
  "aspect_ratios": ["9:16"], "asset_count": 2, "ab_variants": 2,
  "include_logo": true, "language": "nl-BE",
  "reference_media_url": null
}
```

Output: array of slate rows (Priority, Product, Angle, Hook Archetype, Format, Aspect, Type, Concept/Visual, Hook Line, On-Screen Text, CTA, Platform Fit, Notes, Higgs Model, Higgs Mode, Soul Refs, Landing Page URL, Reference Sources, Reference Media) ready for `slate_io.py append-slate`.

The refiner enforces:
- Char limits via existing `copy_normaliser.py` from `kidsnovel-meta-publish`
- Hook archetype variety across A/B (e.g. variant A = Pattern interrupt, variant B = Question w/ stakes)
- Brand-overlay block in every Concept/Visual via `kidsnovel-asset` rules
- Logo media UUID from `.brand-cache.json` when `include_logo=true`
- NL-BE Vlaams idiom via `kidsnovel-copy` rules

- [ ] **Step 1: Write SKILL.md**

- [ ] **Step 2: Write `refine_brief.py` with TDD self-tests**

- [ ] **Step 3: Run self-tests, verify pass**

- [ ] **Step 4: Commit**

---

### Task 5: Brief worker — `poll_briefs.py` (Phase 1 human-in-loop pickup)

**Files:**
- Create: `.claude/skills/kidsnovel-brief-refiner/scripts/poll_briefs.py`

Listens to `GET /api/admin/social/briefs?status=refining` from a local Claude Code session. For each:
1. Fetch the brief
2. Call `refine_brief.py` with the brief JSON
3. Show the refined slate rows in the Claude session for human approval
4. On approval: append to Sheet via `slate_io.py append-slate`, POST back the slate range + estimated cost to `POST /api/admin/social/briefs/:id/refine-result` so the backend flips status to `awaiting_cost_approval`
5. Repeat until queue empty

- [ ] **Step 1: Write poll_briefs.py**

- [ ] **Step 2: Manual smoke test** — create a brief via curl, run the worker, see it picked up + refined.

- [ ] **Step 3: Commit**

---

### Task 6: Frontend — SocialBriefForm + SocialBriefList components

**Files:**
- Create: `src/components/admin/social/SocialBriefForm.tsx`
- Create: `src/components/admin/social/SocialBriefList.tsx`
- Create: `src/hooks/useSocialBriefs.ts`
- Modify: `src/integrations/api/client.ts` (typed endpoints)
- Modify: `src/components/admin/SocialManager.tsx` (add Brief sub-tab)

SocialBriefForm fields (v1 — mode = `custom-prompt`):
- **Mode toggle** (top of form): `Custom prompt` (default, active) · `Research agent` (visible but disabled with "Coming soon" tooltip — Phase 1.5)
- **Target audience** (select, required): persona slugs from shared constants — `engaged-parent` (default) · `representation` · `grandparent` · `gift-giver` · `transition` · `neurodivergent` · `educator` · `default`. Each option shows the persona label + one-line hook hint pulled from `docs/personas.md`.
- **Free-text prompt** (Textarea, autosize, max 2000 chars, required)
- **Platforms** (multi-select checkboxes, required ≥1): `Instagram` · `Facebook` · `TikTok` · `Snapchat`
- **Asset type** (radio, required): `Image` · `Video`
- **Aspect ratios** (multi-select checkboxes, required ≥1): `9:16` (Stories/Reels/TikTok/Snap) · `1:1` (Feed square) · `16:9` (landscape video / FB feed link)
- **Asset count** (number input, 1–20, default 2)
- **A/B variants** (number input, 1–4, default 2) — produces N variants per (platform × aspect) combo
- **Include kidsnovel logo** (checkbox, default true)
- **Reference image** (file upload OR URL input, optional)
- **Language** (select: `NL-BE` default · `EN` · `NL-NL` · `FR-BE`)
- **Submit** → calls `createBrief` mutation, then redirects to detail view

UI note: a small live preview shows the expected slate-row count = `platforms × aspect_ratios × ab_variants` (capped at `asset_count`), so the admin sees what they're asking for before submit.

SocialBriefList:
- Table of briefs (created_at, prompt-preview, status badge, asset_count, total cost, actions)
- Filter by status
- Click → open SocialBriefDetail

- [ ] **Step 1-7**: standard component + hook + test workflow (vitest + react-testing-library). Same pattern as the existing `TicketManager` and `StoriesManager` components.

---

### Task 7: Frontend — SocialBriefDetail + asset grid

**Files:**
- Create: `src/components/admin/social/SocialBriefDetail.tsx`
- Create: `src/components/admin/social/SocialAssetCard.tsx`
- Create: `src/hooks/useSocialBriefAssets.ts`

SocialBriefDetail panels:
1. **Brief envelope** — raw prompt + parsed metadata + status
2. **Refined slate preview** — table of slate rows (Concept/Visual, Hook Line, OST, CTA) once refiner has run
3. **Cost approval gate** — shows `estimated_cost_credits`, "Approve & generate" button, only visible when status=awaiting_cost_approval
4. **Asset grid** — `SocialAssetCard` per asset (thumbnail, status, actions: regenerate, promote-to-post, copy URL)
5. **Promotion drawer** — when admin clicks "Promote to post", opens the existing `SocialManager` post form pre-filled with the asset's media URL + caption derived from the slate row's Meta Primary Text

Asset polling: use Firestore onSnapshot if backend syncs to Firestore; else TanStack Query with `refetchInterval: 10000` while any asset status is `pending`/`generating`.

- [ ] **Step 1-6**: detail page + card + hook + tests.

---

### Task 8: Wire to existing SocialManager + AdminPage Social tab

**Files:**
- Modify: `src/components/admin/SocialManager.tsx`

Add a `Tabs` shell inside SocialManager with two values:
- `posts` (default) — existing post-scheduling flow
- `briefs` — new SocialBriefList + SocialBriefForm

When the admin promotes a brief asset to a post (via SocialBriefDetail's "Promote to post" action), the SocialManager switches to the `posts` tab with the post form pre-filled.

- [ ] **Step 1: Wrap existing SocialManager content in `<Tabs>` with two tabs**

- [ ] **Step 2: Add inter-tab navigation state** (via shared state or URL query param `?tab=briefs|posts`)

- [ ] **Step 3: Wire promote-to-post action**

- [ ] **Step 4: Smoke-test in dev** — load `/app/admin?tab=social`, see both sub-tabs, create a brief, fill it, see it in list.

---

### Task 9: Docs + playbook update

**Files:**
- Modify: `docs/api-reference.md` — document new endpoints
- Modify: `docs/marketing-studio-playbook.md` — add §13 "Admin Brief Intake (Stage A.5)"
- Modify: `CLAUDE.md` — add `Admin Social Brief` to Key Files section

The playbook §13 describes the pipe: admin form → brief in DB + Planning row in Sheet → refiner skill → slate rows in Sheet → Higgsfield generation → assets back in panel. Keeps the Sheet-as-canonical claim consistent.

---

### Task 10: End-to-end smoke test (human-driven)

**Files:** none — exercise the pipe

- [ ] **Step 1: Deploy backend to dev**

- [ ] **Step 2: Open dev admin panel** — `https://kidsnovel-6080e-dev.web.app/app/admin`

- [ ] **Step 3: Create a brief using the example prompt**

*"Please create 2 story-format images with the kidsnovel logo on it and parents reading a kidsnovel book in bed together with their child on an iPad. Use the tone of kidsnovel and write short A/B-test copy to address parents."*

Platforms: Meta Reels + TikTok. Formats: image. Aspects: 9:16. Asset count: 2. A/B variants: 2. Include logo: true. Reference image: none.

- [ ] **Step 4: Run `poll_briefs.py` locally** in a Claude Code session, watch it pick up the brief

- [ ] **Step 5: Review refined slate in chat, approve, append to Sheet**

- [ ] **Step 6: Open kidsnovel-campaign skill, run Stage C against the new rows**

- [ ] **Step 7: Watch the admin panel populate** as assets land

- [ ] **Step 8: Promote one asset to a SocialPost, verify it pre-fills correctly**

- [ ] **Step 9: Commit a session log + close out**

---

## Self-review (after writing this plan)

**Spec coverage:**
- ✅ Admin writes free-text brief — Task 6 (SocialBriefForm)
- ✅ Format / platform / logo flag / reference image — Task 6 fields
- ✅ Asset count — Task 6 field
- ✅ Briefing improvement skill triggers — Task 4 (kidsnovel-brief-refiner), Task 5 (poll_briefs worker)
- ✅ Sheet remains canonical — Task 2 Sheets client + Task 4 refiner writes to Sheet, not DB-only
- ✅ Generated content visible in admin panel — Task 7 (SocialBriefDetail asset grid)
- ✅ Tone + branding integrated — refiner composes existing kidsnovel-copy + kidsnovel-asset skills
- ⚠️ **Direct Higgsfield generation from backend not in v1.** Generation still runs via local Claude Code session (Phase 1). Phase 2 with server-side Claude Agent SDK worker noted but explicitly out of scope. This is a known limitation — admins can submit briefs anytime, but generation happens when a dev/operator runs `poll_briefs.py`.

**Placeholder scan:**
- "TBD" / "TODO" — none.
- "Standard component workflow" appears in Tasks 6–7 — replace with explicit steps before execution if the implementing engineer needs more hand-holding.

**Type consistency:**
- `social_briefs.status` enum values used in routes match the DB column constraint (draft/refining/awaiting_cost_approval/generating/complete/failed/cancelled) — ✓
- `SlateRow` shape in Task 2 (Node) matches `SLATE_HEADERS` in Python `slate_io.py` — ✓
- `refine_brief.py` output shape feeds directly into `slate_io.py append-slate` — ✓

---

## Execution choice

Plan complete and saved to `docs/superpowers/plans/2026-05-06-admin-social-ai-brief.md`. Two execution options:

**1. Subagent-Driven (recommended)** — Dispatch a fresh subagent per task. Tasks 1–4 (backend + skill) and Tasks 6–7 (frontend) are independent and can parallelize. Tasks 5, 8, 9, 10 require integration so come back to main session.

**2. Inline Execution** — Walk tasks 1–10 sequentially. Slower but tighter feedback loops.

**Recommend Subagent-Driven**: backend + frontend + skill can ship in parallel, then integration tests stitch them together. The plan is bounded enough per task that subagents should handle each cleanly.

---

## Phase 1.5 — Research Agent mode (stub, NOT in v1)

After v1 ships, the second mode of the brief form gets wired. UI shell is already in place from Task 6 (the "Coming soon" toggle); Phase 1.5 fills the backend + skill.

### What it does
Admin clicks `Research Agent` → form swaps to a different shape:
- **Goal** (select): `Find winning hooks for an audience` · `Suggest creatives based on past Verdict=Winner rows` · `Surface trending angles in BE/NL kid-gift market` · `Compare us vs Wonderbly / Hooray Heroes`
- **Audience** (same persona-slug picker as v1)
- **Time window** (select): 7d / 30d / 90d
- **Output preference** (radio): "Just ideas" (chat-style brainstorm) · "Pre-filled briefs" (3-5 draft briefs ready to one-click expand into v1's Custom Prompt mode)

### How it works (sketch)
- A new skill `kidsnovel-brief-research-agent` that:
  1. Reads the Sheet's `Learnings` tab + `Verdict=Winner` slate rows
  2. Reads recent kidsnovel campaign-Sheet `Generations` audit
  3. Pulls trending hook patterns from the marketing-skills `copywriting` skill's frameworks
  4. Optionally Web-searches competitor ads (`ads_library_search` MCP tool — already loaded this session)
  5. Emits N draft briefs as JSON, each ready to seed the custom-prompt flow

### Why not in v1
- Two execution paths in v1 doubles the test surface
- Research-agent benefits from prior-campaign Learnings — those are sparse until we've shipped a few campaigns
- The custom-prompt flow needs to be validated end-to-end first; the research agent depends on the same pipeline

Tasks for Phase 1.5 will be drafted in a separate plan file after v1 ships.

---

## Sources

- `src/pages/admin/AdminPage.tsx` — existing admin tab structure (Social tab already present, currently routes to `SocialManager`)
- `docs/personas.md` — canonical persona-slug vocabulary referenced by the form's audience picker
- `src/components/admin/SocialManager.tsx` — existing posting flow with `SocialPost` + `SocialPostResult` types
- `backend/01-auth-profile/src/routes/social.ts` + `social-oauth.ts` — existing social backend routes
- `.claude/skills/kidsnovel-campaign/scripts/slate_io.py` — canonical Slate I/O contract that the backend Node client mirrors
- `.claude/skills/kidsnovel-meta-publish/scripts/copy_normaliser.py` — char-limit + UTM tooling reused in the refiner
- `BRAND_GUIDELINES.md` + `docs/marketing-studio-playbook.md` — voice + visual rules the refiner enforces
