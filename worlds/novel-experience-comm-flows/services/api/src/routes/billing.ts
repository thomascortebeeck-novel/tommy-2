/**
 * Billing routes — Stripe TEST-mode checkout + append-only ledger writes.
 *
 * PRD §15.8 pricing: single €3.99, multi €4.99, themed €5.90 (service fee only;
 * venue paid on-site). NEVER UPDATE/DELETE billing_ledger — refunds are new rows
 * with type='refund' (§4.5). provider_ref UNIQUE enforces idempotency.
 *
 * Layout:
 *   billingWebhookHandler — exported separately; registered BEFORE express.json()
 *                           in app.ts so Stripe signature verification gets raw body.
 *   billingRouter         — POST /billing/checkout + POST /billing/refund/:id
 *                           mounted after express.json().
 */
import { Router, type IRouter, type Request, type Response, type NextFunction } from "express";
import { z } from "zod";
import { query } from "@novel/db";
import { SERVICE_FEE_EUR } from "@novel/shared";
import type { AppDeps } from "../app.js";
import { requireAuth, requireAdmin, type AuthRequest } from "./middleware.js";
import { notifySlack } from "../lib/notifySlack.js";
import { enqueueTriggeredEmails, enqueueDepsFromApp } from "../lib/marketing-enqueue.js";

/**
 * NOVA-311: optional last-touch UTM attribution the client attaches at checkout.
 * Threaded into the Stripe session metadata, then read back onto a conversions
 * row by the payment webhook. Bounded strings; absent/blank → no attribution.
 */
const AttributionSchema = z
  .object({
    utm_source: z.string().max(200).optional(),
    utm_medium: z.string().max(200).optional(),
    utm_campaign: z.string().max(200).optional(),
  })
  .optional();

async function getUserId(uid: string): Promise<number | null> {
  const result = await query<{ user_id: number }>(
    `SELECT user_id FROM users WHERE firebase_uid = $1`,
    [uid],
  );
  return (result.rowCount ?? 0) > 0 ? (result.rows[0]?.user_id ?? null) : null;
}

/**
 * NOVA-311: record a first-party conversion for a completed payment.
 *
 * Append-only + idempotent: provider_ref (the Stripe session id) is UNIQUE and
 * ON CONFLICT DO NOTHING means a duplicate webhook delivery never writes a
 * second row. Always attempted (first-party, consent-independent — spec §4);
 * utm columns are null when no attribution was captured. Wrapped in try/catch
 * and NEVER rethrows so a conversions failure cannot 500 the webhook, roll back
 * the ledger, or block the 200 ack.
 */
async function recordConversion(params: {
  bookingId: number | null;
  userId: number | null;
  amountEur: string | null;
  metadata: Record<string, string>;
  providerRef: string;
}): Promise<void> {
  try {
    await query(
      `INSERT INTO conversions
         (booking_id, user_id, goal, amount_eur, currency,
          utm_source, utm_medium, utm_campaign, provider_ref)
       VALUES ($1, $2, 'purchase', $3, 'EUR', $4, $5, $6, $7)
       ON CONFLICT (provider_ref) DO NOTHING`,
      [
        params.bookingId,
        params.userId,
        params.amountEur,
        params.metadata["utm_source"] ?? null,
        params.metadata["utm_medium"] ?? null,
        params.metadata["utm_campaign"] ?? null,
        params.providerRef,
      ],
    );
  } catch (convErr) {
    // Isolated from the ledger/ack — log only, never rethrow.
    console.error("[billing/webhook] conversions write failed", convErr);
  }
}

/**
 * POST /billing/webhook
 * Verifies Stripe signature, writes append-only charge row on success events.
 * Registered with express.raw() BEFORE express.json() — receives raw Buffer body.
 */
