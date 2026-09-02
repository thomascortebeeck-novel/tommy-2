// Sales layer (CRM): rep assignment + notifications. Per ADR-0009 the engine
// manufactures engaged accounts and hands them to sales; this module models the
// hand-off. Deterministic, file-based — no DB. Used by the interface.
import fs from "node:fs";
import { paths, ensureDir, slugify } from "./paths.mjs";
import { updateSubscription, getSubscription } from "./subscriptions.mjs";

// Small fixed sales pool (the demo's AEs). Assignment is deterministic by account.
export const SALES_REPS = [
  { id: "alex", name: "Alex Rivera", title: "Enterprise AE — Financial Services", email: "alex.rivera@techwolf.ai" },
  { id: "sam", name: "Sam Okafor", title: "Enterprise AE — Banking & Insurance", email: "sam.okafor@techwolf.ai" },
  { id: "nina", name: "Nina Patel", title: "Strategic AE — Global Accounts", email: "nina.patel@techwolf.ai" },
];

export function repById(id) {
  return SALES_REPS.find((r) => r.id === id) || null;
}

// Deterministic pick so the same account always lands with the same AE.
function pickRepFor(slug) {
  let h = 0;
  for (const ch of String(slug)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return SALES_REPS[h % SALES_REPS.length];
}

/** Assign an AE to an account if not already assigned (idempotent, no notification). */
export function ensureAssigned(slug) {
  const sub = getSubscription(slug);
  if (!sub) return null;
  if (sub.assignedTo) return repById(sub.assignedTo);
  const rep = pickRepFor(slug);
  updateSubscription(slug, { assignedTo: rep.id, assignedAt: new Date().toISOString() });
  return rep;
}

// ---------- notifications ----------

export function appendNotification(n) {
  ensureDir(paths.data);
  const stored = {
    ts: n.ts || new Date().toISOString(),
    type: n.type || "info",
    scope: n.scope || "account",
    slug: n.slug || null,
    company: n.company || null,
    repId: n.repId || null,
    title: n.title || "",
    body: n.body || "",
  };
  fs.appendFileSync(paths.notifications, JSON.stringify(stored) + "\n", "utf8");
  return stored;
}

export function readNotifications(limit = 50) {
  if (!fs.existsSync(paths.notifications)) return [];
  const out = [];
  for (const line of fs.readFileSync(paths.notifications, "utf8").split("\n").filter(Boolean)) {
    try { out.push(JSON.parse(line)); } catch {}
  }
  out.reverse(); // newest first
  return limit ? out.slice(0, limit) : out;
}

function lastReadAt() {
  try { return JSON.parse(fs.readFileSync(paths.notificationsRead, "utf8")).lastReadAt || ""; } catch { return ""; }
}

export function unreadCount() {
  const since = lastReadAt();
  return readNotifications(0).filter((n) => (n.ts || "") > since).length;
}

export function markAllNotificationsRead() {
  ensureDir(paths.data);
  try { fs.writeFileSync(paths.notificationsRead, JSON.stringify({ lastReadAt: new Date().toISOString() }), "utf8"); } catch {}
}

/** Reset: delete every notification + the read marker (clears the bell too). */
export function clearNotifications() {
  try { fs.rmSync(paths.notifications, { force: true }); } catch {}
  try { fs.rmSync(paths.notificationsRead, { force: true }); } catch {}
}

/** Fired when a lead converts ("Let's talk"): assign the AE and notify them. */
export function notifyConversion({ slug, company, scope = "account" }) {
  const rep = scope === "account" ? ensureAssigned(slug) : null;
  appendNotification({
    type: "conversion",
    scope,
    slug,
    company,
    repId: rep?.id || null,
    title: rep ? `You've been assigned to ${company}` : `New "Let's talk" — ${company}`,
    body: rep
      ? `${company} just clicked "Let's talk" — a high-intent signal. ${rep.name}, the account is yours, with the full hand-off pack.`
      : `${company} just converted in the ${scope} flow.`,
  });
  return rep;
}
