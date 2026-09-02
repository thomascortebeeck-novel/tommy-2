// Cost tracking service — Stripe fees + OpenRouter spend + cost_config + snapshots.
//
// Called by admin routes and by the daily refresh cron. Ships its own
// idempotent schema bootstrap so any service that imports it can call
// ensureCostTables() on first use — no need to re-run schema.sql manually.

import { query, queryOne } from './db';
import { sendSlackAlert } from './slack';

let migrationPromise: Promise<void> | null = null;

/**
 * Idempotent creation of the cost_config and cost_snapshots tables. Seeded
 * with the same defaults as schema.sql. Safe to call from multiple places —
 * only runs the CREATE TABLE statements once per process.
 */
export function ensureCostTables(): Promise<void> {
  if (migrationPromise) return migrationPromise;
  migrationPromise = (async () => {
    await query(`
      CREATE TABLE IF NOT EXISTS public.cost_config (
        key         TEXT PRIMARY KEY,
        value_eur   NUMERIC(14,6) NOT NULL,
        unit        TEXT,
        description TEXT,
        category    TEXT,
        updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_by  TEXT
      )
    `);
    await query(`
      CREATE TABLE IF NOT EXISTS public.cost_snapshots (
        snapshot_date DATE NOT NULL,
        provider      TEXT NOT NULL,
        metric        TEXT NOT NULL,
        value_num     NUMERIC(14,6) NOT NULL,
        raw_payload   JSONB,
        created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (snapshot_date, provider, metric)
      )
    `);
    await query(`CREATE INDEX IF NOT EXISTS cost_snapshots_provider_idx ON public.cost_snapshots(provider, snapshot_date DESC)`);

    // Seed defaults — same values as schema.sql. ON CONFLICT DO NOTHING so
    // admin edits are preserved across restarts.
    const seeds: Array<[string, number, string, string, string]> = [
      ['fixed.cloud_sql_monthly',          27.00,  'per month',    'Cloud SQL db-g1-small PostgreSQL (europe-west1) — compute + 10GB SSD', 'fixed'],
      ['fixed.cloud_run_idle_monthly',     4.00,   'per month',    'Cloud Run idle compute across 16 services (scale-to-zero)',           'fixed'],
      ['fixed.cloud_build_monthly',        1.00,   'per month',    'Cloud Build CI minutes for backend + frontend deploys',               'fixed'],
      ['fixed.storage_monthly',            2.00,   'per month',    'Cloud Storage across 6 buckets',                                      'fixed'],
      ['fixed.domain_monthly',             1.00,   'per month',    'Domain registration (kidsnovel.com, amortised)',                      'fixed'],
      ['fixed.apple_dev_monthly',          8.25,   'per month',    'Apple Developer Program (€99/yr amortised)',                          'fixed'],
      ['fixed.resend_monthly',             0.00,   'per month',    'Resend email (currently on free tier)',                              'fixed'],
      ['fixed.cloud_tasks_monthly',        0.00,   'per month',    'Cloud Tasks story-generation queue (1M free ops/mo, ~€0 at current volume)', 'fixed'],
      ['ai.claude_sonnet_input_per_mtok',  2.77,   'per MTok',     'Claude Sonnet 4 input tokens (OpenRouter, EUR)',                      'ai'],
      ['ai.claude_sonnet_output_per_mtok', 13.84,  'per MTok',     'Claude Sonnet 4 output tokens (OpenRouter, EUR)',                     'ai'],
      ['ai.gemini_flash_image_per_call',   0.0028, 'per image',    'Gemini 2.5 Flash Image generation (OpenRouter, EUR)',                 'ai'],
      ['ai.cost_per_story',                0.15,   'per story',    'Blended average cost of one completed 10-page story',                'ai'],
      ['ai.cost_per_character',            0.003,  'per character','Blended average cost of one character illustration',                 'ai'],
      ['stripe.eu_percent',                0.015,  'fraction',     'Stripe EU card percentage fee (1.5%)',                                'stripe'],
      ['stripe.eu_fixed',                  0.25,   'per tx',       'Stripe EU card fixed fee (€0.25)',                                    'stripe'],
      ['storage.gcs_per_gb_month',         0.02,   'per GB/month', 'Cloud Storage Standard class (europe-west1)',                         'storage'],
      ['email.resend_per_email_pro',       0.0004, 'per email',    'Resend Pro tier (activates when >3k/mo)',                             'email'],
      ['alerts.openrouter_low_balance_threshold_eur', 3.00, 'EUR', 'Fire a Slack alert when OpenRouter balance drops below this value',   'alerts'],
    ];

    for (const [key, value, unit, description, category] of seeds) {
      await query(
        `INSERT INTO cost_config (key, value_eur, unit, description, category)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (key) DO NOTHING`,
        [key, value, unit, description, category]
      );
    }
  })().catch((err) => {
    // Reset the promise on failure so the next call retries instead of
    // permanently caching the error.
    migrationPromise = null;
    throw err;
  });
  return migrationPromise;
}

