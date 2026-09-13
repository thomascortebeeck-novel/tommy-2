/**
 * Stripe catalog setup (spec H5, 2026-07-23).
 *
 * Creates the THREE Novel products/prices — the only three that exist:
 *   novel_fee_single  €3.99   novel_fee_multi  €4.99   novel_fee_themed €5.99
 *
 * Idempotent by lookup_key: existing+correct prices are left alone; a price
 * with the right key but the WRONG amount gets a replacement price created
 * with `transfer_lookup_key` (Stripe prices are immutable) and the old one
 * deactivated. Run ONCE per environment (test + live) — never create these by
 * hand in the dashboard, or test/live drift:
 *
 *   npx tsx services/api/src/scripts/stripe-setup.ts
 *
 * Reads STRIPE_SECRET_KEY from services/api/.env (same as the API itself).
 * The API resolves these lookup_keys at boot; until this has run, checkouts
 * fall back to inline price_data (never blocked).
 */
import "dotenv/config";
import Stripe from "stripe";
import { SERVICE_FEE_EUR } from "@novel/shared";

const CATALOG: Array<{ lookupKey: string; name: string; amountCents: number }> = [
  { lookupKey: "novel_fee_single", name: "Novel — single experience", amountCents: Math.round(SERVICE_FEE_EUR.single * 100) },
  { lookupKey: "novel_fee_multi", name: "Novel — full evening (activity + restaurant)", amountCents: Math.round(SERVICE_FEE_EUR.multi * 100) },
  { lookupKey: "novel_fee_themed", name: "Novel — themed experience", amountCents: Math.round(SERVICE_FEE_EUR.themed * 100) },
];

async function main(): Promise<void> {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) {
    console.error("STRIPE_SECRET_KEY missing (services/api/.env) — aborting.");
    process.exit(1);
  }
  const stripe = new Stripe(key);
  const mode = key.startsWith("sk_live") ? "LIVE" : "test";
  console.log(`Stripe catalog setup (${mode} mode)…`);

  for (const item of CATALOG) {
    const existing = await stripe.prices.list({ lookup_keys: [item.lookupKey], active: true, limit: 1 });
    const current = existing.data[0];

    if (current && current.unit_amount === item.amountCents && current.currency === "eur") {
      console.log(`  ✓ ${item.lookupKey} — up to date (${current.id}, €${(item.amountCents / 100).toFixed(2)})`);
      continue;
    }

    if (current) {
      // Amount changed (e.g. the 5.90 → 5.99 fix): prices are immutable, so
      // create the successor with transfer_lookup_key and retire the old one.
      const replacement = await stripe.prices.create({
        product: typeof current.product === "string" ? current.product : current.product.id,
        currency: "eur",
        unit_amount: item.amountCents,
        lookup_key: item.lookupKey,
        transfer_lookup_key: true,
      });
      await stripe.prices.update(current.id, { active: false });
      console.log(`  ↻ ${item.lookupKey} — amount updated ${current.unit_amount} → ${item.amountCents} (${replacement.id}; old price deactivated)`);
      continue;
    }

    const product = await stripe.products.create({ name: item.name });
    const price = await stripe.prices.create({
      product: product.id,
      currency: "eur",
      unit_amount: item.amountCents,
      lookup_key: item.lookupKey,
      transfer_lookup_key: true,
    });
    console.log(`  + ${item.lookupKey} — created (product ${product.id}, price ${price.id}, €${(item.amountCents / 100).toFixed(2)})`);
  }

  console.log("Done. The API picks these up at next boot (lookup_key resolution).");
}

main().catch((err) => {
  console.error("stripe-setup failed:", err);
  process.exit(1);
});
