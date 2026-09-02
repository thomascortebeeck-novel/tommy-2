import { Router, Request, Response } from 'express';
import { timingSafeEqual } from 'crypto';
import { query, queryOne, requireAuth } from '@kidsnovel/shared';
import { mirrorBrief, mirrorBriefAsset } from '@kidsnovel/shared';
import {
  PERSONA_SLUGS, SOCIAL_PLATFORMS, ASSET_TYPES, ASPECT_RATIOS, filterToVocab,
} from '../lib/socialBriefVocab';
import { ensureSocialTables } from './social';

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

// Operator auth: accept a static operator token (local Claude Code worker) OR
// a valid admin Firebase token. The operator token is a shared secret in the
// SOCIAL_OPERATOR_TOKEN env var (set on Cloud Run + stored locally for brief_io.py).
// Constant-time, length-guarded token compare. Returns false unless both
// inputs are non-empty and equal length (timingSafeEqual throws on mismatch).
function tokensEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  return timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

let warnedWeakOperatorToken = false;
async function requireOperatorOrAdmin(req: Request, res: Response, next: Function) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice('Bearer '.length) : '';
  const operatorToken = process.env.SOCIAL_OPERATOR_TOKEN;
  if (operatorToken && operatorToken.length < 32 && !warnedWeakOperatorToken) {
    warnedWeakOperatorToken = true;
    console.warn('[social-briefs] SOCIAL_OPERATOR_TOKEN is weak (<32 chars)');
  }
  if (operatorToken && token && tokensEqual(token, operatorToken)) {
    (req as any).isOperator = true;
    return next();
  }
  // Fail clear: if the operator token is not configured and the caller sent a
  // bearer token that is NOT a Firebase JWT (a JWT has exactly two dots), the
  // operator can never authenticate — surface 503 instead of a confusing 401.
  if (!operatorToken && token && token.split('.').length !== 3) {
    res.status(503).json({ error: 'Operator auth not configured' });
    return;
  }
  // Fall back to admin Firebase auth.
  return requireAuth(req, res, () => {
    if (!isAdmin(req)) { res.status(403).json({ error: 'Operator or admin only' }); return; }
    next();
  });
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
  const existing = await queryOne('SELECT status FROM social_briefs WHERE id = $1', [req.params.id]) as any;
  if (!existing) { res.status(404).json({ error: 'Not found' }); return; }
  if (existing.status !== 'draft') { res.status(409).json({ error: 'Only draft briefs can be submitted' }); return; }
  const row = await setBriefStatus(String(req.params.id), 'queued');
  if (!row) { res.status(404).json({ error: 'Not found' }); return; }
  res.json(row);
});

// POST /briefs/:id/cancel
router.post('/briefs/:id/cancel', requireAuth, async (req: Request, res: Response) => {
  if (denyIfNotAdmin(req, res)) return;
  await ensureBriefTables();
  const row = await setBriefStatus(String(req.params.id), 'cancelled');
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
  const row = await setBriefStatus(String(req.params.id), 'approved', {
    cost_approved_at: new Date().toISOString(),
    cost_approved_by: req.userId,
  });
  res.json(row);
});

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
    if (!(ASSET_TYPES as readonly string[]).includes(a.asset_type) || !(ASPECT_RATIOS as readonly string[]).includes(a.aspect_ratio)) continue;
    const asset = await queryOne(
      `INSERT INTO social_brief_assets
         (brief_id, asset_type, video_path, aspect_ratio, platform_fit, caption, higgs_model, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,'pending') RETURNING *`,
      [req.params.id, a.asset_type, a.video_path || null, a.aspect_ratio,
       a.platform_fit || null, a.caption || null, a.higgs_model || null],
    ) as any;
    await mirrorBriefAsset(String(req.params.id), asset.id, { status: 'pending', assetType: asset.asset_type, aspectRatio: asset.aspect_ratio, platformFit: asset.platform_fit });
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
  if (status === 'generating') {
    const existing = await queryOne('SELECT status FROM social_briefs WHERE id = $1', [req.params.id]) as any;
    if (!existing) { res.status(404).json({ error: 'Not found' }); return; }
    if (!['approved', 'generating'].includes(existing.status)) {
      res.status(409).json({ error: 'Brief must be cost-approved before generating' });
      return;
    }
  }
  const row = await setBriefStatus(String(req.params.id), status, status_error ? { status_error } : {});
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
  const row = await setAssetStatus(String(req.params.id), 'approved');
  if (!row) { res.status(404).json({ error: 'Not found' }); return; }
  res.json(row);
});

router.post('/brief-assets/:id/reject', requireAuth, async (req: Request, res: Response) => {
  if (denyIfNotAdmin(req, res)) return;
  await ensureBriefTables();
  const row = await setAssetStatus(String(req.params.id), 'rejected');
  if (!row) { res.status(404).json({ error: 'Not found' }); return; }
  res.json(row);
});

// regenerate -> back to pending with notes so the operator re-picks it up.
router.post('/brief-assets/:id/regenerate', requireAuth, async (req: Request, res: Response) => {
  if (denyIfNotAdmin(req, res)) return;
  await ensureBriefTables();
  const notes = (req.body && req.body.notes) ? String(req.body.notes) : null;
  const row = await setAssetStatus(String(req.params.id), 'pending', { regenerate_notes: notes, result_url: null, critic_verdict: null, status_error: null });
  if (!row) { res.status(404).json({ error: 'Not found' }); return; }
  res.json(row);
});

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
  await ensureSocialTables();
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
    [String(req.params.id), post.id],
  ) as any;
  await mirrorBriefAsset(row.brief_id, row.id, { status: row.status, promotedToPostId: post.id });
  res.json({ asset: row, post_id: post.id });
});

export default router;
export { ensureBriefTables, isAdmin, briefMirrorPayload, setBriefStatus };
