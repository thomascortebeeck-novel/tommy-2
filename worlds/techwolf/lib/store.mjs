// Append-only event store + Engagement Scoring V2 weights.
// Per ADR-0004 / CONTEXT.md "Event": a single data/events.jsonl, keyed by company.
import fs from "node:fs";
import { paths, ensureDir } from "./paths.mjs";

// Engagement Scoring V2 weights (see CLAUDE.md). lets_talk is the main signal.
export const SCORE = {
  lets_talk: 120,
  page_view: 25,
};

export const BANDS = [
  { name: "Strong", min: 100 },
  { name: "Warm", min: 50 },
  { name: "Cold", min: 0 },
];

// Engagement Scoring V2 seniority multiplier: a signal counts for more from a more
// senior person (C-level/founder ×2, VP/director ×1.5, manager ×1.25, IC ×1).
export const SENIORITY_WEIGHT = { "c-level": 2, vp: 1.5, manager: 1.25, ic: 1 };
export function weightForSeniority(s) {
  return SENIORITY_WEIGHT[s] || 1;
}

export function bandFor(total) {
  return (BANDS.find((b) => total >= b.min) || BANDS[BANDS.length - 1]).name;
}

export function scoreFor(type) {
  return SCORE[type] ?? 0;
}

/** Append one event. Returns the stored event (with ts + score filled in). */
export function appendEvent(ev) {
  ensureDir(paths.data);
  const weight = Number(ev.weight) || 1;
  const stored = {
    ts: ev.ts || new Date().toISOString(),
    type: ev.type,
    scope: ev.scope || "account", // "account" | "market"
    company: ev.company || null,
    visitId: ev.visitId || null,
    utm: ev.utm || {},
    referrer: ev.referrer || null,
    seniority: ev.seniority || null,
    weight, // seniority multiplier applied (V2)
    score: Math.round(scoreFor(ev.type) * weight),
  };
  fs.appendFileSync(paths.events, JSON.stringify(stored) + "\n", "utf8");
  return stored;
}

/** Read all events (optionally filtered by company slug-ish match). */
export function readEvents(company) {
  if (!fs.existsSync(paths.events)) return [];
  const lines = fs.readFileSync(paths.events, "utf8").split("\n").filter(Boolean);
  const out = [];
  for (const line of lines) {
    try {
      const ev = JSON.parse(line);
      if (!company || ev.company === company) out.push(ev);
    } catch {
      // skip malformed line
    }
  }
  return out;
}

/** Remove all events for one company (optionally scoped). Rewrites events.jsonl. For the admin reset. */
export function removeEventsForCompany(company, scope) {
  if (!fs.existsSync(paths.events)) return;
  const kept = readEvents().filter(
    (e) => !(e.company === company && (!scope || (e.scope || "account") === scope))
  );
  if (kept.length === 0) {
    try { fs.rmSync(paths.events); } catch {}
    return;
  }
  fs.writeFileSync(paths.events, kept.map((e) => JSON.stringify(e)).join("\n") + "\n", "utf8");
}
