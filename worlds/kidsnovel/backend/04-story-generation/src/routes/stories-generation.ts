import { Router, Request, Response } from 'express';
import { query, queryOne, withTransaction, requireAuth, uploadFile, getSignedUrl, updateStoryStatus, sendEmail, storyCompleteEmail, sendSlackAlert, condenseAppearanceSheet } from '@kidsnovel/shared';
import { enqueueStoryGenerationJob } from '../services/tasks';

const router = Router();

// ────────────────────────────────────────────────────────────
// STORY APPROVAL — triggers the generation pipeline
// ────────────────────────────────────────────────────────────

router.patch('/:id/approve', requireAuth, async (req: Request, res: Response) => {
  try {
    const storyId = req.params.id as string;
    const userId = req.userId!;

    // Verify ownership first (outside the transaction so 404 stays cheap)
    const story = await queryOne(
      "SELECT * FROM stories WHERE id = $1 AND user_id = $2",
      [storyId, userId]
    );

    if (!story) {
      res.status(404).json({ error: 'Story not found' });
      return;
    }

    const pagesPlanned = req.body.pages_planned || story.pages_planned;

    // Atomically check status + debit tokens + flip to 'approved'. The
    // status check has to live INSIDE the transaction (and use SELECT FOR
    // UPDATE, or equivalently an UPDATE ... WHERE status = 'awaiting_approval'
    // RETURNING) or two concurrent approve clicks both see 'awaiting_approval',
    // both enter the transaction, both succeed, and the outline pipeline
    // fires twice — which triggered the duplicate-key error on story_pages
    // we saw in the 15:44 logs for story 2a60121e.
    const approveResult = await withTransaction(async (client) => {
      // Flip status only if still awaiting_approval. No rows → someone
      // else already approved this story → bail out.
      const statusUpdate = await client.query(
        `UPDATE stories
         SET story_status = 'approved', pages_planned = $1, updated_at = NOW()
         WHERE id = $2 AND story_status = 'awaiting_approval'
         RETURNING id`,
        [pagesPlanned, storyId]
      );
      if (statusUpdate.rowCount === 0) {
        return { alreadyApproved: true };
      }

      const balRes = await client.query(
        'SELECT COALESCE(SUM(change), 0) as balance FROM tokens_ledger WHERE user_id = $1',
        [userId]
      );
      const balance = balRes.rows[0]?.balance || 0;
      if (balance < pagesPlanned) return { insufficient: true };

      await client.query(
        `INSERT INTO tokens_ledger (user_id, change, reason, balance_after, ref_type, ref_id)
         VALUES ($1, $2, 'Story pages generation', $3, 'story', $4)`,
        [userId, -pagesPlanned, balance - pagesPlanned, storyId]
      );
      return { ok: true };
    });

    if (approveResult?.alreadyApproved) {
      // Idempotent: the second caller still gets a success response so a
      // double-click or retry doesn't show an error toast to the user, but
      // the pipeline does NOT fire again.
      res.json({ success: true, story_id: storyId, already_approved: true });
      return;
    }

    if (approveResult?.insufficient) {
      res.status(400).json({ error: 'Insufficient tokens for story pages' });
      return;
    }

    if (!approveResult?.ok) {
      res.status(500).json({ error: 'Approval failed' });
      return;
    }

    await updateStoryStatus(storyId, 'approved', userId);

    // Enqueue the story-generation job in Cloud Tasks. The worker endpoint
    // (/jobs/story/generate/:id on this same service) will run the full
    // pipeline synchronously, which keeps Cloud Run CPU allocated for the
    // entire duration — no more --no-cpu-throttling hack.
    //
    // If the enqueue itself fails (Cloud Tasks API down, IAM misconfig,
    // network blip) we have a problem: the status is already flipped to
    // 'approved' and the tokens are already debited, but nothing is going
    // to process the story. In that case we roll the transaction back
    // manually — revert status + refund tokens — and return an error so
    // the user can retry.
    try {
      await enqueueStoryGenerationJob(storyId, userId);
    } catch (enqueueErr: any) {
      console.error(`[approve] enqueue failed for story ${storyId}, rolling back:`, enqueueErr?.message || enqueueErr);

      // Revert status back to awaiting_approval so the user can retry
      await query(
        "UPDATE stories SET story_status = 'awaiting_approval', updated_at = NOW() WHERE id = $1",
        [storyId]
      ).catch((e) => console.error('[approve] status rollback failed:', e));

      // Refund tokens (credit row offsetting the debit). Advisory lock to
      // avoid races with other token ops on the same user.
      await withTransaction(async (client) => {
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [userId]);
        const balRes = await client.query(
          'SELECT COALESCE(SUM(change), 0)::int as balance FROM tokens_ledger WHERE user_id = $1',
          [userId]
        );
        const currentBalance = balRes.rows[0]?.balance || 0;
        await client.query(
          `INSERT INTO tokens_ledger (user_id, change, balance_after, reason, ref_type, ref_id)
           VALUES ($1, $2, $3, 'Story queue failure refund', 'story', $4)`,
          [userId, pagesPlanned, currentBalance + pagesPlanned, storyId]
        );
      }).catch((e) => console.error('[approve] token refund failed:', e));

      await updateStoryStatus(storyId, 'awaiting_approval', userId).catch(() => {});

      sendSlackAlert({
        severity: 'critical',
        title: 'Story generation enqueue failed',
        fields: {
          'Story ID': storyId,
          'User ID': userId,
          Error: (enqueueErr as Error)?.message || String(enqueueErr),
          Note: 'Cloud Tasks enqueue failed. Status was reverted and tokens refunded. Check Cloud Tasks API health and IAM bindings for the runtime service account.',
        },
        actionUrl: `https://console.cloud.google.com/cloudtasks/queue/europe-west1/story-generation?project=kidsnovel-6080e`,
        actionLabel: 'Open queue',
      }).catch(() => {});

      res.status(503).json({ error: 'Could not start story generation. Your tokens have been refunded — please try again.' });
      return;
    }

    res.json({ success: true, story_id: storyId });
  } catch (error: any) {
    console.error('Story approval error:', error);
    res.status(500).json({ error: error.message });
  }
});

