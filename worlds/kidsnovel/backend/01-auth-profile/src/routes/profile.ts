import { Router, Request, Response } from 'express';
import { randomBytes } from 'crypto';
import { query, queryOne, requireAuth, withTransaction, sendEmail, welcomeEmail, customTemplateEmail, verifyUnsubscribe, sendSlackAlert } from '@kidsnovel/shared';

/** Generate an 8-char uppercase alphanumeric referral code. */
function generateReferralCode(): string {
  return randomBytes(6).toString('base64url').replace(/[^A-Za-z0-9]/g, '').slice(0, 8).toUpperCase();
}

const router = Router();

/**
 * Ensure the welcome_email_sent column exists on the profiles table.
 * Safe to call multiple times — the ADD COLUMN IF NOT EXISTS is a no-op
 * once the column is present.
 */
async function ensureWelcomeFlagColumn(): Promise<void> {
  try {
    await query('ALTER TABLE profiles ADD COLUMN IF NOT EXISTS welcome_email_sent BOOLEAN DEFAULT false');
    await query('ALTER TABLE profiles ADD COLUMN IF NOT EXISTS referral_code TEXT UNIQUE');
    await query('ALTER TABLE profiles ADD COLUMN IF NOT EXISTS referred_by TEXT');
  } catch (err) {
    console.error('[profile] Failed to ensure profile columns:', err);
  }
}

/**
 * Send the welcome email exactly once per user, tracked by the
 * welcome_email_sent flag on the profiles row. Safe to call from multiple
 * entry points (initial signup, onboarding completion, retries) — only the
 * first successful call dispatches an email.
 *
 * Flow (three-phase with rollback on failure):
 *   1. Atomic claim: UPDATE ... WHERE welcome_email_sent IS NOT TRUE — one
 *      caller wins, everyone else gets null and skips (already sent).
 *   2. Attempt the send (awaited so we know whether it succeeded).
 *   3. On failure, roll the flag BACK to false so a later caller can retry
 *      (e.g. the PUT /api/profile safety net after onboarding).
 *
 * All skip reasons are logged so we can diagnose in Cloud Run.
 */
async function sendWelcomeEmailIfNeeded(
  userId: string,
  firstName: string | null | undefined,
  userEmail: string | null | undefined,
): Promise<boolean> {
  if (!userId) {
    console.warn('[welcome-email] skip: no userId');
    return false;
  }
  if (!userEmail) {
    console.warn(`[welcome-email] skip: no userEmail (userId=${userId})`);
    return false;
  }

  // Phase 1: atomic claim — only one concurrent caller gets past this
  const claimed = await queryOne(
    `UPDATE profiles
     SET welcome_email_sent = true, updated_at = NOW()
     WHERE user_id = $1 AND welcome_email_sent IS NOT TRUE
     RETURNING user_id`,
    [userId]
  );
  if (!claimed) {
    console.log(`[welcome-email] skip: already sent or profile missing (userId=${userId})`);
    return false;
  }

  // Rollback helper — restores the flag so a later retry can succeed
  const rollback = async (reason: string) => {
    console.error(`[welcome-email] ${reason} — rolling back flag (userId=${userId})`);
    try {
      await query(
        'UPDATE profiles SET welcome_email_sent = false WHERE user_id = $1',
        [userId]
      );
    } catch (rollbackErr) {
      console.error('[welcome-email] rollback itself failed:', rollbackErr);
    }
  };

  try {
    // Phase 2a: look up any custom template
    const automation = await queryOne(
      'SELECT enabled, subject, body_html FROM email_automations WHERE id = $1',
      ['welcome']
    );
    if (automation && automation.enabled === false) {
      await rollback('automation disabled');
      return false;
    }

    const vars = { first_name: firstName || '', email: userEmail };
    const { subject, html } = (automation?.subject && automation?.body_html)
      ? customTemplateEmail(automation.subject, automation.body_html, vars, userEmail)
      : welcomeEmail(firstName || '', userEmail);

    // Phase 2b: AWAIT the send so we know if it succeeded
    const result = await sendEmail({
      to: userEmail,
      subject,
      html,
      campaign: 'welcome',
      tags: [{ name: 'type', value: 'welcome' }],
    });

    if (!result.success) {
      await rollback(`sendEmail returned success=false (id=${result.id || 'none'})`);
      sendSlackAlert({
        severity: 'warning',
        title: 'Welcome email failed to send',
        fields: {
          User: userEmail,
          'Resend ID': result.id || 'none',
          Note: 'Flag rolled back — a later call (e.g. PUT /api/profile) will retry automatically.',
        },
      }).catch(() => {});
      return false;
    }

    console.log(`[welcome-email] sent successfully to ${userEmail} (id=${result.id})`);
    return true;
  } catch (err) {
    await rollback(`threw: ${(err as Error)?.message || String(err)}`);
    sendSlackAlert({
      severity: 'warning',
      title: 'Welcome email threw exception',
      fields: {
        User: userEmail,
        Error: (err as Error)?.message || String(err),
      },
    }).catch(() => {});
    return false;
  }
}