// ─── cost_config helpers ─────────────────────────────────────────────────────

export interface CostConfigRow {
  key: string;
  value_eur: number;
  unit: string | null;
  description: string | null;
  category: string | null;
  updated_at: string;
  updated_by: string | null;
}

export async function getCostConfig(): Promise<CostConfigRow[]> {
  await ensureCostTables();
  return query<CostConfigRow>('SELECT key, value_eur, unit, description, category, updated_at, updated_by FROM cost_config ORDER BY category, key');
}

/** Look up a single unit price. Returns 0 if the key is missing (so callers don't crash). */
export async function getCostValue(key: string): Promise<number> {
  await ensureCostTables();
  const row = await queryOne<{ value_eur: string }>('SELECT value_eur FROM cost_config WHERE key = $1', [key]);
  return row ? Number(row.value_eur) : 0;
}

export async function updateCostConfig(key: string, valueEur: number, updatedBy: string): Promise<void> {
  await ensureCostTables();
  await query(
    `INSERT INTO cost_config (key, value_eur, updated_by, updated_at)
     VALUES ($1, $2, $3, now())
     ON CONFLICT (key) DO UPDATE
       SET value_eur = EXCLUDED.value_eur,
           updated_by = EXCLUDED.updated_by,
           updated_at = now()`,
    [key, valueEur, updatedBy]
  );
}

// ─── Snapshot helpers ────────────────────────────────────────────────────────

export async function upsertSnapshot(
  snapshotDate: string,   // 'YYYY-MM-DD'
  provider: string,
  metric: string,
  value: number,
  rawPayload?: unknown
): Promise<void> {
  await ensureCostTables();
  await query(
    `INSERT INTO cost_snapshots (snapshot_date, provider, metric, value_num, raw_payload)
     VALUES ($1, $2, $3, $4, $5::jsonb)
     ON CONFLICT (snapshot_date, provider, metric) DO UPDATE
       SET value_num = EXCLUDED.value_num,
           raw_payload = EXCLUDED.raw_payload,
           created_at = now()`,
    [snapshotDate, provider, metric, value, rawPayload ? JSON.stringify(rawPayload) : null]
  );
}

/** Sum a metric across a date range. Returns 0 if nothing in range. */
export async function sumSnapshots(
  provider: string,
  metric: string,
  fromDate: string,
  toDate: string
): Promise<number> {
  await ensureCostTables();
  const row = await queryOne<{ total: string | null }>(
    `SELECT COALESCE(SUM(value_num), 0)::text AS total
     FROM cost_snapshots
     WHERE provider = $1 AND metric = $2 AND snapshot_date BETWEEN $3 AND $4`,
    [provider, metric, fromDate, toDate]
  );
  return row ? Number(row.total) : 0;
}

// ─── Stripe puller ───────────────────────────────────────────────────────────

/**
 * Pull Stripe balance transactions for a single UTC day and write aggregate
 * fees_eur + revenue_eur snapshots. Idempotent — re-running overwrites.
 *
 * Uses the existing STRIPE_SECRET_KEY env var on the 05-payments service.
 * Stripe returns amounts in the account's settlement currency (EUR for us).
 */