// ────────────────────────────────────────────────────────────
// LEGACY: Internal trigger endpoint (now deprecated)
// ────────────────────────────────────────────────────────────
// This endpoint was used by 03-story-preview to kick off story generation
// via a direct HTTP call. Now that story generation goes through Cloud
// Tasks (enqueued by 03-story-preview → dispatched to /jobs/story/generate),
// nothing should call this endpoint. Return 410 Gone so any stale callers
// get a clear error rather than silently firing a duplicate pipeline.
router.post('/:id/generate', async (_req: Request, res: Response) => {
  res.status(410).json({
    error: 'This endpoint is deprecated. Story generation now goes through Cloud Tasks. See /jobs/story/generate/:id.',
  });
});

// ────────────────────────────────────────────────────────────
// PDF DOWNLOAD
// ────────────────────────────────────────────────────────────

router.get('/:id/pdf', requireAuth, async (req: Request, res: Response) => {
  try {
    const story = await queryOne(
      'SELECT pdf_url, user_id FROM stories WHERE id = $1',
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

    if (!story.pdf_url) {
      res.status(404).json({ error: 'PDF not yet generated' });
      return;
    }

    // Extract storage path from URL and generate a signed URL
    const url = new URL(story.pdf_url);
    const pathParts = url.pathname.split('/');
    const fileName = pathParts[pathParts.length - 1];

    const signedUrl = await getSignedUrl('pdfs', fileName, 3600);
    res.json({ url: signedUrl });
  } catch (error: any) {
    console.error('PDF download error:', error);
    res.status(500).json({ error: error.message });
  }
});

// ────────────────────────────────────────────────────────────
// PIPELINE ENTRY POINT — called by the Cloud Tasks worker
// ────────────────────────────────────────────────────────────

/**
 * Top-level entry for the story-generation pipeline. Called from the worker
 * route (`POST /jobs/story/generate/:id`) with the story id and user id the
 * Cloud Tasks task was created for.
 *
 * Runs synchronously inside the worker request so Cloud Run keeps CPU
 * allocated. Idempotent: Cloud Tasks may retry the same task on 5xx, and
 * the retry should pick up where the previous attempt left off rather than
 * duplicating work.
 *
 * Resume rules:
 *   - story missing / status = completed → return (task will be ack'd, no retry)
 *   - status = error → return (same — we don't auto-retry hard failures)
 *   - story_outline already set → skip to page image generation
 *   - otherwise → full pipeline from outline
 */
export async function runStoryGenerationPipeline(
  storyId: string,
  userId: string,
): Promise<void> {
  const story = await queryOne<{ story_status: string; story_outline: any }>(
    'SELECT story_status, story_outline FROM stories WHERE id = $1 AND user_id = $2',
    [storyId, userId]
  );

  if (!story) {
    console.warn(`[pipeline] story ${storyId} not found for user ${userId}, dropping job`);
    return;
  }
  if (story.story_status === 'completed') {
    console.log(`[pipeline] story ${storyId} already completed, dropping retry`);
    return;
  }
  if (story.story_status === 'error') {
    console.log(`[pipeline] story ${storyId} in error state, not resuming`);
    return;
  }

  try {
    if (story.story_outline) {
      // Outline already persisted — a prior attempt got through at least
      // the outline step. Jump straight to page images; that step has its
      // own skip logic for pages that already have image_url.
      console.log(`[pipeline] resuming story ${storyId} from pageImages (outline already present)`);
      await generatePageImages(storyId, userId);
    } else {
      await generateStoryOutline(storyId, userId);
    }
  } catch (err: any) {
    // Mark the story as error so the home card surfaces it instead of
    // spinning forever. We re-throw so the worker returns 5xx and Cloud
    // Tasks retries per the queue's retry config.
    console.error(`[pipeline] story ${storyId} failed:`, err?.message || err);
    await query(
      "UPDATE stories SET last_error_message = $1 WHERE id = $2",
      [(err as Error)?.message || String(err), storyId]
    ).catch(() => {});
    sendSlackAlert({
      severity: 'critical',
      title: 'Story generation pipeline failed',
      fields: {
        'Story ID': storyId,
        'User ID': userId,
        Error: (err as Error)?.message || String(err),
        Note: 'Cloud Tasks will retry per the queue retry config (currently 3 attempts, exponential backoff 10s→5min). After all retries are exhausted the story stays at whatever status the last attempt left it in.',
      },
      actionUrl: `https://console.cloud.google.com/run/detail/europe-west1/kidsnovel-04-story-generation/logs?project=kidsnovel-6080e`,
      actionLabel: 'Open logs',
    }).catch(() => {});
    throw err;
  }
}

// ────────────────────────────────────────────────────────────
// INTERNAL: Story Generation Pipeline
// ────────────────────────────────────────────────────────────

async function generateStoryOutline(storyId: string, userId: string) {
  const openRouterKey = process.env.OPENROUTER_API_KEY;
  if (!openRouterKey) throw new Error('OPENROUTER_API_KEY not configured');

  console.log(`[Outline] Starting for story: ${storyId}`);

  const story = await queryOne('SELECT * FROM stories WHERE id = $1', [storyId]);
  if (!story) throw new Error('Story not found');

  const characters = await query('SELECT * FROM story_characters WHERE story_id = $1', [storyId]);

  // Build prompts
  const userPrompt = `Please generate story pages for the following story:

STORY RECORD:
- story_id: ${story.id}
- title: ${story.title || 'Untitled'}
- summary: ${story.summary || 'No summary provided'}
- story_long_summary: ${story.story_long_summary || 'No long summary provided'}
- language: ${story.language}
- child_age: ${story.child_age}
- pages_planned: ${story.pages_planned}

STORY CHARACTERS:
${characters.map((char: any) => `- ${char.name}: ${char.role || 'character'}\n  Description: ${char.description || 'No description'}`).join('\n\n')}

Please generate EXACTLY ${story.pages_planned} pages for this story.`;

  const systemPrompt = buildOutlineSystemPrompt();

  // Call OpenRouter
  const resp = await fetchWithRetry('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${openRouterKey}`,
      'Content-Type': 'application/json',
      'X-Title': 'KidsNovel Story Outline',
    },
    body: JSON.stringify({
      model: 'anthropic/claude-sonnet-5',
      max_tokens: 4000,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      temperature: 0.6,
    }),
  });

  if (!resp.ok) {
    const errorText = await resp.text();
    throw new Error(`OpenRouter failed: ${resp.status} - ${errorText}`);
  }

  const data = await resp.json() as any;
  let content = data?.choices?.[0]?.message?.content;
  if (Array.isArray(content)) content = content.map((p: any) => typeof p === 'string' ? p : p?.text ?? '').join('');
  if (!content) throw new Error('No content from OpenRouter');

  // Parse JSON
  let storyData: any;
  let cleaned = content.trim();
  if (cleaned.startsWith('```json')) cleaned = cleaned.replace(/^```json\s*/, '').replace(/\s*```$/, '');
  else if (cleaned.startsWith('```')) cleaned = cleaned.replace(/^```\s*/, '').replace(/\s*```$/, '');
  storyData = JSON.parse(cleaned);

  // Build name -> story_character.id mapping
  const storyCharacters = await query(
    'SELECT id, name, character_id, image_url, style FROM story_characters WHERE story_id = $1',
    [storyId]
  );

  const nameToId: Record<string, string> = {};
  storyCharacters.forEach((ch: any) => {
    if (ch.name) nameToId[ch.name.trim().toLowerCase()] = ch.id;
  });

  // Insert pages
  for (const page of storyData.pages || []) {
    const characterNames = Array.isArray(page.characters) ? page.characters : [];
    const character_ids = characterNames
      .map((n: any) => nameToId[String(n).trim().toLowerCase()])
      .filter(Boolean);

    // ON CONFLICT DO NOTHING makes the outline step idempotent. If Cloud
    // Tasks retries a partially-complete outline run, we skip rows that
    // were already inserted rather than crashing on the unique
    // (story_id, page_no) constraint.
    await query(
      `INSERT INTO story_pages (story_id, page_no, text, status, characters, character_ids, image_prompt, image_prompt_text)
       VALUES ($1, $2, $3, 'pending', $4, $5, $6, $7)
       ON CONFLICT (story_id, page_no) DO NOTHING`,
      [storyId, page.page_no, page.text, JSON.stringify(characterNames), character_ids, JSON.stringify(page.image_prompt || {}), page.image_prompt_text || '']
    );
  }

  // Update story with outline
  await query(
    `UPDATE stories SET story_outline = $1, story_outline_raw = $2, updated_at = NOW() WHERE id = $3`,
    [JSON.stringify(storyData), JSON.stringify(storyData), storyId]
  );

  console.log(`[Outline] Complete for story: ${storyId}`);
  await updateStoryStatus(storyId, 'content_ready', userId);

  // Trigger page image generation
  await generatePageImages(storyId, userId);
}

