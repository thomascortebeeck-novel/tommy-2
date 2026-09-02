# Admin Social Pipeline Cockpit — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Surface the AI content pipeline's human-in-the-loop steps (brief → refine → cost-approve → generate → critic review → promote → publish) inside the existing admin **Social** tab, driven by a local Claude Code "operator" using the paid Higgsfield CLI.

**Architecture:** Postgres is the source of truth; the backend mirrors brief/asset state into Firestore for realtime panel updates; the operator (Claude Code) pulls queued briefs over an authenticated API, generates with the existing kidsnovel-* skills, and pushes results back. The Google Sheet stays as the operator's private scratch only. Approved assets promote into the existing `social_posts` publisher unchanged.

**Tech Stack:** Node/TS Express (`backend/01-auth-profile`), Cloud SQL Postgres, firebase-admin Firestore, React 18 + shadcn/ui (`SocialManager.tsx`), Python operator script (`brief_io.py`), Higgsfield CLI.

**Spec:** [`docs/superpowers/specs/2026-06-01-admin-social-pipeline-design.md`](../specs/2026-06-01-admin-social-pipeline-design.md)

---

## Verification reality (read first)

This repo has **no backend/frontend unit-test harness** (backend = `tsx`/`tsc`; frontend ships with Playwright E2E only). So:
- **TS backend** tasks verify with `npm run build` (tsc typecheck) + `curl` smoke tests against a locally-run service.
- **TS frontend** tasks verify with `npm run build` + the preview tools.
- **Python** (`brief_io.py`) verifies with an inline `selftest` subcommand (mirrors the existing `scripts/storyboard.py` self-test pattern).

Do **not** scaffold vitest/jest — that's out of scope.

## File structure

**Create:**
- `src/lib/socialBriefVocab.ts` — frontend vocab constants (personas, platforms, aspect ratios, asset types, modes).
- `backend/01-auth-profile/src/lib/socialBriefVocab.ts` — backend mirror of the same constants.
- `backend/01-auth-profile/src/routes/social-briefs.ts` — all `/briefs` + `/brief-assets` routes (human + operator), table creation, promote logic. Sibling to `social.ts`.
- `src/components/admin/social/BriefForm.tsx` — create-brief form.
- `src/components/admin/social/BriefList.tsx` — briefs grouped by status.
- `src/components/admin/social/BriefDetail.tsx` — assets grid + critic verdicts + gate buttons + promote.
- `src/hooks/useRealtimeBriefs.tsx` — Firestore onSnapshot for briefs/assets.
- `.claude/skills/kidsnovel-brief-refiner/SKILL.md` — operator orchestration skill.
- `.claude/skills/kidsnovel-brief-refiner/scripts/brief_io.py` — operator API client + self-test.

**Modify:**
- `backend/shared/src/services/realtime.ts` — add brief/asset Firestore mirror functions.
- `backend/01-auth-profile/src/server.ts` — mount the new router under `/api/admin/social`.
- `src/components/admin/SocialManager.tsx` — add a "Briefs" tab.

**Note on reference uploads (plan-level refinement of spec §6):** the spec listed a backend multipart `upload-reference` endpoint. The existing publisher already uploads media **client-side** to Firebase Storage (see `SocialManager.tsx` `CreatePostDialog`). To stay consistent and avoid a backend multipart + storage-admin dependency, reference images upload **client-side** in `BriefForm`, then the resulting URL + path are sent in the `POST /briefs` body. No backend upload endpoint.

---

## Wave 0 — Shared vocab

### Task 1: Vocab constants (frontend + backend mirror)

**Files:**
- Create: `src/lib/socialBriefVocab.ts`
- Create: `backend/01-auth-profile/src/lib/socialBriefVocab.ts`

- [ ] **Step 1: Write the frontend constants**

`src/lib/socialBriefVocab.ts`:
```ts
// Single source of truth for social-brief enums. MIRROR any change in
// backend/01-auth-profile/src/lib/socialBriefVocab.ts (separate package — kept in sync by hand).

// Persona slugs — mirror docs/personas.md.
export const PERSONA_SLUGS = [
  'engaged-parent', 'representation', 'grandparent', 'gift-giver',
  'transition', 'neurodivergent', 'educator', 'default',
] as const;
export type PersonaSlug = typeof PERSONA_SLUGS[number];

export const SOCIAL_PLATFORMS = ['instagram', 'facebook', 'tiktok', 'snapchat'] as const;
export type SocialPlatform = typeof SOCIAL_PLATFORMS[number];

export const ASSET_TYPES = ['image', 'video'] as const;
export type AssetType = typeof ASSET_TYPES[number];

export const ASPECT_RATIOS = ['9:16', '1:1', '16:9'] as const;
export type AspectRatio = typeof ASPECT_RATIOS[number];

export const BRIEF_MODES = ['custom-prompt', 'research-agent'] as const;
export type BriefMode = typeof BRIEF_MODES[number];

// Brief + asset status vocab (shared with backend state machine).
export const BRIEF_STATUSES = [
  'draft', 'queued', 'refining', 'awaiting_cost_approval',
  'approved', 'generating', 'complete', 'failed', 'cancelled',
] as const;
export type BriefStatus = typeof BRIEF_STATUSES[number];

export const ASSET_STATUSES = ['pending', 'generating', 'needs_review', 'approved', 'rejected'] as const;
export type AssetStatus = typeof ASSET_STATUSES[number];

// Human-readable persona labels for the dropdown.
export const PERSONA_LABELS: Record<PersonaSlug, string> = {
  'engaged-parent': 'Engaged parent',
  'representation': 'Representation-seeking parent',
  'grandparent': 'Grandparent',
  'gift-giver': 'Gift giver',
  'transition': 'Life-transition (new sibling, school…)',
  'neurodivergent': 'Neurodivergent-child parent',
  'educator': 'Educator',
  'default': 'Default / broad',
};
```

- [ ] **Step 2: Write the backend mirror**

`backend/01-auth-profile/src/lib/socialBriefVocab.ts`:
```ts
// MIRROR of src/lib/socialBriefVocab.ts (frontend). Keep in sync by hand.
export const PERSONA_SLUGS = [
  'engaged-parent', 'representation', 'grandparent', 'gift-giver',
  'transition', 'neurodivergent', 'educator', 'default',
] as const;
export const SOCIAL_PLATFORMS = ['instagram', 'facebook', 'tiktok', 'snapchat'] as const;
export const ASSET_TYPES = ['image', 'video'] as const;
export const ASPECT_RATIOS = ['9:16', '1:1', '16:9'] as const;
export const BRIEF_MODES = ['custom-prompt', 'research-agent'] as const;
export const BRIEF_STATUSES = [
  'draft', 'queued', 'refining', 'awaiting_cost_approval',
  'approved', 'generating', 'complete', 'failed', 'cancelled',
] as const;
export const ASSET_STATUSES = ['pending', 'generating', 'needs_review', 'approved', 'rejected'] as const;

export function filterToVocab(raw: unknown, vocab: readonly string[]): string[] {
  if (!Array.isArray(raw)) return [];
  const allowed = new Set(vocab);
  return raw.map((x) => String(x).trim()).filter((x) => allowed.has(x));
}
```

- [ ] **Step 3: Typecheck both packages**

Run: `cd C:\Users\ThomasCortebeeck\kidsnovel && npm run build`
Run: `cd C:\Users\ThomasCortebeeck\kidsnovel\backend\01-auth-profile && npm run build`
Expected: both compile (no new TS errors). Constants are unused so far — that's fine.

- [ ] **Step 4: Commit**

```bash
git add src/lib/socialBriefVocab.ts backend/01-auth-profile/src/lib/socialBriefVocab.ts
git commit -m "feat(social): add shared social-brief vocab constants"
```

---

## Wave 1 — DB tables + Firestore mirror + human brief routes

### Task 2: Firestore mirror functions

**Files:**
- Modify: `backend/shared/src/services/realtime.ts`

- [ ] **Step 1: Add brief + asset mirror functions** (append to `realtime.ts`, after `deleteStoryStatus`)

