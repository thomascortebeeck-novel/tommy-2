#!/usr/bin/env node
/**
 * Bundle-size ceiling (NOVA-20 + NOVA-2921). Fails CI when:
 *  1. Total raw JS/CSS exceeds the overall budget (raw bytes — what the parser pays,
 *     the metric most tied to TBT/TTI). Baseline at introduction: ~836 kB JS / ~24 kB CSS.
 *  2. Any single chunk exceeds 200 kB gzip (added for route-level lazy splits — NOVA-2921).
 *     Reads the Vite manifest JSON so the offending chunk is reported by its source name,
 *     not just a hashed filename.
 *
 * Run AFTER `vite build`. Tune ceilings below as the app grows deliberately; the point
 * is that growth is a conscious edit to this file, not an accident.
 */
import { readdirSync, statSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const __dir = dirname(fileURLToPath(import.meta.url));
const distDir = join(__dir, "..", "dist");
const assetsDir = join(distDir, "assets");

const KB = 1024;
const BUDGET = {
  // Raised 950→1120 kB (2026-07-02): the merged build is ~1065 kB raw JS after the
  // admin CRM / consent / onboarding / content-engine features landed — a deliberate,
  // reviewed growth. The single biggest chunk is vendor-firebase (~448 kB raw); the
  // real reduction lever is trimming/lazy-loading the Firebase SDK (follow-up), not
  // shrinking product code. Keep this a conscious edit, not a silent creep.
  // 1120→1160 kB (2026-07-09): flows v2 admin surface (segment swim-lane editor,
  // game matching profiles, media upload UI) grew the lazy admin chunk to ~1130 kB
  // total raw JS. Conscious edit, not creep — vendor-firebase trim remains the lever.
  // 1160→1400 kB (2026-07-23): five reviewed feature waves stacked up while the
  // Actions-budget freeze hid this check going red — GTM/consent Phase 2,
  // WhatsApp OTP onboarding, web push (firebase/messaging chunk), the booking/
  // browse redesign, and the home dashboard (story view + notification bell).
  // Build measured ~1369 kB raw JS; ceiling leaves ~2% headroom so the check
  // bites on the next unreviewed dependency. The landing entry (the ceiling
  // users actually feel) is unchanged at ~74 kB gzip of its 110 kB budget.
  // Reduction lever is still vendor-firebase (~450 kB) — lazy-load messaging.
  // 1400→1440 kB (2026-07-29): the partner-discovery admin surface (#104 — Discover
  // buttons, extract-now loader, review-drawer food-type chips, 2-axis restaurant
  // scoring) added ~18 kB, landing the build just over 1400 (~1404 kB); the C3/C4/D3
  // refactors were net bundle-neutral/negative. ~2.5% headroom so the check re-bites
  // on the next unreviewed dependency. Conscious edit, not creep — vendor-firebase
  // lazy-load remains the real reduction lever.
  js: 1440 * KB, // hard ceiling for total JS (raw)
  css: 60 * KB,  // hard ceiling for total CSS (raw). 48→52 for the browse focus-card
                 // swim-lanes; 52→56 for the landing additions (liquid-glass CTA layers +
                 // genre card-fan + animated testimonials); 56→60 for the doodle onboarding
                 // scales + creative-pricing cards (2026-07-05). Conscious edit, not creep.
};
const GZIP_PER_CHUNK = 200 * KB;       // per-chunk gzip ceiling (NOVA-2921)
const LANDING_ENTRY_GZIP = 110 * KB;   // landing entry chunk ceiling (NOVA-657)

const fmt = (b) => `${(b / KB).toFixed(1)} kB`;
let failed = false;

// ── 1. Total raw size check ────────────────────────────────────────────────────
let files;
try {
  files = readdirSync(assetsDir);
} catch {
  console.error(`✗ No build output at ${assetsDir}. Run \`vite build\` first.`);
  process.exit(1);
}

const total = { js: 0, css: 0 };
for (const f of files) {
  if (f.endsWith(".js")) total.js += statSync(join(assetsDir, f)).size;
  else if (f.endsWith(".css")) total.css += statSync(join(assetsDir, f)).size;
}

console.log("── Total raw size ────────────────────────────────────────────────────");
for (const kind of ["js", "css"]) {
  const used = total[kind];
  const max = BUDGET[kind];
  const pct = ((used / max) * 100).toFixed(0);
  const status = used > max ? "✗ OVER" : "✓ ok  ";
  console.log(`${status}  ${kind.toUpperCase()}: ${fmt(used)} / ${fmt(max)} (${pct}%)`);
  if (used > max) failed = true;
}

// ── 2. Per-chunk gzip check via Vite manifest (NOVA-2921) ─────────────────────
const manifestPath = join(distDir, ".vite", "manifest.json");
let manifest;
try {
  manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
} catch {
  console.error(`\n✗ Vite manifest not found at ${manifestPath}.`);
  console.error("  Ensure \`build.manifest: true\` is set in vite.config.ts.");
  process.exit(1);
}

// Map file → {label, gzipBytes}; skip duplicates (manifest has multiple src keys
// pointing at the same output file for shared/vendor chunks).
const seen = new Set();
const chunkResults = [];
for (const [src, entry] of Object.entries(manifest)) {
  const file = entry.file;
  if (!file?.endsWith(".js") || seen.has(file)) continue;
  seen.add(file);
  const raw = readFileSync(join(distDir, file));
  const gzipBytes = gzipSync(raw).length;
  const label = entry.name ?? src.split("/").pop() ?? file;
  chunkResults.push({ label, file, gzipBytes });
}

chunkResults.sort((a, b) => b.gzipBytes - a.gzipBytes);

console.log("\n── Per-chunk gzip (200 kB ceiling) ──────────────────────────────────");
for (const c of chunkResults) {
  const over = c.gzipBytes > GZIP_PER_CHUNK;
  const status = over ? "✗ OVER" : "✓ ok  ";
  console.log(
    `${status}  ${c.label.padEnd(32)} ${fmt(c.gzipBytes).padStart(10)} gzip  (${c.file})`
  );
  if (over) failed = true;
}

// ── 3. Landing entry chunk gzip budget (NOVA-657) ─────────────────────────────
// The entry chunk now contains LandingPage eagerly so it renders without a
// lazy-chunk waterfall. Cap it at 110 kB gzip to keep first-load JS lean.
const entryFile = Object.values(manifest).find((e) => e.isEntry)?.file;
const entryChunk = entryFile ? chunkResults.find((c) => c.file === entryFile) : null;

console.log("\n── Landing entry chunk (110 kB gzip ceiling) ────────────────────────");
if (entryChunk) {
  const over = entryChunk.gzipBytes > LANDING_ENTRY_GZIP;
  const status = over ? "✗ OVER" : "✓ ok  ";
  console.log(
    `${status}  ${entryChunk.label.padEnd(32)} ${fmt(entryChunk.gzipBytes).padStart(10)} gzip  (${entryChunk.file})`
  );
  if (over) {
    console.error(
      `  Budget: ${fmt(LANDING_ENTRY_GZIP)} gzip. ` +
      `Lazy-load additional LandingPage imports or move them to async chunks.`
    );
    failed = true;
  }
} else {
  console.warn("  ⚠ Could not identify entry chunk in manifest — skipping landing budget.");
}

if (failed) {
  console.error("\n✗ Bundle budget exceeded — split code or revisit the dependency.");
  process.exit(1);
}
console.log("\n✓ All bundle budgets within limits.");