async function generatePageImages(storyId: string, userId: string) {
  const openRouterKey = process.env.OPENROUTER_API_KEY;
  if (!openRouterKey) throw new Error('OPENROUTER_API_KEY not configured');

  console.log(`[PageImages] Starting for story: ${storyId}`);
  await updateStoryStatus(storyId, 'pages_generating', userId);

  // Get story characters with images AND style. The style column holds the
  // raw character_styles.name value ("Pixar-like", "Disney-like", ...) and
  // gets mapped to a rich prompt via STORY_STYLE_PROMPTS below.
  // appearance_sheet joins in from the base character (NULL for
  // Claude-invented characters, whose look lives in their image ref alone).
  const storyCharacters = await query(
    `SELECT sc.id, sc.name, sc.image_url, sc.style, c.appearance_sheet
     FROM story_characters sc LEFT JOIN characters c ON c.id = sc.character_id
     WHERE sc.story_id = $1 AND sc.image_url IS NOT NULL`,
    [storyId]
  );

  // Resolve a single style for all pages in this story. We take the first
  // character's style — mixed-style stories aren't a thing in the product
  // today (every story uses one art style across all pages) so this is fine.
  const resolvedStyleName: string | null = storyCharacters[0]?.style || null;

  // Fetch all pages needing images
  const pages = await query(
    `SELECT id, page_no, characters, character_ids, image_prompt_text, image_url
     FROM story_pages WHERE story_id = $1 AND image_url IS NULL ORDER BY page_no`,
    [storyId]
  );

  if (pages.length === 0) {
    console.log('[PageImages] No pages need images');
    await finalizeStory(storyId, userId);
    return;
  }

  const maxConcurrency = 6;

  for (let i = 0; i < pages.length; i += maxConcurrency) {
    const batch = pages.slice(i, i + maxConcurrency);

    const results = await Promise.allSettled(
      batch.map(async (page: any, batchIndex: number) => {
        // Staggered delay
        if (batchIndex > 0) await new Promise(r => setTimeout(r, batchIndex * 150));

        // Select reference images (with each character's appearance sheet)
        const refs = selectPageRefs(page, storyCharacters);

        const publicUrl = await generateAndUploadPageImage(page, refs, openRouterKey, storyId, resolvedStyleName);

        await query(
          'UPDATE story_pages SET image_url = $1, updated_at = NOW() WHERE id = $2',
          [publicUrl, page.id]
        );

        return { page_no: page.page_no, url: publicUrl };
      })
    );

    const failed = results.filter(r => r.status === 'rejected') as PromiseRejectedResult[];
    if (failed.length > 0) {
      console.error(`[PageImages] ${failed.length} pages failed in batch:`, failed.map(f => f.reason?.message || f.reason).join('; '));
    }

    // Delay between batches
    if (i + maxConcurrency < pages.length) {
      await new Promise(r => setTimeout(r, 800));
    }
  }

  // Retry failed pages up to 2 times (sequential, with exponential backoff).
  // Previous implementation only retried once and relied on a 80% success-rate
  // threshold to mark the story complete — leaving missing images visible to
  // the user. Now we mark the story "failed" if any page is still missing
  // after retries, so the UX is never misleading.
  const MAX_RETRIES = 3;
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    const retryPages = await query(
      'SELECT id, page_no, characters, character_ids, image_prompt_text FROM story_pages WHERE story_id = $1 AND image_url IS NULL ORDER BY page_no',
      [storyId]
    );
    if (retryPages.length === 0) break;

    console.log(`[PageImages] Retry attempt ${attempt}/${MAX_RETRIES}: ${retryPages.length} failed pages for story ${storyId}`);
    for (const page of retryPages) {
      try {
        const refs = selectPageRefs(page, storyCharacters);

        // Exponential backoff: 1s, 3s
        await new Promise(r => setTimeout(r, attempt * attempt * 1000));
        const publicUrl = await generateAndUploadPageImage(page, refs, openRouterKey, storyId, resolvedStyleName);
        await query('UPDATE story_pages SET image_url = $1, updated_at = NOW() WHERE id = $2', [publicUrl, page.id]);
        console.log(`[PageImages] Retry ${attempt} succeeded for page ${page.page_no}`);
      } catch (e: any) {
        console.error(`[PageImages] Retry ${attempt} failed for page ${page.page_no}:`, e.message);
        if (attempt === MAX_RETRIES) {
          sendSlackAlert({
            severity: 'warning',
            title: 'Page image generation failed after all retries',
            fields: {
              'Story ID': storyId,
              'Page number': String(page.page_no),
              Error: e?.message || String(e),
              Note: `After ${MAX_RETRIES} retries. Story will be marked failed in finalizeStory.`,
            },
            actionUrl: `https://console.cloud.google.com/run/detail/europe-west1/kidsnovel-04-story-generation/logs?project=kidsnovel-6080e`,
            actionLabel: 'Open logs',
          }).catch(() => {});
        }
      }
    }
  }

  // Finalize
  await finalizeStory(storyId, userId);
}