// GET /api/profile — get current user's profile (auto-creates if missing)
router.get('/', requireAuth, async (req: Request, res: Response) => {
  try {
    let profile = await queryOne(
      'SELECT * FROM profiles WHERE user_id = $1',
      [req.userId]
    );

    // Auto-create a minimal profile if none exists (defensive — handles edge cases
    // where signup profile creation failed or user signed in via Google OAuth)
    if (!profile) {
      profile = await queryOne(
        `INSERT INTO profiles (user_id, first_name, last_name, name, free_token_granted, email)
         VALUES ($1, '', '', '', false, $2)
         ON CONFLICT (user_id) DO NOTHING
         RETURNING *`,
        [req.userId, req.userEmail || null]
      );

      // If ON CONFLICT hit, fetch the existing one
      if (!profile) {
        profile = await queryOne('SELECT * FROM profiles WHERE user_id = $1', [req.userId]);
      }
    }

    // Backfill email from Firebase token if missing in DB
    if (profile && !profile.email && req.userEmail) {
      await query('UPDATE profiles SET email = $1 WHERE user_id = $2 AND (email IS NULL OR email = \'\')', [req.userEmail, req.userId]);
      profile.email = req.userEmail;
    }

    res.json(profile);
  } catch (error: any) {
    console.error('Error fetching profile:', error);
    res.status(500).json({ error: 'Failed to load profile' });
  }
});

// PUT /api/profile — update current user's profile
router.put('/', requireAuth, async (req: Request, res: Response) => {
  try {
    const {
      first_name, last_name, name, avatar_url, locale, gender, theme_mode,
      terms_accepted, marketing_consent,
    } = req.body;

    await ensureWelcomeFlagColumn();

    const result = await queryOne(
      `INSERT INTO profiles (user_id, first_name, last_name, name, avatar_url, locale, gender, theme_mode, terms_accepted, marketing_consent, email, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, NOW())
       ON CONFLICT (user_id) DO UPDATE SET
         first_name = COALESCE($2, profiles.first_name),
         last_name = COALESCE($3, profiles.last_name),
         name = COALESCE($4, profiles.name),
         avatar_url = COALESCE($5, profiles.avatar_url),
         locale = COALESCE($6, profiles.locale),
         gender = COALESCE($7, profiles.gender),
         theme_mode = COALESCE($8, profiles.theme_mode),
         terms_accepted = COALESCE($9, profiles.terms_accepted),
         marketing_consent = COALESCE($10, profiles.marketing_consent),
         email = COALESCE(profiles.email, $11),
         updated_at = NOW()
       RETURNING *`,
      [req.userId, first_name, last_name, name, avatar_url, locale, gender, theme_mode, terms_accepted, marketing_consent, req.userEmail || null]
    );

    // Safety net: if the welcome email wasn't dispatched at signup (e.g. the
    // signup flow failed mid-way before POST /create ran), send it now that
    // the user has completed onboarding and we know their first name.
    // The helper is idempotent — it only sends once.
    await sendWelcomeEmailIfNeeded(req.userId!, result?.first_name, result?.email || req.userEmail);

    res.json(result);
  } catch (error: any) {
    console.error('Error updating profile:', error);
    res.status(500).json({ error: 'Failed to update profile' });
  }
});

