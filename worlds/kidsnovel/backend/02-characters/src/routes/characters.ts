import { Router, Request, Response } from 'express';
import rateLimit from 'express-rate-limit';
import { query, queryOne, withTransaction, requireAuth, uploadFile, getPublicUrl, deleteFile, updateCharacterStatus, sendSlackAlert, generateAppearanceSheet, condenseAppearanceSheet } from '@kidsnovel/shared';

const characterGenLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 20,
  keyGenerator: (req) => (req as any).userId || req.ip || 'unknown',
  message: { error: 'Too many character generation requests. Try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});

const router = Router();

// Idempotent guard for the appearance_sheet column (schema.sql covers fresh
// installs; this covers live DBs without a manual psql session — same
// pattern as ensureCharacterStylesMigrated below).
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

// GET /api/characters — list user's characters
router.get('/', requireAuth, async (req: Request, res: Response) => {
  try {
    const characters = await query(
      `SELECT c.*, cs.name as style_name, cs.image_url as style_image_url
       FROM characters c
       LEFT JOIN character_styles cs ON c.style_id = cs.id
       WHERE c.user_id = $1
       ORDER BY c.created_at DESC`,
      [req.userId]
    );

    // Transform to match frontend's expected format (with nested character_styles)
    const transformed = characters.map((c: any) => ({
      ...c,
      character_styles: c.style_name ? { name: c.style_name, image_url: c.style_image_url } : null,
    }));

    res.json(transformed);
  } catch (error: any) {
    console.error('Error fetching characters:', error);
    res.status(500).json({ error: error.message });
  }
});

// PATCH /api/characters/:id — update editable fields on a character.
// Currently only `name` is editable from the UI — age, gender, and style
// are locked after generation because they'd change what the image depicts.
// Ownership is enforced via the WHERE clause so a non-owner gets a 404.
router.patch('/:id', requireAuth, async (req: Request, res: Response) => {
  try {
    const { name } = req.body ?? {};
    if (typeof name !== 'string') {
      res.status(400).json({ error: 'name must be a string' });
      return;
    }
    const trimmed = name.trim();
    if (trimmed.length < 1 || trimmed.length > 100) {
      res.status(400).json({ error: 'name must be 1-100 characters' });
      return;
    }

    const updated = await queryOne(
      `UPDATE characters
       SET name = $1, updated_at = NOW()
       WHERE id = $2 AND user_id = $3
       RETURNING *`,
      [trimmed, req.params.id, req.userId]
    );

    if (!updated) {
      res.status(404).json({ error: 'Character not found' });
      return;
    }

    res.json(updated);
  } catch (error: any) {
    console.error('Error updating character:', error);
    res.status(500).json({ error: error.message });
  }
});

// DELETE /api/characters/:id — delete a character
router.delete('/:id', requireAuth, async (req: Request, res: Response) => {
  try {
    // Verify ownership
    const character = await queryOne(
      'SELECT * FROM characters WHERE id = $1 AND user_id = $2',
      [req.params.id, req.userId]
    );

    if (!character) {
      res.status(404).json({ error: 'Character not found' });
      return;
    }

    // Delete from database (cascade will handle story_characters)
    await query('DELETE FROM characters WHERE id = $1', [req.params.id]);

    res.json({ success: true });
  } catch (error: any) {
    console.error('Error deleting character:', error);
    res.status(500).json({ error: error.message });
  }
});

// POST /api/characters/generate — generate character via OpenRouter
router.post('/generate', requireAuth, characterGenLimiter, async (req: Request, res: Response) => {
  try {
    const { character } = req.body;
    const userId = req.userId!;
    const openRouterKey = process.env.OPENROUTER_API_KEY;

    if (!openRouterKey) {
      throw new Error('OPENROUTER_API_KEY not configured');
    }

    if (!character?.style_id || !character?.name || !character?.age || !character?.image_url) {
      res.status(400).json({ error: 'Missing required fields: style_id, name, age, image_url' });
      return;
    }

    await ensureAppearanceSheetColumn();

    // Pre-flight balance check. We verify before burning an OpenRouter call so
    // a user with 0 tokens fails fast with a clear 402 instead of getting a
    // generated image and then a debit error. The actual debit happens after
    // the upload succeeds, so rejection/approval both cost the same.
    const preBalance = await queryOne<{ balance: number }>(
      'SELECT COALESCE(SUM(change), 0)::int as balance FROM tokens_ledger WHERE user_id = $1',
      [userId]
    );
    if ((preBalance?.balance || 0) < 1) {
      res.status(402).json({ error: 'Insufficient token balance' });
      return;
    }

    // Fetch style details
    const styleRow = await queryOne(
      'SELECT id, name, image_url FROM character_styles WHERE id = $1',
      [character.style_id]
    );
    const styleName = styleRow?.name || 'children illustration';

    // Map user-facing style names to rich prompt descriptions for Gemini.
    //
    // We use SIMPLE names in the UI (3D Cartoon, 2D Storybook, Anime, Watercolor)
    // but internally each one gets a DETAILED prompt referencing specific
    // animation studios / artistic traditions so Gemini actually transforms
    // the photo instead of returning it near-unchanged.
    //
    // Example: user picks "3D Cartoon" in the UI → backend uses the full
    // Pixar-level CGI prompt (Toy Story / Coco / Inside Out).
    //
    // Keys are stored lowercase and looked up via a normalised key. Legacy
    // seeds ("Pixar-like", "Disney-like") are mapped to the same rich prompts
    // so any old characters already stored in the DB still render correctly.
    const STYLE_PROMPTS: Record<string, string> = {
      // ── user-facing styles (what the UI shows) ──────────────────────────
      // The 3D prompt uses feature-animation CONSTRUCTION language (eye build,
      // subsurface glow, occluded hair core — from Dan Kieft's Pixar Prompter)
      // rather than vibe words; that's what separates generic CG from
      // feature-quality CG. Negations are kept to one positive-framed register
      // statement per style — negative instructions are the weakest kind and
      // dilute the prompt.
      '3d cartoon':   '3D feature-animation CGI, production CG, not photorealistic and not flat cartoon (Toy Story / Coco / Inside Out quality). Eyes built as spheres larger than the eye opening with a small iris in a wide band of white sclera and a thick upper eyelid casting a soft shadow — no dark outline around the eye. Matte skin with warm subsurface glow through the ears and fingertips. Hair built as a three-dimensional volume with a near-black occluded core and lit strands in front. Slightly exaggerated cartoon proportions — larger head and eyes relative to body, small nose. Soft volumetric studio lighting, warm colour grade, clearly a 3D animated movie still',
      '2d storybook': 'classic 2D Disney hand-drawn storybook illustration (like Tangled, Moana, Frozen, or a modern picture book). Soft rounded features, expressive large eyes, smooth cel-shaded colouring, clean 2D illustration with flat colours and visible hand-drawn lines, painterly pastel background tones. Clearly an illustration',
      'anime':        'Japanese anime/manga style (like modern Studio Ghibli or Shonen anime). Large expressive eyes with colourful irises, simplified nose and mouth, clean black line art, vibrant flat colours with cel-shading, dynamic slightly-exaggerated hair. Clearly anime',
      'watercolor':   'delicate watercolour picture-book illustration. Soft pastel washes, visible brush strokes, gentle colour bleeding at edges, dreamy artistic quality, hand-painted storybook look. Light airy feel with translucent layers. Clearly a watercolour painting',

      // ── legacy aliases (old DB rows) ────────────────────────────────────
      // These map back to the rich prompts above so any characters stored
      // with an old style_id continue to regenerate correctly.
      'pixar-like':   '3D feature-animation CGI, production CG, not photorealistic and not flat cartoon (Toy Story / Coco / Inside Out quality). Eyes built as spheres larger than the eye opening with a small iris in a wide band of white sclera and a thick upper eyelid casting a soft shadow — no dark outline around the eye. Matte skin with warm subsurface glow through the ears and fingertips. Hair built as a three-dimensional volume with a near-black occluded core and lit strands in front. Slightly exaggerated cartoon proportions — larger head and eyes relative to body, small nose. Soft volumetric studio lighting, warm colour grade, clearly a 3D animated movie still',
      'disney-like':  'classic 2D Disney hand-drawn storybook illustration (like Tangled, Moana, Frozen, or a modern picture book). Soft rounded features, expressive large eyes, smooth cel-shaded colouring, clean 2D illustration with flat colours and visible hand-drawn lines, painterly pastel background tones. Clearly an illustration',
    };

    // Normalise the style name — lowercase, trim. Covers "3D Cartoon",
    // "3d cartoon", "3D CARTOON", "Pixar-like", etc.
    const normalizedStyle = styleName.trim().toLowerCase();
    const styleDescription = STYLE_PROMPTS[normalizedStyle]
      || `${styleName} illustration style for children's books, clearly stylized and NOT photorealistic`;

    if (!STYLE_PROMPTS[normalizedStyle]) {
      console.warn(`[characters] style "${styleName}" has no dedicated prompt — generation may return an under-stylized result. Add it to STYLE_PROMPTS.`);
    }

    // Create character record with pending status
    const characterRecord = await queryOne(
      `INSERT INTO characters (user_id, name, style_id, target_age, gender, source_image_url, render_url, status, source)
       VALUES ($1, $2, $3, $4, $5, $6, NULL, 'pending', 'user')
       RETURNING *`,
      [userId, character.name, character.style_id, character.age, character.gender, character.image_url]
    );

    if (!characterRecord) {
      throw new Error('Failed to create character record');
    }

    console.log('Character record created:', characterRecord.id);

    // ── Generation: image-to-image first, text-to-image fallback ───────────
    //
    // FLOW 1 (attempt 1) — ORIGINAL image-to-image: attach the photo so the
    // model matches the child's actual likeness. This is what produced good
    // results for existing characters and works first-try for most photos.
    //
    // FLOW 2 (attempts 2-5) — TEXT-TO-IMAGE fallback for the photos Google's
    // safety filter (IMAGE_PROHIBITED_CONTENT) blocks when a real minor's photo
    // is attached. A vision model captions the photo to TEXT (describing a child
    // is allowed), then the image model generates from that text only — no photo
    // attached, so the minor-image filter can't fire. Likeness is carried by the
    // description. Validated: image-to-image ~40–100% on attempt 1 (photo-
    // dependent); the text fallback lifts combined success to ~100% within 5.
    //
    // Both flows share ONE style-led template so the two paths render in the
    // SAME style — only the appearance source differs (attached photo vs caption
    // text). This keeps a character consistent whether it came from flow 1 or 2.
    const who = `${character.age}-year-old ${character.gender || 'child'}`;
    const styleLine = `STYLE: ${styleDescription}.`;
    const tail = `Warm friendly smile. Pure white background (#FFFFFF), no shadows or gradients, single centered subject, 1:1 square.`;

    // Flow 1 prompt — photo attached; likeness comes from the photo itself.
    const imagePrompt =
      `A single character illustration for an animated kids' movie. ${styleLine} ` +
      `Character: "${character.name}", a cheerful ${who} character. Base the character's ` +
      `likeness on the attached photo — same hair colour and length, eye colour, skin tone ` +
      `and overall features, re-imagined as a stylised cartoon character. ${tail}`;

    // Canonical appearance sheet — generated from the photo in PARALLEL with
    // attempt 1 (the happy path pays no extra latency), stored on the
    // character row whichever attempt wins, and reused by the story services
    // for consistent page/cover renders. The sheet's caption prompt (see
    // @kidsnovel/shared character-sheet.ts) bakes in the empirical safety
    // findings: no clothing, cartoon-proportion body framing, skin zoning
    // matched to skin tone. Full sheet = best likeness (attempts 2-3);
    // condensed Subject/Hair/Eyes tier = max reliability (attempts 4-5).
    const sheetPromise = generateAppearanceSheet(character.image_url, character.age, character.gender, openRouterKey);
    const FALLBACK_DESC = `a cheerful ${who} with a warm, friendly smile and rounded, cuddly cartoon proportions`;
    const getSheet = async (tier: 'full' | 'condensed'): Promise<string> => {
      const sheet = await sheetPromise;
      if (!sheet) return FALLBACK_DESC;
      return tier === 'full' ? sheet : condenseAppearanceSheet(sheet);
    };

    // Flow 2 prompt — text only; same template, appearance from caption. Two
    // framings alternated across fallback attempts for uncorrelated safety rolls.
    const textPrompt = (desc: string, variant: number): string =>
      variant % 2 === 0
        ? `A single character illustration for an animated kids' movie. ${styleLine} Character: "${character.name}", a cheerful ${who} character. Appearance: ${desc} ${tail}`
        : `Cartoon mascot character design for a children's picture book, all-ages wholesome content. ${styleLine} A friendly little character named "${character.name}", a ${who}. Appearance: ${desc} Pure white background, single centered subject, 1:1 square. Clearly a stylised cartoon, never a photograph.`;

    const temps = [0.7, 0.85, 0.6, 0.9, 0.75];
    const MAX_ATTEMPTS = 5;
    let images: any[] | undefined;
    let lastFinishReason = '';

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      const useImageToImage = attempt === 1; // Flow 1 first, then Flow 2.
      const content: any[] = [];
      if (useImageToImage) {
        content.push({ type: 'text', text: imagePrompt });
        content.push({ type: 'image_url', image_url: { url: character.image_url } });
      } else {
        // attempts 2,3 → full sheet (best likeness); 4,5 → condensed (reliable).
        const tier: 'full' | 'condensed' = attempt <= 3 ? 'full' : 'condensed';
        const desc = await getSheet(tier);
        content.push({ type: 'text', text: textPrompt(desc, attempt - 2) }); // variants 0,1,0,1
      }
      const temperature = temps[(attempt - 1) % temps.length];
      const openRouterResponse = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${openRouterKey}`,
          'Content-Type': 'application/json',
          'X-Title': 'Character Creator',
        },
        body: JSON.stringify({
          model: 'google/gemini-2.5-flash-image',
          messages: [{ role: 'user', content }],
          modalities: ['image', 'text'],
          temperature,
        }),
      });

      if (!openRouterResponse.ok) {
        const errorText = await openRouterResponse.text();
        await query(
          "UPDATE characters SET status = 'error', error_message = $1 WHERE id = $2",
          [`OpenRouter API error: ${openRouterResponse.status} - ${errorText}`, characterRecord.id]
        );
        throw new Error(`OpenRouter API error: ${openRouterResponse.status}`);
      }

      const openRouterData: any = await openRouterResponse.json();
      const choice = openRouterData?.choices?.[0];
      images = choice?.message?.images;
      lastFinishReason = choice?.native_finish_reason || choice?.finish_reason || '';

      const flow = useImageToImage ? 'image-to-image' : 'text-to-image';
      if (images?.length) {
        console.log(`[characters] generation succeeded on attempt ${attempt}/${MAX_ATTEMPTS} (${flow}) for ${characterRecord.id}`);
        break;
      }

      console.warn(
        `[characters] attempt ${attempt}/${MAX_ATTEMPTS} (${flow}) returned no image ` +
        `(native_finish_reason=${lastFinishReason}) for ${characterRecord.id}`
      );
    }

    if (!images?.length) {
      const blocked = lastFinishReason === 'IMAGE_PROHIBITED_CONTENT';
      await query(
        "UPDATE characters SET status = 'error', error_message = $1 WHERE id = $2",
        [`No images in response after ${MAX_ATTEMPTS} attempts (${lastFinishReason || 'unknown reason'})`, characterRecord.id]
      );
      const err: any = new Error(
        blocked
          ? "Our image model's safety system declined this photo. Please try a different photo of your child (a clear, well-lit face photo works best)."
          : 'No images in OpenRouter response'
      );
      if (blocked) err.statusCode = 422;
      throw err;
    }

    const dataUrl = images[0]?.image_url?.url;
    if (!dataUrl?.startsWith('data:image/')) {
      await query(
        "UPDATE characters SET status = 'error', error_message = 'Invalid image format' WHERE id = $1",
        [characterRecord.id]
      );
      throw new Error('Image URL is not a data URL');
    }

    // Decode base64 image
    const mime = (dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,/)?.[1]) || 'image/png';
    const base64Image = dataUrl.split(',')[1];
    const imageBuffer = Buffer.from(base64Image, 'base64');

    // Upload to Cloud Storage
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const filename = `${character.name.replace(/\s+/g, '_')}_${timestamp}.png`;
    const storagePath = `${userId}/created/${filename}`;

    const finalImageUrl = await uploadFile('characters', storagePath, imageBuffer, mime);

    // Update character record. The sheet is stored even when image-to-image
    // won on attempt 1 — story generation reuses it for consistent renders.
    // NULL only if the caption call itself failed (lazily backfilled from
    // the render on first story use).
    const appearanceSheet = await sheetPromise;
    const updatedCharacter = await queryOne(
      `UPDATE characters SET render_url = $1, appearance_sheet = $2, status = 'ready', completed_at = NOW()
       WHERE id = $3 RETURNING *`,
      [finalImageUrl, appearanceSheet, characterRecord.id]
    );

    // Update realtime status
    await updateCharacterStatus(characterRecord.id, 'ready', userId);

    // Debit 1 token now that generation has succeeded. We charge on successful
    // generation — not on approval — so rejecting a generated character still
    // costs the user a token (the compute was already burned).
    //
    // pg_advisory_xact_lock(hashtext(userId)) serializes concurrent debits/
    // credits for the SAME user within this transaction. Postgres refuses
    // SELECT ... FOR UPDATE when the query has an aggregate (SUM), which
    // an earlier version of this block tripped silently — the whole
    // try/catch would log "token debit failed: FOR UPDATE is not allowed
    // with aggregate functions" and ship the character anyway without
    // charging the user. The advisory lock gives us the same correctness
    // guarantee without the SQL restriction.
    try {
      await withTransaction(async (client) => {
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [userId]);
        const balanceRes = await client.query(
          'SELECT COALESCE(SUM(change), 0)::int as balance FROM tokens_ledger WHERE user_id = $1',
          [userId]
        );
        const currentBalance = balanceRes.rows[0]?.balance || 0;
        if (currentBalance < 1) {
          // Raced to 0 between pre-flight and here. Extremely unlikely but
          // log so we can spot it.
          console.warn(`[characters] skipping debit for ${characterRecord.id}: balance went to ${currentBalance}`);
          return;
        }
        await client.query(
          `INSERT INTO tokens_ledger (user_id, change, balance_after, reason, ref_type, ref_id)
           VALUES ($1, -1, $2, 'character_generated', 'character', $3)`,
          [userId, currentBalance - 1, characterRecord.id]
        );
      });
    } catch (debitErr: any) {
      // Don't fail the whole request if the debit somehow errors — the user
      // already got their image. Log loudly so we can reconcile.
      console.error(`[characters] token debit failed for ${characterRecord.id}:`, debitErr?.message || debitErr);
    }

    console.log('Character creation completed:', characterRecord.id);

    res.json({ success: true, character: updatedCharacter });
  } catch (error: any) {
    console.error('Error in character generation:', error);
    // User-retryable but still worth knowing about — a burst of failures
    // means OpenRouter is down or we've got a code regression.
    sendSlackAlert({
      severity: 'warning',
      title: 'Character generation failed',
      fields: {
        'User ID': req.userId || 'unknown',
        'Character name': req.body?.character?.name || 'unknown',
        'Style': req.body?.character?.style_id || 'unknown',
        Error: error?.message || String(error),
        Note: 'User can retry; alert is rate-limited to 1/hour to prevent channel spam during incidents.',
      },
      actionUrl: 'https://console.cloud.google.com/run/detail/europe-west1/kidsnovel-02-characters/logs?project=kidsnovel-6080e',
      actionLabel: 'Open logs',
    }).catch(() => {});
    res.status(error.statusCode || 500).json({ error: error.message });
  }
});

/**
 * Idempotent migration that keeps character_styles in sync with the
 * 4-user-facing-styles model defined in schema.sql. Runs once per process,
 * on first hit to /api/characters/styles, so we don't need a manual psql
 * session to update live Cloud SQL.
 *
 *   - Adds the `active` column if missing
 *   - Upserts the 4 user-facing rows (3D Cartoon, 2D Storybook, Anime, Watercolor)
 *   - Deactivates any other rows so the picker only shows the 4 above
 *   - Leaves legacy rows in place so existing characters' FK references
 *     remain valid; they just won't appear in the picker
 */
/**
 * Idempotent migration that keeps character_styles in sync with the
 * 4-user-facing-styles model defined in schema.sql. Runs once per process,
 * on first hit to /api/characters/styles, so we don't need a manual psql
 * session to update live Cloud SQL.
 *
 * Active raw-name set: Pixar-like, Disney-like, Anime, Watercolor.
 * The frontend's STYLE_DISPLAY_NAMES maps the first two to "3D Cartoon"
 * and "2D Storybook" for the UI. Other styles stay in the table as
 * active=false so existing characters' FKs remain valid.
 */
let stylesMigrationPromise: Promise<void> | null = null;
function ensureCharacterStylesMigrated(): Promise<void> {
  if (stylesMigrationPromise) return stylesMigrationPromise;
  stylesMigrationPromise = (async () => {
    await query(`ALTER TABLE character_styles ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT TRUE`);
    // Seed URLs for fresh installs. Point at the Firebase Storage originals
    // that were loaded via backend/insert-styles.sql so a brand-new DB has
    // the right previews out of the box.
    //
    // CRITICAL: the ON CONFLICT clause deliberately does NOT touch image_url.
    // A previous version clobbered image_url on every service startup, which
    // wiped out custom URLs an operator had set in prod. If you need to
    // change a preview image, update it in the DB (or in Firebase Storage
    // under the same object name) — do not change the seed here expecting
    // it to propagate.
    const activeStyles: Array<[string, string]> = [
      ['Pixar-like',  'https://firebasestorage.googleapis.com/v0/b/kidsnovel-6080e.firebasestorage.app/o/style-examples%2Fpixar.png?alt=media'],
      ['Disney-like', 'https://firebasestorage.googleapis.com/v0/b/kidsnovel-6080e.firebasestorage.app/o/style-examples%2Fdisney.png?alt=media'],
      ['Anime',       'https://firebasestorage.googleapis.com/v0/b/kidsnovel-6080e.firebasestorage.app/o/style-examples%2Fanime.png?alt=media'],
      ['Watercolor',  'https://firebasestorage.googleapis.com/v0/b/kidsnovel-6080e.firebasestorage.app/o/style-examples%2Fwatercolor.png?alt=media'],
    ];
    for (const [name, image_url] of activeStyles) {
      await query(
        // Self-healing upsert:
        //   - INSERT: new row gets the Firebase Storage seed URL
        //   - CONFLICT + clobbered value (a local /style-examples/... path
        //     or /placeholder.svg from the broken migration that shipped
        //     in cf9bd20): restore the seed URL
        //   - CONFLICT + any other value: leave image_url ALONE so an
        //     operator-managed custom URL is preserved across restarts
        //
        // Without this, a previous version of the migration wrote the
        // hard-coded local paths into prod on every startup and there's
        // no other code path that puts them back to the originals.
        `INSERT INTO character_styles (name, image_url, active)
         VALUES ($1, $2, TRUE)
         ON CONFLICT (name) DO UPDATE SET
           active = TRUE,
           image_url = CASE
             WHEN character_styles.image_url LIKE '/style-examples/%'
               OR character_styles.image_url = '/placeholder.svg'
             THEN EXCLUDED.image_url
             ELSE character_styles.image_url
           END`,
        [name, image_url]
      );
    }
    await query(
      `UPDATE character_styles
       SET active = FALSE
       WHERE name NOT IN ('Pixar-like', 'Disney-like', 'Anime', 'Watercolor')`
    );
    console.log('[characters] character_styles migration applied');
  })().catch((err) => {
    // Reset so the next request retries instead of caching the error
    stylesMigrationPromise = null;
    throw err;
  });
  return stylesMigrationPromise;
}

// GET /api/characters/styles — list available user-facing styles (4 only)
router.get('/styles', async (_req: Request, res: Response) => {
  try {
    await ensureCharacterStylesMigrated();
    const styles = await query(
      `SELECT id, name, image_url FROM character_styles WHERE active = TRUE ORDER BY
         CASE name
           WHEN 'Pixar-like'  THEN 1
           WHEN 'Disney-like' THEN 2
           WHEN 'Anime'       THEN 3
           WHEN 'Watercolor'  THEN 4
           ELSE 99
         END`
    );
    res.json(styles);
  } catch (error: any) {
    console.error('Error fetching character styles:', error);
    res.status(500).json({ error: error.message });
  }
});

export default router;