async function finalizeStory(storyId: string, userId: string) {
  // Check how many pages are missing images
  const total = await query('SELECT id FROM story_pages WHERE story_id = $1', [storyId]);
  const remaining = await query('SELECT id FROM story_pages WHERE story_id = $1 AND image_url IS NULL', [storyId]);

  // Only mark completed if ALL pages have images. A partial story should
  // never be shown as "complete" to the user — they paid for N pages and
  // expect to see N pages. If the retry path couldn't produce every image,
  // surface that as 'failed' so the user sees an error state (and we get
  // alerted via Slack from the retry loop).
  if (remaining.length > 0) {
    console.log(`[Story] ${storyId} incomplete — ${remaining.length}/${total.length} pages missing images, marking as failed`);
    await query(
      "UPDATE stories SET story_status = 'failed', last_error_message = $1, updated_at = NOW() WHERE id = $2",
      [`${remaining.length} of ${total.length} page images could not be generated`, storyId]
    );
    await updateStoryStatus(storyId, 'failed', userId);

    sendSlackAlert({
      severity: 'critical',
      title: 'Story finalize failed — missing page images',
      fields: {
        'Story ID': storyId,
        'User ID': userId,
        'Pages with images': `${total.length - remaining.length}/${total.length}`,
        Action: 'User sees "failed" state. Investigate and either retry manually or refund tokens.',
      },
      actionUrl: `https://console.cloud.google.com/run/detail/europe-west1/kidsnovel-04-story-generation/logs?project=kidsnovel-6080e`,
      actionLabel: 'Open logs',
    }).catch(() => {});
    return;
  }

  await query(
    "UPDATE stories SET story_status = 'completed', updated_at = NOW() WHERE id = $1",
    [storyId]
  );
  await updateStoryStatus(storyId, 'completed', userId);
  console.log(`[Story] ${storyId} -> completed (${total.length}/${total.length} pages with images)`);

  // Send story complete email
  try {
    const story = await queryOne('SELECT title FROM stories WHERE id = $1', [storyId]);
    const profile = await queryOne('SELECT first_name, email FROM profiles WHERE user_id = $1', [userId]);
    if (profile?.email && story?.title) {
      const { subject, html } = storyCompleteEmail(profile.first_name || '', story.title, storyId, profile.email);
      sendEmail({ to: profile.email, subject, html, campaign: 'story_complete', tags: [{ name: 'type', value: 'story_complete' }] })
        .catch(err => console.error('[Email] Story complete email failed:', err));
    }
  } catch (emailErr) {
    console.error('[Email] Story complete email error:', emailErr);
  }

  // Trigger PDF generation
  generateStoryPdf(storyId, userId).catch((err) =>
    console.error(`PDF generation failed for story ${storyId}:`, err)
  );
}

