// Market-scope registry + pipeline status. Per ADR-0010. Parallel to subscriptions.mjs,
// but markets are operator-driven (1:many), source = a Market Intelligence file only
// (no Work Intelligence). Assets live in output/market/<slug>/.
import fs from "node:fs";
import path from "node:path";
import { paths, slugify, ensureDir } from "./paths.mjs";
import { STATUS } from "./subscriptions.mjs";
import { removeEventsForCompany } from "./store.mjs";

const MARKETS_PATH = path.join(paths.data, "markets.json");

// Known seed markets (added automatically if their source file exists).
const SEED = [{ slug: "banking", label: "US Banking", sector: "Banking", region: "US" }];

function readJson(p, fallback) {
  try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return fallback; }
}

function ensureSeed() {
  ensureDir(paths.data);
  const arr = readJson(MARKETS_PATH, []);
  let changed = false;
  for (const m of SEED) {
    const hasSource = fs.existsSync(paths.marketIntel(m.slug));
    if (hasSource && !arr.find((x) => x.slug === m.slug)) {
      arr.push({ ...m, addedAt: new Date().toISOString() });
      changed = true;
    }
  }
  if (changed) fs.writeFileSync(MARKETS_PATH, JSON.stringify(arr, null, 2), "utf8");
  return arr;
}

export function readMarkets() {
  return ensureSeed();
}

export function getMarket(slug) {
  return readMarkets().find((m) => m.slug === slug) || null;
}

/** Add a market (operator). Requires data/<slug>-market-intelligence.md to exist. */
export function addMarket({ sector, region, label }) {
  const slug = slugify(sector || label);
  const arr = readMarkets();
  if (!arr.find((m) => m.slug === slug)) {
    arr.push({ slug, label: label || sector, sector, region: region || "US", addedAt: new Date().toISOString() });
    fs.writeFileSync(MARKETS_PATH, JSON.stringify(arr, null, 2), "utf8");
    setMarketStatus(slug, STATUS.QUEUED);
  }
  return getMarket(slug);
}

function statusPath(slug) {
  return path.join(paths.marketOutput(slug), "status.json");
}

export function getMarketStatus(slug) {
  return readJson(statusPath(slug), { status: STATUS.QUEUED, updatedAt: null });
}

export function setMarketStatus(slug, status, extra = {}) {
  ensureDir(paths.marketOutput(slug));
  const payload = { status, updatedAt: new Date().toISOString(), ...extra };
  fs.writeFileSync(statusPath(slug), JSON.stringify(payload, null, 2), "utf8");
  return payload;
}

export function listMarketsWithStatus() {
  return readMarkets()
    .map((m) => ({ ...m, ...getMarketStatus(m.slug) }))
    .sort((a, b) => (a.label || "").localeCompare(b.label || ""));
}

// Files kept across a reset (the cached Higgsfield base).
function keptOnReset(f) {
  return f.endsWith("-account-image-base.png") || f.endsWith("-market-image-base.png");
}

/** Reset a market: clear generated assets + status + its events; keep the market discoverable. */
export function resetMarket(slug) {
  const dir = paths.marketOutput(slug);
  try {
    for (const f of fs.readdirSync(dir)) {
      if (keptOnReset(f)) continue;
      try { fs.rmSync(path.join(dir, f), { recursive: true, force: true }); } catch {}
    }
  } catch { /* dir may not exist */ }
  setMarketStatus(slug, STATUS.QUEUED);
  removeEventsForCompany(slug, "market");
}
