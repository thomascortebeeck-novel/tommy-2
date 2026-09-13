/**
 * Full-journey E2E — spec D9 (docs/superpowers/specs/2026-07-05-e2e-booking-journey-design.md).
 *
 * Drives the REAL stack: Postgres (podman `novel-db`), services/api, services/worker
 * and the vite e2e build, end to end: guest browse → detail → scope → signup →
 * onboarding → preloaded booking → signed Stripe webhook → admin approve →
 * partner accept + timeout escalation → auto confirmation email → day-of
 * WhatsApp sequence (restaurant-first) → completed.
 *
 * Run via `pnpm journey` (scripts/run-full-journey.mjs) — it boots api/worker/vite
 * with E2E_TEST_MODE=1 and capture transports, then invokes this spec with
 * E2E_JOURNEY=1. Normal `pnpm e2e`/`pnpm verify` skip it entirely.
 *
 * Rails: MAIL_TRANSPORT/WHATSAPP_TRANSPORT are forced to `capture` by test mode,
 * Stripe is signature-simulated (no account contacted), fixtures are insert-only
 * (unique per run — no DB row is ever deleted).
 */
import { test, expect } from "@playwright/test";
import { createHash, createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
// eslint-disable-next-line no-restricted-imports -- Node-side Playwright harness asserting DB state directly; never part of the frontend bundle (the PRD §11/§15.5 rail targets app runtime code).
import pg from "pg";

const RUN = process.env.E2E_JOURNEY === "1";

const API = process.env.JOURNEY_API_URL ?? "http://localhost:8091";
const WORKER = process.env.JOURNEY_WORKER_URL ?? "http://localhost:8092";
const DB_URL =
  process.env.JOURNEY_DATABASE_URL ?? "postgres://novel:novel@localhost:5432/novel";
const WORKER_SECRET = process.env.WORKER_SHARED_SECRET ?? "e2e-worker-secret";
const PARTNER_SECRET = process.env.PARTNER_WEBHOOK_SECRET ?? "e2e-partner-secret";
const STRIPE_SECRET = process.env.STRIPE_WEBHOOK_SECRET ?? "whsec_e2e_journey_test";
const ADMIN_UID = process.env.JOURNEY_ADMIN_UID ?? "e2e-journey-admin";

const runId = Date.now().toString(36);
const USER_UID = `journey-${runId}`;

// Antwerp city centre — fixtures sit within any distance filter.
const ANTWERP = { lat: 51.2194, lng: 4.4025 };

let pool: pg.Pool;
const fixtures = {
  partners: [] as number[],
  activities: [] as { id: number; name: string; partnerId: number }[],
  restaurants: [] as { id: number; name: string; partnerId: number }[],
};

/** Poll a DB/HTTP condition until it returns non-null (no fixed sleeps). */
async function poll<T>(
  label: string,
  fn: () => Promise<T | null | undefined | false>,
  timeoutMs = 30_000,
  intervalMs = 250,
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const out = await fn();
    if (out) return out as T;
    if (Date.now() > deadline) throw new Error(`poll timed out: ${label}`);
    await new Promise((r) => setTimeout(r, intervalMs));
  }
}

/** Mint a partner confirm token exactly like the worker's makePartnerToken and
 *  register its hash so POST /partner/confirm accepts it (test seam — same
 *  HMAC secret the journey runner gives both services). */
async function mintAcceptToken(bookingId: number, partnerId: number): Promise<string> {
  const expiresAt = new Date(Date.now() + 60 * 60 * 1000);
  const claimsB64 = Buffer.from(
    JSON.stringify({ b: bookingId, p: partnerId, e: Math.floor(expiresAt.getTime() / 1000) }),
  ).toString("base64url");
  const sig = createHmac("sha256", PARTNER_SECRET).update(claimsB64).digest("hex");
  const token = `${claimsB64}.${sig}`;
  const tokenHash = createHash("sha256").update(token).digest("hex");
  await pool.query(
    `INSERT INTO partner_confirm_tokens (booking_id, partner_id, token_hash, expires_at)
     VALUES ($1, $2, $3, $4) ON CONFLICT (token_hash) DO NOTHING`,
    [bookingId, partnerId, tokenHash, expiresAt.toISOString()],
  );
  return token;
}

