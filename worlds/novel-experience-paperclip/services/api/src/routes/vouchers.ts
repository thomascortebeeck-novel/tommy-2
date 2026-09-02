/**
 * Voucher routes — NOVA-39 gift-voucher purchase & redemption.
 *
 * POST /vouchers          — create a voucher + optional Stripe Checkout session.
 * POST /vouchers/redeem   — redeem a code (marks redeemed_by / redeemed_at).
 * GET  /vouchers/:code/preview — public preview (budget tier + paid/redeemed flags).
 *
 * Hard rails honored:
 *  §4.5 / §24.2 — vouchers row is INSERT-only (never DELETE); paid_at / redeemed_*
 *                 are UPDATE-only nullable columns set once each.
 *  §15.4        — every SQL query is user-scoped + parameterized.
 *  §15          — no email sent here; Stripe redirect is the delivery mechanism.
 */
import { Router, type IRouter } from "express";
import { randomBytes } from "crypto";
import { z } from "zod";
import { query } from "@novel/db";
import { SERVICE_FEE_EUR } from "@novel/shared";
import type { AppDeps } from "../app.js";
import { requireAuth, type AuthRequest } from "./middleware.js";
import { notifySlack } from "../lib/notifySlack.js";

/** Unambiguous base-32 alphabet — excludes 0/O, 1/I/L. */
const VOUCHER_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

function generateVoucherCode(): string {
  const bytes = randomBytes(8);
  let raw = "";
  for (const b of bytes) raw += VOUCHER_CHARS[b % VOUCHER_CHARS.length];
  return `GIFT-${raw.slice(0, 4)}-${raw.slice(4, 8)}`;
}

async function getUserId(uid: string): Promise<number | null> {
  const r = await query<{ user_id: number }>(
    `SELECT user_id FROM users WHERE firebase_uid = $1`,
    [uid],
  );
  return (r.rowCount ?? 0) > 0 ? (r.rows[0]?.user_id ?? null) : null;
}

/** Legacy vouchers carry a budget_tier; map them onto the 3-product model. */
function bookingTypeOf(v: { booking_type: string | null; budget_tier: number | null }): "single" | "multi" | "themed" {
  if (v.booking_type === "single" || v.booking_type === "multi" || v.booking_type === "themed") return v.booking_type;
  const tier = v.budget_tier ?? 1;
  return tier <= 1 ? "single" : tier === 2 ? "multi" : "themed";
}

const VoucherCreateBody = z.object({
  // G4 (2026-07-23): a gift IS one of the three SERVICE_FEE products.
  bookingType: z.enum(["single", "multi", "themed"]),
  giftMessage: z.string().max(500).optional(),
  // NOVA-311: optional last-touch UTM attribution → Stripe session metadata →
  // conversions row on payment (goal 'purchase').
  attribution: z
    .object({
      utm_source: z.string().max(200).optional(),
      utm_medium: z.string().max(200).optional(),
      utm_campaign: z.string().max(200).optional(),
    })
    .optional(),
});

const VoucherRedeemBody = z.object({
  code: z.string().min(1).max(20),
});

