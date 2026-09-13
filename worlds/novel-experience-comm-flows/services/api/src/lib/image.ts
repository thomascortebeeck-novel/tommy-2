/**
 * Venue image utilities: WebP resize and blurhash generation.
 * Uses dynamic imports so sharp (native addon) is only loaded at runtime —
 * unit tests mock it at the module level via vi.mock('sharp').
 */

export const IMAGE_SIZES = [400, 800, 1200] as const;
export type ImageSize = (typeof IMAGE_SIZES)[number];

export interface ResizedImage {
  size: ImageSize;
  buffer: Buffer;
}

export interface ImageUrls {
  400: string;
  800: string;
  1200: string;
}

/** Resizes the input buffer to each IMAGE_SIZES width as WebP (quality 85). */
export async function resizeToWebP(input: Buffer): Promise<ResizedImage[]> {
  const { default: sharp } = await import("sharp");
  const results: ResizedImage[] = [];
  for (const size of IMAGE_SIZES) {
    const buffer = await sharp(input)
      .resize(size, null, { withoutEnlargement: true, fit: "inside" })
      .webp({ quality: 85 })
      .toBuffer();
    results.push({ size, buffer });
  }
  return results;
}

/**
 * Computes a blurhash string from an image buffer.
 * Downscales to ≤32×32 via sharp before encoding (x=4, y=3 components).
 */
export async function computeBlurhash(buffer: Buffer): Promise<string> {
  const { default: sharp } = await import("sharp");
  const { encode } = await import("blurhash");
  const { data, info } = await sharp(buffer)
    .resize(32, 32, { fit: "inside" })
    .raw()
    .ensureAlpha()
    .toBuffer({ resolveWithObject: true });
  return encode(new Uint8ClampedArray(data), info.width, info.height, 4, 3);
}