async function generateStoryPdf(storyId: string, userId: string) {
  console.log(`[PDF] Starting for story: ${storyId}`);

  try {
    await query(
      "UPDATE stories SET pdf_generation_status = 'generating' WHERE id = $1",
      [storyId]
    );

    const story = await queryOne(
      'SELECT id, title, summary, story_long_summary, cover_url, language, child_age, pages_planned, created_at FROM stories WHERE id = $1',
      [storyId]
    );
    if (!story) throw new Error('Story not found');

    const pages = await query(
      'SELECT page_no, text, image_url FROM story_pages WHERE story_id = $1 ORDER BY page_no',
      [storyId]
    );

    // Generate PDF using jsPDF. Page size is 4:5 portrait to match the
    // image aspect ratio — cover and page images fill the page edge-to-edge.
    const jspdfModule = await import('jspdf');
    const { jsPDF } = jspdfModule;
    const pageW = 8.5;
    const pageH = pageW * (5 / 4); // 10.625"
    const doc = new jsPDF({ orientation: 'portrait', unit: 'in', format: [pageW, pageH] });
    doc.setFont('helvetica');

    // Helper: fetch image as base64 data URL
    async function fetchImageAsBase64(url: string): Promise<string | null> {
      try {
        const res = await fetch(url);
        if (!res.ok) return null;
        const buf = Buffer.from(await res.arrayBuffer());
        const contentType = res.headers.get('content-type') || 'image/png';
        return `data:${contentType};base64,${buf.toString('base64')}`;
      } catch (e) {
        console.warn(`[PDF] Failed to fetch image: ${url}`, e);
        return null;
      }
    }

    // 1×256 PNG with alpha ramping transparent → ~85% black. Stretched by
    // addImage so PDF viewers bilinear-interpolate into a perfectly smooth
    // gradient — no banding from stacked semi-transparent rects.
    const GRADIENT_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAEACAQAAADYN9QTAAABYElEQVR4nCXCg5IQABQAwM22L9s2L9u2bbvLtm3bvGwb198089pZ/ktF6piGtDFdTE8GMsZMZI5ZyBqzkZ0cMSe5yB3zkJd8MT8FKBgLkUDhWISiFKN4LEFJSlE6lqEs5SgfK1CRSlSOVahKNarHGtSkFrVjHepSj/o0iA1pRGOa0DQ2I5HmtKBlbEVr2tCWdrE9HehIJzrTJXalG93pQU96xd70oS/96M+AOJBBDGYIQxkWhzOCkYxiNGMYG8cxnglMZBKTmRKnMo3pzGAms5gd5zCXecxnAQtZxOK4hCSWsozlrGAlq+Jq1rCWdaxnAxvZxOa4ha1sYzs72MkudrMn7mUf+znAQQ5xmCMc5Vg8zglOcorTnOEs5zjPhXiRS1zmCle5xnVucJNb3I53uMs97vOAZB7yiMc84SnP4nNe8JJXvOYNb3nHez7wkU98jl/4yje+84Of/OI3f0jh7z+MqWc8szfSKwAAAABJRU5ErkJggg==';
    const drawBottomGradient = (x: number, y: number, w: number, h: number) => {
      doc.addImage(GRADIENT_PNG, 'PNG', x, y, w, h);
    };

    // Cover page — full-bleed 4:5 image + title + KidsNovel logo
    if (story.cover_url) {
      const coverData = await fetchImageAsBase64(story.cover_url);
      if (coverData) {
        doc.addImage(coverData, 0, 0, pageW, pageH);

        // Gradient band at the bottom with title + logo
        const stripH = 2.2;
        drawBottomGradient(0, pageH - stripH, pageW, stripH);

        doc.setFontSize(32);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(255, 255, 255);
        doc.text(story.title || 'Story', pageW / 2, pageH - 0.65, { align: 'center' });

        // KidsNovel logo (white), bottom-left inside the gradient band
        try {
          const logoData = await fetchImageAsBase64('https://kidsnovel.com/kidsnovel-logo-white.png');
          if (logoData) {
            const logoW = 1.5;
            const logoH = logoW * (649 / 2500); // preserve native aspect (2500×649)
            doc.addImage(logoData, 0.35, pageH - logoH - 0.25, logoW, logoH);
          }
        } catch { /* logo fetch is best-effort */ }
      }
    }

    // Story pages — full-bleed 4:5 image with gradient text overlay at bottom
    for (const page of pages) {
      doc.addPage();

      if (page.image_url) {
        const imgData = await fetchImageAsBase64(page.image_url);
        if (imgData) {
          doc.addImage(imgData, 0, 0, pageW, pageH);
        }
      }

      const cleaned = (page.text || '').replace(/^\s*Page\s*\d+[:.\-]?\s*/i, '').trim();
      if (cleaned) {
        doc.setFontSize(14);
        const split = doc.splitTextToSize(cleaned, pageW - 1.5);
        const lineHeight = 0.25;
        const textBlockH = split.length * lineHeight;
        const stripH = textBlockH + 0.9;

        drawBottomGradient(0, pageH - stripH, pageW, stripH);

        doc.setFont('helvetica', 'normal');
        doc.setTextColor(255, 255, 255);
        doc.text(split, pageW / 2, pageH - stripH + 0.5, { align: 'center', lineHeightFactor: 1.4 });
      }
    }

    // Back cover — minimalist: logo centered, copyright block at the bottom.
    doc.addPage();
    doc.setFillColor(255, 254, 242); // --background from the app (#fffef2)
    doc.rect(0, 0, pageW, pageH, 'F');

    try {
      const colorLogoData = await fetchImageAsBase64('https://kidsnovel.com/kidsnovel-logo.png');
      if (colorLogoData) {
        const logoW = 3.6;
        const logoH = logoW * (649 / 2500);
        doc.addImage(colorLogoData, (pageW - logoW) / 2, pageH * 0.28, logoW, logoH);
      }
    } catch { /* logo fetch is best-effort */ }

    const footerY = pageH - 1.6;
    doc.setDrawColor(220, 200, 100);
    doc.setLineWidth(0.01);
    doc.line(pageW / 2 - 1.2, footerY - 0.5, pageW / 2 + 1.2, footerY - 0.5);

    const year = new Date().getFullYear();
    doc.setFontSize(10);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(90, 90, 90);
    doc.text(`© ${year} KidsNovel   ·   kidsnovel.com`, pageW / 2, footerY, { align: 'center' });

    doc.setFontSize(8);
    doc.setTextColor(140, 140, 140);
    doc.text('For personal use only. Not for commercial resale.', pageW / 2, footerY + 0.3, { align: 'center' });

    const refId = (story.id || '').toString().slice(0, 8).toUpperCase();
    const createdDate = story.created_at
      ? new Date(story.created_at).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' })
      : '';
    doc.text(`Ref: ${refId}${createdDate ? '   ·   ' + createdDate : ''}`, pageW / 2, footerY + 0.55, { align: 'center' });

    const pdfBuffer = Buffer.from(doc.output('arraybuffer'));

    // Upload to storage
    const fileName = `story-${storyId}-${Date.now()}.pdf`;
    const pdfUrl = await uploadFile('pdfs', fileName, pdfBuffer, 'application/pdf');

    // Update story
    await query(
      `UPDATE stories SET pdf_generation_status = 'completed', pdf_url = $1, pdf_generated_at = NOW() WHERE id = $2`,
      [pdfUrl, storyId]
    );

    console.log(`[PDF] Complete for story: ${storyId}`);
  } catch (error: any) {
    console.error(`[PDF] Error for story ${storyId}:`, error);
    await query(
      `UPDATE stories SET pdf_generation_status = 'failed', last_error_message = $1 WHERE id = $2`,
      [error.message, storyId]
    );
  }
}

