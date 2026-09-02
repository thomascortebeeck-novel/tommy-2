import { Router, Request, Response } from 'express';
import { query, queryOne, requireAuth } from '@kidsnovel/shared';
import { publishToInstagram, publishToTikTok } from './social-oauth';

const router = Router();

// Same admin allowlist as the rest of admin routes. Kept here to avoid a
// circular import with admin.ts.
const ADMIN_EMAILS = new Set([
  'thomas.cortebeeck@kids-novel.com',
  'thomas.cortebeeck@streamz.be',
]);
function isAdmin(req: Request): boolean {
  return !!req.userEmail && ADMIN_EMAILS.has(req.userEmail);
}

// Ensure the social tables exist (idempotent — safe to call repeatedly).
// Runs on the first admin request so existing deployments auto-migrate.
export async function ensureSocialTables(): Promise<void> {
  await query(`
    CREATE TABLE IF NOT EXISTS public.social_posts (
      id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      title         TEXT,
      caption       TEXT NOT NULL,
      media_url     TEXT NOT NULL,
      media_path    TEXT,
      media_type    TEXT NOT NULL,
      media_width   INTEGER,
      media_height  INTEGER,
      media_duration_seconds NUMERIC,
      platforms     TEXT[] NOT NULL,
      scheduled_at  TIMESTAMPTZ,
      status        TEXT NOT NULL DEFAULT 'draft',
      created_by    TEXT NOT NULL,
      created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  await query(`
    CREATE TABLE IF NOT EXISTS public.social_post_results (
      id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      post_id           UUID NOT NULL REFERENCES public.social_posts(id) ON DELETE CASCADE,
      platform          TEXT NOT NULL,
      platform_post_id  TEXT,
      platform_post_url TEXT,
      published_at      TIMESTAMPTZ,
      error             TEXT,
      metrics           JSONB DEFAULT '{}'::jsonb,
      metrics_updated_at TIMESTAMPTZ,
      created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE(post_id, platform)
    )
  `);
  await query(`CREATE INDEX IF NOT EXISTS social_posts_status_idx ON public.social_posts(status)`);
  await query(`CREATE INDEX IF NOT EXISTS social_posts_scheduled_at_idx ON public.social_posts(scheduled_at)`);
}

const VALID_PLATFORMS = new Set(['instagram_feed', 'instagram_reel', 'tiktok']);

function normalizePlatforms(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((p) => String(p).trim())
    .filter((p) => VALID_PLATFORMS.has(p));
}

// ── POST /api/admin/social/posts ──────────────────────────────────────
// Create a new post. Media should already be uploaded to Firebase Storage;
// the client passes the download URL + path.
router.post('/posts', requireAuth, async (req: Request, res: Response) => {
  try {
    if (!isAdmin(req)) { res.status(403).json({ error: 'Admin access required' }); return; }
    await ensureSocialTables();

    const {
      title,
      caption,
      media_url,
      media_path,
      media_type,
      media_width,
      media_height,
      media_duration_seconds,
      platforms,
      scheduled_at,
    } = req.body;

    if (!caption || typeof caption !== 'string') {
      res.status(400).json({ error: 'caption is required' });
      return;
    }
    if (!media_url || !media_type) {
      res.status(400).json({ error: 'media_url and media_type are required' });
      return;
    }
    if (!['image', 'video'].includes(media_type)) {
      res.status(400).json({ error: 'media_type must be image or video' });
      return;
    }
    const validatedPlatforms = normalizePlatforms(platforms);
    if (validatedPlatforms.length === 0) {
      res.status(400).json({ error: 'At least one valid platform is required' });
      return;
    }

    // Reels require video
    if (media_type === 'image' && validatedPlatforms.some((p) => p === 'instagram_reel' || p === 'tiktok')) {
      res.status(400).json({ error: 'Reels / TikTok require a video' });
      return;
    }

    const status = scheduled_at ? 'scheduled' : 'draft';

    const post = await queryOne(
      `INSERT INTO social_posts
        (title, caption, media_url, media_path, media_type, media_width, media_height,
         media_duration_seconds, platforms, scheduled_at, status, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       RETURNING *`,
      [
        title || null,
        caption,
        media_url,
        media_path || null,
        media_type,
        media_width || null,
        media_height || null,
        media_duration_seconds || null,
        validatedPlatforms,
        scheduled_at || null,
        status,
        req.userId,
      ]
    );

    // Create a placeholder result row per platform so we can show them
    // in the analytics grid even before the post is published.
    for (const platform of validatedPlatforms) {
      await query(
        `INSERT INTO social_post_results (post_id, platform) VALUES ($1, $2)
         ON CONFLICT (post_id, platform) DO NOTHING`,
        [post!.id, platform]
      );
    }

    res.json(post);
  } catch (error: any) {
    console.error('Error creating social post:', error);
    res.status(500).json({ error: error.message });
  }
});

// ── GET /api/admin/social/posts ──────────────────────────────────────
// List posts with optional status filter. Includes per-platform results.
router.get('/posts', requireAuth, async (req: Request, res: Response) => {
  try {
    if (!isAdmin(req)) { res.status(403).json({ error: 'Admin access required' }); return; }
    await ensureSocialTables();

    const statusFilter = typeof req.query.status === 'string' ? String(req.query.status) : null;
    const where = statusFilter && ['draft', 'scheduled', 'published', 'failed'].includes(statusFilter)
      ? 'WHERE status = $1'
      : '';
    const params = statusFilter && where ? [statusFilter] : [];

    const posts = await query(
      `SELECT * FROM social_posts ${where} ORDER BY COALESCE(scheduled_at, created_at) DESC`,
      params
    );
    const postIds = (posts as any[]).map((p: any) => p.id);

    let resultsByPost: Record<string, any[]> = {};
    if (postIds.length > 0) {
      const results = await query(
        `SELECT * FROM social_post_results WHERE post_id = ANY($1::uuid[])`,
        [postIds]
      );
      for (const r of results as any[]) {
        if (!resultsByPost[r.post_id]) resultsByPost[r.post_id] = [];
        resultsByPost[r.post_id].push(r);
      }
    }

    const withResults = (posts as any[]).map((p: any) => ({
      ...p,
      results: resultsByPost[p.id] || [],
    }));

    res.json(withResults);
  } catch (error: any) {
    console.error('Error listing social posts:', error);
    res.status(500).json({ error: error.message });
  }
});

// ── GET /api/admin/social/posts/:id ──────────────────────────────────
router.get('/posts/:id', requireAuth, async (req: Request, res: Response) => {
  try {
    if (!isAdmin(req)) { res.status(403).json({ error: 'Admin access required' }); return; }
    const post = await queryOne('SELECT * FROM social_posts WHERE id = $1', [req.params.id]);
    if (!post) { res.status(404).json({ error: 'Post not found' }); return; }
    const results = await query('SELECT * FROM social_post_results WHERE post_id = $1', [req.params.id]);
    res.json({ ...post, results });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// ── PATCH /api/admin/social/posts/:id ────────────────────────────────
// Edit a draft or scheduled post. Refuses to touch published posts.
router.patch('/posts/:id', requireAuth, async (req: Request, res: Response) => {
  try {
    if (!isAdmin(req)) { res.status(403).json({ error: 'Admin access required' }); return; }
    const existing = await queryOne('SELECT status FROM social_posts WHERE id = $1', [req.params.id]);
    if (!existing) { res.status(404).json({ error: 'Post not found' }); return; }
    if (existing.status === 'published') {
      res.status(400).json({ error: 'Published posts cannot be edited' });
      return;
    }

    const { title, caption, scheduled_at, platforms, status } = req.body;
    const validatedPlatforms = platforms !== undefined ? normalizePlatforms(platforms) : null;

    const post = await queryOne(
      `UPDATE social_posts SET
         title        = COALESCE($2, title),
         caption      = COALESCE($3, caption),
         scheduled_at = CASE WHEN $4::boolean THEN $5::timestamptz ELSE scheduled_at END,
         platforms    = COALESCE($6::text[], platforms),
         status       = COALESCE($7, status),
         updated_at   = NOW()
       WHERE id = $1
       RETURNING *`,
      [
        req.params.id,
        title ?? null,
        caption ?? null,
        // "scheduled_at" in body means the caller wants to change it. Use a sentinel
        // boolean so we can explicitly clear it (null) vs leave it alone (undefined).
        scheduled_at !== undefined,
        scheduled_at ?? null,
        validatedPlatforms,
        status ?? null,
      ]
    );
    res.json(post);
  } catch (error: any) {
    console.error('Error updating social post:', error);
    res.status(500).json({ error: error.message });
  }
});

// ── DELETE /api/admin/social/posts/:id ────────────────────────────────
router.delete('/posts/:id', requireAuth, async (req: Request, res: Response) => {
  try {
    if (!isAdmin(req)) { res.status(403).json({ error: 'Admin access required' }); return; }
    await query('DELETE FROM social_posts WHERE id = $1', [req.params.id]);
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// ── POST /api/admin/social/posts/:id/mark-published ──────────────────
// Phase 0: admin manually confirms they published the post in the native app.
// Optionally accepts the external URL + post id so we can deep-link in the list.
router.post('/posts/:id/mark-published', requireAuth, async (req: Request, res: Response) => {
  try {
    if (!isAdmin(req)) { res.status(403).json({ error: 'Admin access required' }); return; }
    const { platform, platform_post_id, platform_post_url } = req.body;
    if (!platform || !VALID_PLATFORMS.has(platform)) {
      res.status(400).json({ error: 'Valid platform required' });
      return;
    }

    await query(
      `INSERT INTO social_post_results (post_id, platform, platform_post_id, platform_post_url, published_at)
       VALUES ($1, $2, $3, $4, NOW())
       ON CONFLICT (post_id, platform) DO UPDATE SET
         platform_post_id  = COALESCE(EXCLUDED.platform_post_id, social_post_results.platform_post_id),
         platform_post_url = COALESCE(EXCLUDED.platform_post_url, social_post_results.platform_post_url),
         published_at      = NOW(),
         error             = NULL`,
      [req.params.id, platform, platform_post_id || null, platform_post_url || null]
    );

    // If all target platforms are now marked published, move post to 'published'
    const post = await queryOne('SELECT platforms FROM social_posts WHERE id = $1', [req.params.id]);
    if (post) {
      const published = await query(
        `SELECT platform FROM social_post_results
         WHERE post_id = $1 AND published_at IS NOT NULL`,
        [req.params.id]
      );
      const publishedSet = new Set((published as any[]).map((r: any) => r.platform));
      const allPublished = (post.platforms || []).every((p: string) => publishedSet.has(p));
      if (allPublished) {
        await query("UPDATE social_posts SET status = 'published', updated_at = NOW() WHERE id = $1", [req.params.id]);
      }
    }

    res.json({ success: true });
  } catch (error: any) {
    console.error('Error marking published:', error);
    res.status(500).json({ error: error.message });
  }
});

// ── POST /api/admin/social/posts/:id/metrics ─────────────────────────
// Phase 0: manual metric input. Phase 2 will fetch from APIs automatically.
router.post('/posts/:id/metrics', requireAuth, async (req: Request, res: Response) => {
  try {
    if (!isAdmin(req)) { res.status(403).json({ error: 'Admin access required' }); return; }
    const { platform, metrics } = req.body;
    if (!platform || !VALID_PLATFORMS.has(platform)) {
      res.status(400).json({ error: 'Valid platform required' });
      return;
    }
    if (!metrics || typeof metrics !== 'object') {
      res.status(400).json({ error: 'metrics object required' });
      return;
    }

    // Sanitize: only allow known numeric fields
    const allowedKeys = ['views', 'likes', 'comments', 'shares', 'saves', 'reach', 'impressions'];
    const clean: Record<string, number> = {};
    for (const key of allowedKeys) {
      const v = metrics[key];
      if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
        clean[key] = Math.floor(v);
      }
    }

    await query(
      `UPDATE social_post_results
       SET metrics = $1::jsonb, metrics_updated_at = NOW()
       WHERE post_id = $2 AND platform = $3`,
      [JSON.stringify(clean), req.params.id, platform]
    );
    res.json({ success: true, metrics: clean });
  } catch (error: any) {
    console.error('Error updating metrics:', error);
    res.status(500).json({ error: error.message });
  }
});

// ── POST /api/admin/social/posts/:id/publish ─────────────────────────
// Publish a post to all selected platforms via the platform APIs.
// Updates social_post_results with platform_post_id/url on success,
// or error message on failure. Promotes the post to 'published' when
// all target platforms succeeded.
router.post('/posts/:id/publish', requireAuth, async (req: Request, res: Response) => {
  try {
    if (!isAdmin(req)) { res.status(403).json({ error: 'Admin access required' }); return; }

    const post = await queryOne('SELECT * FROM social_posts WHERE id = $1', [req.params.id]) as any;
    if (!post) { res.status(404).json({ error: 'Post not found' }); return; }
    if (post.status === 'published') {
      res.status(400).json({ error: 'Already published' });
      return;
    }

    const results: Record<string, any> = {};
    let allSucceeded = true;

    for (const platform of post.platforms as string[]) {
      let result;
      if (platform === 'instagram_feed' || platform === 'instagram_reel') {
        result = await publishToInstagram(post, platform as 'instagram_feed' | 'instagram_reel');
      } else if (platform === 'tiktok') {
        result = await publishToTikTok(post);
      } else {
        result = { success: false, error: `Unknown platform: ${platform}` };
      }
      results[platform] = result;
      if (!result.success) allSucceeded = false;

      // Persist per-platform result
      if (result.success) {
        await query(
          `INSERT INTO social_post_results (post_id, platform, platform_post_id, platform_post_url, published_at)
           VALUES ($1, $2, $3, $4, NOW())
           ON CONFLICT (post_id, platform) DO UPDATE SET
             platform_post_id  = EXCLUDED.platform_post_id,
             platform_post_url = EXCLUDED.platform_post_url,
             published_at      = NOW(),
             error             = NULL`,
          [post.id, platform, result.platform_post_id || null, result.platform_post_url || null]
        );
      } else {
        await query(
          `INSERT INTO social_post_results (post_id, platform, error)
           VALUES ($1, $2, $3)
           ON CONFLICT (post_id, platform) DO UPDATE SET
             error = EXCLUDED.error`,
          [post.id, platform, result.error || 'Unknown error']
        );
      }
    }

    const newStatus = allSucceeded ? 'published' : 'failed';
    await query(`UPDATE social_posts SET status = $1, updated_at = NOW() WHERE id = $2`, [newStatus, post.id]);

    res.json({ status: newStatus, results });
  } catch (error: any) {
    console.error('Error publishing post:', error);
    res.status(500).json({ error: error.message });
  }
});

// ── POST /api/admin/social/cron/publish-scheduled ────────────────────
// Triggered by Cloud Scheduler every N minutes. Picks up any scheduled posts
// whose scheduled_at has arrived and publishes them. Uses the X-Cron-Secret
// header to prevent unauthenticated calls.
router.post('/cron/publish-scheduled', async (req: Request, res: Response) => {
  try {
    const secret = req.header('X-Cron-Secret');
    if (!process.env.CRON_SECRET || secret !== process.env.CRON_SECRET) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    const due = await query(
      `SELECT id, platforms, media_url, media_type, caption, media_duration_seconds
       FROM social_posts
       WHERE status = 'scheduled' AND scheduled_at <= NOW()
       ORDER BY scheduled_at ASC
       LIMIT 10`
    ) as any[];

    const processed: any[] = [];
    for (const post of due) {
      const results: Record<string, any> = {};
      let allSucceeded = true;
      for (const platform of post.platforms as string[]) {
        let result;
        if (platform === 'instagram_feed' || platform === 'instagram_reel') {
          result = await publishToInstagram(post, platform as 'instagram_feed' | 'instagram_reel');
        } else if (platform === 'tiktok') {
          result = await publishToTikTok(post);
        } else {
          result = { success: false, error: `Unknown platform: ${platform}` };
        }
        results[platform] = result;
        if (!result.success) allSucceeded = false;

        if (result.success) {
          await query(
            `INSERT INTO social_post_results (post_id, platform, platform_post_id, platform_post_url, published_at)
             VALUES ($1, $2, $3, $4, NOW())
             ON CONFLICT (post_id, platform) DO UPDATE SET
               platform_post_id = EXCLUDED.platform_post_id,
               platform_post_url = EXCLUDED.platform_post_url,
               published_at = NOW(), error = NULL`,
            [post.id, platform, result.platform_post_id || null, result.platform_post_url || null]
          );
        } else {
          await query(
            `INSERT INTO social_post_results (post_id, platform, error)
             VALUES ($1, $2, $3)
             ON CONFLICT (post_id, platform) DO UPDATE SET error = EXCLUDED.error`,
            [post.id, platform, result.error || 'Unknown error']
          );
        }
      }
      const newStatus = allSucceeded ? 'published' : 'failed';
      await query(`UPDATE social_posts SET status = $1, updated_at = NOW() WHERE id = $2`, [newStatus, post.id]);
      processed.push({ post_id: post.id, status: newStatus, results });
    }
    res.json({ processed: processed.length, details: processed });
  } catch (error: any) {
    console.error('Cron publish error:', error);
    res.status(500).json({ error: error.message });
  }
});

export default router;
