import { Router, Request, Response } from 'express';
import { requireOidcToken } from '../middleware/oidc';
import { runStoryGenerationPipeline } from './stories-generation';

const router = Router();

// Single instance per request, cheap.
const verifyOidc = requireOidcToken();

/**
 * POST /jobs/story/generate/:id
 *
 * Cloud Tasks worker endpoint. Invoked with an OIDC token, body carries
 * `{ userId }`. Runs the full story-generation pipeline synchronously
 * inside this request, which is the whole point of the Cloud Tasks
 * refactor — the request stays "active" for the entire work duration so
 * Cloud Run keeps CPU allocated (no --no-cpu-throttling hack needed).
 *
 * Response semantics (matter for Cloud Tasks retry behaviour):
 *   - 200 → task marked complete, no retry
 *   - 4xx → task marked failed, no retry (programmer error)
 *   - 5xx → Cloud Tasks retries with the queue's exponential backoff
 *
 * So: throw → 500 → retry. Validation failure → 400 → no retry.
 */
router.post('/generate/:id', verifyOidc, async (req: Request, res: Response) => {
  const storyId = req.params.id as string;
  const userId = req.body?.userId;

  if (!storyId || typeof storyId !== 'string') {
    res.status(400).json({ error: 'Missing story id' });
    return;
  }
  if (!userId || typeof userId !== 'string') {
    res.status(400).json({ error: 'Missing or invalid userId in body' });
    return;
  }

  console.log(`[worker] generate story ${storyId} for user ${userId}`);
  try {
    await runStoryGenerationPipeline(storyId, userId);
    res.json({ ok: true, story_id: storyId });
  } catch (err: any) {
    console.error(`[worker] pipeline failed for story ${storyId}:`, err?.message || err, err?.stack);
    // 5xx → Cloud Tasks will retry per the queue's retry config
    res.status(500).json({ error: err?.message || String(err) });
  }
});

export default router;
