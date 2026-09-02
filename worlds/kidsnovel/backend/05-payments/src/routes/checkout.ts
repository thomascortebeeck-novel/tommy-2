import { Router, Request, Response } from 'express';
import Stripe from 'stripe';
import { requireAuth } from '@kidsnovel/shared';

const router = Router();

// Token packages with price IDs — supports both test and live Stripe environments
// Set STRIPE_PRICE_20, STRIPE_PRICE_50, STRIPE_PRICE_100 env vars for live, or use defaults (test/sandbox)
function getTokenPackages(): Record<number, { priceId: string; tokens: number }> {
  return {
    20: { priceId: process.env.STRIPE_PRICE_20 || 'price_1TLo0zE2p9UXuVNdlU9zIXIQ', tokens: 20 },
    50: { priceId: process.env.STRIPE_PRICE_50 || 'price_1TLo1HE2p9UXuVNdstwrKh3z', tokens: 50 },
    100: { priceId: process.env.STRIPE_PRICE_100 || 'price_1TLo1YE2p9UXuVNdbsVTMmiP', tokens: 100 },
  };
}

// POST /api/checkout/create
router.post('/create', requireAuth, async (req: Request, res: Response) => {
  try {
    const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || '', {
      apiVersion: '2023-10-16' as any,
    });

    const { tokenPack } = req.body;
    const userId = req.userId!;
    const userEmail = req.userEmail;

    if (!userEmail) {
      res.status(400).json({ error: 'User email not available' });
      return;
    }

    const packages = getTokenPackages();
    const pkg = packages[tokenPack?.tokens];
    if (!pkg) {
      res.status(400).json({ error: 'Invalid token package. Choose 10, 25, or 50 tokens.' });
      return;
    }

    const customers = await stripe.customers.list({ email: userEmail, limit: 1 });
    const customerId = customers.data[0]?.id;

    const frontendUrl = (process.env.FRONTEND_URL || '').split(',')[0].trim() || req.headers.origin || '';

    const session = await stripe.checkout.sessions.create({
      customer: customerId,
      customer_email: customerId ? undefined : userEmail,
      line_items: [{ price: pkg.priceId, quantity: 1 }],
      mode: 'payment',
      success_url: `${frontendUrl}/app/home?payment=success`,
      cancel_url: `${frontendUrl}/app/home`,
      metadata: {
        user_id: userId,
        tokens: pkg.tokens.toString(),
      },
      // Show "KIDSNOVEL" on bank/card statements (Revolut, etc.) instead of
      // the generic stripe descriptor. Must be 5-22 chars, ASCII only.
      payment_intent_data: {
        statement_descriptor: 'KIDSNOVEL',
        statement_descriptor_suffix: `${pkg.tokens} tokens`,
        description: `KidsNovel - ${pkg.tokens} tokens`,
      },
    });

    res.json({ url: session.url });
  } catch (error: any) {
    console.error('Checkout error:', error);
    res.status(500).json({ error: 'Failed to create checkout session' });
  }
});

export default router;