```ts
// ── Social brief realtime mirror ──────────────────────────────────────
// Postgres is write-truth; these mirror display fields for the admin panel.
export async function mirrorBrief(
  briefId: string,
  data: Record<string, any>,
): Promise<void> {
  try {
    await firestore.doc(`social_briefs/${briefId}`).set(
      { ...data, updatedAt: admin.firestore.FieldValue.serverTimestamp() },
      { merge: true },
    );
  } catch (error) {
    console.error(`[Realtime] Failed to mirror social_briefs/${briefId}:`, error);
  }
}

export async function mirrorBriefAsset(
  briefId: string,
  assetId: string,
  data: Record<string, any>,
): Promise<void> {
  try {
    await firestore.doc(`social_briefs/${briefId}/assets/${assetId}`).set(
      { ...data, updatedAt: admin.firestore.FieldValue.serverTimestamp() },
      { merge: true },
    );
  } catch (error) {
    console.error(`[Realtime] Failed to mirror social_briefs/${briefId}/assets/${assetId}:`, error);
  }
}
```

- [ ] **Step 2: Verify it's exported from the shared package**

Run: `cd C:\Users\ThomasCortebeeck\kidsnovel\backend\shared && npm run build`
Expected: compiles. (If `realtime.ts` symbols are re-exported via an `index.ts` barrel, confirm `mirrorBrief`/`mirrorBriefAsset` are reachable as `@kidsnovel/shared` imports — search for how `updateStoryStatus` is exported and match it.)

- [ ] **Step 3: Commit**

```bash
git add backend/shared/src/services/realtime.ts
git commit -m "feat(social): add Firestore mirror helpers for briefs/assets"
```

### Task 3: Brief tables + create/list/get routes

**Files:**
- Create: `backend/01-auth-profile/src/routes/social-briefs.ts`
- Modify: `backend/01-auth-profile/src/server.ts`

- [ ] **Step 1: Create the router with table bootstrap + admin gate + create/list/get**

