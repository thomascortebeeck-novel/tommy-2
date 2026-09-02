import { Router, Request, Response } from 'express';
import { query, queryOne, withTransaction, requireAuth } from '@kidsnovel/shared';

const router = Router();

// GET /api/tokens/balance — get current token balance
router.get('/balance', requireAuth, async (req: Request, res: Response) => {
  try {
    const result = await queryOne<{ balance: number }>(
      'SELECT COALESCE(SUM(change), 0) as balance FROM tokens_ledger WHERE user_id = $1',
      [req.userId]
    );

    res.json({ balance: result?.balance || 0 });
  } catch (error: any) {
    console.error('Error getting token balance:', error);
    res.status(500).json({ error: error.message });
  }
});

// POST /api/tokens/debit — debit tokens from user's balance
router.post('/debit', requireAuth, async (req: Request, res: Response) => {
  try {
    const { amount, reason, ref_type, ref_id } = req.body;

    if (!amount || amount <= 0) {
      res.status(400).json({ error: 'Invalid debit amount' });
      return;
    }

    const result = await withTransaction(async (client) => {
      // Get current balance
      const balanceResult = await client.query(
        'SELECT COALESCE(SUM(change), 0) as balance FROM tokens_ledger WHERE user_id = $1',
        [req.userId]
      );
      const currentBalance = balanceResult.rows[0]?.balance || 0;

      if (currentBalance < amount) {
        throw Object.assign(new Error('Insufficient token balance'), { status: 400 });
      }

      // Insert debit
      const ledgerResult = await client.query(
        `INSERT INTO tokens_ledger (user_id, change, balance_after, reason, ref_type, ref_id)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING *`,
        [req.userId, -amount, currentBalance - amount, reason, ref_type, ref_id]
      );

      return ledgerResult.rows[0];
    });

    res.json(result);
  } catch (error: any) {
    const status = error.status || 500;
    res.status(status).json({ error: error.message });
  }
});

// POST /api/tokens/grant-free — grant free welcome token (called once after first sign-in)
router.post('/grant-free', requireAuth, async (req: Request, res: Response) => {
  try {
    const result = await withTransaction(async (client) => {
      // Check if already granted
      const profileResult = await client.query(
        'SELECT free_token_granted FROM profiles WHERE user_id = $1',
        [req.userId]
      );

      if (!profileResult.rows[0]) {
        return { message: 'Profile not found — skipping token grant' };
      }

      if (profileResult.rows[0].free_token_granted) {
        return { message: 'Free token already granted' };
      }

      // Mark as granted
      await client.query(
        'UPDATE profiles SET free_token_granted = true WHERE user_id = $1',
        [req.userId]
      );

      // Get current balance
      const balanceResult = await client.query(
        'SELECT COALESCE(SUM(change), 0) as balance FROM tokens_ledger WHERE user_id = $1',
        [req.userId]
      );
      const currentBalance = balanceResult.rows[0]?.balance || 0;

      // Credit 1 free token
      await client.query(
        `INSERT INTO tokens_ledger (user_id, change, balance_after, reason, ref_type)
         VALUES ($1, 1, $2, 'signup_bonus', 'system')`,
        [req.userId, currentBalance + 1]
      );

      return { message: 'Free token granted', balance: currentBalance + 1 };
    });

    res.json(result);
  } catch (error: any) {
    console.error('Error granting free token:', error);
    res.status(500).json({ error: error.message });
  }
});

export default router;
