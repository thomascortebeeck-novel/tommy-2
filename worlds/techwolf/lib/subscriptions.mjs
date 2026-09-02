// Webinar subscriptions + per-account pipeline status. Per ADR-0009.
// Subscriptions registry: data/subscriptions.json (array, rewritable).
// Pipeline status per account: output/<slug>/status.json (the job lifecycle, ADR-0008).
import fs from "node:fs";
import path from "node:path";
import { paths, slugify, ensureDir } from "./paths.mjs";
import { removeEventsForCompany, weightForSeniority } from "./store.mjs";

const SUB_PATH = path.join(paths.data, "subscriptions.json");

// Pipeline states (ADR-0008/0009).
export const STATUS = {
  SUBSCRIBED: "subscribed",
  QUEUED: "queued", // market: discovered, not yet analysed
  ANALYSING: "analysing",
  ANALYSED: "analysed",
  ASSETS_BUILDING: "assets_building",
  ASSETS_READY: "assets_ready",
  APPROVED: "approved",
  PUBLISHED: "published",
  ERROR: "error",
};

function readJson(p, fallback) {
  try {
    return JSON.parse(fs.readFileSync(p, "utf8"));
  } catch {
    return fallback;
  }
}

export function readSubscriptions() {
  const arr = readJson(SUB_PATH, []);
  return Array.isArray(arr) ? arr : [];
}

/** Create or update a subscription. Returns the record (with slug).
 *  An account can have several contacts (people) — each signup adds one (ADR-0009). */
export function addSubscription({ company, email, webinar, sector, jobTitle, name, seniority }) {
  ensureDir(paths.data);
  const slug = slugify(company);
  const arr = readSubscriptions();
  const now = new Date().toISOString();
  const existing = arr.find((s) => s.slug === slug);
  const contact = { email, jobTitle: jobTitle || "", name: name || "", seniority: seniority || "ic", subscribedAt: now };
  let record;
  if (existing) {
    existing.email = email || existing.email; // primary = most recent
    existing.webinar = webinar || existing.webinar;
    if (sector) existing.sector = sector;
    existing.contacts = existing.contacts || [];
    if (email && !existing.contacts.some((c) => c.email === email)) existing.contacts.push(contact);
    record = existing;
  } else {
    record = { slug, company, email, webinar, sector: sector || "", contacts: email ? [contact] : [], subscribedAt: now, updatedAt: now };
    arr.push(record);
  }
  // Account seniority = the most senior contact (drives the V2 scoring multiplier).
  record.seniority = (record.contacts || [])
    .map((c) => c.seniority || "ic")
    .sort((a, b) => weightForSeniority(b) - weightForSeniority(a))[0] || seniority || "ic";
  record.updatedAt = now;
  fs.writeFileSync(SUB_PATH, JSON.stringify(arr, null, 2), "utf8");
  // Only initialise status on first subscribe; don't clobber an in-flight pipeline.
  if (!existing) setStatus(slug, STATUS.SUBSCRIBED);
  return record;
}

/** Patch fields on a subscription (e.g. assignedTo). Returns the updated record. */
export function updateSubscription(slug, patch = {}) {
  const arr = readSubscriptions();
  const rec = arr.find((s) => s.slug === slug);
  if (!rec) return null;
  Object.assign(rec, patch, { updatedAt: new Date().toISOString() });
  fs.writeFileSync(SUB_PATH, JSON.stringify(arr, null, 2), "utf8");
  return rec;
}

export function getSubscription(slug) {
  const rec = readSubscriptions().find((s) => s.slug === slug) || null;
  // Back-fill a contacts array for older records so the CRM view always works.
  if (rec && !rec.contacts) rec.contacts = rec.email ? [{ email: rec.email, jobTitle: "", name: "", subscribedAt: rec.subscribedAt }] : [];
  return rec;
}

function statusPath(slug) {
  return path.join(paths.output(slug), "status.json");
}

export function getStatus(slug) {
  return readJson(statusPath(slug), { status: STATUS.SUBSCRIBED, updatedAt: null });
}

/** Write the pipeline status for an account. `extra` can carry {error, job}. */
export function setStatus(slug, status, extra = {}) {
  ensureDir(paths.output(slug));
  const payload = { status, updatedAt: new Date().toISOString(), ...extra };
  fs.writeFileSync(statusPath(slug), JSON.stringify(payload, null, 2), "utf8");
  return payload;
}

/** Subscriptions enriched with their live pipeline status — what the admin list shows. */
export function listWithStatus() {
  return readSubscriptions()
    .map((s) => ({ ...s, ...getStatus(s.slug) }))
    .sort((a, b) => (b.subscribedAt || "").localeCompare(a.subscribedAt || ""));
}

// Files in output/<slug> kept across a reset (expensive / not generated per-run).
function keptOnReset(f) {
  return f === ".gitkeep" || f.endsWith("-account-image-base.png");
}

/** Remove one account: its subscription, generated artifacts, and events.
 *  Keeps the cached Higgsfield base so re-tests don't burn credits. For the admin reset. */
export function removeSubscription(slug) {
  const arr = readSubscriptions().filter((s) => s.slug !== slug);
  fs.writeFileSync(SUB_PATH, JSON.stringify(arr, null, 2), "utf8");
  const dir = paths.output(slug);
  try {
    for (const f of fs.readdirSync(dir)) {
      if (keptOnReset(f)) continue;
      try { fs.rmSync(path.join(dir, f), { recursive: true, force: true }); } catch {}
    }
  } catch {
    // dir may not exist — fine
  }
  removeEventsForCompany(slug);
}

/** Clean the slate: remove every subscription + its artifacts + all events. */
export function clearAllSubscriptions() {
  for (const s of readSubscriptions()) removeSubscription(s.slug);
  try { fs.writeFileSync(SUB_PATH, "[]", "utf8"); } catch {}
}
