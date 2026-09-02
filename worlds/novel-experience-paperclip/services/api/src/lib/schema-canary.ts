/**
 * Schema-drift canary (2026-07-17).
 *
 * Why this exists: prod schema changes are applied manually (there is no
 * migration runner — see services/api/src/db/migrations/README pattern), so a
 * deploy can ship code that reads columns the prod DB does not have yet. That
 * exact failure hit prod on 2026-07-17: /me selected users.email_verified_at
 * (NOVA-316) before its migration was applied, and every fresh signup 500'd.
 * The Playwright E2E suite can never catch this class of bug — it runs against
 * a stubbed API — so the net is here instead: GET /readyz probes every
 * drift-prone column the code depends on, and deploy.yml fails the api deploy
 * when /readyz reports drift.
 *
 * Maintenance rule: when a feature adds a prod migration under
 * services/api/src/db/migrations/, add its new columns to SCHEMA_CANARIES in
 * the same PR.
 */

/** Minimal query shape — matches @novel/db's `query`, injectable for tests. */
export type CanaryQuery = (sql: string) => Promise<unknown>;

/** table → columns the deployed code reads. LIMIT 0 keeps probes free. */
export const SCHEMA_CANARIES: Readonly<Record<string, readonly string[]>> = {
  users: ["firebase_uid", "email_verified_at", "advertising_opt_in", "anonymized_at", "phone_verified"],
  bookings: ["audience_type"],
  phone_otp_codes: ["code_hash", "phone", "expires_at", "attempts", "last_sent_at", "sends_today", "sends_day"],
  whatsapp_flows: ["kind", "family_id", "custom_shape", "theme_id", "reveal_time", "audience_type", "occasion_id"],
  whatsapp_flow_nodes: [
    "segment", "offset_min", "slot_mode", "pinned_flow_family_id",
    "media_asset_id", "media_spoiler_safe", "directions_target", "media_source",
  ],
  media_assets: ["url", "storage_path", "mime", "bytes", "sha256"],
  activities: ["venue_key", "image_url", "image_asset_id", "fun_fact", "exposure_tags"],
  restaurants: ["venue_key", "image_url", "image_asset_id", "fun_fact", "dietary_options", "allergy_accommodations"],
  partners: ["venue_key", "image_url", "image_asset_id"],
  themed_experiences: ["name_en", "description", "description_en", "image_url", "og_image_url", "noindex", "active"],
  activity_categories: ["key", "slug", "noindex", "sort_order"],
  food_types: ["key", "slug", "noindex", "sort_order"],
  occasions: ["slug"],
  game_profiles: ["attached_activity_id", "attached_restaurant_id", "game_type"],
  marketing_templates: ["template_key", "channel", "status"],
  email_messages: ["dedupe_key", "delivery_status"],
  whatsapp_messages: ["dedupe_key", "step_key"],
  partner_messages: ["dedupe_key", "channel"],
  push_subscriptions: ["fcm_token", "revoked_at"],
  conversions: ["provider_ref"],
  booking_compliance_flags: ["booking_id", "slot_id", "reasons", "trigger", "detected_at", "resolved_at"],
  // 2026-08-07 partner outreach + booking-funnel probe.
  venue_suggestions: ["booking_profile", "booking_profile_at", "reservation_email", "partnership_status"],
  outreach_drafts: ["suggestion_id", "kind", "to_email", "template_id", "status", "sent_by", "skip_reason", "approved_by", "approved_at"],
  outreach_suppressions: ["email", "reason"],
};

export interface CanaryResult {
  ok: boolean;
  /** One entry per failing table: "table: <db error message>". */
  missing: string[];
}

/**
 * Probe every canary table with a zero-row SELECT. A missing table or column
 * fails that table's probe; the Postgres error message names the culprit
 * (identifier only — no data can leak through a LIMIT 0 projection).
 */
export async function runSchemaCanary(query: CanaryQuery): Promise<CanaryResult> {
  const missing: string[] = [];
  for (const [table, cols] of Object.entries(SCHEMA_CANARIES)) {
    try {
      // The interpolated identifiers come ONLY from the static SCHEMA_CANARIES
      // constant above — no request data can reach this string, and SQL
      // identifiers cannot be parameterized ($1 placeholders are value-only).
      // The repo-wide ban on ${} in SQL (PRD §11/§15.4) targets value
      // interpolation; this is the sanctioned identifier exception.
      // eslint-disable-next-line no-restricted-syntax
      await query(`SELECT ${cols.join(", ")} FROM ${table} LIMIT 0`);
    } catch (e) {
      missing.push(`${table}: ${(e as Error).message}`);
    }
  }
  return { ok: missing.length === 0, missing };
}
