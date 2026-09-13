/**
 * app_settings access — runtime ops flags the admin flips from the Ops console.
 *
 * First flag: booking_date_rules_bypass. When enabled, POST /bookings skips the
 * MIN_LEAD_DAYS and Fri/Sat weekday guards (past dates stay rejected) so the
 * operator can walk the full production flow on any date. E2E test mode ignores
 * this table entirely — it has its own relaxation with capture transports.
 */
import { query } from "@novel/db";

export const DATE_RULES_BYPASS_KEY = "booking_date_rules_bypass";

/**
 * True when the operator enabled the date-rules bypass. Fails closed: any read
 * error (e.g. the table not yet created on an older database) logs and returns
 * false so booking validation keeps its production semantics.
 */
export async function isDateRulesBypassed(): Promise<boolean> {
  try {
    const r = await query<{ value: { enabled?: boolean } | null }>(
      `SELECT value FROM app_settings WHERE key = $1`,
      [DATE_RULES_BYPASS_KEY]
    );
    return r.rows[0]?.value?.enabled === true;
  } catch (err) {
    console.error("[app-settings] read failed, treating bypass as OFF:", err);
    return false;
  }
}

export async function setDateRulesBypass(enabled: boolean): Promise<void> {
  await query(
    `INSERT INTO app_settings (key, value, updated_at)
     VALUES ($1, $2::jsonb, now())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
    [DATE_RULES_BYPASS_KEY, JSON.stringify({ enabled })]
  );
}
