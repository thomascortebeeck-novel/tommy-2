/**
 * Load pre-researched venue payloads into the discovery pipeline (dev/local).
 *
 * For each <slug>.json in a batch dir: normalize food_types to the broad
 * taxonomy, POST /admin/suggestions (source_type manual, status approved),
 * then PATCH /admin/suggestions/:id with extractedPayload + axisScores +
 * status needs_review. The admin then reviews + publishes in the Discovery tab.
 *
 * Idempotent: POST dedupes server-side (ON CONFLICT); on dedupe the loader
 * looks the row up by name and still applies the PATCH.
 *
 * Usage (from repo root, with the local API running):
 *   NOVEL_API_BASE=http://localhost:8080 \
 *   NOVEL_ADMIN_TOKEN="e2e-uid:<your-admin-uid>" \
 *   node pipeline-backfill/load-suggestions.mjs pipeline-backfill/antwerp-2026-07-26 [--dry-run] [--only-bookable]
 *
 * NOVEL_ADMIN_TOKEN is sent as `Authorization: Bearer <token>`. In dev with E2E
 * test mode on, `e2e-uid:<uid>` bypasses Firebase; the uid must be in ADMIN_UIDS.
 */
import fs from "node:fs";
import path from "node:path";

const API = process.env.NOVEL_API_BASE || "http://localhost:8080";
const TOKEN = process.env.NOVEL_ADMIN_TOKEN;
const dir = process.argv[2];
const DRY = process.argv.includes("--dry-run");
const ONLY_BOOKABLE = process.argv.includes("--only-bookable");

if (!dir) { console.error("usage: node load-suggestions.mjs <batch-dir> [--dry-run] [--only-bookable]"); process.exit(1); }
if (!TOKEN && !DRY) { console.error("set NOVEL_ADMIN_TOKEN (e.g. e2e-uid:<admin-uid>)"); process.exit(1); }

// Narrow -> broad food_type map (operator preference: keep categories broad).
// Source of truth: docs/design-reference/venue-flag-vocabulary.md
const FOODMAP = {
  japanese: "asian", korean: "asian", thai: "asian", vietnamese: "asian",
  chinese: "asian", ramen: "asian", sushi: "asian", nikkei: "asian",
  mexican: "latin_american", peruvian: "latin_american", argentinian: "latin_american",
  greek: "mediterranean", turkish: "mediterranean",
  lebanese: "middle_eastern", moroccan: "middle_eastern", syrian: "middle_eastern",
  burger: "american", burgers: "american", smashburger: "american", bbq: "american",
  congolese: "african", ethiopian: "african", senegalese: "african",
};
const KEEP = new Set([
  "belgian","french","italian","spanish","mediterranean","middle_eastern","asian",
  "indian","american","latin_american","african",
  "seafood","tapas","fine_dining","street_food",
  "vegetarian","vegan","halal","kosher",
]);

// LLM extraction sometimes uses aliases in bookingChannelDetails; map to the
// canonical Zod keys and drop anything unknown so the POST validates.
function normalizeBookingDetails(bcd) {
  if (!bcd || typeof bcd !== "object") return bcd;
  const alias = { email: "reservationEmail", note: "notes", url: "bookingUrl", api: "apiBase" };
  const allowed = new Set(["provider", "bookingUrl", "apiBase", "reservationEmail", "phone", "notes"]);
  const out = {};
  for (const [k, v] of Object.entries(bcd)) {
    const key = alias[k] || k;
    if (allowed.has(key) && v != null && v !== "") out[key] = v;
  }
  return Object.keys(out).length ? out : undefined;
}

function normalizeFoodTypes(list) {
  if (!Array.isArray(list)) return list;
  const out = [];
  for (const raw of list) {
    const t = String(raw).toLowerCase().trim();
    const mapped = FOODMAP[t] || t;
    if (!out.includes(mapped)) out.push(mapped);
  }
  return out;
}

async function api(method, url, body) {
  if (DRY) return { _dry: true };
  const res = await fetch(`${API}${url}`, {
    method,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${TOKEN}` },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json; try { json = JSON.parse(text); } catch { json = text; }
  if (!res.ok) throw new Error(`${method} ${url} -> ${res.status} ${text.slice(0, 200)}`);
  return json;
}

const files = fs.readdirSync(dir).filter((f) => f.endsWith(".json")).sort();
let loaded = 0, skipped = 0, failed = 0;

for (const f of files) {
  const slug = path.basename(f, ".json");
  const d = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
  const s = d.suggestion || {};
  const ep = d.extractedPayload || {};
  if (ep.restaurant?.foodTypes) ep.restaurant.foodTypes = normalizeFoodTypes(ep.restaurant.foodTypes);
  if (ep.partner?.bookingChannelDetails)
    ep.partner.bookingChannelDetails = normalizeBookingDetails(ep.partner.bookingChannelDetails);
  const bookingDetails = normalizeBookingDetails(s.bookingChannelDetails);

  if (ONLY_BOOKABLE && s.bookableOnline !== true) { skipped++; continue; }

  const createBody = {
    kind: s.kind || "restaurant",
    name: s.name,
    city: s.city || "Antwerp",
    sourceType: "manual",
    sourceUrl: s.sourceUrl || undefined,
    bookableOnline: s.bookableOnline ?? undefined,
    upfrontPayment: s.upfrontPayment ?? undefined,
    bookingChannel: s.bookingChannel || undefined,
    bookingChannelDetails: bookingDetails,
    discoveryNotes: ep.notes ? String(ep.notes).slice(0, 400) : undefined,
    status: "approved",
  };

  try {
    if (DRY) {
      console.log(`DRY ${slug}: POST ${createBody.name} (${createBody.kind}) food=${(ep.restaurant?.foodTypes || []).join(",")}`);
      loaded++; continue;
    }
    const created = await api("POST", "/admin/suggestions", createBody);
    let id = created?.suggestions?.[0]?.suggestion_id;
    if (!id) {
      // deduped — find it by name+kind, paging through (list endpoint caps at 20/page)
      for (let page = 1; !id && page <= 20; page++) {
        const list = await api("GET", `/admin/suggestions?kind=${encodeURIComponent(createBody.kind)}&page=${page}`);
        const rows = list.suggestions || [];
        id = rows.find((r) => r.name === createBody.name)?.suggestion_id;
        if (rows.length < (list.limit || 20)) break; // last page
      }
    }
    if (!id) { console.error(`! ${slug}: could not resolve suggestion_id`); failed++; continue; }

    await api("PATCH", `/admin/suggestions/${id}`, {
      extractedPayload: ep,
      axisScores: d.axisScores || undefined,
      status: "needs_review",
      bookableOnline: s.bookableOnline ?? undefined,
      upfrontPayment: s.upfrontPayment ?? undefined,
      bookingChannel: s.bookingChannel || undefined,
      bookingChannelDetails: bookingDetails,
    });
    console.log(`ok  ${slug}: id=${id} needs_review`);
    loaded++;
  } catch (e) {
    console.error(`! ${slug}: ${e.message}`);
    failed++;
  }
}

console.log(`\ndone: loaded=${loaded} skipped=${skipped} failed=${failed} (dry=${DRY})`);
