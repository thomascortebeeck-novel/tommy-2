/**
 * Seed script (PRD §20 Data). Applies schema.sql, then upserts Antwerp fixtures
 * by stable venue_key (NOVA-18). Idempotent: ON CONFLICT (venue_key) DO UPDATE
 * so re-runs refresh enriched fields without duplicating rows. Hard rail §24.2:
 * no DELETE — slot_inventory and occasions use DO NOTHING.
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import {
  DEFAULT_SLOT_CAPACITY,
  EVENING_SLOT_WINDOWS,
  SLOT_SEED_WEEKENDS
} from "@novel/shared";
import { closePool, getPool, query } from "./pool";
import {
  ACTIVITIES,
  OCCASIONS,
  PARTNERS,
  RESTAURANTS,
  THEMED
} from "./fixtures/antwerp";
import { validateFixtures } from "./data-quality";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "../../..");
dotenv.config({ path: resolve(repoRoot, ".env") });

const SCHEMA_PATH = resolve(repoRoot, "services/api/src/db/schema.sql");

async function applySchema(): Promise<void> {
  const ddl = readFileSync(SCHEMA_PATH, "utf8");
  await getPool().query(ddl);
  console.log("schema applied");
}

/**
 * Backfill venue_key on rows inserted before NOVA-18 (when venue_key column
 * didn't exist). Matches partners by whatsapp, activities/restaurants by name +
 * partner. Idempotent — WHERE venue_key IS NULL means re-runs are no-ops.
 */
async function backfillVenueKeys(): Promise<void> {
  for (const p of PARTNERS) {
    await query(
      `UPDATE partners SET venue_key = $1 WHERE whatsapp = $2 AND venue_key IS NULL`,
      [p.key, p.whatsapp]
    );
  }
  for (const a of ACTIVITIES) {
    await query(
      `UPDATE activities SET venue_key = $1
       WHERE name = $2 AND venue_key IS NULL
         AND partner_id IN (SELECT partner_id FROM partners WHERE venue_key = $3)`,
      [a.key, a.name, a.partnerKey]
    );
  }
  for (const r of RESTAURANTS) {
    await query(
      `UPDATE restaurants SET venue_key = $1
       WHERE name = $2 AND venue_key IS NULL
         AND partner_id IN (SELECT partner_id FROM partners WHERE venue_key = $3)`,
      [r.key, r.name, r.partnerKey]
    );
  }
}

async function upsertFixtures(): Promise<{
  partnerId: Map<string, number>;
  activityId: Map<string, number>;
  restaurantId: Map<string, number>;
}> {
  const partnerId = new Map<string, number>();
  for (const p of PARTNERS) {
    const { rows } = await query<{ partner_id: number }>(
      `INSERT INTO partners (venue_key, company_name, whatsapp, email, created_at)
       VALUES ($1, $2, $3, $4, now() - ($5 || ' days')::interval)
       ON CONFLICT (venue_key) DO UPDATE
         SET company_name = EXCLUDED.company_name,
             whatsapp     = EXCLUDED.whatsapp,
             email        = EXCLUDED.email
       RETURNING partner_id`,
      [p.key, p.companyName, p.whatsapp, p.email, p.createdDaysAgo]
    );
    partnerId.set(p.key, rows[0]!.partner_id);
  }

  const activityId = new Map<string, number>();
  for (const a of ACTIVITIES) {
    const { rows } = await query<{ activity_id: number }>(
      `INSERT INTO activities
         (venue_key, partner_id, name, address, lat, lng,
          price_tier, price_band, opening_hours,
          description_nl, description_en,
          duration_min, capacity_min, capacity_max,
          indoor_outdoor, weather_sensitive,
          accessibility_flags, axis_scores, category_vector, theme_tags)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)
       ON CONFLICT (venue_key) DO UPDATE
         SET name            = EXCLUDED.name,
             address         = EXCLUDED.address,
             lat             = EXCLUDED.lat,
             lng             = EXCLUDED.lng,
             price_tier      = EXCLUDED.price_tier,
             price_band      = EXCLUDED.price_band,
             opening_hours   = EXCLUDED.opening_hours,
             description_nl  = EXCLUDED.description_nl,
             description_en  = EXCLUDED.description_en,
             duration_min    = EXCLUDED.duration_min,
             capacity_min    = EXCLUDED.capacity_min,
             capacity_max    = EXCLUDED.capacity_max,
             indoor_outdoor  = EXCLUDED.indoor_outdoor,
             weather_sensitive = EXCLUDED.weather_sensitive,
             accessibility_flags = EXCLUDED.accessibility_flags,
             axis_scores     = EXCLUDED.axis_scores,
             category_vector = EXCLUDED.category_vector,
             theme_tags      = EXCLUDED.theme_tags
       RETURNING activity_id`,
      [
        a.key, partnerId.get(a.partnerKey), a.name, a.address, a.lat, a.lng,
        a.priceTier, a.priceBand, JSON.stringify(a.openingHours),
        a.descriptionNl, a.descriptionEn,
        a.durationMin, a.capacityMin, a.capacityMax,
        a.indoorOutdoor, a.weatherSensitive,
        a.accessibilityFlags, JSON.stringify(a.axisScores),
        JSON.stringify(a.categoryVector), a.themeTags
      ]
    );
    const id = rows[0]!.activity_id;
    activityId.set(a.key, id);
    for (const c of a.categories) {
      await query(
        `INSERT INTO activity_has_category (activity_id, category, weight)
         VALUES ($1,$2,$3) ON CONFLICT (activity_id, category) DO UPDATE SET weight = EXCLUDED.weight`,
        [id, c.category, c.weight]
      );
    }
  }

  const restaurantId = new Map<string, number>();
  for (const r of RESTAURANTS) {
    const { rows } = await query<{ restaurant_id: number }>(
      `INSERT INTO restaurants
         (venue_key, partner_id, name, address, lat, lng,
          price_tier, price_band, opening_hours,
          description_nl, description_en,
          capacity_max, axis_lively_intimate, axis_novelty_comfort,
          accessibility_flags, theme_tags)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
       ON CONFLICT (venue_key) DO UPDATE
         SET name                 = EXCLUDED.name,
             address              = EXCLUDED.address,
             lat                  = EXCLUDED.lat,
             lng                  = EXCLUDED.lng,
             price_tier           = EXCLUDED.price_tier,
             price_band           = EXCLUDED.price_band,
             opening_hours        = EXCLUDED.opening_hours,
             description_nl       = EXCLUDED.description_nl,
             description_en       = EXCLUDED.description_en,
             capacity_max         = EXCLUDED.capacity_max,
             axis_lively_intimate = EXCLUDED.axis_lively_intimate,
             axis_novelty_comfort = EXCLUDED.axis_novelty_comfort,
             accessibility_flags  = EXCLUDED.accessibility_flags,
             theme_tags           = EXCLUDED.theme_tags
       RETURNING restaurant_id`,
      [
        r.key, partnerId.get(r.partnerKey), r.name, r.address, r.lat, r.lng,
        r.priceTier, r.priceBand, JSON.stringify(r.openingHours),
        r.descriptionNl, r.descriptionEn,
        r.capacityMax, r.axisLivelyIntimate, r.axisNoveltyComfort,
        r.accessibilityFlags, r.themeTags
      ]
    );
    const id = rows[0]!.restaurant_id;
    restaurantId.set(r.key, id);
    for (const ft of r.foodTypes) {
      await query(
        `INSERT INTO restaurant_has_food_type (restaurant_id, food_type)
         VALUES ($1,$2) ON CONFLICT (restaurant_id, food_type) DO NOTHING`,
        [id, ft]
      );
    }
  }

  return { partnerId, activityId, restaurantId };
}