export async function refreshStripeDay(dateISO: string): Promise<{ fees: number; revenue: number; count: number }> {
  const apiKey = process.env.STRIPE_SECRET_KEY;
  if (!apiKey) {
    console.warn('[cost-tracking] STRIPE_SECRET_KEY not set — skipping Stripe pull');
    return { fees: 0, revenue: 0, count: 0 };
  }

  // Day boundaries in Unix seconds (UTC)
  const dayStart = Math.floor(new Date(`${dateISO}T00:00:00Z`).getTime() / 1000);
  const dayEnd = dayStart + 86400;

  // Paginate through all balance transactions for the day. We only count
  // `type=charge` (incoming payments) to avoid double-counting refunds.
  let totalFees = 0;
  let totalRevenue = 0;
  let count = 0;
  let startingAfter: string | undefined;
  const raw: any[] = [];

  for (let page = 0; page < 10; page++) {
    const params = new URLSearchParams({
      'created[gte]': String(dayStart),
      'created[lt]': String(dayEnd),
      'type': 'charge',
      'limit': '100',
    });
    if (startingAfter) params.set('starting_after', startingAfter);

    const resp = await fetch(`https://api.stripe.com/v1/balance_transactions?${params}`, {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    if (!resp.ok) {
      const txt = await resp.text().catch(() => '');
      throw new Error(`Stripe balance_transactions failed: ${resp.status} ${txt}`);
    }
    const data: any = await resp.json();
    for (const tx of data.data || []) {
      totalFees += (tx.fee || 0) / 100;
      totalRevenue += (tx.amount || 0) / 100;
      count++;
      raw.push({ id: tx.id, amount: tx.amount, fee: tx.fee, created: tx.created });
    }
    if (!data.has_more || !data.data.length) break;
    startingAfter = data.data[data.data.length - 1].id;
  }

  await upsertSnapshot(dateISO, 'stripe', 'fees_eur', totalFees, { count, sample: raw.slice(0, 5) });
  await upsertSnapshot(dateISO, 'stripe', 'revenue_eur', totalRevenue, { count });

  return { fees: totalFees, revenue: totalRevenue, count };
}

// ─── OpenRouter puller ───────────────────────────────────────────────────────

/**
 * Pull the current OpenRouter credit balance and write it as a balance_eur
 * snapshot. Daily deltas between snapshots = actual AI spend. Simple and
 * accurate — doesn't require per-call instrumentation.
 *
 * OpenRouter returns limit/usage in USD; convert via OPENROUTER_USD_EUR env
 * (defaults to 0.91, Apr 2026 average).
 */
export async function refreshOpenRouterBalance(dateISO: string): Promise<{ balance: number; raw: unknown }> {
  const apiKey = process.env.OPENROUTER_READ_KEY || process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    console.warn('[cost-tracking] OPENROUTER_READ_KEY not set — skipping OpenRouter pull');
    return { balance: 0, raw: null };
  }
  const usdToEur = Number(process.env.OPENROUTER_USD_EUR || '0.91');

  const resp = await fetch('https://openrouter.ai/api/v1/credits', {
    headers: { Authorization: `Bearer ${apiKey}` },
  });
  if (!resp.ok) {
    const txt = await resp.text().catch(() => '');
    throw new Error(`OpenRouter /credits failed: ${resp.status} ${txt}`);
  }
  const data: any = await resp.json();
  // OpenRouter response shape: { data: { total_credits, total_usage } }
  const totalCredits = Number(data?.data?.total_credits ?? 0);
  const totalUsage = Number(data?.data?.total_usage ?? 0);
  const balanceUsd = totalCredits - totalUsage;
  const balanceEur = balanceUsd * usdToEur;

  await upsertSnapshot(dateISO, 'openrouter', 'balance_eur', balanceEur, {
    total_credits_usd: totalCredits,
    total_usage_usd: totalUsage,
    usd_eur_rate: usdToEur,
  });
  // Also record the cumulative spend so MTD queries don't need delta math.
  await upsertSnapshot(dateISO, 'openrouter', 'cumulative_spend_eur', totalUsage * usdToEur, {
    total_usage_usd: totalUsage,
  });

  // Low-balance Slack alert. Threshold is editable in cost_config so you can
  // tune how much runway you want without a redeploy. Default €3 ≈ 20 stories.
  try {
    const threshold = await getCostValue('alerts.openrouter_low_balance_threshold_eur');
    const effectiveThreshold = threshold > 0 ? threshold : 3;
    if (balanceEur < effectiveThreshold) {
      const storiesLeft = Math.max(0, Math.floor(balanceEur / 0.15));
      await sendSlackAlert({
        severity: 'critical',
        title: 'OpenRouter balance low',
        fields: {
          Balance: `€${balanceEur.toFixed(2)}`,
          Threshold: `€${effectiveThreshold.toFixed(2)}`,
          'Runway (est)': `~${storiesLeft} stories at €0.15/story`,
          Action: 'Top up OpenRouter credits now — story generation will fail once balance hits €0',
        },
        actionUrl: 'https://openrouter.ai/settings/credits',
        actionLabel: 'Top up OpenRouter',
      });
    }
  } catch (err) {
    // Alerting failure must not break the snapshot pipeline
    console.error('[cost-tracking] low-balance alert check failed:', (err as Error)?.message || err);
  }

  return { balance: balanceEur, raw: data };
}

// ─── Orchestration ───────────────────────────────────────────────────────────

export interface RefreshResult {
  date: string;
  stripe?: { fees: number; revenue: number; count: number };
  openrouter?: { balance: number };
  errors: string[];
}

/** Refresh all providers for a single day. Called by the daily cron + manual button. */
export async function refreshAllSnapshots(dateISO: string): Promise<RefreshResult> {
  const result: RefreshResult = { date: dateISO, errors: [] };

  try {
    result.stripe = await refreshStripeDay(dateISO);
  } catch (err) {
    const msg = (err as Error)?.message || String(err);
    console.error('[cost-tracking] Stripe refresh failed:', msg);
    result.errors.push(`stripe: ${msg}`);
  }

  try {
    const or = await refreshOpenRouterBalance(dateISO);
    result.openrouter = { balance: or.balance };
  } catch (err) {
    const msg = (err as Error)?.message || String(err);
    console.error('[cost-tracking] OpenRouter refresh failed:', msg);
    result.errors.push(`openrouter: ${msg}`);
  }

  return result;
}
