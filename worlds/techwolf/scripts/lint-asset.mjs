#!/usr/bin/env node
// Deterministic tone + claim-discipline linter. Per ADR-0006 this is the hard,
// local (no model call) half of the asset review gate. It enforces the
// enumerable rules from brand/voice.md + the guardrails in CLAUDE.md/PRD.md.
//
// Usage: node scripts/lint-asset.mjs <assetPath> [--company "Bank of America"]
// Prints JSON: { ok, asset, errorCount, warnCount, flags:[{rule,severity,line,excerpt,message,fix}] }
import fs from "node:fs";
import { paths, slugify } from "../lib/paths.mjs";

const assetPath = process.argv[2];
const companyIdx = process.argv.indexOf("--company");
const company = companyIdx > -1 ? process.argv[companyIdx + 1] : null;

if (!assetPath || !fs.existsSync(assetPath)) {
  console.error(JSON.stringify({ ok: false, error: `asset not found: ${assetPath}` }));
  process.exit(1);
}

const text = fs.readFileSync(assetPath, "utf8");
const lines = text.split("\n");
const flags = [];

function add(rule, severity, lineNo, excerpt, message, fix) {
  flags.push({ rule, severity, line: lineNo, excerpt: excerpt.slice(0, 140), message, fix });
}

// --- Rule 1: banned hype words (brand/voice.md "Don't") ----------------------
const HYPE = [
  "revolutionary", "game-changing", "game changing", "unleash", "supercharge",
  "cutting-edge", "cutting edge", "groundbreaking", "world-class", "world class",
  "next-gen", "paradigm shift", "turbocharge", "disrupt", "synergy", "synergies",
];
lines.forEach((ln, i) => {
  const low = ln.toLowerCase();
  for (const w of HYPE) {
    if (low.includes(w)) {
      add("hype-word", "error", i + 1, ln.trim(),
        `Generic-AI hype word "${w}" — banned by brand voice.`,
        `Remove "${w}"; use plain, evidence-led language.`);
    }
  }
});

// --- Rule 2: the scorecard / "lagging" failure mode --------------------------
const SCORECARD = ["lagging", "falling behind", "fall behind", "behind the competition", "you're behind", "youre behind"];
lines.forEach((ln, i) => {
  const low = ln.toLowerCase();
  for (const w of SCORECARD) {
    if (low.includes(w)) {
      add("scorecard-tone", "error", i + 1, ln.trim(),
        `"${w}" frames the prospect as losing — voice rule: helpful curiosity, never a scorecard.`,
        `Reframe as a both-can-win comparison (see voice.md rewrite examples).`);
    }
  }
});

// --- Rule 3: partial 2026 data excluded from claims --------------------------
lines.forEach((ln, i) => {
  if (/\b2026\b/.test(ln)) {
    add("2026-data", "error", i + 1, ln.trim(),
      `Mentions 2026 — claim discipline excludes partial 2026 data from any volume/trend claim.`,
      `Drop the 2026 reference or cap the window at 2025.`);
  }
});

// --- Rule 4: automate/augment/human numbers must trace to the WI Index -------
// Build the set of accepted numeric forms from Source 2 (the work-intelligence file).
let accepted = null;
if (company) {
  const slug = slugify(company);
  const wiPath = paths.workIntel(slug);
  if (fs.existsSync(wiPath)) {
    const wi = fs.readFileSync(wiPath, "utf8");
    accepted = new Set();
    for (const m of wi.matchAll(/(\d+(?:\.\d+)?)\s*%/g)) {
      const v = parseFloat(m[1]);
      accepted.add(v.toFixed(1));
      accepted.add(String(Math.round(v)));
    }
  }
}
if (accepted) {
  const IMPACT = /(automat\w*|augment\w*|human)/i;
  lines.forEach((ln, i) => {
    if (!IMPACT.test(ln)) return;
    for (const m of ln.matchAll(/(\d+(?:\.\d+)?)\s*%/g)) {
      const v = parseFloat(m[1]);
      const ok = accepted.has(v.toFixed(1)) || accepted.has(String(Math.round(v)));
      if (!ok) {
        add("untraceable-index-number", "error", i + 1, ln.trim(),
          `${m[1]}% is presented as an automate/augment/human figure but is not in the Work Intelligence source.`,
          `Use a figure from data/${slugify(company)}-work-intelligence.md, or link to the Index instead of inferring.`);
      }
    }
  });
} else if (company) {
  add("untraceable-index-number", "warn", 0, "",
    `Could not load Source 2 for "${company}" — automate/augment/human numbers were NOT verified.`,
    `Run analyse-account first so the work-intelligence file exists.`);
}

// --- Rule 5: directional labelling on thin market hooks (judgment-ish, warn) --
lines.forEach((ln, i) => {
  const low = ln.toLowerCase();
  const hasMarketHook = /(jpm|jpmorgan|\bvs\b|peer)/i.test(ln) && /(\d+(\.\d+)?\s*(x|×)|\d+(\.\d+)?\s*pp)/i.test(ln);
  if (hasMarketHook && !low.includes("directional")) {
    add("directional-label", "warn", i + 1, ln.trim(),
      `Market comparison/gap shown without a "directional" label (thin-sample discipline).`,
      `Label thin-sample or single-digit gaps as directional.`);
  }
});

const errorCount = flags.filter((f) => f.severity === "error").length;
const warnCount = flags.filter((f) => f.severity === "warn").length;

console.log(JSON.stringify({ ok: true, asset: assetPath, errorCount, warnCount, flags }, null, 2));
