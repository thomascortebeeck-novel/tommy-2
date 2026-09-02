import { Router, Request, Response } from 'express';
import Stripe from 'stripe';
import { withTransaction, queryOne, query, sendEmail, purchaseConfirmationEmail, referralRewardReferrerEmail, sendSlackAlert } from '@kidsnovel/shared';

const router = Router();

// POST /api/webhooks/stripe — handle Stripe payment webhooks
// NOTE: This route receives raw body, configured in server.ts
router.post('/stripe', async (req: Request, res: Response) => {
  try {
    const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || '', {
      apiVersion: '2023-10-16' as any,
    });

    const signature = req.headers['stripe-signature'] as string;
    // Try both live and test signing secrets so the same service can handle
    // webhooks from either Stripe mode. Each Stripe endpoint has its own
    // signing secret; verification only succeeds against the correct one.
    const candidateSecrets = [
      process.env.STRIPE_WEBHOOK_SECRET,
      process.env.STRIPE_WEBHOOK_SECRET_TEST,
    ].filter((s): s is string => Boolean(s));

    let event: Stripe.Event | null = null;
    let lastErr: unknown = null;
    for (const secret of candidateSecrets) {
      try {
        event = stripe.webhooks.constructEvent(req.body, signature, secret);
        break;
      } catch (err) {
        lastErr = err;
      }
    }
    if (!event) {
      console.error('Webhook signature verification failed (tried live and test):', lastErr);
      res.status(400).send('Webhook signature verification failed');
      return;
    }

    console.log('Stripe event type:', event.type);

    if (event.type === 'checkout.session.completed') {
      const session = event.data.object as Stripe.Checkout.Session;
      const userId = session.metadata?.user_id;
      const tokens = parseInt(session.metadata?.tokens || '0');

      if (userId && tokens > 0) {
        // Atomic: check idempotency + insert purchase + credit tokens
        await withTransaction(async (client) => {
          // Idempotency check: skip if this session was already processed
          const existing = await client.query(
            'SELECT id FROM purchases WHERE provider_ref = $1',
            [session.id]
          );
          if (existing.rows.length > 0) {
            console.log(`Webhook already processed for session ${session.id}, skipping`);
            return;
          }

          // Record purchase
          await client.query(
            `INSERT INTO purchases (user_id, amount_cents, tokens, provider_ref, status)
             VALUES ($1, $2, $3, $4, 'completed')`,
            [userId, session.amount_total || 0, tokens, session.id]
          );

          // Get current balance with lock
          const balRes = await client.query(
            'SELECT COALESCE(SUM(change), 0) as balance FROM tokens_ledger WHERE user_id = $1',
            [userId]
          );
          const currentBalance = balRes.rows[0]?.balance || 0;

          // Credit tokens (ref_id omitted - purchase tracked via purchases.provider_ref)
          await client.query(
            `INSERT INTO tokens_ledger (user_id, change, reason, ref_type, balance_after)
             VALUES ($1, $2, $3, 'purchase', $4)`,
            [userId, tokens, `Token purchase - ${tokens} tokens`, currentBalance + tokens]
          );

          console.log(`Added ${tokens} tokens to user ${userId}`);

          // ── Referral reward check ──
          // If this user was referred and this is a 20+ token purchase,
          // check if we should trigger the referral bonus (first qualifying purchase only).
          if (tokens >= 20) {
            const refProfile = await client.query(
              'SELECT referred_by FROM profiles WHERE user_id = $1',
              [userId]
            );
            const referredByCode = refProfile.rows[0]?.referred_by;

            if (referredByCode) {
              // Lock the pending referral row — prevents double-grant on duplicate webhooks
              const referral = await client.query(
                `SELECT id FROM referrals
                 WHERE referee_id = $1 AND status = 'pending'
                 FOR UPDATE`,
                [userId]
              );

              if (referral.rows.length > 0) {
                const referralId = referral.rows[0].id;

                // Look up referrer
                const referrer = await client.query(
                  'SELECT user_id FROM profiles WHERE referral_code = $1',
                  [referredByCode]
                );
                const referrerId = referrer.rows[0]?.user_id;

                if (referrerId) {
                  // Grant 10 tokens to REFEREE (on top of their purchase)
                  const refereeNewBalance = currentBalance + tokens + 10;
                  await client.query(
                    `INSERT INTO tokens_ledger (user_id, change, reason, ref_type, ref_id, balance_after)
                     VALUES ($1, 10, 'Referral bonus — welcome gift!', 'referral', $2, $3)`,
                    [userId, referralId, refereeNewBalance]
                  );

                  // Grant 10 tokens to REFERRER
                  const referrerBalRes = await client.query(
                    'SELECT COALESCE(SUM(change), 0) as balance FROM tokens_ledger WHERE user_id = $1',
                    [referrerId]
                  );
                  const referrerBalance = parseInt(referrerBalRes.rows[0]?.balance || '0');
                  await client.query(
                    `INSERT INTO tokens_ledger (user_id, change, reason, ref_type, ref_id, balance_after)
                     VALUES ($1, 10, 'Referral bonus — your friend made a purchase!', 'referral', $2, $3)`,
                    [referrerId, referralId, referrerBalance + 10]
                  );

                  // Get the purchase id we just inserted
                  const purchaseRow = await client.query(
                    'SELECT id FROM purchases WHERE provider_ref = $1',
                    [session.id]
                  );

                  // Mark referral as completed
                  await client.query(
                    `UPDATE referrals SET status = 'completed', completed_at = NOW(), purchase_id = $1 WHERE id = $2`,
                    [purchaseRow.rows[0]?.id || null, referralId]
                  );

                  console.log(`[referral] Completed referral ${referralId}: +10 tokens to referee ${userId} and referrer ${referrerId}`);
                }
              }
            }
          }
        });

        // Check if a referral was just completed so we can include the bonus
        // amount in the purchase confirmation email (and notify the referrer).
        let referralBonus = 0;
        let completedReferral: { id: string; referrer_id: string } | null = null;
        if (tokens >= 20) {
          try {
            completedReferral = await queryOne<{ id: string; referrer_id: string }>(
              `SELECT id, referrer_id FROM referrals WHERE referee_id = $1 AND status = 'completed' AND completed_at > NOW() - INTERVAL '30 seconds'`,
              [userId]
            );
            if (completedReferral) referralBonus = 10;
          } catch (refCheckErr) {
            console.error('[referral] check failed:', refCheckErr);
          }
        }

        // Send purchase confirmation email (includes referral bonus if applicable)
        try {
          const profile = await queryOne('SELECT first_name, email FROM profiles WHERE user_id = $1', [userId]);
          const email = profile?.email || session.customer_email;
          if (email) {
            const amount = `€${((session.amount_total || 0) / 100).toFixed(2)}`;
            const { subject, html } = purchaseConfirmationEmail(profile?.first_name || '', tokens, amount, email, referralBonus);
            sendEmail({ to: email, subject, html, campaign: 'purchase_confirmation', tags: [{ name: 'type', value: 'purchase' }] })
              .catch(err => console.error('[Email] Purchase email failed:', err));
          }
        } catch (emailErr) {
          console.error('[Email] Purchase email error:', emailErr);
        }

        // Send referrer notification (referee bonus is already in purchase email)
        if (completedReferral) {
          try {
            const referrerProfile = await queryOne<{ first_name: string; email: string }>(
              'SELECT first_name, email FROM profiles WHERE user_id = $1',
              [completedReferral.referrer_id]
            );
            const refereeProfile = await queryOne<{ first_name: string; email: string }>(
              'SELECT first_name, email FROM profiles WHERE user_id = $1',
              [userId]
            );

            if (referrerProfile?.email) {
              const { subject, html } = referralRewardReferrerEmail(
                referrerProfile.first_name || '',
                refereeProfile?.first_name || 'a friend',
                referrerProfile.email
              );
              sendEmail({ to: referrerProfile.email, subject, html, campaign: 'referral_reward', tags: [{ name: 'type', value: 'referral' }] })
                .catch(err => console.error('[Email] Referral referrer email failed:', err));
            }
          } catch (refEmailErr) {
            console.error('[Email] Referral email error:', refEmailErr);
          }
        }
      }
    }

    res.json({ received: true });
  } catch (error: any) {
    console.error('Webhook error:', error);
    // Critical: user paid and we failed to grant tokens. ALWAYS alert — fire-
    // and-forget so we don't delay the 500 response (which triggers Stripe
    // retry, which is what we want).
    sendSlackAlert({
      severity: 'critical',
      title: 'Stripe webhook processing failed',
      fields: {
        Error: error?.message || String(error),
        'Event type': req.body?.type || 'unknown',
        Action: 'Check Cloud Run logs for kidsnovel-05-payments — user may have paid without receiving tokens',
      },
      actionUrl: 'https://console.cloud.google.com/run/detail/europe-west1/kidsnovel-05-payments/logs?project=kidsnovel-6080e',
      actionLabel: 'Open Cloud Run logs',
    }).catch(() => { /* alerting must never cascade */ });
    res.status(500).json({ error: 'Webhook processing failed' });
  }
});

export default router;
