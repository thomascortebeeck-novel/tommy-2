/**
 * Generates the mystery-safe "vibe" card art (apps/web/public/vibes/*.svg).
 *
 * Each vibe is one atmospheric 3:4 scene: a brand violet→magenta gradient, a couple
 * of soft radial glows for depth, and a low-opacity line-art motif of the category —
 * evocative of the vibe, never a specific venue. Used as the card background behind
 * the legibility scrim on the landing swim-lanes and the genre card-fan.
 *
 * Regenerate:  node apps/web/scripts/gen-vibe-art.mjs
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const OUT = resolve(dirname(fileURLToPath(import.meta.url)), "../public/vibes");

// Each vibe: gradient stops (violet→magenta family), two glow positions, and a motif.
const VIBES = {
  arty: {
    grad: ["#7c3aed", "#ec4899"],
    motif: `
      <ellipse cx="150" cy="150" rx="66" ry="52"/>
      <circle cx="126" cy="132" r="9"/><circle cx="168" cy="128" r="9"/>
      <circle cx="184" cy="158" r="9"/><circle cx="132" cy="170" r="9"/>
      <path d="M196 210 l44 -44 M188 202 l16 16" stroke-width="7"/>`,
  },
  water: {
    grad: ["#4c1d95", "#7c3aed"],
    motif: `
      <path d="M60 150c20-16 40-16 60 0s40 16 60 0 40-16 60 0" fill="none" stroke-width="5"/>
      <path d="M60 182c20-16 40-16 60 0s40 16 60 0 40-16 60 0" fill="none" stroke-width="5"/>
      <path d="M60 214c20-16 40-16 60 0s40 16 60 0 40-16 60 0" fill="none" stroke-width="5"/>
      <path d="M210 96a34 34 0 1 0 22 44 26 26 0 1 1 -22 -44Z"/>`,
  },
  calm: {
    grad: ["#8b5cf6", "#d8b4fe"],
    motif: `
      <path d="M150 230V120" fill="none" stroke-width="5"/>
      <path d="M150 150c-6-34-40-46-64-42 0 30 30 52 64 42Z"/>
      <path d="M150 186c6-30 36-40 58-36 0 26 -26 46 -58 36Z"/>`,
  },
  play: {
    grad: ["#a855f7", "#ec4899"],
    motif: `
      <circle cx="150" cy="158" r="64" fill="none" stroke-width="6"/>
      <circle cx="150" cy="158" r="40" fill="none" stroke-width="6"/>
      <circle cx="150" cy="158" r="12"/>
      <circle cx="236" cy="92" r="6"/><circle cx="70" cy="110" r="5"/><circle cx="92" cy="226" r="5"/>`,
  },
  night: {
    grad: ["#3b0764", "#7c3aed"],
    motif: `
      <g>
        <rect x="86" y="150" width="20" height="80"/><rect x="112" y="120" width="22" height="110"/>
        <rect x="140" y="164" width="18" height="66"/><rect x="164" y="104" width="24" height="126"/>
        <rect x="194" y="146" width="20" height="84"/>
      </g>
      <circle cx="210" cy="86" r="7"/><circle cx="96" cy="94" r="4"/><circle cx="150" cy="80" r="4"/>`,
  },
  candlelit: {
    grad: ["#db2777", "#7c3aed"],
    motif: `
      <rect x="138" y="150" width="24" height="86" rx="4"/>
      <path d="M150 108c14 14 14 30 0 40-14-10-14-26 0-40Z"/>
      <circle cx="150" cy="140" r="46" fill="none" stroke-width="3" opacity="0.6"/>`,
  },
  bold: {
    grad: ["#ec4899", "#9333ea"],
    motif: `
      <path d="M150 96c30 26 44 58 30 92-12 30-48 40-70 20-20-18-16-52 10-70-2 22 8 34 22 34 16 0 22-16 8-42Z"/>
      <circle cx="104" cy="120" r="5"/><circle cx="206" cy="150" r="5"/><circle cx="120" cy="220" r="5"/>`,
  },
  wine: {
    grad: ["#7c3aed", "#c026d3"],
    motif: `
      <g fill="none" stroke-width="5">
        <path d="M104 110h44c0 30-14 46-22 46s-22-16-22-46Z"/><path d="M126 156v54"/><path d="M108 214h36"/>
        <path d="M158 110h44c0 30-14 46-22 46s-22-16-22-46Z"/><path d="M180 156v54"/><path d="M162 214h36"/>
      </g>
      <circle cx="96" cy="92" r="5" stroke="none"/><circle cx="214" cy="98" r="4" stroke="none"/>`,
  },
  cosy: {
    grad: ["#9333ea", "#f472b6"],
    motif: `
      <path d="M96 168h108a54 54 0 0 1 -108 0Z"/>
      <path d="M96 168h108" fill="none" stroke-width="5"/>
      <g fill="none" stroke-width="5" opacity="0.75">
        <path d="M130 132c-8-10 8-18 0-30"/><path d="M150 128c-8-10 8-18 0-30"/><path d="M170 132c-8-10 8-18 0-30"/>
      </g>`,
  },
  dining: {
    grad: ["#a855f7", "#7c3aed"],
    motif: `
      <circle cx="150" cy="158" r="58" fill="none" stroke-width="5"/>
      <circle cx="150" cy="158" r="34" fill="none" stroke-width="3" opacity="0.6"/>
      <g stroke-width="5" fill="none"><path d="M92 96v56M84 96v22M100 96v22M92 118v34"/><path d="M210 96c-10 4-14 18-14 30s6 18 14 18v38"/></g>`,
  },
  stage: {
    grad: ["#6d28d9", "#db2777"],
    motif: `
      <path d="M96 216V150a54 54 0 0 1 108 0v66" fill="none" stroke-width="6"/>
      <path d="M150 96 118 150h64Z" opacity="0.5"/>
      <circle cx="118" cy="224" r="5"/><circle cx="150" cy="224" r="5"/><circle cx="182" cy="224" r="5"/>`,
  },
};

function svg(key, { grad, motif }) {
  const [a, b] = grad;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 400" preserveAspectRatio="xMidYMid slice" role="img" aria-label="${key} vibe">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/>
    </linearGradient>
    <radialGradient id="glowA" cx="0.28" cy="0.22" r="0.5">
      <stop offset="0" stop-color="#ffffff" stop-opacity="0.28"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="glowB" cx="0.8" cy="0.85" r="0.6">
      <stop offset="0" stop-color="${b}" stop-opacity="0.55"/><stop offset="1" stop-color="${b}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="300" height="400" fill="url(#g)"/>
  <rect width="300" height="400" fill="url(#glowA)"/>
  <rect width="300" height="400" fill="url(#glowB)"/>
  <g fill="#ffffff" stroke="#ffffff" stroke-linecap="round" stroke-linejoin="round" opacity="0.42">
    ${motif.trim()}
  </g>
</svg>`;
}

mkdirSync(OUT, { recursive: true });
let count = 0;
for (const [key, cfg] of Object.entries(VIBES)) {
  writeFileSync(resolve(OUT, `${key}.svg`), svg(key, cfg));
  count += 1;
}
console.log(`wrote ${count} vibe SVGs to ${OUT}`);