/** NOVA-75: pre-create slot inventory for the next SLOT_SEED_WEEKENDS Fri/Sat
 *  evenings × EVENING_SLOT_WINDOWS at DEFAULT_SLOT_CAPACITY. Idempotent. */
async function seedSlotInventory(): Promise<number> {
  const dates = upcomingWeekendDates(SLOT_SEED_WEEKENDS);
  let inserted = 0;
  for (const date of dates) {
    for (const startTime of EVENING_SLOT_WINDOWS) {
      const { rowCount } = await query(
        `INSERT INTO slot_inventory (date, start_time, capacity)
         VALUES ($1,$2,$3)
         ON CONFLICT (date, start_time) DO NOTHING`,
        [date, startTime, DEFAULT_SLOT_CAPACITY]
      );
      inserted += rowCount ?? 0;
    }
  }
  return inserted;
}

/** Next `weekends` Fri + Sat dates (YYYY-MM-DD, UTC) from today inclusive. */
function upcomingWeekendDates(weekends: number): string[] {
  const out: string[] = [];
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  const horizon = weekends * 7 + 7;
  for (let i = 0; i < horizon && out.length < weekends * 2; i++) {
    const day = d.getUTCDay();
    if (day === 5 || day === 6) out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

async function seed(): Promise<void> {
  await applySchema();

  // Backfill venue_key on rows seeded before NOVA-18 (no-op on fresh DB or re-run).
  await backfillVenueKeys();

  const { activityId, restaurantId } = await upsertFixtures();

  for (const o of OCCASIONS) {
    await query(
      `INSERT INTO occasions (name, slug) VALUES ($1,$2) ON CONFLICT (slug) DO NOTHING`,
      [o.name, o.slug]
    );
  }

  for (const t of THEMED) {
    await query(
      `INSERT INTO themed_experiences (name, slug, activity_id, restaurant_id, story_ref, theme_tags)
       VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (slug) DO UPDATE
         SET activity_id   = EXCLUDED.activity_id,
             restaurant_id = EXCLUDED.restaurant_id,
             story_ref     = EXCLUDED.story_ref,
             theme_tags    = EXCLUDED.theme_tags`,
      [t.name, t.slug, activityId.get(t.activityKey), restaurantId.get(t.restaurantKey), t.storyRef, t.themeTags]
    );
  }

  const slotCount = await seedSlotInventory();

  // NOVA-18: data-quality report after seeding.
  const issues = validateFixtures(ACTIVITIES, RESTAURANTS);
  const criticals = issues.filter(i => i.severity === "critical");
  if (criticals.length > 0) {
    console.warn(`\n⚠️  DATA QUALITY — ${criticals.length} critical issue(s):`);
    for (const issue of criticals) {
      console.warn(`  [${issue.entity}] ${issue.key} (${issue.name}): ${issue.field} — ${issue.detail}`);
    }
  }
  const warnings = issues.filter(i => i.severity === "warning");
  if (warnings.length > 0) {
    console.warn(`  ${warnings.length} warning(s) — see data-quality report above`);
  }

  console.log(
    `seeded: ${PARTNERS.length} partners, ${ACTIVITIES.length} activities, ` +
      `${RESTAURANTS.length} restaurants, ${OCCASIONS.length} occasions, ${THEMED.length} themed, ` +
      `${slotCount} slot windows` +
      (issues.length === 0 ? " — quality: ✓ clean" : ` — quality: ${criticals.length} critical, ${warnings.length} warnings`)
  );
}

seed()
  .then(() => closePool())
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    void closePool();
    process.exit(1);
  });