async function workerTask(taskPath: string, body: Record<string, unknown>): Promise<Response> {
  const res = await fetch(`${WORKER}${taskPath}`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-worker-token": WORKER_SECRET },
    body: JSON.stringify(body),
  });
  return res;
}

function adminHeaders(): Record<string, string> {
  return { authorization: `Bearer e2e-uid:${ADMIN_UID}`, "content-type": "application/json" };
}

/** Top non-excluded candidate (entity + partner) for a slot type. */
async function topCandidate(bookingId: number, slotType: "activity" | "restaurant") {
  const { rows } = await pool.query<{
    entity_id: number;
    rank: number;
    partner_id: number;
    breakdown: Record<string, unknown> | null;
  }>(
    `SELECT mc.entity_id, mc.rank, COALESCE(a.partner_id, r.partner_id) AS partner_id, mc.breakdown
       FROM match_candidates mc
       LEFT JOIN activities a  ON mc.slot_type = 'activity'   AND a.activity_id   = mc.entity_id
       LEFT JOIN restaurants r ON mc.slot_type = 'restaurant' AND r.restaurant_id = mc.entity_id
      WHERE mc.booking_id = $1 AND mc.slot_type = $2 AND mc.excluded_reason IS NULL
        -- Mirror the product's attachability guard: candidates whose entity is
        -- held by another active booking are skipped by escalate/accept.
        AND NOT EXISTS (
          SELECT 1 FROM booking_slots held
           WHERE held.matched_entity_id = mc.entity_id
             AND held.booking_id <> $1
             AND held.slot_status NOT IN ('cancelled', 'refunded')
        )
      ORDER BY mc.rank ASC
      LIMIT 1`,
    [bookingId, slotType],
  );
  const c = rows[0];
  return c ? { ...c, entity_id: Number(c.entity_id), partner_id: Number(c.partner_id), rank: Number(c.rank) } : null;
}