// ────────────────────────────────────────────────────────────
// IMAGE GENERATION HELPERS
// ────────────────────────────────────────────────────────────

// Mirror of the STYLE_PROMPTS map in backend/02-characters/src/routes/characters.ts.
// We duplicate the map instead of importing from a shared module so the two
// services can evolve independently if one needs a prompt tweak that the
// other doesn't. Keys are normalised to lowercase at lookup time.
//
// The bug this solves: generateAndUploadPageImage used to build a prompt
// from image_prompt_text alone, with no style instruction. Gemini 2.5
// Flash Image's default tendency on a plain description is watercolor /
// picture-book style, which is why a user who picked "3D Cartoon" saw
// watercolor-ish pages even though their character was clearly Pixar-style.
// With the style text prepended, Gemini honours it and the rendered page
// matches the character's look.
// The 3D prompt uses feature-animation CONSTRUCTION language (eye build,
// subsurface glow, occluded hair core — from Dan Kieft's Pixar Prompter)
// rather than vibe words. The trailing "never watercolour" clause stays:
// watercolour is this model's default drift on page scenes (see comment
// above) and is the one negation that has earned its place here.
const STORY_STYLE_PROMPTS: Record<string, string> = {
  '3d cartoon':   '3D feature-animation CGI, production CG, not photorealistic and not flat cartoon (Toy Story / Coco / Inside Out quality). Eyes built as spheres larger than the eye opening with a small iris in a wide band of white sclera and a thick upper eyelid casting a soft shadow — no dark outline around the eye. Matte skin with warm subsurface glow through the ears and fingertips. Hair built as a three-dimensional volume with a near-black occluded core and lit strands in front. Slightly exaggerated cartoon proportions — larger head and eyes relative to body, small nose. Soft volumetric studio lighting, warm colour grade, clearly a 3D animated movie still, never watercolour',
  '2d storybook': 'classic 2D Disney hand-drawn storybook illustration (like Tangled, Moana, Frozen, or a modern picture book). Soft rounded features, expressive large eyes, smooth cel-shaded colouring, clean 2D illustration with flat colours and visible hand-drawn lines, painterly pastel background tones. Clearly an illustration',
  'anime':        'Japanese anime/manga style (like modern Studio Ghibli or Shonen anime). Large expressive eyes with colourful irises, simplified nose and mouth, clean black line art, vibrant flat colours with cel-shading, dynamic slightly-exaggerated hair. Clearly anime',
  'watercolor':   'delicate watercolour picture-book illustration. Soft pastel washes, visible brush strokes, gentle colour bleeding at edges, dreamy artistic quality, hand-painted storybook look. Light airy feel with translucent layers',
  // Legacy aliases — DB rows were seeded with these raw names, we map them
  // to the same rich prompts as the user-facing labels.
  'pixar-like':   '3D feature-animation CGI, production CG, not photorealistic and not flat cartoon (Toy Story / Coco / Inside Out quality). Eyes built as spheres larger than the eye opening with a small iris in a wide band of white sclera and a thick upper eyelid casting a soft shadow — no dark outline around the eye. Matte skin with warm subsurface glow through the ears and fingertips. Hair built as a three-dimensional volume with a near-black occluded core and lit strands in front. Slightly exaggerated cartoon proportions — larger head and eyes relative to body, small nose. Soft volumetric studio lighting, warm colour grade, clearly a 3D animated movie still, never watercolour',
  'disney-like':  'classic 2D Disney hand-drawn storybook illustration (like Tangled, Moana, Frozen, or a modern picture book). Soft rounded features, expressive large eyes, smooth cel-shaded colouring, clean 2D illustration with flat colours and visible hand-drawn lines, painterly pastel background tones. Clearly an illustration',
};