export function voucherRouter(deps: AppDeps): IRouter {
  const router = Router();

  /**
   * POST /vouchers
   * Creates a voucher row and, when Stripe is configured, opens a Checkout Session.
   * Returns { code, url } — url is null in dev when Stripe is unconfigured.
   */
  router.post("/", requireAuth(deps), async (req, res, next) => {
    const { uid } = req as AuthRequest;
    const parsed = VoucherCreateBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ error: "validation", issues: parsed.error.issues });
      return;
    }
    const { bookingType, giftMessage, attribution } = parsed.data;
    const amountEur: number = SERVICE_FEE_EUR[bookingType];

    try {
      const userId = await getUserId(uid);
      if (!userId) {
        res.status(404).json({ error: "user_not_found" });
        return;
      }

      const code = generateVoucherCode();
      const amountEurCents = Math.round(amountEur * 100);

      // Append-only insert — never deleted. budget_tier stays NULL for
      // 3-product vouchers (legacy rows keep theirs).
      await query(
        `INSERT INTO vouchers (code, buyer_user_id, booking_type, gift_message, amount_eur)
         VALUES ($1, $2, $3, $4, $5)`,
        [code, userId, bookingType, giftMessage ?? null, amountEur.toFixed(2)],
      );

      const frontendUrl = deps.frontendUrl ?? "http://localhost:5173";
      let url: string | null = null;

      if (deps.createVoucherCheckoutSession) {
        url = await deps.createVoucherCheckoutSession({
          voucherCode: code,
          userId,
          bookingType,
          amountEurCents,
          successUrl: `${frontendUrl}/gift?payment=success&code=${code}`,
          cancelUrl: `${frontendUrl}/gift?payment=cancelled`,
          attribution,
        });
      }

      res.status(201).json({ code, url });
    } catch (err) {
      await notifySlack("vouchers/create", "voucher creation failed", { err: String(err) });
      next(err);
    }
  });

  /**
   * POST /vouchers/redeem
   * Marks a paid, unredeemed voucher as redeemed by the authenticated user.
   * Returns { budgetTier } — the frontend navigates to /quiz?budgetTier=N.
   * Guard: buyer cannot redeem their own voucher.
   */
  router.post("/redeem", requireAuth(deps), async (req, res, next) => {
    const { uid } = req as AuthRequest;
    const parsed = VoucherRedeemBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ error: "validation", issues: parsed.error.issues });
      return;
    }
    const { code } = parsed.data;

    try {
      const userId = await getUserId(uid);
      if (!userId) {
        res.status(404).json({ error: "user_not_found" });
        return;
      }

      // User-scoped fetch — parameterized, no wildcard.
      const vResult = await query<{
        id: number;
        buyer_user_id: number;
        booking_type: string | null;
        budget_tier: number | null;
        redeemed_at: string | null;
        paid_at: string | null;
      }>(
        `SELECT id, buyer_user_id, booking_type, budget_tier, redeemed_at, paid_at
         FROM vouchers WHERE code = $1`,
        [code],
      );

      if ((vResult.rowCount ?? 0) === 0) {
        res.status(404).json({ error: "voucher_not_found" });
        return;
      }

      const v = vResult.rows[0]!;

      if (!v.paid_at) {
        res.status(402).json({ error: "voucher_not_paid" });
        return;
      }
      if (v.redeemed_at) {
        res.status(409).json({ error: "voucher_already_redeemed" });
        return;
      }
      if (v.buyer_user_id === userId) {
        res.status(422).json({ error: "cannot_redeem_own_voucher" });
        return;
      }

      // Conditional update — idempotent: a race loses on the WHERE clause.
      const upd = await query<{ id: number }>(
        `UPDATE vouchers
         SET redeemed_by = $1, redeemed_at = NOW()
         WHERE id = $2 AND redeemed_at IS NULL
         RETURNING id`,
        [userId, v.id],
      );

      if ((upd.rowCount ?? 0) === 0) {
        res.status(409).json({ error: "voucher_already_redeemed" });
        return;
      }

      // G4: the frontend routes into /book?type=<bookingType>.
      res.json({ bookingType: bookingTypeOf(v) });
    } catch (err) {
      await notifySlack("vouchers/redeem", "voucher redemption failed", { err: String(err) });
      next(err);
    }
  });

  /**
   * GET /vouchers/:code/preview
   * Public endpoint — returns budget tier, paid, and redeemed flags.
   * Never returns buyer info, message, or monetary details.
   */
  router.get("/:code/preview", async (req, res, next) => {
    const code = (req.params["code"] ?? "").toUpperCase();
    try {
      const r = await query<{
        booking_type: string | null;
        budget_tier: number | null;
        paid_at: string | null;
        redeemed_at: string | null;
      }>(
        `SELECT booking_type, budget_tier, paid_at, redeemed_at FROM vouchers WHERE code = $1`,
        [code],
      );
      if ((r.rowCount ?? 0) === 0) {
        res.status(404).json({ error: "voucher_not_found" });
        return;
      }
      const v = r.rows[0]!;
      res.json({
        bookingType: bookingTypeOf(v),
        paid: !!v.paid_at,
        redeemed: !!v.redeemed_at,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