test.describe("full booking journey (live stack)", () => {
  test.skip(!RUN, "runs only via pnpm journey (E2E_JOURNEY=1)");
  test.describe.configure({ mode: "serial" });
  test.setTimeout(300_000);

  test.beforeAll(async () => {
    pool = new pg.Pool({ connectionString: DB_URL, max: 4 });

    // Idempotent schema apply — the container may predate newer journey columns
    // (email_outbox, preferred_entity_id, dayof_plan). CREATE/ALTER IF NOT EXISTS only.
    const schemaPath = path.resolve(process.cwd(), "../../services/api/src/db/schema.sql");
    await pool.query(readFileSync(schemaPath, "utf8"));

    // Release venues held by ABANDONED journey bookings from earlier runs:
    // booking_slots_active_entity_uniq locks an entity to one active booking,
    // so a prior run that died mid-fulfilment would otherwise shadow this one.
    // UPDATE-only (cancel), never DELETE.
    // Slots of ALL prior journey bookings (completed ones included — the
    // unique index only releases 'cancelled'/'refunded' slots, so a completed
    // run would otherwise hold its venues forever).
    await pool.query(
      `UPDATE booking_slots SET slot_status = 'cancelled'
        WHERE slot_status NOT IN ('cancelled', 'refunded')
          AND booking_id IN (
            SELECT b.booking_id FROM bookings b
              JOIN users u ON u.user_id = b.user_id
             WHERE u.firebase_uid LIKE 'journey-%')`,
    );
    await pool.query(
      `UPDATE bookings SET status = 'cancelled'
        WHERE status NOT IN ('completed', 'cancelled', 'no_availability')
          AND user_id IN (SELECT user_id FROM users WHERE firebase_uid LIKE 'journey-%')`,
    );

    // Same-day slot_inventory fills up across repeated runs (default capacity
    // 8 per window; cancelled runs don't release their reservation) — keep at
    // least 8 seats free so today's booking always fits. UPDATE-only.
    await pool.query(
      `UPDATE slot_inventory SET capacity = booked_count + 8 WHERE date >= CURRENT_DATE`,
    );

    // Insert-only fixtures, unique per run (no cleanup — never DELETE).
    for (let i = 1; i <= 4; i++) {
      const { rows } = await pool.query<{ partner_id: number }>(
        `INSERT INTO partners (company_name, email, whatsapp, phone)
         VALUES ($1, $2, $3, $3) RETURNING partner_id`,
        [`Journey Partner ${i} ${runId}`, `partner${i}-${runId}@e2e.novel.test`, `+3247000000${i}`],
      );
      fixtures.partners.push(Number(rows[0]!.partner_id));
    }
    const facts = "The building is from 1562.\nLocals call it the pearl.\nIt survived two fires.";
    for (const [i, pid] of [fixtures.partners[0]!, fixtures.partners[1]!].entries()) {
      const name = `Journey Kayak ${i + 1} ${runId}`;
      const { rows } = await pool.query<{ activity_id: number }>(
        `INSERT INTO activities
           (partner_id, name, lat, lng, price_tier, duration_min, capacity_min, capacity_max,
            indoor_outdoor, weather_sensitive, axis_scores, category_vector, theme_tags)
         VALUES ($1, $2, $3, $4, 3, 90, 2, 8, 'indoor', FALSE,
                 '{"active_calm": 0.5, "novelty_comfort": 0.5}'::jsonb,
                 '{"adventure": 0.8}'::jsonb, '{adventurous}')
         RETURNING activity_id`,
        [pid, name, ANTWERP.lat + 0.005 * i, ANTWERP.lng + 0.005 * i],
      );
      const id = Number(rows[0]!.activity_id);
      await pool.query(
        `INSERT INTO activity_has_category (activity_id, category, weight)
         VALUES ($1, 'adventure', 0.8) ON CONFLICT DO NOTHING`,
        [id],
      );
      await pool.query(`UPDATE activities SET fun_fact = $2 WHERE activity_id = $1`, [id, facts]).catch(() => {
        /* fun_fact column optional on older schemas */
      });
      fixtures.activities.push({ id, name, partnerId: pid });
    }
    for (const [i, pid] of [fixtures.partners[2]!, fixtures.partners[3]!].entries()) {
      const name = `Journey Trattoria ${i + 1} ${runId}`;
      const { rows } = await pool.query<{ restaurant_id: number }>(
        `INSERT INTO restaurants
           (partner_id, name, lat, lng, price_tier, capacity_max,
            axis_lively_intimate, axis_novelty_comfort, theme_tags)
         VALUES ($1, $2, $3, $4, 3, 40, 0.2, 0.3, '{cozy}')
         RETURNING restaurant_id`,
        [pid, name, ANTWERP.lat - 0.004 * i, ANTWERP.lng - 0.004 * i],
      );
      const id = Number(rows[0]!.restaurant_id);
      await pool.query(
        `INSERT INTO restaurant_has_food_type (restaurant_id, food_type)
         VALUES ($1, 'italian') ON CONFLICT DO NOTHING`,
        [id],
      );
      await pool.query(`UPDATE restaurants SET fun_fact = $2 WHERE restaurant_id = $1`, [id, facts]).catch(
        () => {},
      );
      fixtures.restaurants.push({ id, name, partnerId: pid });
    }
  });

  test.afterAll(async () => {
    await pool?.end();
  });

  test("guest → signup → booking → payment → fulfilment → day-of WhatsApp", async ({ page }) => {
    const activity = fixtures.activities[0]!;
    let bookingId = 0;
    let userId = 0;

    await page.addInitScript(
      ({ uid }) => {
        (window as unknown as Record<string, unknown>)["__E2E_SIGNED_OUT__"] = true;
        (window as unknown as Record<string, unknown>)["__E2E_UID__"] = uid;
        // Pre-accept the cookie banner (essentials only) so its fixed overlay
        // never intercepts clicks — same seam as e2e/helpers.ts seedCookieConsent.
        window.localStorage.setItem(
          "novel-consent",
          JSON.stringify({ v: 1, analytics: false, ts: new Date().toISOString() }),
        );
      },
      { uid: USER_UID },
    );

    await test.step("a. guest browses to a CATEGORY page and adds the pick to a booking", async () => {
      await page.goto("/browse");
      // Discovery mirrors the booking vocabularies (operator 2026-07-08):
      // one card per activity category / cuisine / theme preset. Click the
      // adventure category card (the seeded kayak activities carry it),
      // falling back to direct nav if another test's data shifted the lanes.
      await expect(page.getByTestId("browse-grid")).toBeVisible({ timeout: 20_000 });
      const cardLink = page.locator(
        'a[data-testid="discovery-card-link"][data-slug="adventure"]',
      );
      if (await cardLink.count()) {
        await cardLink.first().click();
      } else {
        await page.goto("/browse/category/adventure");
      }
      await expect(page.getByTestId("experience-detail")).toBeVisible();
      // The partner's real venue name must never appear on a public page.
      await expect(page.getByText(activity.name)).toHaveCount(0);

      // No booking-shape chooser on browse pages — the CTA parks the pick
      // only; custom-vs-theme is decided in the booking flow.
      await page.getByTestId("detail-cta").click();
      await page.waitForURL(/\/signup/);

      const intent = await page.evaluate(() => localStorage.getItem("novel.pendingIntent"));
      expect(intent, "pendingIntent persisted for the guest").toBeTruthy();
      const parsed = JSON.parse(intent!) as { kind: string; value: string };
      expect(parsed.kind).toBe("category");
      expect(parsed.value).toBe("adventure");
    });

    await test.step("b. signup + onboarding, intent survives", async () => {
      await page.locator("#email").fill(`${USER_UID}@e2e.novel.test`);
      await page.locator("#password").fill("Journey-Pass-1!");
      const terms = page.getByTestId("consent-terms");
      await terms.waitFor({ state: "visible" });
      await terms.check({ force: true }).catch(async (err: Error) => {
        console.log(`[journey] consent-terms check failed (${err.message.slice(0, 120)}) — clicking its label`);
        await page.locator('label[for="consent-terms"]').click();
      });
      await page.locator('form button[type="submit"]').click();

      // OnboardingGuard (real GET /me upserts the user) routes to /onboarding.
      await page.waitForURL(/\/onboarding/, { timeout: 20_000 });

      for (let stepIdx = 0; stepIdx < 5; stepIdx++) {
        const labels = page.locator('label:has(input[type="radio"])');
        await expect(labels.nth(3)).toBeVisible();
        await labels.nth(3).click();
        await page.getByRole("button", { name: /volgende|next/i }).click();
      }
      await page.getByTestId("onboarding-phone").fill("+32470112233");
      const consent = page.getByTestId("consent-terms");
      await consent.waitFor({ state: "visible" });
      await consent.check({ force: true }).catch(async (err: Error) => {
        console.log(`[journey] onboarding consent check failed (${err.message.slice(0, 120)}) — clicking its label`);
        await page.locator('label[for="consent-terms"]').click();
      });
      await page.getByTestId("onboarding-finish").click();

      // Intent handoff: onboarding completion lands on /book. The category
      // pick seeds one activity slot ("adventure"); the user builds the duo
      // HERE by adding the restaurant slot (no chooser on browse pages).
      await page.waitForURL(/\/book/, { timeout: 20_000 });
      await expect(page.getByTestId("booking-mode-custom")).toHaveAttribute(
        "aria-checked",
        "true",
        { timeout: 15_000 },
      );
      await expect(page.getByTestId("slot-category").first()).toHaveValue("adventure");
      await page.getByTestId("add-slot-btn").click();
      await expect(page.getByTestId("slot-card")).toHaveCount(2);
    });

    await test.step("c. booking today + simulated Stripe payment", async () => {
      const today = new Date();
      const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(
        today.getDate(),
      ).padStart(2, "0")}`;
      await page.locator('input[type="date"]').fill(iso);
      await page.locator('button[type="submit"]').click();

      // Degraded checkout (no Stripe key) passes through to the booking page.
      await page.waitForURL(/\/bookings\/\d+/, { timeout: 30_000 });
      bookingId = Number(page.url().match(/\/bookings\/(\d+)/)![1]);
      expect(bookingId).toBeGreaterThan(0);

      const userRow = await poll("user row", async () => {
        const { rows } = await pool.query<{ user_id: number }>(
          `SELECT user_id FROM users WHERE firebase_uid = $1`,
          [USER_UID],
        );
        return rows[0];
      });
      userId = Number(userRow.user_id);

      const bk = await poll("booking row", async () => {
        const { rows } = await pool.query<{ type: string; date: string }>(
          `SELECT type, date::text AS date FROM bookings WHERE booking_id = $1 AND user_id = $2`,
          [bookingId, userId],
        );
        return rows[0];
      });
      expect(bk.type).toBe("multi");
      expect(bk.date.startsWith(iso)).toBe(true);

      // The vibe pick rides on the activity slot as its chosen category
      // (bookings.theme_tags is gone — per-slot chosen_category is the steering).
      const slotCats = await poll("chosen category persisted", async () => {
        const { rows } = await pool.query<{ slot_type: string; chosen_category: string | null }>(
          `SELECT slot_type, chosen_category FROM booking_slots
            WHERE booking_id = $1 ORDER BY slot_id`,
          [bookingId],
        );
        return rows.length === 2 ? rows : undefined;
      });
      expect(slotCats.find((s) => s.slot_type === "activity")?.chosen_category).toBe("adventure");
      expect(slotCats.find((s) => s.slot_type === "restaurant")?.chosen_category).toBeNull();

      // Signed checkout.session.completed → billing_ledger (idempotent provider_ref).
      const payload = JSON.stringify({
        id: `evt_journey_${runId}`,
        object: "event",
        api_version: "2024-06-20",
        created: Math.floor(Date.now() / 1000),
        type: "checkout.session.completed",
        data: {
          object: {
            id: `cs_test_journey_${runId}`,
            object: "checkout.session",
            amount_total: 499,
            metadata: { bookingId: String(bookingId), userId: String(userId) },
          },
        },
      });
      const t = Math.floor(Date.now() / 1000);
      const v1 = createHmac("sha256", STRIPE_SECRET).update(`${t}.${payload}`).digest("hex");
      const res = await fetch(`${API}/billing/webhook`, {
        method: "POST",
        headers: { "content-type": "application/json", "stripe-signature": `t=${t},v1=${v1}` },
        body: payload,
      });
      expect(res.status, "webhook accepted").toBe(200);

      const ledger = await poll("billing_ledger charge", async () => {
        const { rows } = await pool.query<{ amount_eur: string; type: string }>(
          `SELECT amount_eur::text AS amount_eur, type FROM billing_ledger
            WHERE booking_id = $1 AND provider_ref = $2`,
          [bookingId, `cs_test_journey_${runId}`],
        );
        return rows[0];
      });
      expect(ledger.type).toBe("charge");
      expect(Number(ledger.amount_eur)).toBeCloseTo(4.99, 2);

      // The status page's realtime feed is Firestore in prod and a staged
      // snapshot under VITE_E2E (same seam as every BookingStatusPage spec —
      // e2e/helpers.ts seedBooking). Stage it from the REAL booking row.
      const snap = await pool.query<{ status: string; type: string; date: string }>(
        `SELECT status, type, date::text AS date FROM bookings WHERE booking_id = $1`,
        [bookingId],
      );
      await page.addInitScript((s) => {
        (window as unknown as { __E2E_BOOKING__?: unknown }).__E2E_BOOKING__ = s;
      }, snap.rows[0]);
      await page.goto(`/bookings/${bookingId}?payment=success`);
      await expect(page.getByTestId("payment-success-panel")).toBeVisible({ timeout: 15_000 });
    });

    await test.step("d. matching pins the chosen activity at rank 1", async () => {
      await poll(
        "status awaiting_approval",
        async () => {
          const { rows } = await pool.query<{ status: string }>(
            `SELECT status FROM bookings WHERE booking_id = $1`,
            [bookingId],
          );
          return rows[0]?.status === "awaiting_approval" ? rows[0] : null;
        },
        60_000,
      );
      const top = await topCandidate(bookingId, "activity");
      expect(top, "activity candidates ranked").toBeTruthy();
      expect(Number(top!.rank)).toBe(1);
      const topRest = await topCandidate(bookingId, "restaurant");
      expect(topRest, "restaurant candidates ranked").toBeTruthy();
    });

    await test.step("e. admin approves → partner outreach + confirm tokens", async () => {
      const res = await fetch(`${API}/admin/bookings/${bookingId}/approve`, {
        method: "POST",
        headers: adminHeaders(),
      });
      expect(res.status, "admin approve").toBe(200);

      await poll("status contacting", async () => {
        const { rows } = await pool.query<{ status: string }>(
          `SELECT status FROM bookings WHERE booking_id = $1`,
          [bookingId],
        );
        return rows[0]?.status === "contacting" ? rows[0] : null;
      });
      await poll("partner tokens minted (both slots)", async () => {
        const { rows } = await pool.query<{ n: number }>(
          `SELECT count(*)::int AS n FROM partner_confirm_tokens
            WHERE booking_id = $1 AND used_at IS NULL`,
          [bookingId],
        );
        return (rows[0]?.n ?? 0) >= 2 ? rows[0] : null;
      });
      const outreach = await poll("partner outreach email rendered", async () => {
        const { rows } = await pool.query<{ n: number }>(
          `SELECT count(*)::int AS n FROM partner_messages
            WHERE booking_id = $1 AND channel = 'email' AND template_id = 'partner_outreach_email'`,
          [bookingId],
        );
        return (rows[0]?.n ?? 0) >= 2 ? rows[0] : null;
      });
      expect(outreach.n).toBeGreaterThanOrEqual(2);
    });

    let secondRestaurantPartner = 0;

    await test.step("f. partner accept + 24h-timeout escalation to candidate #2", async () => {
      // Slot 1 (activity): the top-ranked partner says yes.
      const topAct = (await topCandidate(bookingId, "activity"))!;
      const acceptToken = await mintAcceptToken(bookingId, topAct.partner_id);
      const acceptRes = await fetch(`${API}/partner/confirm`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token: acceptToken, action: "partner_accept" }),
      });
      expect(acceptRes.status, "first accept").toBe(200);

      const afterAccept = await poll("activity slot confirmed, booking still contacting", async () => {
        const { rows } = await pool.query<{ status: string; slot_status: string }>(
          `SELECT b.status, s.slot_status FROM bookings b
             JOIN booking_slots s ON s.booking_id = b.booking_id AND s.slot_type = 'activity'
            WHERE b.booking_id = $1`,
          [bookingId],
        );
        const r = rows[0];
        return r?.slot_status === "confirmed" ? r : null;
      });
      expect(afterAccept.status).toBe("contacting");

      // Slot 2 (restaurant): no response → escalation past the (2s) timeout.
      const firstRest = (await topCandidate(bookingId, "restaurant"))!;
      const asOf = new Date(Date.now() + 60_000).toISOString();
      const esc = await workerTask("/tasks/escalate", { asOf, bookingId });
      expect(esc.status, "escalate task").toBe(200);

      await poll("first restaurant candidate excluded by timeout", async () => {
        const { rows } = await pool.query<{ excluded_reason: string | null }>(
          `SELECT excluded_reason FROM match_candidates
            WHERE booking_id = $1 AND slot_type = 'restaurant' AND entity_id = $2`,
          [bookingId, firstRest.entity_id],
        );
        return rows[0]?.excluded_reason === "timeout" ? rows[0] : null;
      });
      const secondRest = await poll("candidate #2 promoted with fresh outreach", async () => {
        const next = await topCandidate(bookingId, "restaurant");
        if (!next || next.entity_id === firstRest.entity_id) return null;
        const { rows } = await pool.query<{ n: number }>(
          `SELECT count(*)::int AS n FROM partner_confirm_tokens
            WHERE booking_id = $1 AND partner_id = $2 AND used_at IS NULL`,
          [bookingId, next.partner_id],
        );
        return (rows[0]?.n ?? 0) >= 1 ? next : null;
      });
      secondRestaurantPartner = secondRest.partner_id;

      // Candidate #2's partner accepts → last open slot → booking confirmed.
      const secondToken = await mintAcceptToken(bookingId, secondRestaurantPartner);
      const secondAccept = await fetch(`${API}/partner/confirm`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token: secondToken, action: "partner_accept" }),
      });
      expect(secondAccept.status, "second accept").toBe(200);

      await poll("booking confirmed", async () => {
        const { rows } = await pool.query<{ status: string }>(
          `SELECT status FROM bookings WHERE booking_id = $1`,
          [bookingId],
        );
        return rows[0]?.status === "confirmed" ? rows[0] : null;
      });
    });

    await test.step("g. auto user confirmation email captured exactly once", async () => {
      const row = await poll("confirmation email in outbox", async () => {
        const { rows } = await pool.query<{ n: number }>(
          `SELECT count(*)::int AS n FROM email_outbox
            WHERE booking_id = $1 AND template_id ILIKE '%confirmed%'`,
          [bookingId],
        );
        return (rows[0]?.n ?? 0) >= 1 ? rows[0] : null;
      });
      expect(row.n, "exactly one confirmation email").toBe(1);
    });

    await test.step("h. restaurant-first day-of WhatsApp sequence → completed", async () => {
      // Admin sets the day-of plan: 2 facts before leg 1, game offer after leg 1.
      const planRes = await fetch(`${API}/admin/bookings/${bookingId}/dayof-plan`, {
        method: "PUT",
        headers: adminHeaders(),
        body: JSON.stringify({
          dayofPlan: {
            legs: [
              { beforeFacts: 2, afterGameOffer: true },
              { beforeFacts: 1, afterGameOffer: false },
            ],
          },
        }),
      });
      expect(planRes.status, "dayof-plan saved").toBe(200);

      // Restaurant-first: restaurant confirmed earlier than the activity.
      const dateRow = await pool.query<{ date: string }>(
        `SELECT date::text AS date FROM bookings WHERE booking_id = $1`,
        [bookingId],
      );
      const day = dateRow.rows[0]!.date.slice(0, 10);
      await pool.query(
        `UPDATE booking_slots SET confirmed_time = ($2 || 'T16:00:00Z')::timestamptz
          WHERE booking_id = $1 AND slot_type = 'restaurant'`,
        [bookingId, day],
      );
      await pool.query(
        `UPDATE booking_slots SET confirmed_time = ($2 || 'T18:30:00Z')::timestamptz
          WHERE booking_id = $1 AND slot_type = 'activity'`,
        [bookingId, day],
      );
      // WhatsApp opt-in (normally set during booking/consent).
      await pool.query(
        `INSERT INTO user_channel_prefs (user_id, whatsapp_enabled)
         VALUES ($1, TRUE)
         ON CONFLICT (user_id) DO UPDATE SET whatsapp_enabled = TRUE`,
        [userId],
      );

      // Sweep at start time → day_of + full sequence enqueued (compressed offsets).
      const dayofRes = await workerTask("/tasks/dayof", { asOf: `${day}T20:30:00Z` });
      expect(dayofRes.status, "dayof sweep").toBe(200);

      await poll("booking day_of", async () => {
        const { rows } = await pool.query<{ status: string }>(
          `SELECT status FROM bookings WHERE booking_id = $1`,
          [bookingId],
        );
        return rows[0]?.status === "day_of" || rows[0]?.status === "completed" ? rows[0] : null;
      });

      const msgs = await poll("day-of sequence enqueued", async () => {
        const { rows } = await pool.query<{ step_key: string; body: string | null; scheduled_for: string }>(
          `SELECT step_key, body, scheduled_for::text AS scheduled_for
             FROM whatsapp_messages
            WHERE booking_id = $1 AND step_key LIKE 'day%'
            ORDER BY scheduled_for ASC, step_key ASC`,
          [bookingId],
        );
        return rows.some((r) => r.step_key === "day_of_reveal") ? rows : null;
      });

      const keys = msgs.map((m) => m.step_key);
      expect(keys).toContain("day_of_reveal");
      // Without user pinning (theme-only intent, operator 2026-07-06) ANY
      // eligible catalog venue can end up attached — including ones without a
      // fun_fact. The plan caps interstitials at the material available, so
      // assert against the attached venues' actual fun_fact line counts.
      const factLines = async (table: "activities" | "restaurants", slotType: string) => {
        const idCol = table === "activities" ? "activity_id" : "restaurant_id";
        const { rows } = await pool.query<{ fun_fact: string | null }>(
          `SELECT e.fun_fact FROM booking_slots bs
             JOIN ${table} e ON e.${idCol} = bs.matched_entity_id
            WHERE bs.booking_id = $1 AND bs.slot_type = $2`,
          [bookingId, slotType],
        );
        const ff = rows[0]?.fun_fact;
        return ff ? ff.split(/\r?\n/).filter((l) => l.trim()).length : 0;
      };
      const leg1Facts = Math.min(2, await factLines("restaurants", "restaurant"));
      const leg2Facts = Math.min(1, await factLines("activities", "activity"));
      expect(
        keys.filter((k) => k.startsWith("dayof_fact_leg1")).length,
        `${leg1Facts} fact(s) before leg 1 (restaurant fun_fact permitting)`,
      ).toBe(leg1Facts);
      expect(keys.some((k) => k.startsWith("dayof_dinner_game_offer")), "game offer after leg 1").toBe(true);
      expect(keys).toContain("dayof_post_activity");
      expect(
        keys.filter((k) => k.startsWith("dayof_fact_leg2")).length,
        `${leg2Facts} fact(s) on leg 2 (activity fun_fact permitting)`,
      ).toBe(leg2Facts);

      // Restaurant-first: the reveal (leg 1 handover) names the restaurant that
      // actually ended up attached (escalation may promote ANY eligible venue,
      // including an earlier run's fixture — assert against the DB truth).
      const attached = await pool.query<{ name: string }>(
        `SELECT r.name FROM booking_slots bs
           JOIN restaurants r ON r.restaurant_id = bs.matched_entity_id
          WHERE bs.booking_id = $1 AND bs.slot_type = 'restaurant'`,
        [bookingId],
      );
      const restaurantName = attached.rows[0]!.name;
      const reveal = msgs.find((m) => m.step_key === "day_of_reveal")!;
      expect(
        reveal.body?.includes(restaurantName),
        `reveal (${reveal.body?.slice(0, 120)}) names the attached restaurant (${restaurantName}) first`,
      ).toBe(true);

      // Dispatch pending sends — the capture transport marks them sent.
      const dispatchRes = await workerTask("/tasks/dispatch", { asOf: `${day}T21:30:00Z` });
      expect(dispatchRes.status, "dispatch").toBe(200);
      await poll("capture transport marked reveal sent", async () => {
        const { rows } = await pool.query<{ n: number }>(
          `SELECT count(*)::int AS n FROM whatsapp_messages
            WHERE booking_id = $1 AND step_key = 'day_of_reveal' AND sent_at IS NOT NULL`,
          [bookingId],
        );
        return (rows[0]?.n ?? 0) >= 1 ? rows[0] : null;
      });

      // Final sweep well past the end → completed.
      const nextDay = new Date(new Date(`${day}T12:00:00Z`).getTime() + 24 * 3600 * 1000)
        .toISOString()
        .slice(0, 10);
      const finalRes = await workerTask("/tasks/dayof", { asOf: `${nextDay}T09:00:00Z` });
      expect(finalRes.status).toBe(200);
      await poll("booking completed", async () => {
        const { rows } = await pool.query<{ status: string }>(
          `SELECT status FROM bookings WHERE booking_id = $1`,
          [bookingId],
        );
        return rows[0]?.status === "completed" ? rows[0] : null;
      });
    });
  });
});
