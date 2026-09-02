import { Router, Request, Response } from 'express';
import { randomBytes } from 'crypto';
import { query, queryOne, requireAuth } from '@kidsnovel/shared';

const router = Router();

const FRONTEND_URL = 'https://kidsnovel.com';

/** Generate an 8-char uppercase alphanumeric referral code. */
function generateReferralCode(): string {
  return randomBytes(6).toString('base64url').replace(/[^A-Za-z0-9]/g, '').slice(0, 8).toUpperCase();
}

/** Idempotent schema bootstrap — ensures referral tables/columns exist. */
let migrationDone = false;
async function ensureReferralSchema(): Promise<void> {
  if (migrationDone) return;
  try {
    await query(`ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS referral_code TEXT UNIQUE`, []);
    await query(`ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS referred_by TEXT`, []);
    await query(`CREATE TABLE IF NOT EXISTS public.referrals (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      referrer_id TEXT NOT NULL,
      referee_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      completed_at TIMESTAMPTZ,
      purchase_id UUID,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )`, []);
    await query(`CREATE UNIQUE INDEX IF NOT EXISTS idx_referrals_referee_id ON public.referrals(referee_id)`, []);
    await query(`CREATE INDEX IF NOT EXISTS idx_referrals_referrer_id ON public.referrals(referrer_id)`, []);
    await query(`CREATE INDEX IF NOT EXISTS idx_profiles_referral_code ON public.profiles(referral_code)`, []);
    migrationDone = true;
    console.log('[referral] Schema migration complete');
  } catch (err: any) {
    console.error('[referral] Schema migration failed:', err.message);
  }
}

// GET /api/referral — get current user's referral info (code, link, stats)
router.get('/', requireAuth, async (req: Request, res: Response) => {
  await ensureReferralSchema();
  try {
    let profile = await queryOne<{ referral_code: string | null }>(
      'SELECT referral_code FROM profiles WHERE user_id = $1',
      [req.userId]
    );

    if (!profile) {
      res.status(404).json({ error: 'Profile not found' });
      return;
    }

    // Lazy-generate referral code if missing (for users created before referral feature)
    let referralCode = profile.referral_code;
    if (!referralCode) {
      for (let attempt = 0; attempt < 3; attempt++) {
        const code = generateReferralCode();
        try {
          const result = await queryOne<{ referral_code: string }>(
            'UPDATE profiles SET referral_code = $1 WHERE user_id = $2 AND referral_code IS NULL RETURNING referral_code',
            [code, req.userId]
          );
          if (result) {
            referralCode = result.referral_code;
            break;
          }
          // referral_code was set by a concurrent request — re-read it
          const fresh = await queryOne<{ referral_code: string | null }>(
            'SELECT referral_code FROM profiles WHERE user_id = $1',
            [req.userId]
          );
          referralCode = fresh?.referral_code || null;
          break;
        } catch {
          // UNIQUE constraint violation — retry with a new code
          if (attempt === 2) {
            console.error(`[referral] Failed to generate unique code after 3 attempts for user ${req.userId}`);
            res.status(500).json({ error: 'Failed to generate referral code' });
            return;
          }
        }
      }
    }

    // Fetch referral stats
    const stats = await query<{ status: string; count: string }>(
      'SELECT status, COUNT(*)::text as count FROM referrals WHERE referrer_id = $1 GROUP BY status',
      [req.userId]
    );

    const completed = parseInt(stats.find(s => s.status === 'completed')?.count || '0');
    const pending = parseInt(stats.find(s => s.status === 'pending')?.count || '0');

    res.json({
      referral_code: referralCode,
      referral_url: `${FRONTEND_URL}/auth/signup?ref=${referralCode}`,
      stats: { completed, pending },
    });
  } catch (error: any) {
    console.error('Error fetching referral info:', error);
    res.status(500).json({ error: 'Failed to load referral info' });
  }
});

export default router;