function resolveStylePrompt(styleName: string | null): string | null {
  if (!styleName) return null;
  const key = styleName.trim().toLowerCase();
  return STORY_STYLE_PROMPTS[key] || null;
}

type PageRef = { url: string; name: string; sheet: string | null };

// Reference selection shared by the batch loop and the retry loop: the
// characters on the page if the outline tagged any, otherwise every story
// character. Each ref carries its appearance sheet for the prompt notes.
function selectPageRefs(page: any, storyCharacters: any[]): PageRef[] {
  const toRef = (sc: any): PageRef => ({ url: sc.image_url, name: sc.name, sheet: sc.appearance_sheet || null });
  let refs: PageRef[] = [];
  if (Array.isArray(page.character_ids) && page.character_ids.length > 0) {
    refs = storyCharacters.filter((sc: any) => page.character_ids.includes(sc.id)).map(toRef);
  } else if (storyCharacters.length > 0) {
    refs = storyCharacters.map(toRef);
  }
  return refs.filter((r) => r.url);
}

async function generateAndUploadPageImage(
  page: any, refs: PageRef[], openRouterKey: string, storyId: string, styleName: string | null
): Promise<string> {
  const base = (page.image_prompt_text || '').toString().trim();
  if (!base) throw new Error(`Page ${page.page_no}: Missing image_prompt_text`);

  // Put the STYLE first so it's the strongest anchor in the prompt. Gemini
  // 2.5 Flash Image tends to honour the leading instruction most — if we
  // lead with "keep characters identical to reference" it over-indexes on
  // the reference photo and drops the stated style.
  const stylePrompt = resolveStylePrompt(styleName);
  const stylePrefix = stylePrompt
    ? `STYLE: ${stylePrompt}. Render this scene in that exact style — it MUST visually match the style, not watercolour or generic storybook. `
    : '';
  // Condensed sheet per character: text anchor against identity drift and
  // cross-character blending that the image refs alone don't prevent.
  const sheetNotes = refs
    .filter((r) => r.sheet)
    .map((r) => `${r.name} — ${condenseAppearanceSheet(r.sheet!)}`)
    .join('\n');
  const refClause = refs.length
    ? ` Characters MUST keep the same face, hair, and identity as their reference images — do not blend scene elements (animals, objects) into their appearance. Poses, expressions, and clothing may change to fit the scene.${sheetNotes ? `\nCharacter appearance notes:\n${sheetNotes}\n` : ' '}High-quality children's book illustration, vibrant colors.`
    : ` High-quality children's book page illustration, vibrant colors.`;
  const enhanced = `${stylePrefix}${base}.${refClause}`;

  const content: any[] = [{ type: 'text', text: enhanced }];
  for (const r of refs.slice(0, 4)) {
    content.push({ type: 'image_url', image_url: { url: r.url } });
  }

  const resp = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${openRouterKey}`,
      'Content-Type': 'application/json',
      'X-Title': 'KidsNovel Page Image Generator',
    },
    body: JSON.stringify({
      model: 'google/gemini-2.5-flash-image',
      messages: [{ role: 'user', content }],
      modalities: ['image', 'text'],
      temperature: 0.35,
      image_config: { aspect_ratio: '4:5' },
    }),
  });

  if (!resp.ok) throw new Error(`Page ${page.page_no}: OpenRouter failed: ${resp.status}`);

  const data = await resp.json() as any;
  const images = data?.choices?.[0]?.message?.images;
  if (!images?.length) throw new Error(`Page ${page.page_no}: No images`);

  const dataUrl = images[0]?.image_url?.url;
  if (!dataUrl?.startsWith('data:image/')) throw new Error(`Page ${page.page_no}: Invalid image`);

  const mime = (dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,/)?.[1]) || 'image/png';
  const base64 = dataUrl.split(',')[1];
  const bytes = Buffer.from(base64, 'base64');
  const ext = mime.split('/')[1] || 'png';
  const filename = `page_${page.page_no}_${Date.now()}.${ext}`;
  const storagePath = `${storyId}/${filename}`;

  return uploadFile('story-images', storagePath, bytes, mime);
}

// ────────────────────────────────────────────────────────────
// HELPERS
// ────────────────────────────────────────────────────────────

async function fetchWithRetry(url: string, options: RequestInit, attempts = 3): Promise<globalThis.Response> {
  for (let i = 1; i <= attempts; i++) {
    try {
      const resp = await fetch(url, options);
      if (resp.ok || i >= attempts) return resp;
      if (resp.status === 429 || resp.status >= 500) {
        await new Promise(r => setTimeout(r, 400 * i + Math.floor(Math.random() * 200)));
        continue;
      }
      return resp;
    } catch (error) {
      if (i >= attempts) throw error;
      await new Promise(r => setTimeout(r, 1000 * i));
    }
  }
  throw new Error('fetchWithRetry: unreachable');
}

function buildOutlineSystemPrompt(): string {
  return `You are an expert children's story writer who outputs STRICT JSON for database insertion.

YOU WILL RECEIVE a story record with fields and an array of story_characters.

YOUR GOAL: Write a coherent children's story divided into EXACTLY pages_planned pages with clear beginning -> middle -> ending.

OUTPUT FORMAT (STRICT):
{ "story_id": "<UUID>", "pages": [{ "page_no": 1, "text": "<text>", "image_prompt": {...}, "image_prompt_text": "<line>", "characters": ["name1"] }] }

image_prompt keys: subject_action, camera_movement, emotion_mood_tone, subjects, shot_type_framing, environment_setting, visual_style, character_focus

READING LEVELS (strictly follow these guidelines based on child_age):
- Toddlers (1-3): 5-10 words/page, 1 very short sentence. Simple concrete nouns/verbs only. Repetitive phrases.
- Early Readers (4-6): 15-30 words/page, 1-3 short sentences. Simple vocabulary, basic adjectives, short dialogue.
- Young Readers (7-8): 30-60 words/page, 2-4 sentences. Richer vocabulary, descriptive language, dialogue, clear plot.

Return ONLY the final JSON object.`;
}

export default router;
