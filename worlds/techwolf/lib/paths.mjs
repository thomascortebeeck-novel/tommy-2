// Shared path + slug helpers. Single source of truth for where things live.
// Per ADR-0001: file-based state, no database.
import { fileURLToPath } from "node:url";
import path from "node:path";
import fs from "node:fs";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** "Bank of America" -> "bank-of-america" (matches the committed data file names). */
export function slugify(name) {
  return String(name)
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export const paths = {
  data: path.join(ROOT, "data"),
  cache: path.join(ROOT, "data", "cache"),
  events: path.join(ROOT, "data", "events.jsonl"),
  notifications: path.join(ROOT, "data", "notifications.jsonl"),
  notificationsRead: path.join(ROOT, "data", "notifications-read.json"),
  output: (slug) => path.join(ROOT, "output", slug),
  marketOutput: (slug) => path.join(ROOT, "output", "market", slug),
  marketIntel: (slug) => path.join(ROOT, "data", `${slug}-market-intelligence.md`),
  workIntel: (slug) => path.join(ROOT, "data", `${slug}-work-intelligence.md`),
  workIntelCache: (slug) => path.join(ROOT, "data", "cache", `${slug}-work-intelligence.cache.json`),
};

/** mkdir -p */
export function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}
