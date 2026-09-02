#!/usr/bin/env node
// Generate the Higgsfield BASE image for an account via the local `higgsfield` CLI
// (operator's account; ADR-0007) and cache it to output/<slug>/<slug>-account-image-base.png.
// The composite step (scripts/composite-image.mjs) then overlays the exact stat.
//
// Requires: `higgsfield auth login` done once. Usage:
//   node scripts/generate-base-image.mjs --company "Bank of America" [--model nano_banana_2] [--prompt "..."]
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { paths, slugify, ensureDir, ROOT } from "../lib/paths.mjs";

function arg(name, def = null) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : def;
}

const company = arg("company", "Bank of America");
const model = arg("model", "nano_banana_2");
const scope = arg("scope", "account");
const isMarket = scope === "market";
// Slug may differ from slugify(company) — market label "US Banking" → registered slug "banking".
const slug = arg("slug", slugify(company));
// Scope-specific default prompts — both in the TechWolf style (reinforced by the
// --image style reference), but a DIFFERENT composition for account vs market.
const ACCOUNT_PROMPT =
  `A calm, modern enterprise data-infrastructure scene for a financial-services workforce. ` +
  `Abstract translucent teal data layers and flowing network lines over a deep navy background (#090d1f), ` +
  `subtle teal accent (#62ffd8). Premium, credible, cinematic soft light. No people, no logos, NO TEXT. ` +
  `Leave the lower-left third darker and emptier for an overlaid headline.`;
const MARKET_PROMPT =
  `A wide, abstract sector-radar landscape for a banking talent market. ` +
  `Concentric radar arcs and a sweeping aurora gradient (teal #16d8b0 → mint → periwinkle #7c8af6) ` +
  `dissolving into rising vertical data-bar silhouettes, over a deep navy background (#090d1f). ` +
  `Premium, editorial, cinematic depth and soft glow. No people, no logos, NO TEXT. ` +
  `Keep the lower-left third darker and emptier for an overlaid headline.`;
const prompt = arg("prompt", isMarket ? MARKET_PROMPT : ACCOUNT_PROMPT);

// TechWolf style reference image (ADR-0007). The CLI does image-to-image with --image,
// so the generated base inherits the brand look. Defaults to brand/reference/techwolf-style.png;
// pass --ref "" to force pure text-to-image. Missing file → graceful fallback (no --image).
const refArg = arg("ref", path.join(ROOT, "brand", "reference", "techwolf-style.png"));
const ref = refArg && fs.existsSync(refArg) ? refArg : null;

// Build a single quoted command string so the prompt isn't split into positional args.
const promptArg = prompt.replace(/"/g, "'"); // no double-quotes inside the quoted arg
const imageFlag = ref ? ` --image "${ref}"` : "";
const cmd = `higgsfield generate create ${model} --prompt "${promptArg}"${imageFlag} --aspect_ratio 16:9 --wait --wait-timeout 4m`;

console.error(`[generate-base] ${company} via ${model}${ref ? ` (style ref: ${path.basename(ref)})` : " (no style ref)"}...`);
const run = spawnSync(cmd, { encoding: "utf8", shell: true, timeout: 280000 });
const out = `${run.stdout || ""}\n${run.stderr || ""}`;

if (run.status !== 0 && !/https?:\/\//.test(out)) {
  console.error(out.slice(-600));
  console.log(JSON.stringify({ ok: false, error: `CLI exited ${run.status}` }));
  process.exit(1);
}

// Extract the result media URL (take the last https URL the CLI printed).
const urls = out.match(/https?:\/\/[^\s"')]+/g) || [];
const url = urls.filter((u) => !/device\?code|higgsfield\.ai\/(cli|pricing|docs)/.test(u)).pop();
if (!url) {
  console.error(out.slice(-600));
  console.log(JSON.stringify({ ok: false, error: "no result URL in CLI output" }));
  process.exit(1);
}

const res = await fetch(url);
if (!res.ok) { console.log(JSON.stringify({ ok: false, error: `download HTTP ${res.status}` })); process.exit(1); }
const buf = Buffer.from(await res.arrayBuffer());
const outDir = isMarket ? paths.marketOutput(slug) : paths.output(slug);
const baseName = `${slug}-${isMarket ? "market" : "account"}-image-base.png`;
ensureDir(outDir);
const outPath = path.join(outDir, baseName);
fs.writeFileSync(outPath, buf);
console.log(JSON.stringify({ ok: true, scope, company, model, bytes: buf.length, url, wrote: `${isMarket ? "output/market" : "output"}/${slug}/${baseName}` }));