// POST /api/profile/create — create or upsert profile for new user (called after Firebase signup).
// Idempotent: if a profile was auto-created earlier (e.g. by GET /api/profile),
// this call upgrades its terms_accepted + marketing_consent flags so email-signup
// users aren't mistakenly treated as Google users in the onboarding flow.
router.post('/create', requireAuth, async (req: Request, res: Response) => {
  try {
    const { first_name, last_name, gender, marketing_consent, terms_accepted, referred_by } = req.body;

    await ensureWelcomeFlagColumn();

    const referralCode = generateReferralCode();

    const profile = await queryOne(
      `INSERT INTO profiles (user_id, first_name, last_name, name, gender, marketing_consent, terms_accepted, free_token_granted, email, referral_code, referred_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, false, $8, $9, $10)
       ON CONFLICT (user_id) DO UPDATE SET
         -- Terms only ever move false -> true (never revoke here)
         terms_accepted = profiles.terms_accepted OR EXCLUDED.terms_accepted,
         -- Marketing reflects the latest explicit answer
         marketing_consent = EXCLUDED.marketing_consent,
         -- Fill in name/gender only if they were empty (don't overwrite onboarding data)
         first_name = COALESCE(NULLIF(profiles.first_name, ''), EXCLUDED.first_name),
         last_name  = COALESCE(NULLIF(profiles.last_name,  ''), EXCLUDED.last_name),
         name       = COALESCE(NULLIF(profiles.name,       ''), EXCLUDED.name),
         gender     = COALESCE(NULLIF(profiles.gender,     ''), EXCLUDED.gender),
         email      = COALESCE(profiles.email, EXCLUDED.email),
         -- Generate referral_code if missing, never overwrite existing
         referral_code = COALESCE(profiles.referral_code, EXCLUDED.referral_code),
         -- Set referred_by only if not already set (first signup wins)
         referred_by = COALESCE(profiles.referred_by, EXCLUDED.referred_by),
         updated_at = NOW()
       RETURNING *`,
      [req.userId, first_name, last_name, `${first_name || ''} ${last_name || ''}`.trim(), gender, marketing_consent, terms_accepted, req.userEmail, referralCode, referred_by || null]
    );

    // If a valid referral code was provided, create the referral tracking row.
    // Silently ignore invalid codes — never block signup.
    if (referred_by && profile?.referred_by === referred_by) {
      try {
        const referrer = await queryOne<{ user_id: string }>(
          'SELECT user_id FROM profiles WHERE referral_code = $1',
          [referred_by]
        );
        if (referrer && referrer.user_id !== req.userId) {
          await queryOne(
            `INSERT INTO referrals (referrer_id, referee_id, status)
             VALUES ($1, $2, 'pending')
             ON CONFLICT (referee_id) DO NOTHING`,
            [referrer.user_id, req.userId]
          );
        }
      } catch (refErr) {
        console.error('[referral] Failed to create referral row:', refErr);
      }
    }

    // Fire the welcome email right after signup / Google auth. The helper is
    // idempotent via the welcome_email_sent flag on the profile row, so even
    // if POST /create is retried or the PUT /api/profile safety net runs
    // later, the email is dispatched exactly once.
    await sendWelcomeEmailIfNeeded(req.userId!, first_name, req.userEmail);

    // Notify Slack about new user registration (info only, fire-and-forget)
    sendSlackAlert({
      severity: 'info',
      title: 'New user registered',
      fields: {
        Name: first_name ? `${first_name} ${last_name || ''}`.trim() : '(no name yet)',
        Email: req.userEmail || 'unknown',
        'Marketing consent': marketing_consent ? 'yes' : 'no',
        Environment: process.env.K_SERVICE || 'unknown',
      },
    }).catch(() => {});

    res.json(profile || { message: 'Profile already exists' });
  } catch (error: any) {
    console.error('Error creating profile:', error);
    res.status(500).json({ error: 'Failed to create profile' });
  }
});

/**
 * POST and GET /api/profile/unsubscribe — public endpoint that disables
 * marketing emails for a user. Must be public (no auth) because:
 *   - Gmail/Yahoo one-click sends a POST from Google's servers when the user
 *     clicks the "Unsubscribe" chip shown next to the sender name
 *   - Users clicking the footer link in an email won't be logged in
 *
 * Accepts `email` + optional `sig` from query string OR JSON body. The sig is
 * an HMAC produced by signUnsubscribe() in shared/email.ts and prevents
 * anyone from mass-unsubscribing users by guessing addresses. If
 * UNSUBSCRIBE_SECRET is not set we accept unsigned requests (old emails in
 * inboxes still work during the transition).
 *
 * Gmail one-click specifics (RFC 8058):
 *   - Content-Type: application/x-www-form-urlencoded
 *   - Body: "List-Unsubscribe=One-Click"
 *   - The interesting data (email+sig) is in the URL query string
 *   - Must respond 200 within a few seconds
 */
async function handleUnsubscribe(req: Request, res: Response): Promise<void> {
  try {
    const rawEmail = String(req.query?.email || req.body?.email || '').trim().toLowerCase();
    const sig = String(req.query?.sig || req.body?.sig || '');
    const campaign = String(req.query?.c || req.body?.c || '');

    if (!rawEmail || !rawEmail.includes('@')) {
      res.status(400).json({ error: 'Valid email required' });
      return;
    }

    if (!verifyUnsubscribe(rawEmail, sig)) {
      // Bad signature — log for audit but don't leak whether email exists
      console.warn(`[unsubscribe] signature verification failed email=${rawEmail} campaign=${campaign}`);
      res.status(403).json({ error: 'Invalid unsubscribe token' });
      return;
    }

    const result = await query(
      'UPDATE profiles SET marketing_consent = false, updated_at = NOW() WHERE LOWER(email) = $1 RETURNING user_id',
      [rawEmail]
    );
    console.log(`[unsubscribe] email=${rawEmail} campaign=${campaign} matched_rows=${result.length}`);

    // Always return success even if no row matched — avoids leaking existence
    res.json({ success: true });
  } catch (error: any) {
    console.error('Unsubscribe error:', error);
    res.status(500).json({ error: 'Failed to unsubscribe' });
  }
}

// POST = machine path (Gmail one-click, frontend landing page AJAX): process in place.
router.post('/unsubscribe', handleUnsubscribe);

// GET = human path (footer link in an email): 302 to the frontend landing page
// so the user sees a friendly confirmation instead of raw JSON. Query params
// (email, sig, c) are preserved verbatim so the landing page can re-POST.
router.get('/unsubscribe', (req: Request, res: Response) => {
  const qs = new URLSearchParams(req.query as Record<string, string>).toString();
  res.redirect(302, `https://kidsnovel.com/unsubscribe${qs ? `?${qs}` : ''}`);
});

export default router;
