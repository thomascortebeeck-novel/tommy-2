/**
 * Post-booking revalidation sweep (Wave 2, review A5/A6). Re-checks
 * already-matched bookings after a venue/profile edit and flags any that became
 * non-compliant. Never mutates booking state; never re-matches.
 */
import type { WorkerDeps } from "../deps.js";
import {
  type RevalidateTask,
  type SplitRestrictions,
  splitUserRestrictions,
  notifyCritical,
} from "@novel/shared";
import { checkEntityCompliance, type ComplianceEntity } from "../matching/compliance.js";

export interface RevalidateSummary {
  /** (booking, slot) pairs whose current compliance was evaluated. */
  checked: number;
  /** New open flags inserted this run (ON CONFLICT dedupes re-runs → not counted). */
  flagged: number;
}

/** An already-matched slot on an affected booking (future + still honorable). */
type AffectedSlot = {
  booking_id: number;
  user_id: number;
  slot_id: number;
  slot_type: "activity" | "restaurant";
  matched_entity_id: number | null;
};

/**
 * Re-check already-matched bookings after a venue/profile edit and flag any that
 * became non-compliant. Scope (spec §2): every FUTURE (`date >= current_date`),
 * still-honorable (`status IN awaiting_approval/approved/contacting/confirmed/
 * day_of`), MATCHED (`matched_entity_id IS NOT NULL`) slot whose entity or owner
 * was just edited. For each, loads the entity's CURRENT restriction attributes +
 * the owner's CURRENT restrictions/age and runs `checkEntityCompliance` (HARD
 * gates only — allergy is soft and never flags). Non-empty reasons → an
 * idempotent INSERT into booking_compliance_flags (fire-once per open conflict)
 * plus a `notifyCritical` warning. Never mutates booking state; never re-matches.
 */
