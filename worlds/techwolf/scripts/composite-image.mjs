#!/usr/bin/env node
// Data-in-image compositor (ADR-0007). Outputs a PNG so it works in BOTH the landing
// page and the email. B2 hybrid: a base visual + the EXACT stat composited locally
// (generative models mangle text). The base is a cached Higgsfield image if present;
// otherwise a designed, on-brand fallback is drawn — so the demo always has a real image.
//
// Usage:
//   node scripts/composite-image.mjs --company "Bank of America" \
//        --stat "36% of Bank of America's work is augmentable" \
//        [--sub "Source: TechWolf Work Intelligence Index"] \
//        [--base output/<slug>/<slug>-account-image-base.png]
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { paths, slugify, ensureDir } from "../lib/paths.mjs";

function arg(name, def = null) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : def;
}

const company = arg("company", "Bank of America");
const stat = arg("stat", "36% of Bank of America's work is augmentable");
const scope = arg("scope", "account");
const isMarket = scope === "market";
const sub = arg("sub", isMarket ? "Source: TechWolf Market Intelligence" : "Source: TechWolf Work Intelligence Index");
const eyebrow = arg("eyebrow", isMarket ? "MARKET INTELLIGENCE" : "WORK INTELLIGENCE INDEX");
// Slug may differ from slugify(company) — market label "US Banking" → registered slug "banking".
const slug = arg("slug", slugify(company));
const outDir = isMarket ? paths.marketOutput(slug) : paths.output(slug);
const basePath = arg("base", path.join(outDir, `${slug}-${isMarket ? "market" : "account"}-image-base.png`));
const outName = isMarket ? "market-image.png" : "account-image.png";

const W = 1200, H = 675;
const TEAL = "#62ffd8", NAVY = "#090d1f", NAVY2 = "#15192a", PURPLE = "#90a0e0";

const esc = (s) => String(s).replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" }[c]));

function wrap(text, max) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let cur = "";
  for (const w of words) {
    if ((cur + " " + w).trim().length > max) { if (cur) lines.push(cur.trim()); cur = w; }
    else cur = (cur + " " + w).trim();
  }
  if (cur) lines.push(cur.trim());
  return lines;
}

// Designed fallback background — abstract enterprise "data layers", brand colors.
function backgroundSvg() {
  let dots = "";
  // a sparse network in the upper-right (deterministic positions, no RNG)
  const nodes = [[820,120],[940,90],[1060,160],[900,220],[1020,260],[1120,120],[760,200],[980,150],[1090,320]];
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const dx = nodes[i][0]-nodes[j][0], dy = nodes[i][1]-nodes[j][1];
      if (Math.hypot(dx, dy) < 160) dots += `<line x1="${nodes[i][0]}" y1="${nodes[i][1]}" x2="${nodes[j][0]}" y2="${nodes[j][1]}" stroke="${TEAL}" stroke-opacity="0.25" stroke-width="1.5"/>`;
    }
  }
  for (const [x, y] of nodes) dots += `<circle cx="${x}" cy="${y}" r="5" fill="${TEAL}" fill-opacity="0.85"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="${NAVY2}"/><stop offset="1" stop-color="${NAVY}"/>
      </linearGradient>
      <radialGradient id="glow" cx="0.8" cy="0.2" r="0.6">
        <stop offset="0" stop-color="${TEAL}" stop-opacity="0.18"/><stop offset="1" stop-color="${TEAL}" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <rect width="${W}" height="${H}" fill="url(#bg)"/>
    <rect width="${W}" height="${H}" fill="url(#glow)"/>
    <g opacity="0.6">${dots}</g>
    <g stroke="${TEAL}" stroke-opacity="0.10" fill="none" stroke-width="1.5">
      <path d="M0,${H} Q${W*0.4},${H*0.6} ${W},${H*0.3}"/>
      <path d="M0,${H+40} Q${W*0.5},${H*0.7} ${W},${H*0.45}"/>
    </g>
  </svg>`;
}

function overlaySvg() {
  const headLines = wrap(stat, 24);
  const baseY = H - 210;
  const tspans = headLines.map((ln, i) => `<tspan x="70" dy="${i === 0 ? 0 : 62}">${esc(ln)}</tspan>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" font-family="Arial, Helvetica, sans-serif">
    <defs>
      <linearGradient id="scrim" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.78"/>
      </linearGradient>
    </defs>
    <rect x="0" y="${H-360}" width="${W}" height="360" fill="url(#scrim)"/>
    <rect x="70" y="56" width="14" height="40" fill="${TEAL}"/>
    <text x="98" y="80" fill="#ffffff" font-size="24" font-weight="700">${esc(company)}</text>
    <text x="98" y="104" fill="${PURPLE}" font-size="14" font-weight="700" letter-spacing="2">${esc(eyebrow)}</text>
    <text y="${baseY}" fill="#ffffff" font-size="50" font-weight="800">${tspans}</text>
    <text x="70" y="${H-46}" fill="#C7D2E0" font-size="18">${esc(sub)}</text>
  </svg>`;
}

async function main() {
  ensureDir(outDir);
  const hasBase = basePath && fs.existsSync(basePath);
  const base = hasBase
    ? sharp(basePath).resize(W, H, { fit: "cover" })
    : sharp(Buffer.from(backgroundSvg()));
  const png = await base.composite([{ input: Buffer.from(overlaySvg()), top: 0, left: 0 }]).png().toBuffer();
  const out = path.join(outDir, outName);
  fs.writeFileSync(out, png);
  console.log(JSON.stringify({ ok: true, scope, company, base: hasBase ? "higgsfield" : "fallback-designed", stat, wrote: path.relative(paths.data + "/..", out).replace(/\\/g, "/") }));
}

main().catch((e) => { console.error(JSON.stringify({ ok: false, error: e.message })); process.exit(1); });
