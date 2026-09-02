import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { APPLE_TOUCH_ICON, PWA_ICONS } from './pwa-icons';

/**
 * noUncheckedIndexedAccess (tsconfig.base.json) makes every buffer/array
 * read `T | undefined`, correctly — but every index used below is derived
 * from that same buffer's own measured width/height/channels, so it is
 * always in range. This says so once instead of asserting it at each read.
 */
function byteAt(data: Uint8Array | Buffer, index: number): number {
  const value = data[index];
  if (value === undefined) {
    throw new Error(`pixel buffer index ${index} out of range (length ${data.length})`);
  }
  return value;
}

/**
 * A manifest pointing at an icon that does not exist is a worse failure
 * than the one this whole fix addresses — Chrome installs are refused
 * silently either way, but a missing file is invisible until somebody
 * actually tries. Same spirit as fallback.test.ts: read the real files
 * rather than trust that generate-icons.mjs was run and its output
 * committed.
 */
const publicDir = join(__dirname, '..', 'public');

describe('the PWA icons the manifest declares are real files, not promises', () => {
  it.each(PWA_ICONS)(
    '$file exists and is exactly $size x $size',
    async ({ file, size }) => {
      const path = join(publicDir, file);
      expect(existsSync(path), `${file} is missing from apps/web/public`).toBe(true);
      const meta = await sharp(path).metadata();
      expect(meta.width, `${file} width`).toBe(size);
      expect(meta.height, `${file} height`).toBe(size);
    },
  );

  it('apple-touch-icon.png exists, is 180x180, and carries no transparency', async () => {
    const path = join(publicDir, APPLE_TOUCH_ICON.file);
    expect(existsSync(path), `${APPLE_TOUCH_ICON.file} is missing`).toBe(true);
    const meta = await sharp(path).metadata();
    expect(meta.width).toBe(APPLE_TOUCH_ICON.size);
    expect(meta.height).toBe(APPLE_TOUCH_ICON.size);
    // iOS fills any transparent pixel with solid black rather than leaving
    // it see-through, so a file that can even carry transparency is
    // already wrong, before a single pixel is inspected.
    expect(meta.hasAlpha, `${APPLE_TOUCH_ICON.file} must have no alpha channel`).toBe(false);
  });

  it('every maskable icon is full-bleed at all four corners', async () => {
    for (const icon of PWA_ICONS.filter((entry) => entry.purpose === 'maskable')) {
      const path = join(publicDir, icon.file);
      const { data, info } = await sharp(path)
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      const corners: Array<[number, number]> = [
        [0, 0],
        [info.width - 1, 0],
        [0, info.height - 1],
        [info.width - 1, info.height - 1],
      ];
      for (const [x, y] of corners) {
        const alpha = byteAt(data, (y * info.width + x) * info.channels + 3);
        expect(alpha, `${icon.file} corner (${x},${y}) is not opaque — a mask would reveal it`).toBe(
          255,
        );
      }
    }
  });

  it('index.html points apple-touch-icon at a PNG that exists, not an SVG', () => {
    const html = readFileSync(join(__dirname, '..', 'index.html'), 'utf8');
    const match = html.match(/rel="apple-touch-icon" href="([^"]+)"/);
    expect(match, 'no apple-touch-icon link in index.html').not.toBeNull();
    const href = match?.[1];
    expect(href, 'apple-touch-icon href capture group missing').toBeDefined();
    if (href === undefined) throw new Error('unreachable — asserted above');
    // iOS Safari accepts no SVG at all for this link — it silently falls
    // back to a blank or screenshot-derived icon instead.
    expect(href.endsWith('.svg'), `${href} — iOS does not accept SVG here`).toBe(false);
    expect(existsSync(join(publicDir, href.replace(/^\//, ''))), `${href} does not exist`).toBe(
      true,
    );
  });
});

describe('the maskable windline stays inside the safe zone', () => {
  it('every foreground pixel sits within the safe-zone circle', async () => {
    // web.dev/articles/maskable-icon: the safe zone a launcher's mask is
    // guaranteed not to crop is a centred circle whose diameter is 80% of
    // the icon's minimum dimension — radius 40%.
    const size = 512; // matches icon-maskable.svg's own viewBox, so this is
    // a 1x render rather than an up- or downscale.
    const path = join(publicDir, 'icon-maskable.svg');
    const { data, info } = await sharp(path)
      .resize(size, size)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    // The background fills every pixel (that is the whole point of the
    // maskable variant), so foreground is found by diffing against it
    // rather than by re-parsing the path's own coordinates — this stays
    // correct even if the artwork changes shape entirely.
    const bg = { r: 0x13, g: 0x1a, b: 0x19 };
    let minX = size;
    let minY = size;
    let maxX = 0;
    let maxY = 0;
    let foundForeground = false;
    for (let y = 0; y < info.height; y++) {
      for (let x = 0; x < info.width; x++) {
        const i = (y * info.width + x) * info.channels;
        const dr = Math.abs(byteAt(data, i) - bg.r);
        const dg = Math.abs(byteAt(data, i + 1) - bg.g);
        const db = Math.abs(byteAt(data, i + 2) - bg.b);
        if (dr > 8 || dg > 8 || db > 8) {
          foundForeground = true;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    expect(foundForeground, 'no foreground pixels found against the background colour').toBe(
      true,
    );

    const center = size / 2;
    const safeRadius = size * 0.4;
    const corners: Array<[number, number]> = [
      [minX, minY],
      [maxX, minY],
      [minX, maxY],
      [maxX, maxY],
    ];
    for (const [x, y] of corners) {
      const distance = Math.hypot(x - center, y - center);
      expect(
        distance,
        `foreground reaches (${x},${y}), ${distance.toFixed(1)}px from centre — outside the ${safeRadius}px safe-zone radius`,
      ).toBeLessThanOrEqual(safeRadius);
    }
  });
});