export function billingWebhookHandler(deps: AppDeps) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const sig = req.headers["stripe-signature"];

    // Stripe not configured (missing key/secret) — acknowledge so Stripe stops retrying.
    if (!sig || !deps.constructWebhookEvent || !deps.stripeWebhookSecret) {
      res.status(200).json({ received: true });
      return;
    }

    let event: { type: string; data: { object: Record<string, unknown> } };
    try {
      event = deps.constructWebhookEvent(req.body as Buffer, sig as string);
    } catch (err) {
      await notifySlack("billing/webhook", "signature verification failed", { err: String(err) });
      res.status(400).json({ error: "invalid_signature" });
      return;
    }

    try {
      // Write the money row on checkout.session.completed ONLY. A single hosted
      // Checkout payment ALSO emits payment_intent.succeeded with a DIFFERENT object
      // id, so handling both inserts TWO 'charge' rows for one payment (ON CONFLICT
      // can't dedupe across the two distinct provider_refs). We ack the PI event
      // without writing. All ledger/voucher logic keys off the session event.
      if (event.type === "checkout.session.completed") {
        const obj = event.data.object;
        const metadata = (obj["metadata"] ?? {}) as Record<string, string>;

        // NOVA-39: gift-voucher payment — carries metadata.type === 'voucher'.
        // Update vouchers.paid_at instead of writing to billing_ledger (no booking_id).
        if (metadata["type"] === "voucher") {
          const code = metadata["voucherCode"] ?? "";
          const buyerId = parseInt(metadata["userId"] ?? "0", 10);
          const sessionId = typeof obj["id"] === "string" ? obj["id"] : null;
          if (code && buyerId && sessionId) {
            const upd = await query(
              `UPDATE vouchers SET paid_at = NOW(), stripe_session_id = $1
               WHERE code = $2 AND buyer_user_id = $3 AND paid_at IS NULL`,
              [sessionId, code, buyerId],
            );
            // payment_succeeded trigger (Task 6) — voucher ctx (no bookingId).
            // Only on the first-time payment (paid_at flip) so a Stripe retry
            // cannot re-fire. Wrapped so it can NEVER break the webhook (must 200).
            if ((upd.rowCount ?? 0) > 0) {
              try {
                void enqueueTriggeredEmails(enqueueDepsFromApp(deps), "payment_succeeded", {
                  userId: buyerId,
                  bookingId: null,
                });
              } catch (triggerErr) {
                console.error("[billing/webhook] payment_succeeded enqueue failed", triggerErr);
              }
            }
            // NOVA-311: conversion (goal 'purchase') for the voucher payment — no
            // booking_id. Attempted on every delivery; ON CONFLICT dedupes retries.
            const voucherAmountEur =
              typeof obj["amount_total"] === "number"
                ? ((obj["amount_total"] as number) / 100).toFixed(2)
                : null;
            await recordConversion({
              bookingId: null,
              userId: buyerId,
              amountEur: voucherAmountEur,
              metadata,
              providerRef: sessionId,
            });
          }
          res.status(200).json({ received: true });
          return;
        }

        const providerRef = typeof obj["id"] === "string" ? obj["id"] : null;
        const bookingId = parseInt(metadata["bookingId"] ?? "0", 10);
        const userId = parseInt(metadata["userId"] ?? "0", 10);
        const amountCents = typeof obj["amount_total"] === "number" ? obj["amount_total"] : 0;
        const amountEur = (amountCents / 100).toFixed(2);

        if (!providerRef || !bookingId || !userId) {
          await notifySlack("billing/webhook", "missing fields in event", {
            type: event.type,
            bookingId,
            userId,
            providerRef,
          });
          res.status(200).json({ received: true });
          return;
        }

        // Append-only insert. provider_ref UNIQUE + ON CONFLICT DO NOTHING = idempotent.
        // RETURNING id lets us fire the payment trigger ONLY when the row was newly
        // inserted (rowCount 0 on a conflict = a Stripe retry, must not re-fire).
        const ledger = await query(
          `INSERT INTO billing_ledger (user_id, booking_id, type, amount_eur, provider_ref)
           VALUES ($1, $2, 'charge', $3, $4)
           ON CONFLICT (provider_ref) DO NOTHING
           RETURNING id`,
          [userId, bookingId, amountEur, providerRef],
        );

        // payment_succeeded trigger (Task 6) — booking ctx. Wrapped so a failed
        // enqueue can never break the ledger/webhook (which must return 200).
        if ((ledger.rowCount ?? 0) > 0) {
          try {
            void enqueueTriggeredEmails(enqueueDepsFromApp(deps), "payment_succeeded", {
              userId,
              bookingId,
            });
          } catch (triggerErr) {
            console.error("[billing/webhook] payment_succeeded enqueue failed", triggerErr);
          }
        }

        // NOVA-311: first-party conversion (goal 'purchase') for the booking
        // payment. Attempted on every delivery; ON CONFLICT (provider_ref)
        // dedupes retries. amount from the session (same value as the ledger row).
        await recordConversion({
          bookingId,
          userId,
          amountEur,
          metadata,
          providerRef,
        });
      }

      res.status(200).json({ received: true });
    } catch (err) {
      await notifySlack("billing/webhook", "ledger write failed", {
        err: String(err),
        type: event.type,
      });
      next(err);
    }
  };
}

/**
 * Billing router — checkout session creation and manual refund.
 * Mounted under /billing AFTER express.json() in app.ts.
 */