`backend/01-auth-profile/src/routes/social-briefs.ts`:
```ts
import { Router, Request, Response } from 'express';
import { query, queryOne, requireAuth } from '@kidsnovel/shared';
import { mirrorBrief, mirrorBriefAsset } from '@kidsnovel/shared';
import {
  PERSONA_SLUGS, SOCIAL_PLATFORMS, ASSET_TYPES, ASPECT_RATIOS, filterToVocab,
} from '../lib/socialBriefVocab';

const router = Router();

// Same admin allowlist as social.ts (duplicated to avoid circular import).
const ADMIN_EMAILS = new Set([
  'thomas.cortebeeck@kids-novel.com',
  'thomas.cortebeeck@streamz.be',
]);
function isAdmin(req: Request): boolean {
  return !!req.userEmail && ADMIN_EMAILS.has(req.userEmail);
}
function denyIfNotAdmin(req: Request, res: Response): boolean {
  if (!isAdmin(req)) { res.status(403).json({ error: 'Admin only' }); return true; }
  return false;
}

let tablesReady = false;
async function ensureBriefTables(): Promise<void> {
  if (tablesReady) return;
  await query(`
    CREATE TABLE IF NOT EXISTS public.social_briefs (
      id                        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      created_by_uid            TEXT NOT NULL,
      campaign_slug             TEXT NOT NULL DEFAULT 'untitled',
      mode                      TEXT NOT NULL DEFAULT 'custom-prompt',
      target_audience_slug      TEXT NOT NULL DEFAULT 'default',
      raw_prompt                TEXT NOT NULL,
      refined_brief             JSONB,
      platforms                 TEXT[] NOT NULL DEFAULT '{}',
      asset_types               TEXT[] NOT NULL DEFAULT '{}',
      aspect_ratios             TEXT[] NOT NULL DEFAULT '{}',
      ab_variants               INTEGER NOT NULL DEFAULT 1,
      include_logo              BOOLEAN NOT NULL DEFAULT TRUE,
      reference_media_url       TEXT,
      reference_media_storage_path TEXT,
      language                  TEXT NOT NULL DEFAULT 'nl-BE',
      estimated_cost_credits    INTEGER,
      cost_approved_at          TIMESTAMPTZ,
      cost_approved_by          TEXT,
      status                    TEXT NOT NULL DEFAULT 'draft',
      status_error              TEXT,
      created_at                TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at                TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  await query(`
    CREATE TABLE IF NOT EXISTS public.social_brief_assets (
      id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      brief_id            UUID NOT NULL REFERENCES public.social_briefs(id) ON DELETE CASCADE,
      asset_type          TEXT NOT NULL,
      video_path          TEXT,
      aspect_ratio        TEXT NOT NULL,
      platform_fit        TEXT,
      caption             TEXT,
      higgs_model         TEXT,
      higgs_job_id        TEXT,
      result_url          TEXT,
      scenes              JSONB,
      cost_credits        INTEGER,
      critic_verdict      JSONB,
      regenerate_notes    TEXT,
      status              TEXT NOT NULL DEFAULT 'pending',
      status_error        TEXT,
      promoted_to_post_id UUID,
      created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  await query(`CREATE INDEX IF NOT EXISTS social_briefs_status_idx ON public.social_briefs(status)`);
  await query(`CREATE INDEX IF NOT EXISTS social_brief_assets_brief_idx ON public.social_brief_assets(brief_id)`);
  tablesReady = true;
}

// Mirror a full brief row (minus heavy fields) to Firestore.
function briefMirrorPayload(b: any) {
  return {
    status: b.status,
    campaignSlug: b.campaign_slug,
    estimatedCostCredits: b.estimated_cost_credits ?? null,
    costApprovedAt: b.cost_approved_at ?? null,
    statusError: b.status_error ?? null,
    createdByUid: b.created_by_uid,
  };
}

// POST /briefs — create a draft
router.post('/briefs', requireAuth, async (req: Request, res: Response) => {
  if (denyIfNotAdmin(req, res)) return;
  await ensureBriefTables();
  const b = req.body || {};
  if (!b.raw_prompt || !String(b.raw_prompt).trim()) {
    res.status(400).json({ error: 'raw_prompt is required' });
    return;
  }
  const audience = PERSONA_SLUGS.includes(b.target_audience_slug) ? b.target_audience_slug : 'default';
  const row = await queryOne(
    `INSERT INTO social_briefs
       (created_by_uid, campaign_slug, target_audience_slug, raw_prompt,
        platforms, asset_types, aspect_ratios, ab_variants, include_logo,
        reference_media_url, reference_media_storage_path, language, status)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'draft')
     RETURNING *`,
    [
      req.userId,
      String(b.campaign_slug || 'untitled'),
      audience,
      String(b.raw_prompt),
      filterToVocab(b.platforms, SOCIAL_PLATFORMS),
      filterToVocab(b.asset_types, ASSET_TYPES),
      filterToVocab(b.aspect_ratios, ASPECT_RATIOS),
      Number.isInteger(b.ab_variants) ? b.ab_variants : 1,
      b.include_logo !== false,
      b.reference_media_url || null,
      b.reference_media_storage_path || null,
      String(b.language || 'nl-BE'),
    ],
  ) as any;
  await mirrorBrief(row.id, briefMirrorPayload(row));
  res.json(row);
});

// GET /briefs — list (optional ?status=)
router.get('/briefs', requireAuth, async (req: Request, res: Response) => {
  if (denyIfNotAdmin(req, res)) return;
  await ensureBriefTables();
  const status = req.query.status ? String(req.query.status) : null;
  const rows = status
    ? await query('SELECT * FROM social_briefs WHERE status = $1 ORDER BY created_at DESC', [status])
    : await query('SELECT * FROM social_briefs ORDER BY created_at DESC');
  res.json(rows);
});

// GET /briefs/:id — brief + assets
router.get('/briefs/:id', requireAuth, async (req: Request, res: Response) => {
  if (denyIfNotAdmin(req, res)) return;
  await ensureBriefTables();
  const brief = await queryOne('SELECT * FROM social_briefs WHERE id = $1', [req.params.id]);
  if (!brief) { res.status(404).json({ error: 'Not found' }); return; }
  const assets = await query('SELECT * FROM social_brief_assets WHERE brief_id = $1 ORDER BY created_at', [req.params.id]);
  res.json({ brief, assets });
});

export default router;
export { ensureBriefTables, isAdmin, briefMirrorPayload };
```

- [ ] **Step 2: Mount the router** — `backend/01-auth-profile/src/server.ts`

Add import near the other route imports (line ~6):
```ts
import socialBriefRoutes from './routes/social-briefs';
```
Add mount AFTER the existing social routes (after line ~20, so the `/briefs` paths resolve in this router):
```ts
    app.use('/api/admin/social', socialBriefRoutes);
```

- [ ] **Step 3: Typecheck**

Run: `cd C:\Users\ThomasCortebeeck\kidsnovel\backend\01-auth-profile && npm run build`
Expected: compiles. If `mirrorBrief`/`mirrorBriefAsset` aren't exported from `@kidsnovel/shared`, fix the barrel export (Task 2 Step 2) and rebuild.

- [ ] **Step 4: Smoke test create + list** (requires the service running locally with DB + a Firebase admin ID token in `$TOKEN`)

Run: `cd C:\Users\ThomasCortebeeck\kidsnovel\backend\01-auth-profile && npm run dev` (separate shell)
Run:
```bash
curl -s -X POST http://localhost:8080/api/admin/social/briefs \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"raw_prompt":"2 story-format images, parents reading kidsnovel on iPad, NL-BE A/B","platforms":["instagram","tiktok"],"asset_types":["image"],"aspect_ratios":["9:16","1:1"],"ab_variants":2,"target_audience_slug":"engaged-parent"}'
```
Expected: JSON brief with `"status":"draft"` and a UUID `id`.
Run: `curl -s http://localhost:8080/api/admin/social/briefs -H "Authorization: Bearer $TOKEN"`
Expected: array containing the new brief.

> If you cannot mint an admin ID token locally, defer the curl check to the dev deploy and rely on the typecheck for this task. Note that in the task's commit message.

- [ ] **Step 5: Commit**

```bash
git add backend/01-auth-profile/src/routes/social-briefs.ts backend/01-auth-profile/src/server.ts
git commit -m "feat(social): brief tables + create/list/get routes"
```

### Task 4: Brief lifecycle routes (submit, cancel, approve-cost)

**Files:**
- Modify: `backend/01-auth-profile/src/routes/social-briefs.ts`

- [ ] **Step 1: Add lifecycle routes** (insert before `export default router;`)

```ts
// Helper: transition status, reload, mirror.
async function setBriefStatus(id: string, status: string, extra: Record<string, any> = {}) {
  const sets = ['status = $2', 'updated_at = now()'];
  const params: any[] = [id, status];
  let i = 3;
  for (const [k, v] of Object.entries(extra)) { sets.push(`${k} = $${i++}`); params.push(v); }
  const row = await queryOne(
    `UPDATE social_briefs SET ${sets.join(', ')} WHERE id = $1 RETURNING *`, params,
  ) as any;
  if (row) await mirrorBrief(row.id, briefMirrorPayload(row));
  return row;
}

// PATCH /briefs/:id — edit a draft only
router.patch('/briefs/:id', requireAuth, async (req: Request, res: Response) => {
  if (denyIfNotAdmin(req, res)) return;
  await ensureBriefTables();
  const existing = await queryOne('SELECT status FROM social_briefs WHERE id = $1', [req.params.id]) as any;
  if (!existing) { res.status(404).json({ error: 'Not found' }); return; }
  if (existing.status !== 'draft') { res.status(409).json({ error: 'Only draft briefs are editable' }); return; }
  const b = req.body || {};
  const row = await queryOne(
    `UPDATE social_briefs SET
       campaign_slug = COALESCE($2, campaign_slug),
       raw_prompt = COALESCE($3, raw_prompt),
       target_audience_slug = COALESCE($4, target_audience_slug),
       platforms = COALESCE($5, platforms),
       asset_types = COALESCE($6, asset_types),
       aspect_ratios = COALESCE($7, aspect_ratios),
       ab_variants = COALESCE($8, ab_variants),
       include_logo = COALESCE($9, include_logo),
       reference_media_url = COALESCE($10, reference_media_url),
       reference_media_storage_path = COALESCE($11, reference_media_storage_path),
       updated_at = now()
     WHERE id = $1 RETURNING *`,
    [req.params.id, b.campaign_slug ?? null, b.raw_prompt ?? null, b.target_audience_slug ?? null,
     b.platforms ?? null, b.asset_types ?? null, b.aspect_ratios ?? null, b.ab_variants ?? null,
     b.include_logo ?? null, b.reference_media_url ?? null, b.reference_media_storage_path ?? null],
  ) as any;
  await mirrorBrief(row.id, briefMirrorPayload(row));
  res.json(row);
});

// POST /briefs/:id/submit — draft -> queued
router.post('/briefs/:id/submit', requireAuth, async (req: Request, res: Response) => {
  if (denyIfNotAdmin(req, res)) return;
  await ensureBriefTables();
  const row = await setBriefStatus(req.params.id, 'queued');
  if (!row) { res.status(404).json({ error: 'Not found' }); return; }
  res.json(row);
});

// POST /briefs/:id/cancel
router.post('/briefs/:id/cancel', requireAuth, async (req: Request, res: Response) => {
  if (denyIfNotAdmin(req, res)) return;
  await ensureBriefTables();
  const row = await setBriefStatus(req.params.id, 'cancelled');
  if (!row) { res.status(404).json({ error: 'Not found' }); return; }
  res.json(row);
});

// POST /briefs/:id/approve-cost — awaiting_cost_approval -> approved
router.post('/briefs/:id/approve-cost', requireAuth, async (req: Request, res: Response) => {
  if (denyIfNotAdmin(req, res)) return;
  await ensureBriefTables();
  const existing = await queryOne('SELECT status FROM social_briefs WHERE id = $1', [req.params.id]) as any;
  if (!existing) { res.status(404).json({ error: 'Not found' }); return; }
  if (existing.status !== 'awaiting_cost_approval') {
    res.status(409).json({ error: `Cannot approve cost from status ${existing.status}` });
    return;
  }
  const row = await setBriefStatus(req.params.id, 'approved', {
    cost_approved_at: new Date().toISOString(),
    cost_approved_by: req.userId,
  });
  res.json(row);
});
```

- [ ] **Step 2: Export the helper** — change the final export line to also export `setBriefStatus`:
```ts
export { ensureBriefTables, isAdmin, briefMirrorPayload, setBriefStatus };
```

- [ ] **Step 3: Typecheck**

Run: `cd C:\Users\ThomasCortebeeck\kidsnovel\backend\01-auth-profile && npm run build`
Expected: compiles.

- [ ] **Step 4: Smoke test the lifecycle** (with `$TOKEN` + a `$BRIEF` id from Task 3)
```bash
curl -s -X POST http://localhost:8080/api/admin/social/briefs/$BRIEF/submit -H "Authorization: Bearer $TOKEN"
```
Expected: brief with `"status":"queued"`.

- [ ] **Step 5: Commit**

```bash
git add backend/01-auth-profile/src/routes/social-briefs.ts
git commit -m "feat(social): brief lifecycle routes (submit/cancel/approve-cost)"
```

---

## Wave 2 — Operator endpoints + operator auth

### Task 5: Operator-token middleware + operator endpoints

**Files:**
- Modify: `backend/01-auth-profile/src/routes/social-briefs.ts`

- [ ] **Step 1: Add the operator-auth middleware** (after `denyIfNotAdmin`)

```ts
// Operator auth: accept a static operator token (local Claude Code worker) OR
// a valid admin Firebase token. The operator token is a shared secret in the
// SOCIAL_OPERATOR_TOKEN env var (set on Cloud Run + stored locally for brief_io.py).
import { requireAuth as _requireAuth } from '@kidsnovel/shared'; // already imported above; keep single import in practice
async function requireOperatorOrAdmin(req: Request, res: Response, next: Function) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice('Bearer '.length) : '';
  const operatorToken = process.env.SOCIAL_OPERATOR_TOKEN;
  if (operatorToken && token && token === operatorToken) {
    (req as any).isOperator = true;
    return next();
  }
  // Fall back to admin Firebase auth.
  return requireAuth(req, res, () => {
    if (!isAdmin(req)) { res.status(403).json({ error: 'Operator or admin only' }); return; }
    next();
  });
}
```
> Remove the duplicate `import { requireAuth as _requireAuth }` line — `requireAuth` is already imported at the top of the file. It is shown here only to make the dependency explicit; do not add a second import.

- [ ] **Step 2: Add operator endpoints** (before `export default router;`)

```ts
// GET /operator/briefs — work queue for the operator: briefs needing refine or
// generation, plus their assets. Operator-auth.
router.get('/operator/briefs', requireOperatorOrAdmin, async (_req: Request, res: Response) => {
  await ensureBriefTables();
  const briefs = await query(
    `SELECT * FROM social_briefs WHERE status IN ('queued','approved','generating') ORDER BY created_at`,
  ) as any[];
  const ids = briefs.map((b) => b.id);
  const assets = ids.length
    ? await query('SELECT * FROM social_brief_assets WHERE brief_id = ANY($1::uuid[]) ORDER BY created_at', [ids])
    : [];
  res.json({ briefs, assets });
});

// POST /briefs/:id/refined — operator pushes refined plan + cost + asset stubs.
// brief: refining/queued -> awaiting_cost_approval. Creates pending asset rows.
router.post('/briefs/:id/refined', requireOperatorOrAdmin, async (req: Request, res: Response) => {
  await ensureBriefTables();
  const { refined_brief, estimated_cost_credits, asset_stubs } = req.body || {};
  const brief = await queryOne('SELECT id FROM social_briefs WHERE id = $1', [req.params.id]) as any;
  if (!brief) { res.status(404).json({ error: 'Not found' }); return; }
  for (const a of (Array.isArray(asset_stubs) ? asset_stubs : [])) {
    const asset = await queryOne(
      `INSERT INTO social_brief_assets
         (brief_id, asset_type, video_path, aspect_ratio, platform_fit, caption, higgs_model, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,'pending') RETURNING *`,
      [req.params.id, a.asset_type, a.video_path || null, a.aspect_ratio,
       a.platform_fit || null, a.caption || null, a.higgs_model || null],
    ) as any;
    await mirrorBriefAsset(req.params.id, asset.id, { status: 'pending', assetType: asset.asset_type, aspectRatio: asset.aspect_ratio, platformFit: asset.platform_fit });
  }
  const row = await queryOne(
    `UPDATE social_briefs SET refined_brief = $2, estimated_cost_credits = $3,
       status = 'awaiting_cost_approval', updated_at = now() WHERE id = $1 RETURNING *`,
    [req.params.id, refined_brief ? JSON.stringify(refined_brief) : null,
     Number.isInteger(estimated_cost_credits) ? estimated_cost_credits : null],
  ) as any;
  await mirrorBrief(row.id, briefMirrorPayload(row));
  res.json(row);
});

// POST /briefs/:id/status — operator status transition (refining/generating/complete/failed).
router.post('/briefs/:id/status', requireOperatorOrAdmin, async (req: Request, res: Response) => {
  await ensureBriefTables();
  const { status, status_error } = req.body || {};
  const allowed = new Set(['refining', 'generating', 'complete', 'failed']);
  if (!allowed.has(status)) { res.status(400).json({ error: 'Invalid status' }); return; }
  const row = await setBriefStatus(req.params.id, status, status_error ? { status_error } : {});
  if (!row) { res.status(404).json({ error: 'Not found' }); return; }
  res.json(row);
});

// POST /brief-assets/:id/result — operator pushes a finished asset.
router.post('/brief-assets/:id/result', requireOperatorOrAdmin, async (req: Request, res: Response) => {
  await ensureBriefTables();
  const b = req.body || {};
  const row = await queryOne(
    `UPDATE social_brief_assets SET
       higgs_model = COALESCE($2, higgs_model),
       higgs_job_id = COALESCE($3, higgs_job_id),
       result_url = COALESCE($4, result_url),
       scenes = COALESCE($5, scenes),
       cost_credits = COALESCE($6, cost_credits),
       critic_verdict = COALESCE($7, critic_verdict),
       caption = COALESCE($8, caption),
       status = 'needs_review', status_error = NULL, updated_at = now()
     WHERE id = $1 RETURNING *`,
    [req.params.id, b.higgs_model ?? null, b.higgs_job_id ?? null, b.result_url ?? null,
     b.scenes ? JSON.stringify(b.scenes) : null, Number.isInteger(b.cost_credits) ? b.cost_credits : null,
     b.critic_verdict ? JSON.stringify(b.critic_verdict) : null, b.caption ?? null],
  ) as any;
  if (!row) { res.status(404).json({ error: 'Not found' }); return; }
  await mirrorBriefAsset(row.brief_id, row.id, {
    status: 'needs_review', resultUrl: row.result_url, criticVerdict: row.critic_verdict,
    costCredits: row.cost_credits, higgsJobId: row.higgs_job_id,
  });
  res.json(row);
});
```

- [ ] **Step 3: Typecheck**

Run: `cd C:\Users\ThomasCortebeeck\kidsnovel\backend\01-auth-profile && npm run build`
Expected: compiles.

- [ ] **Step 4: Smoke test with the operator token** (set `SOCIAL_OPERATOR_TOKEN=dev-operator-secret` in the dev shell first)
```bash
curl -s http://localhost:8080/api/admin/social/operator/briefs -H "Authorization: Bearer dev-operator-secret"
```
Expected: `{"briefs":[...queued...],"assets":[]}`. A wrong token should 403.

- [ ] **Step 5: Commit**

```bash
git add backend/01-auth-profile/src/routes/social-briefs.ts
git commit -m "feat(social): operator-token auth + operator brief/asset endpoints"
```

---

## Wave 3 — Human review gates + promote-to-post

### Task 6: Asset review gates (approve / reject / regenerate)

**Files:**
- Modify: `backend/01-auth-profile/src/routes/social-briefs.ts`

- [ ] **Step 1: Add gate routes** (before `export default router;`)

```ts
async function setAssetStatus(id: string, status: string, extra: Record<string, any> = {}) {
  const sets = ['status = $2', 'updated_at = now()'];
  const params: any[] = [id, status];
  let i = 3;
  for (const [k, v] of Object.entries(extra)) { sets.push(`${k} = $${i++}`); params.push(v); }
  const row = await queryOne(
    `UPDATE social_brief_assets SET ${sets.join(', ')} WHERE id = $1 RETURNING *`, params,
  ) as any;
  if (row) await mirrorBriefAsset(row.brief_id, row.id, { status: row.status });
  return row;
}

router.post('/brief-assets/:id/approve', requireAuth, async (req: Request, res: Response) => {
  if (denyIfNotAdmin(req, res)) return;
  await ensureBriefTables();
  const row = await setAssetStatus(req.params.id, 'approved');
  if (!row) { res.status(404).json({ error: 'Not found' }); return; }
  res.json(row);
});

router.post('/brief-assets/:id/reject', requireAuth, async (req: Request, res: Response) => {
  if (denyIfNotAdmin(req, res)) return;
  await ensureBriefTables();
  const row = await setAssetStatus(req.params.id, 'rejected');
  if (!row) { res.status(404).json({ error: 'Not found' }); return; }
  res.json(row);
});

// regenerate -> back to pending with notes so the operator re-picks it up.
router.post('/brief-assets/:id/regenerate', requireAuth, async (req: Request, res: Response) => {
  if (denyIfNotAdmin(req, res)) return;
  await ensureBriefTables();
  const notes = (req.body && req.body.notes) ? String(req.body.notes) : null;
  const row = await setAssetStatus(req.params.id, 'pending', { regenerate_notes: notes, result_url: null, critic_verdict: null });
  if (!row) { res.status(404).json({ error: 'Not found' }); return; }
  res.json(row);
});
```

- [ ] **Step 2: Typecheck + commit**

Run: `cd C:\Users\ThomasCortebeeck\kidsnovel\backend\01-auth-profile && npm run build`
Expected: compiles.
```bash
git add backend/01-auth-profile/src/routes/social-briefs.ts
git commit -m "feat(social): asset review gates (approve/reject/regenerate)"
```

### Task 7: Promote-to-post

**Files:**
- Modify: `backend/01-auth-profile/src/routes/social-briefs.ts`

> **v1 media handling (plan decision):** the asset's `result_url` is a public Higgsfield CDN URL. Promote passes it directly as `social_posts.media_url` (no re-hosting). Re-hosting to Firebase Storage for long-term durability is a documented follow-up, not v1.

- [ ] **Step 1: Add platform mapping + promote route** (before `export default router;`)

```ts
// Map brief platforms (instagram/facebook/tiktok/snapchat) + asset shape to the
// publisher's platform keys (instagram_feed/instagram_reel/tiktok). FB/Snap are
// dropped at promote in v1 (publisher does not support them).
function publisherPlatforms(briefPlatforms: string[], assetType: string, aspect: string): string[] {
  const out = new Set<string>();
  for (const p of briefPlatforms) {
    if (p === 'instagram') {
      if (assetType === 'video' && aspect === '9:16') out.add('instagram_reel');
      else out.add('instagram_feed');
    } else if (p === 'tiktok') {
      if (assetType === 'video') out.add('tiktok');
    }
    // facebook, snapchat: no publisher target in v1.
  }
  return [...out];
}

// POST /brief-assets/:id/promote-to-post
router.post('/brief-assets/:id/promote-to-post', requireAuth, async (req: Request, res: Response) => {
  if (denyIfNotAdmin(req, res)) return;
  await ensureBriefTables();
  const asset = await queryOne('SELECT * FROM social_brief_assets WHERE id = $1', [req.params.id]) as any;
  if (!asset) { res.status(404).json({ error: 'Not found' }); return; }
  if (asset.status !== 'approved') { res.status(409).json({ error: 'Asset must be approved before promoting' }); return; }
  if (!asset.result_url) { res.status(409).json({ error: 'Asset has no result_url' }); return; }
  if (asset.promoted_to_post_id) { res.status(409).json({ error: 'Already promoted' }); return; }
  const brief = await queryOne('SELECT * FROM social_briefs WHERE id = $1', [asset.brief_id]) as any;
  const platforms = publisherPlatforms(brief?.platforms || [], asset.asset_type, asset.aspect_ratio);
  if (platforms.length === 0) {
    res.status(422).json({ error: 'No supported publisher platform for this asset (v1 = IG/TikTok only)' });
    return;
  }
  const post = await queryOne(
    `INSERT INTO social_posts (title, caption, media_url, media_path, media_type, platforms, status, created_by)
     VALUES ($1,$2,$3,NULL,$4,$5,'draft',$6) RETURNING id`,
    [`${brief?.campaign_slug || 'brief'} · ${asset.id.slice(0, 8)}`,
     asset.caption || '', asset.result_url, asset.asset_type, platforms, req.userId],
  ) as any;
  const row = await queryOne(
    `UPDATE social_brief_assets SET promoted_to_post_id = $2, updated_at = now() WHERE id = $1 RETURNING *`,
    [req.params.id, post.id],
  ) as any;
  await mirrorBriefAsset(row.brief_id, row.id, { status: row.status, promotedToPostId: post.id });
  res.json({ asset: row, post_id: post.id });
});
```

- [ ] **Step 2: Typecheck**

Run: `cd C:\Users\ThomasCortebeeck\kidsnovel\backend\01-auth-profile && npm run build`
Expected: compiles. (`social_posts` is created by `social.ts`'s `ensureSocialTables`; promote assumes it exists — it will once any post route or the publisher has run. If promoting on a fresh DB, the FK insert needs the table; add a call to the social.ts `ensureSocialTables` export here if it isn't guaranteed. Verify and wire if needed.)

- [ ] **Step 3: Commit**

```bash
git add backend/01-auth-profile/src/routes/social-briefs.ts
git commit -m "feat(social): promote approved brief asset into social_posts"
```

---

## Wave 4 — Frontend cockpit

### Task 8: Realtime briefs hook

**Files:**
- Create: `src/hooks/useRealtimeBriefs.tsx`

- [ ] **Step 1: Write the hook** (mirrors `useRealtimeStories` pattern)

`src/hooks/useRealtimeBriefs.tsx`:
```tsx
import { useEffect, useState } from 'react';
import { collection, onSnapshot } from 'firebase/firestore';
import { firestore } from '@/integrations/firebase/client';

export interface BriefMirror {
  id: string;
  status: string;
  campaignSlug?: string;
  estimatedCostCredits?: number | null;
  statusError?: string | null;
}

// Subscribes to the social_briefs Firestore mirror. Returns a map keyed by id.
// The panel uses this only as a "something changed" signal + live status; the
// authoritative data is fetched from the REST API.
export function useRealtimeBriefs(onChange: () => void) {
  const [briefs, setBriefs] = useState<Record<string, BriefMirror>>({});
  useEffect(() => {
    const unsub = onSnapshot(collection(firestore, 'social_briefs'), (snap) => {
      setBriefs((prev) => {
        const next = { ...prev };
        snap.docChanges().forEach((c) => {
          if (c.type === 'removed') delete next[c.doc.id];
          else next[c.doc.id] = { id: c.doc.id, ...(c.doc.data() as any) };
        });
        return next;
      });
      onChange();
    }, (err) => console.error('useRealtimeBriefs subscription error:', err));
    return () => unsub();
  }, [onChange]);
  return briefs;
}
```

- [ ] **Step 2: Typecheck**

Run: `cd C:\Users\ThomasCortebeeck\kidsnovel && npm run build`
Expected: compiles. (Unused until wired in Task 10 — fine.)

- [ ] **Step 3: Commit**

```bash
git add src/hooks/useRealtimeBriefs.tsx
git commit -m "feat(social): realtime briefs Firestore hook"
```

### Task 9: BriefForm component

**Files:**
- Create: `src/components/admin/social/BriefForm.tsx`

- [ ] **Step 1: Write the form** (follow the shadcn imports already used in `SocialManager.tsx`; reference it for the Firebase Storage upload pattern)

`src/components/admin/social/BriefForm.tsx`:
```tsx
import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { storage } from '@/integrations/firebase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { api } from '@/integrations/api/client';
import {
  SOCIAL_PLATFORMS, ASSET_TYPES, ASPECT_RATIOS, PERSONA_SLUGS, PERSONA_LABELS,
} from '@/lib/socialBriefVocab';

export const BriefForm: React.FC<{ onCreated: () => void }> = ({ onCreated }) => {
  const { user } = useAuth();
  const { toast } = useToast();
  const [rawPrompt, setRawPrompt] = useState('');
  const [campaignSlug, setCampaignSlug] = useState('');
  const [platforms, setPlatforms] = useState<string[]>(['instagram']);
  const [assetTypes, setAssetTypes] = useState<string[]>(['image']);
  const [aspects, setAspects] = useState<string[]>(['9:16']);
  const [audience, setAudience] = useState<string>('default');
  const [abVariants, setAbVariants] = useState(1);
  const [includeLogo, setIncludeLogo] = useState(true);
  const [refFile, setRefFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);

  const toggle = (arr: string[], set: (v: string[]) => void, v: string) =>
    set(arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);

  const submit = async (thenSubmit: boolean) => {
    if (!rawPrompt.trim() || !user) return;
    setSaving(true);
    try {
      let reference_media_url: string | null = null;
      let reference_media_storage_path: string | null = null;
      if (refFile) {
        const ext = (refFile.name.split('.').pop() || 'bin').toLowerCase();
        const path = `social-briefs/${user.uid}/${Date.now()}.${ext}`;
        await uploadBytes(ref(storage, path), refFile, { contentType: refFile.type });
        reference_media_url = await getDownloadURL(ref(storage, path));
        reference_media_storage_path = path;
      }
      const brief = await api.post<{ id: string }>('/api/admin/social/briefs', {
        raw_prompt: rawPrompt, campaign_slug: campaignSlug || 'untitled',
        platforms, asset_types: assetTypes, aspect_ratios: aspects,
        target_audience_slug: audience, ab_variants: abVariants, include_logo: includeLogo,
        reference_media_url, reference_media_storage_path,
      });
      if (thenSubmit) await api.post(`/api/admin/social/briefs/${brief.id}/submit`);
      toast({ title: thenSubmit ? 'Brief submitted' : 'Draft saved' });
      setRawPrompt(''); setCampaignSlug(''); setRefFile(null);
      onCreated();
    } catch (err: any) {
      toast({ title: 'Failed', description: err?.message || '', variant: 'destructive' });
    } finally { setSaving(false); }
  };

  const chip = (active: boolean) =>
    `px-2 py-1 rounded border text-xs cursor-pointer ${active ? 'bg-vanilla-light border-primary' : 'bg-white'}`;

  return (
    <div className="space-y-4 max-w-2xl">
      <div className="space-y-2">
        <Label>Campaign name</Label>
        <Input value={campaignSlug} onChange={(e) => setCampaignSlug(e.target.value)} placeholder="launch-be-nl" />
      </div>
      <div className="space-y-2">
        <Label>Brief *</Label>
        <Textarea value={rawPrompt} onChange={(e) => setRawPrompt(e.target.value)}
          className="min-h-[120px]" placeholder="e.g. 2 story-format images with the kidsnovel logo, parents reading a kidsnovel book on an iPad, NL-BE A/B variants" />
      </div>
      <div className="space-y-1">
        <Label>Platforms</Label>
        <div className="flex flex-wrap gap-2">
          {SOCIAL_PLATFORMS.map((p) => (
            <span key={p} className={chip(platforms.includes(p))} onClick={() => toggle(platforms, setPlatforms, p)}>{p}</span>
          ))}
        </div>
      </div>
      <div className="space-y-1">
        <Label>Asset types</Label>
        <div className="flex flex-wrap gap-2">
          {ASSET_TYPES.map((t) => (
            <span key={t} className={chip(assetTypes.includes(t))} onClick={() => toggle(assetTypes, setAssetTypes, t)}>{t}</span>
          ))}
        </div>
      </div>
      <div className="space-y-1">
        <Label>Aspect ratios</Label>
        <div className="flex flex-wrap gap-2">
          {ASPECT_RATIOS.map((a) => (
            <span key={a} className={chip(aspects.includes(a))} onClick={() => toggle(aspects, setAspects, a)}>{a}</span>
          ))}
        </div>
      </div>
      <div className="space-y-1">
        <Label>Target audience</Label>
        <select className="border rounded px-2 py-1 text-sm w-full" value={audience} onChange={(e) => setAudience(e.target.value)}>
          {PERSONA_SLUGS.map((s) => <option key={s} value={s}>{PERSONA_LABELS[s]}</option>)}
        </select>
      </div>
      <div className="flex items-center gap-4">
        <div className="space-y-1">
          <Label>A/B variants</Label>
          <Input type="number" min={1} max={6} value={abVariants}
            onChange={(e) => setAbVariants(Math.max(1, Number(e.target.value) || 1))} className="w-20" />
        </div>
        <label className="flex items-center gap-2 mt-5 text-sm">
          <Checkbox checked={includeLogo} onCheckedChange={(v) => setIncludeLogo(!!v)} /> Logo in-frame
        </label>
      </div>
      <div className="space-y-1">
        <Label>Reference image (optional)</Label>
        <input type="file" accept="image/*" onChange={(e) => setRefFile(e.target.files?.[0] || null)} />
      </div>
      <div className="flex gap-2">
        <Button variant="outline" disabled={saving || !rawPrompt.trim()} onClick={() => submit(false)}>Save draft</Button>
        <Button disabled={saving || !rawPrompt.trim()} onClick={() => submit(true)}>Submit to queue</Button>
      </div>
      <p className="text-[11px] text-muted-foreground">
        Research-agent mode (auto-ideation from ad-library data) — coming soon.
      </p>
    </div>
  );
};
```

- [ ] **Step 2: Typecheck**

Run: `cd C:\Users\ThomasCortebeeck\kidsnovel && npm run build`
Expected: compiles. (If `vanilla-light` isn't a valid Tailwind token, swap for an existing one — grep `SocialManager.tsx` for the class names it uses.)

- [ ] **Step 3: Commit**

```bash
git add src/components/admin/social/BriefForm.tsx
git commit -m "feat(social): BriefForm component"
```

### Task 10: BriefDetail + BriefList + Briefs tab

**Files:**
- Create: `src/components/admin/social/BriefDetail.tsx`
- Create: `src/components/admin/social/BriefList.tsx`
- Modify: `src/components/admin/SocialManager.tsx`

- [ ] **Step 1: Write BriefDetail** (asset grid + critic verdict + gate buttons)

`src/components/admin/social/BriefDetail.tsx`:
```tsx
import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { api } from '@/integrations/api/client';
import { useToast } from '@/hooks/use-toast';

interface Asset {
  id: string; asset_type: string; aspect_ratio: string; platform_fit: string | null;
  result_url: string | null; status: string; cost_credits: number | null;
  critic_verdict: { verdict?: string; checks?: { name: string; ok: boolean; reason: string }[] } | null;
  scenes: any[] | null; promoted_to_post_id: string | null; caption: string | null;
}
interface Brief { id: string; campaign_slug: string; status: string; estimated_cost_credits: number | null; }

export const BriefDetail: React.FC<{ brief: Brief; assets: Asset[]; onChange: () => void }> = ({ brief, assets, onChange }) => {
  const { toast } = useToast();
  const [busy, setBusy] = useState<string | null>(null);

  const act = async (fn: () => Promise<any>, label: string) => {
    setBusy(label);
    try { await fn(); onChange(); } catch (e: any) { toast({ title: 'Failed', description: e?.message, variant: 'destructive' }); }
    finally { setBusy(null); }
  };

  const approveCost = () => act(() => api.post(`/api/admin/social/briefs/${brief.id}/approve-cost`), 'cost');
  const approve = (id: string) => act(() => api.post(`/api/admin/social/brief-assets/${id}/approve`), id);
  const reject = (id: string) => act(() => api.post(`/api/admin/social/brief-assets/${id}/reject`), id);
  const regenerate = (id: string) => {
    const notes = window.prompt('Regenerate notes (what to fix)?') || '';
    return act(() => api.post(`/api/admin/social/brief-assets/${id}/regenerate`, { notes }), id);
  };
  const promote = (id: string) => act(() => api.post(`/api/admin/social/brief-assets/${id}/promote-to-post`), id);

  const verdictColor = (v?: string) =>
    v === 'pass' ? 'border-green-500 text-green-700' : v === 'reject' ? 'border-red-500 text-red-700' : 'border-amber-500 text-amber-700';

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <span className="font-medium">{brief.campaign_slug}</span>
        <Badge variant="outline">{brief.status}</Badge>
        {brief.status === 'awaiting_cost_approval' && (
          <Button size="sm" disabled={busy === 'cost'} onClick={approveCost}>
            Approve cost ({brief.estimated_cost_credits ?? '?'} cr) & generate
          </Button>
        )}
      </div>
      <div className="grid grid-cols-2 gap-3">
        {assets.map((a) => (
          <div key={a.id} className="border rounded p-2 space-y-2 bg-white">
            <div className="w-full h-40 bg-muted rounded overflow-hidden flex items-center justify-center">
              {a.result_url ? (
                a.asset_type === 'video'
                  ? <video src={a.result_url} className="w-full h-full object-cover" controls muted />
                  : <img src={a.result_url} alt="" className="w-full h-full object-cover" />
              ) : <span className="text-xs text-muted-foreground">{a.status}</span>}
            </div>
            <div className="flex items-center gap-2 text-[11px]">
              <Badge variant="outline">{a.asset_type} · {a.aspect_ratio}</Badge>
              {a.critic_verdict?.verdict && (
                <Badge variant="outline" className={verdictColor(a.critic_verdict.verdict)}>
                  critic: {a.critic_verdict.verdict}
                </Badge>
              )}
              <span className="text-muted-foreground">{a.cost_credits ?? '—'} cr</span>
            </div>
            {a.critic_verdict?.checks && (
              <ul className="text-[10px] text-muted-foreground list-disc pl-4">
                {a.critic_verdict.checks.filter((c) => !c.ok).map((c) => <li key={c.name}>{c.name}: {c.reason}</li>)}
              </ul>
            )}
            {a.status === 'needs_review' && (
              <div className="flex flex-wrap gap-1">
                <Button size="sm" className="h-6 text-[10px]" disabled={busy === a.id} onClick={() => approve(a.id)}>Approve</Button>
                <Button size="sm" variant="outline" className="h-6 text-[10px]" disabled={busy === a.id} onClick={() => regenerate(a.id)}>Regenerate</Button>
                <Button size="sm" variant="outline" className="h-6 text-[10px]" disabled={busy === a.id} onClick={() => reject(a.id)}>Reject</Button>
              </div>
            )}
            {a.status === 'approved' && !a.promoted_to_post_id && (
              <Button size="sm" className="h-6 text-[10px]" disabled={busy === a.id} onClick={() => promote(a.id)}>Promote to post</Button>
            )}
            {a.promoted_to_post_id && <Badge variant="outline" className="text-[10px] border-green-500 text-green-700">Promoted</Badge>}
          </div>
        ))}
      </div>
    </div>
  );
};
```

- [ ] **Step 2: Write BriefList** (fetches briefs, expands into BriefDetail)

`src/components/admin/social/BriefList.tsx`:
```tsx
import React, { useCallback, useEffect, useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Loader2 } from 'lucide-react';
import { api } from '@/integrations/api/client';
import { useRealtimeBriefs } from '@/hooks/useRealtimeBriefs';
import { BriefDetail } from './BriefDetail';

export const BriefList: React.FC<{ reloadKey: number }> = ({ reloadKey }) => {
  const [briefs, setBriefs] = useState<any[]>([]);
  const [detail, setDetail] = useState<{ brief: any; assets: any[] } | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try { setBriefs(await api.get<any[]>('/api/admin/social/briefs')); }
    finally { setLoading(false); }
  }, []);

  const openBrief = useCallback(async (id: string) => {
    setDetail(await api.get(`/api/admin/social/briefs/${id}`));
  }, []);

  useEffect(() => { load(); }, [load, reloadKey]);
  // Realtime: any mirror change refetches the list (cheap) + the open detail.
  useRealtimeBriefs(useCallback(() => { load(); if (detail) openBrief(detail.brief.id); }, [load, openBrief, detail]));

  if (loading) return <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>;

  return (
    <div className="grid grid-cols-3 gap-4">
      <div className="col-span-1 space-y-2">
        {briefs.length === 0 && <p className="text-sm text-muted-foreground">No briefs yet.</p>}
        {briefs.map((b) => (
          <Card key={b.id} className={`cursor-pointer ${detail?.brief.id === b.id ? 'border-primary' : ''}`} onClick={() => openBrief(b.id)}>
            <CardContent className="p-3">
              <p className="text-sm font-medium truncate">{b.campaign_slug}</p>
              <p className="text-[11px] text-muted-foreground truncate">{b.raw_prompt}</p>
              <p className="text-[10px] text-muted-foreground mt-1">{b.status}</p>
            </CardContent>
          </Card>
        ))}
      </div>
      <div className="col-span-2">
        {detail ? <BriefDetail brief={detail.brief} assets={detail.assets} onChange={() => openBrief(detail.brief.id)} />
                : <p className="text-sm text-muted-foreground">Select a brief.</p>}
      </div>
    </div>
  );
};
```

- [ ] **Step 3: Wire the Briefs tab into SocialManager** — `src/components/admin/SocialManager.tsx`

Add imports near the top:
```tsx
import { BriefForm } from './social/BriefForm';
import { BriefList } from './social/BriefList';
```
Add state inside the `SocialManager` component (near the other `useState` hooks):
```tsx
const [briefReloadKey, setBriefReloadKey] = useState(0);
const [briefFormOpen, setBriefFormOpen] = useState(false);
```
Add a `TabsTrigger` inside the existing `<TabsList>` (next to "posts"/"analytics"):
```tsx
<TabsTrigger value="briefs">AI Briefs</TabsTrigger>
```
Add the matching `TabsContent` after the analytics one:
```tsx
<TabsContent value="briefs" className="space-y-4 mt-4">
  <div className="flex justify-between items-center">
    <h3 className="text-sm font-medium">AI brief pipeline</h3>
    <Button size="sm" onClick={() => setBriefFormOpen((v) => !v)}>{briefFormOpen ? 'Close' : 'New brief'}</Button>
  </div>
  {briefFormOpen && <BriefForm onCreated={() => { setBriefFormOpen(false); setBriefReloadKey((k) => k + 1); }} />}
  <BriefList reloadKey={briefReloadKey} />
</TabsContent>
```

- [ ] **Step 4: Typecheck + preview**

Run: `cd C:\Users\ThomasCortebeeck\kidsnovel && npm run build`
Expected: compiles.
Then use the preview tools: start the dev server, log in as an admin, open the admin panel → Social → **AI Briefs** tab, confirm the form renders and "New brief" toggles it. (Full create→generate flow needs the operator skill from Wave 5 + a running backend.)

- [ ] **Step 5: Commit**

```bash
git add src/components/admin/social/BriefDetail.tsx src/components/admin/social/BriefList.tsx src/components/admin/SocialManager.tsx
git commit -m "feat(social): AI Briefs tab — list, detail, gates, promote"
```

---

## Wave 5 — Operator skill

### Task 11: `brief_io.py` operator API client

**Files:**
- Create: `.claude/skills/kidsnovel-brief-refiner/scripts/brief_io.py`

- [ ] **Step 1: Write the client + self-test**

`.claude/skills/kidsnovel-brief-refiner/scripts/brief_io.py`:
```python
#!/usr/bin/env python3
"""Operator-side client for the admin social-brief API.

The operator (Claude Code) uses this to pull queued briefs, push the refined
plan + cost, push per-asset results, and set brief status. Auth = a static
operator token (matches SOCIAL_OPERATOR_TOKEN on the backend).

Config (first found wins):
  - env KN_SOCIAL_API_BASE / KN_SOCIAL_OPERATOR_TOKEN
  - .config.json next to this script: {"api_base": "...", "operator_token": "..."}

Usage:
  python brief_io.py get-queued
  python brief_io.py push-refined --brief <id> < refined.json
  python brief_io.py push-result  --asset <id> < result.json
  python brief_io.py set-status   --brief <id> --status generating
  python brief_io.py selftest
"""
from __future__ import annotations
import argparse, json, os, sys, urllib.request, urllib.error
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
CONFIG_PATH = SCRIPT_DIR / ".config.json"


def load_config() -> dict:
    cfg = {}
    if CONFIG_PATH.exists():
        try: cfg = json.loads(CONFIG_PATH.read_text())
        except json.JSONDecodeError: cfg = {}
    return {
        "api_base": os.environ.get("KN_SOCIAL_API_BASE") or cfg.get("api_base") or "http://localhost:8080",
        "operator_token": os.environ.get("KN_SOCIAL_OPERATOR_TOKEN") or cfg.get("operator_token") or "",
    }


def build_request(method: str, path: str, token: str, body=None) -> urllib.request.Request:
    """Pure: construct the HTTP request. Unit-tested by selftest."""
    base = load_config()["api_base"].rstrip("/")
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(base + path, data=data, method=method)
    req.add_header("Authorization", f"Bearer {token}")
    req.add_header("Content-Type", "application/json")
    return req


def call(method: str, path: str, body=None):
    cfg = load_config()
    if not cfg["operator_token"]:
        sys.stderr.write("No operator token (set KN_SOCIAL_OPERATOR_TOKEN or .config.json).\n")
        sys.exit(2)
    req = build_request(method, path, cfg["operator_token"], body)
    try:
        with urllib.request.urlopen(req) as resp:
            raw = resp.read().decode()
            return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as e:
        sys.stderr.write(f"HTTP {e.code}: {e.read().decode()[:300]}\n")
        sys.exit(1)


def read_stdin_json():
    raw = sys.stdin.read().strip()
    return json.loads(raw) if raw else {}


def main() -> int:
    ap = argparse.ArgumentParser(prog="brief_io")
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("get-queued")
    p = sub.add_parser("push-refined"); p.add_argument("--brief", required=True)
    p = sub.add_parser("push-result"); p.add_argument("--asset", required=True)
    p = sub.add_parser("set-status"); p.add_argument("--brief", required=True); p.add_argument("--status", required=True)
    sub.add_parser("selftest")
    args = ap.parse_args()

    if args.cmd == "get-queued":
        print(json.dumps(call("GET", "/api/admin/social/operator/briefs"), indent=2))
    elif args.cmd == "push-refined":
        print(json.dumps(call("POST", f"/api/admin/social/briefs/{args.brief}/refined", read_stdin_json())))
    elif args.cmd == "push-result":
        print(json.dumps(call("POST", f"/api/admin/social/brief-assets/{args.asset}/result", read_stdin_json())))
    elif args.cmd == "set-status":
        print(json.dumps(call("POST", f"/api/admin/social/briefs/{args.brief}/status", {"status": args.status})))
    elif args.cmd == "selftest":
        run_selftest()
    return 0


def run_selftest():
    # build_request shapes the call correctly.
    r = build_request("POST", "/api/admin/social/briefs/abc/refined", "tok", {"estimated_cost_credits": 4})
    assert r.method == "POST"
    assert r.get_header("Authorization") == "Bearer tok"
    assert r.full_url.endswith("/api/admin/social/briefs/abc/refined")
    assert json.loads(r.data.decode())["estimated_cost_credits"] == 4
    g = build_request("GET", "/api/admin/social/operator/briefs", "tok")
    assert g.method == "GET" and g.data is None
    print("OK: brief_io selftest passed (4 assertions)")


if __name__ == "__main__":
    sys.exit(main())
```

- [ ] **Step 2: Run the self-test**

Run: `python C:\Users\ThomasCortebeeck\kidsnovel\.claude\skills\kidsnovel-brief-refiner\scripts\brief_io.py selftest`
Expected: `OK: brief_io selftest passed (4 assertions)`

- [ ] **Step 3: Gitignore the local config** — ensure `.claude/skills/kidsnovel-brief-refiner/scripts/.config.json` is ignored (add a pattern to `.gitignore` if `.config.json` isn't already covered, matching how `kidsnovel-campaign/scripts/.config.json` is ignored).

Run: `git check-ignore .claude/skills/kidsnovel-brief-refiner/scripts/.config.json`
Expected: prints the path (ignored). If empty, add the pattern and re-check.

- [ ] **Step 4: Commit**

```bash
git add .claude/skills/kidsnovel-brief-refiner/scripts/brief_io.py .gitignore
git commit -m "feat(social): brief_io.py operator API client + self-test"
```

### Task 12: `kidsnovel-brief-refiner` SKILL.md

**Files:**
- Create: `.claude/skills/kidsnovel-brief-refiner/SKILL.md`

- [ ] **Step 1: Write the skill**

`.claude/skills/kidsnovel-brief-refiner/SKILL.md`:
```markdown
---
name: kidsnovel-brief-refiner
description: Use when an admin has submitted a social-asset brief from the kidsnovel admin panel's AI Briefs tab and a Claude Code operator must pick it up, refine it into generatable assets, run generation on the paid Higgsfield CLI, run the brand critic, and push results back to the panel. Use when running the operator loop that drains the social brief queue. Use on "process the social briefs", "run the brief queue", "pick up queued briefs".
---

# kidsnovel-brief-refiner

The **operator** half of the admin social pipeline. The panel writes briefs to Postgres; this skill pulls them, generates, and pushes results back via `scripts/brief_io.py`. Humans do all approvals in the panel — never email or auto-publish.

## Transport
- Generation = the paid **Higgsfield CLI** (see `kidsnovel-asset` → Generation transport). Never the MCP.
- Panel I/O = `scripts/brief_io.py` (operator token). Confirm `higgsfield account status` shows the paid account first.

## Loop
1. `python scripts/brief_io.py get-queued` → `{briefs, assets}`.
2. For each brief with `status=queued`:
   a. `brief_io.py set-status --brief <id> --status refining`.
   b. Refine the `raw_prompt` + form fields into asset stubs (one per platform×aspect×asset_type×variant). Use `kidsnovel-copy` for caption/hook/CTA in the brief's `language` + `target_audience_slug`, and `kidsnovel-asset` for model picks + brand overlay. Decide Path-A vs Path-B per asset (logo-in-frame multi-scene cinematic → B).
   c. Estimate cost: sum `higgsfield generate cost <model> ...` per stub.
   d. `brief_io.py push-refined --brief <id>` with `{refined_brief, estimated_cost_credits, asset_stubs:[{asset_type,video_path,aspect_ratio,platform_fit,caption,higgs_model}]}`. Brief → `awaiting_cost_approval`. STOP — wait for the human to approve cost in the panel.
3. For each brief with `status=approved` (or assets back in `pending` with `regenerate_notes`):
   a. `brief_io.py set-status --brief <id> --status generating`.
   b. Per asset, generate on the paid CLI via `kidsnovel-asset`:
      - Path-A / image: `higgsfield generate create <model> ... --wait --json`.
      - Path-B: `kidsnovel-video-storyboard` → keyframes → img2vid → `kidsnovel-narration` (ElevenLabs) → `kidsnovel-video-stitcher` (ffmpeg, local). The stitched master is the asset's `result_url`; per-scene rows go in `scenes`.
   c. Run `kidsnovel-asset-critic` on each finished asset → verdict JSON.
   d. `brief_io.py push-result --asset <id>` with `{higgs_model,higgs_job_id,result_url,scenes?,cost_credits,critic_verdict,caption}`. Asset → `needs_review`.
   e. When all assets for a brief are pushed: `brief_io.py set-status --brief <id> --status complete`.

## Hard rules
- **Never generate before the brief is `approved`** (cost gate). Honor the 2-retry cap from `kidsnovel-asset`.
- **Never publish or email.** Promotion to a post + publishing is a human action in the panel.
- Brand rules (real-logo media, no real children, palette) inherited from `kidsnovel-asset`.
- Respect `regenerate_notes` when an asset returns to `pending`.

## Files
| Path | Purpose |
|------|---------|
| `scripts/brief_io.py` | API client (get-queued / push-refined / push-result / set-status) |
| `scripts/.config.json` | (gitignored) `{api_base, operator_token}` |

## Chain
`kidsnovel-copy` · `kidsnovel-asset` · `kidsnovel-video-storyboard` · `kidsnovel-narration` · `kidsnovel-video-stitcher` · `kidsnovel-asset-critic`.
```

- [ ] **Step 2: Confirm the skill is discoverable** (it has valid frontmatter `name` + `description`). No build step.

- [ ] **Step 3: Commit**

```bash
git add .claude/skills/kidsnovel-brief-refiner/SKILL.md
git commit -m "feat(social): kidsnovel-brief-refiner operator skill"
```

---

## Wave 6 — Docs + secret

### Task 13: Wire the operator secret + document the flow

**Files:**
- Modify: `CLAUDE.md` (Key Files + a short pipeline note)
- Modify: `docs/marketing-studio-playbook.md` (add an "Admin AI Briefs" section) — confirm the file exists; if not, skip the playbook edit.

- [ ] **Step 1: Set `SOCIAL_OPERATOR_TOKEN`** — document (do not commit the value) that the backend needs `SOCIAL_OPERATOR_TOKEN` in its Cloud Run env (and Secret Manager binding, matching how other secrets are bound), and the operator stores the same value in `scripts/.config.json`. Generate a strong random token.

- [ ] **Step 2: Add CLAUDE.md note** — under Key Files, add rows for `backend/01-auth-profile/src/routes/social-briefs.ts` (admin brief pipeline) and `.claude/skills/kidsnovel-brief-refiner/` (operator). Add one line to the architecture summary: "Admin Social tab → AI Briefs sub-tab → Postgres queue → Claude Code operator (paid Higgsfield CLI) → results mirror to Firestore → admin reviews → promote to social_posts publisher."

- [ ] **Step 3: Commit**

```bash
git add CLAUDE.md docs/marketing-studio-playbook.md
git commit -m "docs(social): document admin AI brief pipeline + operator token"
```

---

## Self-review (completed by plan author)

- **Spec coverage:** D1 operator-driven (Task 11/12) · D2 Postgres-truth + Firestore mirror + Sheet-as-scratch (Tasks 2,3,5; Sheet untouched) · D3 full gate chain (Tasks 4,6,7 + UI Task 10) · D4 full media incl. Path-B (Task 12 loop step 3b) · D5 operator token (Task 5 middleware + Task 11 config + Task 13) · D6 IG/TikTok-only promote (Task 7 `publisherPlatforms`). Brief intake/persona/UTM → Task 9 (UTM term carried in refined_brief by the operator; persona slug stored on the brief). Reference upload → client-side (Task 9). All spec §6 endpoints present except the dropped multipart upload (documented).
- **Placeholder scan:** no TBD/TODO; every code step has complete code. Two explicit "verify and wire if needed" notes (Task 3 mirror export barrel; Task 7 social_posts existence) are real integration checks, not placeholders.
- **Type consistency:** status vocab matches across `socialBriefVocab.ts`, DB defaults, and route guards; `mirrorBrief`/`mirrorBriefAsset` defined in Task 2 and used in Tasks 3–7; `setBriefStatus`/`setAssetStatus` defined before use; `brief_io.py` paths match the route paths in Tasks 3–7.

## Execution handoff

See the options below.