export async function handleRevalidate(task: RevalidateTask, deps: WorkerDeps): Promise<RevalidateSummary> {
  const { dbQuery } = deps;
  const summary: RevalidateSummary = { checked: 0, flagged: 0 };

  // 1. Resolve affected (booking, slot) pairs — future + still-honorable + matched.
  let affected: AffectedSlot[];
  if (task.trigger === "venue") {
    const { rows } = await dbQuery<AffectedSlot>(
      `SELECT b.booking_id, b.user_id, bs.slot_id, bs.slot_type, bs.matched_entity_id
         FROM bookings b
         JOIN booking_slots bs ON bs.booking_id = b.booking_id
        WHERE bs.matched_entity_id = $1
          AND bs.slot_type = $2
          AND b.status IN ('awaiting_approval','approved','contacting','confirmed','day_of')
          AND b.date >= current_date`,
      [task.entityId, task.entityType]
    );
    affected = rows;
  } else {
    const { rows } = await dbQuery<AffectedSlot>(
      `SELECT b.booking_id, b.user_id, bs.slot_id, bs.slot_type, bs.matched_entity_id
         FROM bookings b
         JOIN booking_slots bs ON bs.booking_id = b.booking_id
        WHERE b.user_id = $1
          AND bs.matched_entity_id IS NOT NULL
          AND b.status IN ('awaiting_approval','approved','contacting','confirmed','day_of')
          AND b.date >= current_date`,
      [task.userId]
    );
    affected = rows;
  }

  // Per-owner restriction + age cache (a user trigger, or a shared venue, may
  // touch many bookings owned by the same user — load each owner only once).
  const ownerCache = new Map<
    number,
    { restrictions: SplitRestrictions; userAge: number | null }
  >();
  const loadOwner = async (userId: number) => {
    const cached = ownerCache.get(userId);
    if (cached) return cached;
    const { rows: restrRows } = await dbQuery<{ restriction: string }>(
      `SELECT restriction FROM user_restrictions WHERE user_id = $1`,
      [userId]
    );
    const { rows: blockRows } = await dbQuery<{ food_type: string }>(
      `SELECT food_type FROM user_cuisine_blocklist WHERE user_id = $1`,
      [userId]
    );
    const { rows: ageRows } = await dbQuery<{ age: number | null }>(
      `SELECT date_part('year', age(dob))::int AS age FROM users WHERE user_id = $1`,
      [userId]
    );
    const owner = {
      restrictions: splitUserRestrictions([
        ...restrRows.map((r) => r.restriction),
        ...blockRows.map((r) => r.food_type),
      ]),
      userAge: ageRows[0]?.age ?? null,
    };
    ownerCache.set(userId, owner);
    return owner;
  };

  // Per-entity CURRENT-attributes cache (a venue trigger points every slot at the
  // same entity; also dedupes repeats within a user trigger).
  const entityCache = new Map<string, ComplianceEntity | null>();
  const loadEntity = async (
    slotType: "activity" | "restaurant",
    entityId: number
  ): Promise<ComplianceEntity | null> => {
    const key = `${slotType}:${entityId}`;
    const hit = entityCache.get(key);
    if (hit !== undefined) return hit;
    let entity: ComplianceEntity | null = null;
    if (slotType === "activity") {
      const { rows } = await dbQuery<{
        accessibility_flags: string[] | null;
        exposure_tags: string[] | null;
        min_age: number | null;
      }>(
        `SELECT accessibility_flags, exposure_tags, min_age FROM activities WHERE activity_id = $1`,
        [entityId]
      );
      const r = rows[0];
      if (r) {
        entity = {
          slotType: "activity",
          accessibilityFlags: r.accessibility_flags ?? [],
          exposureTags: r.exposure_tags ?? [],
          minAge: r.min_age,
        };
      }
    } else {
      const { rows } = await dbQuery<{
        accessibility_flags: string[] | null;
        dietary_options: string[] | null;
        min_age: number | null;
      }>(
        `SELECT accessibility_flags, dietary_options, min_age FROM restaurants WHERE restaurant_id = $1`,
        [entityId]
      );
      const r = rows[0];
      if (r) {
        entity = {
          slotType: "restaurant",
          accessibilityFlags: r.accessibility_flags ?? [],
          dietaryOptions: r.dietary_options ?? [],
          minAge: r.min_age,
        };
      }
    }
    entityCache.set(key, entity);
    return entity;
  };

  // 2 + 3. Evaluate each affected slot against CURRENT attributes/restrictions.
  for (const slot of affected) {
    if (slot.matched_entity_id == null) continue;
    const entity = await loadEntity(slot.slot_type, slot.matched_entity_id);
    if (!entity) continue; // entity vanished (shouldn't happen) → nothing to check
    const owner = await loadOwner(slot.user_id);
    const reasons = checkEntityCompliance(entity, owner.restrictions, owner.userAge);
    summary.checked++;
    if (reasons.length === 0) continue;

    // Fire-once per open conflict: the partial-unique index
    // booking_compliance_flags_open makes this a no-op when an unresolved flag
    // already exists for the (booking, slot) — repeated edits never spam ops.
    const { rows: inserted } = await dbQuery<{ id: number }>(
      `INSERT INTO booking_compliance_flags
         (booking_id, slot_id, entity_type, entity_id, reasons, trigger)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (booking_id, slot_id) WHERE resolved_at IS NULL DO NOTHING
       RETURNING id`,
      [
        slot.booking_id,
        slot.slot_id,
        slot.slot_type,
        slot.matched_entity_id,
        reasons,
        task.trigger,
      ]
    );
    if (inserted.length === 0) continue; // an open flag already existed → no re-alert

    summary.flagged++;
    await notifyCritical("warning", "booking restriction conflict", {
      service: "worker",
      // Per-flag job so the notifier dedup keys each new conflict separately
      // (one alert per new flag), not collapsing a whole sweep into one.
      job: `revalidate booking ${slot.booking_id} slot ${slot.slot_id}`,
      trigger: task.trigger,
      bookingId: slot.booking_id,
      slotId: slot.slot_id,
      entityType: slot.slot_type,
      entityId: slot.matched_entity_id,
      reasons,
    });
  }

  return summary;
}