export function billingRouter(deps: AppDeps): IRouter {
  const router = Router();

  /**
   * POST /billing/checkout
   * Creates a Stripe Checkout Session for the booking service fee and returns
   * the hosted payment URL. The frontend redirects the user there immediately.
   * Body: { bookingId: number }
   * Response: { url: string }
   */
  router.post("/checkout", requireAuth(deps), async (req, res, next) => {
    const { uid } = req as AuthRequest;
    const rawId = req.body?.bookingId;
    const bookingId =
      typeof rawId === "number" ? rawId : parseInt(String(rawId ?? ""), 10);

    if (!bookingId || isNaN(bookingId)) {
      res.status(422).json({
        error: "validation",
        issues: [{ path: ["bookingId"], message: "required integer" }],
      });
      return;
    }

    // NOVA-311: optional last-touch attribution → Stripe session metadata.
    const attrParsed = AttributionSchema.safeParse(req.body?.attribution);
    if (!attrParsed.success) {
      res.status(422).json({ error: "validation", issues: attrParsed.error.issues });
      return;
    }
    const attribution = attrParsed.data;

    // Stripe not configured (dev / CI without keys) — return a passthrough URL so
    // the booking funnel stays functional without real payment credentials.
    if (!deps.createCheckoutSession) {
      const frontendUrl = deps.frontendUrl ?? "http://localhost:5173";
      res.json({ url: `${frontendUrl}/bookings/${bookingId}?payment=skipped` });
      return;
    }

    try {
      const userId = await getUserId(uid);
      if (userId === null) {
        res.status(404).json({ error: "user_not_found" });
        return;
      }

      // Parameterized + user-scoped (§15.4 — never expose other users' bookings).
      const bResult = await query<{ type: string }>(
        `SELECT type FROM bookings WHERE booking_id = $1 AND user_id = $2`,
        [bookingId, userId],
      );
      if ((bResult.rowCount ?? 0) === 0) {
        res.status(404).json({ error: "not_found" });
        return;
      }

      const bookingType = bResult.rows[0]!.type as "single" | "multi" | "themed";
      const feeEur = SERVICE_FEE_EUR[bookingType] ?? SERVICE_FEE_EUR.single;
      const amountEurCents = Math.round(feeEur * 100);
      const frontendUrl = deps.frontendUrl ?? "http://localhost:5173";

      const url = await deps.createCheckoutSession({
        bookingId,
        bookingType,
        userId,
        amountEurCents,
        successUrl: `${frontendUrl}/bookings/${bookingId}?payment=success`,
        cancelUrl: `${frontendUrl}/bookings/${bookingId}?payment=cancelled`,
        attribution,
      });

      if (!url) {
        await notifySlack("billing/checkout", "Stripe returned null URL", { bookingId });
        res.status(502).json({ error: "checkout_unavailable" });
        return;
      }

      res.json({ url });
    } catch (err) {
      await notifySlack("billing/checkout", "checkout session creation failed", {
        bookingId,
        err: String(err),
      });
      next(err);
    }
  });

  /**
   * POST /billing/refund/:bookingId (admin only)
   * Appends a 'refund' ledger row — never updates or deletes (§4.5).
   * Idempotent via provider_ref UNIQUE + ON CONFLICT DO NOTHING.
   * Reused by the 24h auto-refund worker task (NOVA-282).
   */
  router.post(
    "/refund/:bookingId",
    requireAuth(deps),
    requireAdmin(deps),
    async (req, res, next) => {
      const rawId = req.params["bookingId"] ?? "";
      const bookingId = parseInt(rawId, 10);
      if (isNaN(bookingId)) {
        res.status(400).json({ error: "invalid_id" });
        return;
      }

      try {
        const chargeResult = await query<{ user_id: number; amount_eur: string }>(
          `SELECT user_id, amount_eur FROM billing_ledger
           WHERE booking_id = $1 AND type = 'charge'
           ORDER BY created_at DESC LIMIT 1`,
          [bookingId],
        );

        if ((chargeResult.rowCount ?? 0) === 0) {
          res.status(404).json({ error: "no_charge_found" });
          return;
        }

        const { user_id: userId, amount_eur } = chargeResult.rows[0]!;
        // Deterministic provider_ref so repeated admin clicks are idempotent.
        const providerRef = `refund_manual_${bookingId}`;

        const ins = await query<{ id: number }>(
          `INSERT INTO billing_ledger (user_id, booking_id, type, amount_eur, provider_ref)
           VALUES ($1, $2, 'refund', $3, $4)
           ON CONFLICT (provider_ref) DO NOTHING
           RETURNING id`,
          [userId, bookingId, amount_eur, providerRef],
        );

        res.json({ ok: true, alreadyRefunded: (ins.rowCount ?? 0) === 0 });
      } catch (err) {
        await notifySlack("billing/refund", "refund ledger write failed", {
          bookingId,
          err: String(err),
        });
        next(err);
      }
    },
  );

  return router;
}
