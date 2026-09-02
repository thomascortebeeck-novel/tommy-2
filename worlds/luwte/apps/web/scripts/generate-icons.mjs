// Rasterises the PWA icon set from the two source SVGs in apps/web/public/.
//
// Why committed PNGs rather than a build-time step: these seven files change
// only when someone edits the mark itself, which is rare and deliberate.
// Regenerating vector -> raster on every `pnpm build` buys nothing and adds
// a step (a native sharp binary) that can fail silently in CI and ship a
// manifest pointing at files that were never written. Run this script by
// hand after editing icon.svg or icon-maskable.svg, commit the output like
// any other asset, and apps/web/src/pwa-icons.test.ts holds the result to
// account so a stale or missing PNG fails `pnpm verify` instead of shipping.
//
// Run: node apps/web/scripts/generate-icons.mjs   (from anywhere; paths are
// resolved from this file's location, not the caller's cwd).
import { mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const publicDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');

async function render(srcSvg, outPng, size, { flatten } = {}) {
  let pipeline = sharp(join(publicDir, srcSvg)).resize(size, size);
  if (flatten) {
    // apple-touch-icon must carry no transparency at all — iOS fills any
    // transparent pixel with solid black rather than leaving it see-through.
    // icon-maskable.svg is already full-bleed, so this is a defensive no-op
    // in the common case and a real fix if that ever stops being true.
    pipeline = pipeline.flatten({ background: '#131A19' });
  }
  const out = join(publicDir, outPng);
  await pipeline.png().toFile(out);
  console.log(`wrote ${outPng} (${size}x${size})`);
}

await mkdir(publicDir, { recursive: true });

// purpose: "any" — shown as-drawn (its own rounded corners, transparent
// margin), used for favicons, task switcher, splash background.
await render('icon.svg', 'icon-192.png', 192);
await render('icon.svg', 'icon-512.png', 512);

// purpose: "maskable" — full-bleed, safe-zone-checked (see icon-maskable.svg
// and pwa-icons.test.ts). Android crops this to whichever shape the
// launcher uses.
await render('icon-maskable.svg', 'icon-maskable-192.png', 192);
await render('icon-maskable.svg', 'icon-maskable-512.png', 512);

// Apple's home-screen icon. No SVG support, 180x180 is the current largest
// size iOS actually asks for, and it must be fully opaque — same source as
// the maskable icon for the same reason (full-bleed, let the OS round the
// corners itself).
await render('icon-maskable.svg', 'apple-touch-icon.png', 180, { flatten: true });
