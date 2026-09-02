import { Router, Request, Response } from 'express';
import rateLimit from 'express-rate-limit';
import { query, queryOne, withTransaction, requireAuth, optionalAuth, uploadFile, updateStoryStatus, generateAppearanceSheet, condenseAppearanceSheet } from '@kidsnovel/shared';
import { enqueueStoryGenerationJob } from '../services/tasks';

const storyGenLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10,
  keyGenerator: (req) => (req as any).userId || req.ip || 'unknown',
  message: { error: 'Too many story generation requests. Try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});

const router = Router();

// Idempotent guard for the appearance_sheet column (schema.sql covers fresh
// installs; this covers live DBs without a manual psql session). Same
// pattern as the guard in 02-characters.
let appearanceSheetColumnPromise: Promise<void> | null = null;
function ensureAppearanceSheetColumn(): Promise<void> {
  if (appearanceSheetColumnPromise) return appearanceSheetColumnPromise;
  appearanceSheetColumnPromise = query(
    `ALTER TABLE characters ADD COLUMN IF NOT EXISTS appearance_sheet TEXT`
  ).then(() => {}).catch((err) => {
    appearanceSheetColumnPromise = null;
    throw err;
  });
  return appearanceSheetColumnPromise;
}

// ────────────────────────────────────────────────────────────
// CRUD
// ────────────────────────────────────────────────────────────

// GET /api/stories — list user's stories
router.get('/', requireAuth, async (req: Request, res: Response) => {
  try {
    const stories = await query(
      'SELECT * FROM stories WHERE user_id = $1 ORDER BY created_at DESC',
      [req.userId]
    );
    res.json(stories);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/stories/public/first — get first public completed story (landing page)
// GET /api/stories/public/examples?language=es — get example books for landing page
router.get('/public/examples', async (req: Request, res: Response) => {
  try {
    const language = (req.query.language as string) || 'en';

    // Get completed public stories in the requested language (or any if not enough)
    let stories = await query(
      `SELECT id, title, summary, child_age, language, theme, interest, cover_url, story_status
       FROM stories WHERE story_status = 'completed' AND cover_url IS NOT NULL AND language = $1
       ORDER BY created_at DESC LIMIT 4`,
      [language]
    );

    // Fallback: if not enough stories in requested language, fill with any language
    if (stories.length < 2) {
      stories = await query(
        `SELECT id, title, summary, child_age, language, theme, interest, cover_url, story_status
         FROM stories WHERE story_status = 'completed' AND cover_url IS NOT NULL
         ORDER BY created_at DESC LIMIT 4`
      );
    }

    if (stories.length === 0) {
      // Cache for 1 hour — these are public example stories that rarely change
      res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=3600');
      res.json([]);
      return;
    }

    // Batch-fetch pages and characters for all stories in 3 queries (not N+1)
    const storyIds = stories.map((s: any) => s.id);

    const [allPages, allCharacters, allStyles] = await Promise.all([
      query(
        `SELECT story_id, page_no, text, image_url FROM story_pages
         WHERE story_id = ANY($1) AND image_url IS NOT NULL
         ORDER BY story_id, page_no`,
        [storyIds]
      ),
      query(
        `SELECT story_id, name, image_url, role, source FROM story_characters
         WHERE story_id = ANY($1) AND image_url IS NOT NULL
         ORDER BY story_id, created_at`,
        [storyIds]
      ),
      query(
        `SELECT DISTINCT ON (sc.story_id) sc.story_id, cs.name as style_name
         FROM story_characters sc
         JOIN characters c ON c.id = sc.character_id
         JOIN character_styles cs ON cs.id = c.style_id
         WHERE sc.story_id = ANY($1) AND sc.character_id IS NOT NULL
         ORDER BY sc.story_id, sc.created_at`,
        [storyIds]
      ),
    ]);

    // Group by story_id
    const pagesByStory = new Map<string, any[]>();
    for (const p of allPages) {
      const arr = pagesByStory.get(p.story_id) || [];
      if (arr.length < 5) arr.push(p); // Max 5 pages
      pagesByStory.set(p.story_id, arr);
    }

    const charsByStory = new Map<string, any[]>();
    for (const c of allCharacters) {
      const arr = charsByStory.get(c.story_id) || [];
      if (arr.length < 4) arr.push(c); // Max 4 characters
      charsByStory.set(c.story_id, arr);
    }

    const styleByStory = new Map<string, string>();
    for (const s of allStyles) {
      styleByStory.set(s.story_id, s.style_name);
    }

    const results = stories.map((story: any) => ({
      ...story,
      style: styleByStory.get(story.id) || 'Illustration',
      pages: pagesByStory.get(story.id) || [],
      characters: charsByStory.get(story.id) || [],
    }));

    // Cache for 1 hour — these are public example stories that rarely change
    res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=3600');
    res.json(results);
  } catch (error: any) {
    console.error('Public examples error:', error);
    res.status(500).json({ error: error.message });
  }
});

router.get('/public/first', async (_req: Request, res: Response) => {
  try {
    const story = await queryOne(
      `SELECT * FROM stories WHERE is_public = true AND story_status = 'completed' ORDER BY created_at DESC LIMIT 1`
    );
    if (!story) {
      res.json(null);
      return;
    }
    const pages = await query(
      'SELECT * FROM story_pages WHERE story_id = $1 ORDER BY page_no',
      [story.id]
    );
    res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=3600');
    res.json({ story, pages });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/stories/:id — get a single story
router.get('/:id', optionalAuth, async (req: Request, res: Response) => {
  try {
    const story = await queryOne('SELECT * FROM stories WHERE id = $1', [req.params.id]);
    if (!story) {
      res.status(404).json({ error: 'Story not found' });
      return;
    }

    // Check access: owner or public
    if (story.user_id !== req.userId && !story.is_public) {
      res.status(403).json({ error: 'Access denied' });
      return;
    }

    res.json(story);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/stories/:id/pages — get story pages
router.get('/:id/pages', optionalAuth, async (req: Request, res: Response) => {
  try {
    // Verify access
    const story = await queryOne('SELECT user_id, is_public FROM stories WHERE id = $1', [req.params.id]);
    if (!story) {
      res.status(404).json({ error: 'Story not found' });
      return;
    }
    if (story.user_id !== req.userId && !story.is_public) {
      res.status(403).json({ error: 'Access denied' });
      return;
    }

    const pages = await query(
      'SELECT * FROM story_pages WHERE story_id = $1 ORDER BY page_no',
      [req.params.id]
    );
    res.json(pages);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// PATCH /api/stories/:id — update story fields
router.patch('/:id', requireAuth, async (req: Request, res: Response) => {
  try {
    const { is_public } = req.body;
    const story = await queryOne(
      `UPDATE stories SET is_public = COALESCE($1, is_public), shared_at = CASE WHEN $1 = true THEN NOW() ELSE shared_at END, updated_at = NOW()
       WHERE id = $2 AND user_id = $3 RETURNING *`,
      [is_public, req.params.id, req.userId]
    );
    if (!story) {
      res.status(404).json({ error: 'Story not found' });
      return;
    }
    res.json(story);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/stories/:id/feedback — submit story feedback
router.post('/:id/feedback', requireAuth, async (req: Request, res: Response) => {
  try {
    const storyId = req.params.id;
    const userId = req.userId!;
    const { rating, review } = req.body;

    if (!rating || rating < 1 || rating > 5) {
      res.status(400).json({ error: 'Rating must be between 1 and 5' });
      return;
    }

    // Auto-create table if not exists (idempotent migration)
    await query(`CREATE TABLE IF NOT EXISTS public.story_feedback (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      story_id TEXT NOT NULL, user_id TEXT NOT NULL,
      rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
      review TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE(story_id, user_id)
    )`);

    // Check if user already submitted feedback for this story
    const existing = await queryOne(
      'SELECT id FROM story_feedback WHERE story_id = $1 AND user_id = $2',
      [storyId, userId]
    );

    if (existing) {
      // Update existing feedback
      await query(
        'UPDATE story_feedback SET rating = $1, review = $2, updated_at = NOW() WHERE story_id = $3 AND user_id = $4',
        [rating, review, storyId, userId]
      );
    } else {
      // Insert new feedback
      await query(
        'INSERT INTO story_feedback (story_id, user_id, rating, review) VALUES ($1, $2, $3, $4)',
        [storyId, userId, rating, review]
      );
    }

    res.json({ success: true });
  } catch (error: any) {
    console.error('Feedback error:', error);
    res.status(500).json({ error: error.message });
  }
});

// GET /api/stories/:id/feedback — get user's feedback for a story
router.get('/:id/feedback', requireAuth, async (req: Request, res: Response) => {
  try {
    const feedback = await queryOne(
      'SELECT rating, review FROM story_feedback WHERE story_id = $1 AND user_id = $2',
      [req.params.id, req.userId]
    );
    res.json(feedback || null);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/stories/:id/pdf — generate and download PDF on-the-fly
router.get('/:id/pdf', requireAuth, async (req: Request, res: Response) => {
  try {
    const story = await queryOne(
      'SELECT id, title, summary, story_long_summary, cover_url, language, child_age, pages_planned, created_at, user_id FROM stories WHERE id = $1',
      [req.params.id]
    );

    if (!story) {
      res.status(404).json({ error: 'Story not found' });
      return;
    }

    if (story.user_id !== req.userId) {
      res.status(403).json({ error: 'Access denied' });
      return;
    }

    const pages = await query(
      'SELECT page_no, text, image_url FROM story_pages WHERE story_id = $1 ORDER BY page_no',
      [req.params.id]
    );

    if (pages.length === 0) {
      res.status(404).json({ error: 'Story has no pages yet' });
      return;
    }

    // Generate PDF with images — page is 4:5 portrait so the images fill
    // the whole page edge-to-edge.
    const jspdfModule = await import('jspdf');
    const { jsPDF } = jspdfModule;
    const pageWidth = 210;
    const pageHeight = pageWidth * (5 / 4); // 262.5mm
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [pageWidth, pageHeight] });

    // 1×256 PNG with alpha ramping transparent → ~85% black. Stretched by
    // addImage so PDF viewers bilinear-interpolate into a perfectly smooth
    // gradient — no banding from stacked semi-transparent rects.
    const GRADIENT_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAEACAQAAADYN9QTAAABYElEQVR4nCXCg5IQABQAwM22L9s2L9u2bbvLtm3bvGwb198089pZ/ktF6piGtDFdTE8GMsZMZI5ZyBqzkZ0cMSe5yB3zkJd8MT8FKBgLkUDhWISiFKN4LEFJSlE6lqEs5SgfK1CRSlSOVahKNarHGtSkFrVjHepSj/o0iA1pRGOa0DQ2I5HmtKBlbEVr2tCWdrE9HehIJzrTJXalG93pQU96xd70oS/96M+AOJBBDGYIQxkWhzOCkYxiNGMYG8cxnglMZBKTmRKnMo3pzGAms5gd5zCXecxnAQtZxOK4hCSWsozlrGAlq+Jq1rCWdaxnAxvZxOa4ha1sYzs72MkudrMn7mUf+znAQQ5xmCMc5Vg8zglOcorTnOEs5zjPhXiRS1zmCle5xnVucJNb3I53uMs97vOAZB7yiMc84SnP4nNe8JJXvOYNb3nHez7wkU98jl/4yje+84Of/OI3f0jh7z+MqWc8szfSKwAAAABJRU5ErkJggg==';
    const drawBottomGradient = (x: number, y: number, w: number, h: number) => {
      doc.addImage(GRADIENT_PNG, 'PNG', x, y, w, h);
    };

    // Helper: fetch image as base64
    async function fetchImageBase64(url: string): Promise<string | null> {
      try {
        const resp = await fetch(url);
        if (!resp.ok) return null;
        const buffer = await resp.arrayBuffer();
        const base64 = Buffer.from(buffer).toString('base64');
        const contentType = resp.headers.get('content-type') || 'image/png';
        return `data:${contentType};base64,${base64}`;
      } catch {
        return null;
      }
    }

    // Pre-fetch all images + logo in parallel
    const allImageUrls = [
      story.cover_url,
      ...pages.map((p: any) => p.image_url).filter(Boolean),
    ].filter(Boolean);
    const imageCache = new Map<string, string | null>();
    await Promise.all(allImageUrls.map(async (url: string) => {
      imageCache.set(url, await fetchImageBase64(url));
    }));
    const logoData = await fetchImageBase64('https://kidsnovel.com/kidsnovel-logo-white.png');

    // Cover page — full-bleed 4:5 image + title + KidsNovel logo
    if (story.cover_url) {
      const coverData = imageCache.get(story.cover_url);
      if (coverData) {
        doc.addImage(coverData, 0, 0, pageWidth, pageHeight);

        // Gradient band at the bottom with title + logo
        const stripH = 60;
        drawBottomGradient(0, pageHeight - stripH, pageWidth, stripH);

        doc.setFontSize(32);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(255, 255, 255);
        doc.text(story.title || 'Story', pageWidth / 2, pageHeight - 16, { align: 'center' });

        // KidsNovel logo (white), bottom-left inside the gradient band
        if (logoData) {
          const logoW = 38;
          const logoH = logoW * (649 / 2500); // preserve native aspect (2500×649)
          doc.addImage(logoData, 9, pageHeight - logoH - 6, logoW, logoH);
        }
      }
    }

    // Story pages — full-bleed 4:5 image with gradient text overlay at bottom
    for (const page of pages) {
      doc.addPage();

      if (page.image_url) {
        const imgData = imageCache.get(page.image_url);
        if (imgData) {
          doc.addImage(imgData, 0, 0, pageWidth, pageHeight);
        }
      }

      const cleaned = (page.text || '').replace(/^\s*Page\s*\d+[:.\-]?\s*/i, '').trim();
      if (cleaned) {
        doc.setFontSize(14);
        const textMaxWidth = pageWidth - 40;
        const split = doc.splitTextToSize(cleaned, textMaxWidth);
        const lineHeight = 6.5;
        const textBlockH = split.length * lineHeight;
        const stripH = textBlockH + 24;

        drawBottomGradient(0, pageHeight - stripH, pageWidth, stripH);

        doc.setFont('helvetica', 'normal');
        doc.setTextColor(255, 255, 255);
        doc.text(split, pageWidth / 2, pageHeight - stripH + 12, { align: 'center', lineHeightFactor: 1.4 });
      }
    }

    // Back cover — minimalist: logo centered, copyright block at the bottom.
    doc.addPage();
    doc.setFillColor(255, 254, 242); // --background from the app (#fffef2)
    doc.rect(0, 0, pageWidth, pageHeight, 'F');

    const colorLogoData = await fetchImageBase64('https://kidsnovel.com/kidsnovel-logo.png');
    if (colorLogoData) {
      const logoW = 90;
      const logoH = logoW * (649 / 2500);
      doc.addImage(colorLogoData, (pageWidth - logoW) / 2, pageHeight * 0.28, logoW, logoH);
    }

    const footerY = pageHeight - 40;
    doc.setDrawColor(220, 200, 100);
    doc.setLineWidth(0.3);
    doc.line(pageWidth / 2 - 30, footerY - 12, pageWidth / 2 + 30, footerY - 12);

    const year = new Date().getFullYear();
    doc.setFontSize(10);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(90, 90, 90);
    doc.text(`© ${year} KidsNovel   ·   kidsnovel.com`, pageWidth / 2, footerY, { align: 'center' });

    doc.setFontSize(8);
    doc.setTextColor(140, 140, 140);
    doc.text('For personal use only. Not for commercial resale.', pageWidth / 2, footerY + 7, { align: 'center' });

    const refId = (story.id || '').toString().slice(0, 8).toUpperCase();
    const createdDate = story.created_at
      ? new Date(story.created_at).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' })
      : '';
    doc.text(`Ref: ${refId}${createdDate ? '   ·   ' + createdDate : ''}`, pageWidth / 2, footerY + 14, { align: 'center' });

    // Send PDF as response
    const pdfBuffer = Buffer.from(doc.output('arraybuffer'));
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="story-${story.id}.pdf"`);
    res.send(pdfBuffer);

    console.log(`[PDF] Generated on-the-fly for story ${story.id} (${pages.length} pages)`);
  } catch (error: any) {
    console.error('PDF generation error:', error);
    res.status(500).json({ error: 'Failed to generate PDF' });
  }
});

// PATCH /api/stories/:id/approve — approve story and trigger generation via 04-story-generation
router.patch('/:id/approve', requireAuth, storyGenLimiter, async (req: Request, res: Response) => {
  try {
    const storyId = req.params.id as string;
    const userId = req.userId!;

    console.log(`[Approve] storyId=${storyId}, userId=${userId}`);

    // First find the story by ID only (for debugging)
    const story = await queryOne(
      "SELECT * FROM stories WHERE id = $1",
      [storyId]
    );

    if (!story) {
      console.log(`[Approve] Story ${storyId} does not exist in DB`);
      res.status(404).json({ error: 'Story not found' });
      return;
    }

    console.log(`[Approve] Story found: status=${story.story_status}, db_user_id=${story.user_id}, req_user_id=${userId}, match=${story.user_id === userId}`);

    // Verify ownership
    if (story.user_id !== userId) {
      res.status(403).json({ error: 'Access denied' });
      return;
    }

    // Idempotency: if already approved/generating/completed, don't debit again
    if (story.story_status !== 'awaiting_approval' && story.story_status !== 'content_ready' && story.story_status !== 'pending') {
      res.json({ success: true, story_id: storyId, already_approved: true });
      return;
    }

    const pagesPlanned = req.body.pages_planned || story.pages_planned;

    // Debit tokens atomically
    const approveResult = await withTransaction(async (client) => {
      const balRes = await client.query(
        'SELECT COALESCE(SUM(change), 0) as balance FROM tokens_ledger WHERE user_id = $1',
        [userId]
      );
      const balance = balRes.rows[0]?.balance || 0;
      if (balance < pagesPlanned) return null;

      await client.query(
        `INSERT INTO tokens_ledger (user_id, change, reason, balance_after, ref_type, ref_id)
         VALUES ($1, $2, 'Story pages generation', $3, 'story', $4)`,
        [userId, -pagesPlanned, balance - pagesPlanned, storyId]
      );
      await client.query(
        "UPDATE stories SET story_status = 'approved', pages_planned = $1, updated_at = NOW() WHERE id = $2",
        [pagesPlanned, storyId]
      );
      return { ok: true };
    });

    if (!approveResult) {
      res.status(400).json({ error: 'Insufficient tokens for story pages' });
      return;
    }

    await updateStoryStatus(storyId, 'approved', userId);

    // Enqueue story generation via Cloud Tasks. The worker endpoint on
    // 04-story-generation (/jobs/story/generate/:id) runs the full pipeline
    // synchronously inside the task request, keeping Cloud Run CPU allocated.
    //
    // Previous implementation called fetch() directly to 04-story-generation's
    // POST /generate endpoint, which was fire-and-forget and suffered from
    // CPU throttling (3-minute stalls after outline completion).
    try {
      await enqueueStoryGenerationJob(storyId, userId);
      console.log(`[Approve] Cloud Task enqueued for story ${storyId}`);
    } catch (enqueueErr: any) {
      console.error(`[Approve] Failed to enqueue story ${storyId}:`, enqueueErr?.message || enqueueErr);
      // Don't fail the user request — the story is already approved and
      // tokens debited. A stalled-story reconciliation cron would pick
      // this up. Log loudly for manual intervention.
    }

    res.json({ success: true, story_id: storyId });
  } catch (error: any) {
    console.error('Story approval error:', error);
    res.status(500).json({ error: error.message });
  }
});

// DELETE /api/stories/:id — delete story and related data
router.delete('/:id', requireAuth, async (req: Request, res: Response) => {
  try {
    await withTransaction(async (client) => {
      // Verify ownership
      const result = await client.query('SELECT id FROM stories WHERE id = $1 AND user_id = $2', [req.params.id, req.userId]);
      if (result.rows.length === 0) {
        throw Object.assign(new Error('Story not found'), { status: 404 });
      }

      await client.query('DELETE FROM story_pages WHERE story_id = $1', [req.params.id]);
      await client.query('DELETE FROM story_characters WHERE story_id = $1', [req.params.id]);
      await client.query('DELETE FROM stories WHERE id = $1', [req.params.id]);
    });

    res.json({ success: true });
  } catch (error: any) {
    const status = error.status || 500;
    res.status(status).json({ error: error.message });
  }
});

// ────────────────────────────────────────────────────────────
// STORY PREVIEW
// ────────────────────────────────────────────────────────────

router.post('/preview', requireAuth, storyGenLimiter, async (req: Request, res: Response) => {
  try {
    const userId = req.userId!;
    // Support both { params: {...} } and flat body formats from frontend
    const params = req.body.params || req.body;
    const openRouterKey = process.env.OPENROUTER_API_KEY;

    if (!openRouterKey) throw new Error('OPENROUTER_API_KEY not configured');

    await ensureAppearanceSheetColumn();

    // Pre-flight balance check — fail fast for 0-token users so we don't
    // burn OpenRouter calls. The actual debit happens AFTER the preview is
    // fully generated and the cover image is in place, so a user whose
    // preview generation fails midway (OpenRouter error, cover timeout,
    // model returns bad JSON) doesn't lose their token. Same pattern as
    // character generation.
    const preBalance = await queryOne<{ balance: number }>(
      'SELECT COALESCE(SUM(change), 0)::int as balance FROM tokens_ledger WHERE user_id = $1',
      [userId]
    );
    if ((preBalance?.balance || 0) < 1) {
      res.status(402).json({ error: 'Insufficient tokens' });
      return;
    }

    // Create story shell
    const story = await queryOne(
      `INSERT INTO stories (user_id, child_age, language, theme, interest, custom_prompt, pages_planned, story_status, story_preview_status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'pending', 'generating')
       RETURNING *`,
      [
        userId,
        parseInt(params.age) || 6,
        params.language || 'en',
        params.content_type === 'theme' ? params.story_content.split(', Interest: ')[0].replace('Theme: ', '') : null,
        params.content_type === 'theme' ? params.story_content.split(', Interest: ')[1] : null,
        params.content_type === 'custom' ? params.story_content : null,
        parseInt(params.pages_planned) || 10,
      ]
    );

    if (!story) throw new Error('Failed to create story');

    // Update realtime
    await updateStoryStatus(story.id, 'pending', userId);

    // Validate max characters (server-side enforcement)
    const MAX_CHARACTERS_PER_STORY = 3;
    if (params.character_ids?.length > MAX_CHARACTERS_PER_STORY) {
      res.status(400).json({ error: `Maximum ${MAX_CHARACTERS_PER_STORY} characters per story` });
      return;
    }

    // Fetch selected characters
    let selectedCharacters: any[] = [];
    if (params.character_ids?.length > 0) {
      selectedCharacters = await query(
        `SELECT c.id, c.name, c.render_url, c.appearance_sheet, c.target_age, c.gender, c.style_id, cs.name as style_name
         FROM characters c LEFT JOIN character_styles cs ON c.style_id = cs.id
         WHERE c.id = ANY($1)`,
        [params.character_ids]
      );
    }

    const characterInfo = selectedCharacters.map((c: any) => ({
      name: c.name, age: c.target_age, style: c.style_name || null,
    }));

    // TEXT: OpenRouter -> Claude Sonnet 5
    const systemPrompt = buildStoryPreviewSystemPrompt();
    const userPrompt = buildStoryPreviewUserPrompt(params, story, characterInfo);

    const textResp = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${openRouterKey}`,
        'Content-Type': 'application/json',
        'X-Title': 'KidsNovel Story Creator',
      },
      body: JSON.stringify({
        model: 'anthropic/claude-sonnet-5',
        max_tokens: 4000,
        temperature: 0.9,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
    });

    if (!textResp.ok) {
      const errorText = await textResp.text();
      throw new Error(`OpenRouter (text) failed: ${textResp.status} ${errorText}`);
    }

    const textData = await textResp.json() as any;
    const content = textData?.choices?.[0]?.message?.content;
    if (!content) throw new Error('No content from OpenRouter');

    let parsed: any;
    try {
      let cleaned = content.trim();
      if (cleaned.startsWith('```json')) cleaned = cleaned.replace(/^```json\s*/, '').replace(/\s*```$/, '');
      else if (cleaned.startsWith('```')) cleaned = cleaned.replace(/^```\s*/, '').replace(/\s*```$/, '');
      parsed = JSON.parse(cleaned);
    } catch {
      throw new Error('Invalid JSON from model');
    }

    // Persist story content
    await query(
      `UPDATE stories SET title = $1, summary = $2, story_long_summary = $3, cover_image_prompt = $4,
       story_status = 'content_generating', story_preview_status = 'completed' WHERE id = $5`,
      [parsed.story_title, parsed.story_summary, parsed.story_long_summary, parsed.cover_prompt, story.id]
    );

    // Insert story_characters — match by name first, then by position for unmatched
    if (parsed.story_characters?.length) {
      const resolvedStyle = selectedCharacters?.[0]?.style_name || 'Claymation';
      const usedCharacterIds = new Set<string>();

      for (let i = 0; i < parsed.story_characters.length; i++) {
        const ch = parsed.story_characters[i];
        // Sanitize age — Claude sometimes returns non-integer values
        ch.age = parseInt(ch.age) || null;

        // Try exact name match first
        let match = selectedCharacters.find((s: any) =>
          !usedCharacterIds.has(s.id) && s.name.toLowerCase() === String(ch.name).toLowerCase()
        );

        // Fallback: match by position (Claude may rename characters)
        if (!match && i < selectedCharacters.length && !usedCharacterIds.has(selectedCharacters[i].id)) {
          match = selectedCharacters[i];
          console.log(`Character "${ch.name}" matched by position to "${match.name}" (id: ${match.id})`);
        }

        if (match) {
          usedCharacterIds.add(match.id);
          await query(
            `INSERT INTO story_characters (story_id, character_id, name, age, gender, style, role, description, source)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'user')`,
            [story.id, match.id, ch.name, ch.age ?? match.target_age, match.gender, match.style_name, ch.role, ch.description]
          );
        } else {
          await query(
            `INSERT INTO story_characters (story_id, character_id, name, age, style, role, description, source)
             VALUES ($1, NULL, $2, $3, $4, $5, $6, 'claude')`,
            [story.id, ch.name, ch.age, resolvedStyle, ch.role, ch.description]
          );
        }
      }
    }

    // Mark content ready
    await query("UPDATE stories SET story_status = 'content_ready' WHERE id = $1", [story.id]);
    await updateStoryStatus(story.id, 'content_ready', userId);

    // CHAR IMAGES: Gemini via OpenRouter
    const pendingChars = await query(
      'SELECT * FROM story_characters WHERE story_id = $1 AND image_url IS NULL ORDER BY created_at',
      [story.id]
    );

    // Generate character images in parallel (max 2 concurrent to respect API rate limits)
    const charImagePromises = pendingChars.map((sc: any) => async () => {
      try {
        let existingRenderUrl: string | undefined;
        let appearanceSheet: string | null = null;
        if (sc.character_id) {
          const baseChar = await queryOne(
            'SELECT render_url, appearance_sheet, target_age, gender FROM characters WHERE id = $1',
            [sc.character_id]
          );
          existingRenderUrl = baseChar?.render_url || undefined;
          appearanceSheet = baseChar?.appearance_sheet || null;
          if (!appearanceSheet && baseChar?.render_url) {
            // Legacy character from before sheets existed. The render is the
            // source of truth (and is a cartoon — no safety-filter risk), so
            // caption it once and store the result for every future story.
            appearanceSheet = await generateAppearanceSheet(baseChar.render_url, baseChar.target_age, baseChar.gender, openRouterKey);
            if (appearanceSheet) {
              await query('UPDATE characters SET appearance_sheet = $1 WHERE id = $2', [appearanceSheet, sc.character_id]).catch(() => {});
            }
          }
        }

        const publicUrl = await generateAndUploadCharacterImage(sc, existingRenderUrl, appearanceSheet, openRouterKey, userId, story.id);
        await query('UPDATE story_characters SET image_url = $1 WHERE id = $2', [publicUrl, sc.id]);
      } catch (e) {
        console.error(`Character ${sc.name} image failed:`, e);
      }
    });
    // Run up to 2 at a time to balance speed vs API limits
    for (let i = 0; i < charImagePromises.length; i += 2) {
      await Promise.all(charImagePromises.slice(i, i + 2).map(fn => fn()));
    }

    // COVER: Generate after characters
    const doneChars = await query(
      `SELECT sc.name, sc.image_url, c.appearance_sheet
       FROM story_characters sc LEFT JOIN characters c ON c.id = sc.character_id
       WHERE sc.story_id = $1 AND sc.image_url IS NOT NULL`,
      [story.id]
    );

    const storyRow = await queryOne('SELECT cover_image_prompt FROM stories WHERE id = $1', [story.id]);

    if (storyRow?.cover_image_prompt && doneChars.length > 0) {
      try {
        // Condensed sheets (Subject/Hair/Eyes) keep each character's identity
        // anchored in text alongside the reference images without blowing up
        // the prompt on multi-character covers.
        const characterNotes = doneChars
          .filter((c: any) => c.appearance_sheet)
          .map((c: any) => `${c.name} — ${condenseAppearanceSheet(c.appearance_sheet)}`)
          .join('\n');
        const coverUrl = await generateAndUploadCover(
          storyRow.cover_image_prompt,
          doneChars.map((c: any) => c.image_url).filter(Boolean),
          characterNotes,
          openRouterKey, userId, story.id
        );
        await query('UPDATE stories SET cover_url = $1, last_error_message = NULL WHERE id = $2', [coverUrl, story.id]);
      } catch (e) {
        console.error('Cover generation failed:', e);
      }
    }

    // Set awaiting_approval in PostgreSQL (required for approve endpoint) AND Firestore (realtime)
    await query("UPDATE stories SET story_status = 'awaiting_approval' WHERE id = $1", [story.id]);
    await updateStoryStatus(story.id, 'awaiting_approval', userId);

    // Debit 1 token now that the preview is fully generated and ready to
    // display in the popup. We use pg_advisory_xact_lock(hashtext(userId))
    // to serialize concurrent debits/credits for the SAME user within a
    // transaction — Postgres doesn't allow SELECT ... FOR UPDATE on a
    // query that has aggregate functions (SUM), and a previous version
    // of this code tripped that rule silently (error caught below,
    // preview shipped, token never charged). Different users don't block
    // each other because their hashtext() values differ. The lock is
    // released automatically on COMMIT/ROLLBACK.
    try {
      await withTransaction(async (client) => {
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [userId]);
        const balRes = await client.query(
          'SELECT COALESCE(SUM(change), 0)::int as balance FROM tokens_ledger WHERE user_id = $1',
          [userId]
        );
        const currentBalance = balRes.rows[0]?.balance || 0;
        if (currentBalance < 1) {
          console.warn(`[preview] skipping debit for story ${story.id}: balance went to ${currentBalance}`);
          return;
        }
        await client.query(
          `INSERT INTO tokens_ledger (user_id, change, balance_after, reason, ref_type, ref_id)
           VALUES ($1, -1, $2, 'story_preview', 'story', $3)`,
          [userId, currentBalance - 1, story.id]
        );
      });
    } catch (debitErr: any) {
      console.error(`[preview] token debit failed for story ${story.id}:`, debitErr?.message || debitErr);
    }

    res.json({ ok: true, story_id: story.id });
  } catch (error: any) {
    console.error('Story preview error:', error);
    res.status(500).json({ error: error.message });
  }
});

// ────────────────────────────────────────────────────────────
// IMAGE GENERATION HELPERS
// ────────────────────────────────────────────────────────────

async function generateAndUploadCharacterImage(
  sc: any, existingRenderUrl: string | undefined, appearanceSheet: string | null, openRouterKey: string, userId: string, storyId: string
): Promise<string> {
  const styleText = sc.style || "children's illustration";
  const basePrompt = `Create a ${styleText} children's character portrait of "${sc.name}"${sc.age ? ` who must look exactly ${sc.age} years old` : ''}. Maintain natural human proportions. Single subject only, centered composition, pure white background (#FFFFFF), neutral studio lighting, 1:1 square aspect ratio, high quality.`;
  const conservativeNote = existingRenderUrl
    ? " Keep the character's face, hair, and body exactly the same as the reference image."
    : "";
  const detail = sc.description ? ` Details: ${sc.description}` : "";
  // Full sheet here (not condensed): this render defines the character for
  // the whole story, and it's a single-subject prompt with budget to spare.
  const sheetClause = appearanceSheet ? `\nAppearance:\n${appearanceSheet}` : '';
  const prompt = `${basePrompt}${conservativeNote}${detail}${sheetClause}`.trim();

  const content: any[] = [{ type: 'text', text: prompt }];
  if (existingRenderUrl) content.push({ type: 'image_url', image_url: { url: existingRenderUrl } });

  const resp = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${openRouterKey}`,
      'Content-Type': 'application/json',
      'X-Title': 'KidsNovel Character Generator',
    },
    body: JSON.stringify({
      model: 'google/gemini-2.5-flash-image',
      messages: [{ role: 'user', content }],
      modalities: ['image', 'text'],
      temperature: 0.3,
    }),
  });

  if (!resp.ok) throw new Error(`OpenRouter (image) failed: ${resp.status}`);

  const data = await resp.json() as any;
  const images = data?.choices?.[0]?.message?.images;
  if (!images?.length) throw new Error('No images in response');

  const dataUrl = images[0]?.image_url?.url;
  if (!dataUrl?.startsWith('data:image/')) throw new Error('Invalid image URL');

  const mime = (dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,/)?.[1]) || 'image/png';
  const base64 = dataUrl.split(',')[1];
  if (!base64) throw new Error('No base64 payload');

  const bytes = Buffer.from(base64, 'base64');
  const ext = mime.split('/')[1] || 'png';
  const filename = `${sc.name.replace(/\s+/g, '_')}_${Date.now()}.${ext}`;
  const storagePath = `${userId}/${storyId}/${filename}`;

  return uploadFile('story-images', storagePath, bytes, mime);
}

async function generateAndUploadCover(
  coverPrompt: string, refImageUrls: string[], characterNotes: string, openRouterKey: string, userId: string, storyId: string
): Promise<string> {
  const prompt = `${coverPrompt}. High-quality children's book cover illustration, vibrant colors, engaging composition. NO text overlay.${characterNotes ? `\nCharacters:\n${characterNotes}` : ''}`;

  const content: any[] = [{ type: 'text', text: prompt }];
  for (const url of refImageUrls.slice(0, 4)) {
    content.push({ type: 'image_url', image_url: { url } });
  }

  const resp = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${openRouterKey}`,
      'Content-Type': 'application/json',
      'X-Title': 'KidsNovel Cover Generator',
    },
    body: JSON.stringify({
      model: 'google/gemini-2.5-flash-image',
      messages: [{ role: 'user', content }],
      modalities: ['image', 'text'],
      temperature: 0.7,
      image_config: { aspect_ratio: '4:5' },
    }),
  });

  if (!resp.ok) throw new Error(`OpenRouter (cover) failed: ${resp.status}`);

  const data = await resp.json() as any;
  const images = data?.choices?.[0]?.message?.images;
  if (!images?.length) throw new Error('No cover images');

  const dataUrl = images[0]?.image_url?.url;
  if (!dataUrl?.startsWith('data:image/')) throw new Error('Invalid cover image');

  const mime = (dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,/)?.[1]) || 'image/png';
  const base64 = dataUrl.split(',')[1];
  const bytes = Buffer.from(base64, 'base64');
  const ext = mime.split('/')[1] || 'png';
  const coverName = `cover_${Date.now()}.${ext}`;
  const storagePath = `${userId}/${storyId}/${coverName}`;

  return uploadFile('story-covers', storagePath, bytes, mime);
}

// ────────────────────────────────────────────────────────────
// PROMPT HELPERS
// ────────────────────────────────────────────────────────────

function buildStoryPreviewSystemPrompt(): string {
  return `You are an expert children's story writer.

INPUTS the user will provide:
- language, target_age, story_content, characters array

GOALS
- Create a child-appropriate story concept and cast list.
- Keep user-supplied characters' identity consistent.
- Output MUST be raw JSON with EXACTLY these keys:
  { "story_title": string, "story_summary": string, "story_long_summary": string, "cover_prompt": string, "story_characters": [Character] }

Character shape: { name, age, style, role, description }

CRITICAL: For user-provided characters, use their exact names in story_characters. Description should ONLY contain story-specific elements (clothing, accessories).

CRITICAL: Any NEW supporting character you invent must be clearly visually distinct from the user-provided characters and from each other — different hair colour/length, build, and colouring. Characters who share hair, age, and colouring get visually confused during image generation.

CRITICAL: If the user specifies a real place, name, or specific detail in story_content, preserve it exactly — do not rename or replace it with a fictional alternative.

READING LEVELS by age (strictly follow these guidelines):
1-3 (Toddlers): Max 5-10 words per page. 1 very short sentence per page. Only simple concrete nouns and verbs (mama, dog, run, big). Repetitive phrases and patterns. Total story 50-150 words.
4-6 (Early Readers): 15-30 words per page. 1-3 short sentences per page. Simple everyday vocabulary, basic adjectives, short dialogue allowed. Gentle repetition. Total story 200-500 words.
7-8 (Young Readers): 30-60 words per page. 2-4 sentences per page. Richer vocabulary, descriptive language, simple dialogue, clear beginning-middle-end plot. Total story 400-800 words.`;
}

function buildStoryPreviewUserPrompt(params: any, story: any, characterInfo: any[]): string {
  return `Create a children's story with:
- language: ${params.language || 'en'}
- target_age: ${params.age} years old
- story_content: ${story.theme && story.interest ? `Theme: ${story.theme}, Interest: ${story.interest}` : story.custom_prompt || params.story_content || 'adventure and friendship'}
- characters: ${JSON.stringify(characterInfo)}

Generate a story concept with title, summary, cover_prompt, and character list.
Use the provided character names in your story_characters output.`;
}

export default router;
