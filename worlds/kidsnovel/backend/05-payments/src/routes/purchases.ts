import { Router, Request, Response } from 'express';
import { query, requireAuth } from '@kidsnovel/shared';

const router = Router();

// GET /api/purchases — list the current user's purchase history
router.get('/', requireAuth, async (req: Request, res: Response) => {
  try {
    const rows = await query(
      `SELECT id, amount_cents, tokens, provider, status, created_at
       FROM purchases
       WHERE user_id = $1
       ORDER BY created_at DESC`,
      [req.userId]
    );
    res.json(rows || []);
  } catch (error: any) {
    console.error('Error loading purchases:', error);
    res.status(500).json({ error: 'Failed to load purchases' });
  }
});

export default router;
