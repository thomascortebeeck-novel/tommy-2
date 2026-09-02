/**
 * Admin CLI: upload a venue image → resize to 400/800/1200px WebP → store in
 * GCS → write image_urls + image_blurhash to the venues table.
 *
 * Usage:
 *   npx tsx services/api/src/scripts/venue-image-pipeline.ts \
 *     --venue-key a_paint --table activity --source ./paint.jpg
 *
 *   npx tsx services/api/src/scripts/venue-image-pipeline.ts \
 *     --venue-key r_bistro --table restaurant \
 *     --source https://example.com/bistro.jpg
 *
 * Env vars (from services/api/.env):
 *   DATABASE_URL  — Postgres connection string
 *   GCS_BUCKET    — GCS bucket name (default: novel-dev-assets)
 *   GOOGLE_APPLICATION_CREDENTIALS — path to service-account key (optional when running on GCP)
 */
import "dotenv/config";
import { readFileSync } from "fs";
import { notifySlack } from "../lib/notifySlack.js";
import { resizeToWebP, computeBlurhash, type ImageUrls } from "../lib/image.js";
import { query } from "@novel/db";
import { Storage } from "@google-cloud/storage";

const BUCKET = process.env.GCS_BUCKET ?? "novel-dev-assets";

function parseArgs(): { venueKey: string; table: "activity" | "restaurant"; source: string } {
  const args = process.argv.slice(2);
  const get = (flag: string) => {
    const i = args.indexOf(flag);
    return i !== -1 ? args[i + 1] : undefined;
  };
  const venueKey = get("--venue-key");
  const table = get("--table") as "activity" | "restaurant" | undefined;
  const source = get("--source");
  if (!venueKey || !table || !source) {
    console.error("Usage: --venue-key <key> --table <activity|restaurant> --source <url-or-path>");
    process.exit(1);
  }
  if (table !== "activity" && table !== "restaurant") {
    console.error('--table must be "activity" or "restaurant"');
    process.exit(1);
  }
  return { venueKey, table, source };
}

async function fetchInput(source: string): Promise<Buffer> {
  if (source.startsWith("http://") || source.startsWith("https://")) {
    const res = await fetch(source);
    if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${source}`);
    return Buffer.from(await res.arrayBuffer());
  }
  return readFileSync(source);
}

async function uploadToGcs(buffer: Buffer, destPath: string): Promise<string> {
  const storage = new Storage();
  const bucket = storage.bucket(BUCKET);
  const file = bucket.file(destPath);
  await file.save(buffer, { contentType: "image/webp", resumable: false });
  return `https://storage.googleapis.com/${BUCKET}/${destPath}`;
}

async function run(): Promise<void> {
  const { venueKey, table, source } = parseArgs();
  console.log(`[venue-image-pipeline] venue=${venueKey} table=${table} source=${source}`);

  let inputBuffer: Buffer;
  try {
    inputBuffer = await fetchInput(source);
  } catch (err) {
    await notifySlack("venue-image-pipeline", `Failed to read source: ${source}`, { err: String(err) });
    process.exit(1);
  }

  let resized: Awaited<ReturnType<typeof resizeToWebP>>;
  let blurhash: string;
  try {
    resized = await resizeToWebP(inputBuffer);
    const smallestBuffer = resized[0]?.buffer;
    if (!smallestBuffer) throw new Error("resizeToWebP returned no images");
    blurhash = await computeBlurhash(smallestBuffer); // use 400px for hash
  } catch (err) {
    await notifySlack("venue-image-pipeline", "Image resize/blurhash failed", { venueKey, err: String(err) });
    process.exit(1);
  }

  const imageUrls: ImageUrls = { 400: "", 800: "", 1200: "" };
  try {
    for (const { size, buffer } of resized) {
      const path = `venues/${venueKey}/${size}w.webp`;
      imageUrls[size] = await uploadToGcs(buffer, path);
      console.log(`  uploaded ${size}w → ${imageUrls[size]}`);
    }
  } catch (err) {
    await notifySlack("venue-image-pipeline", "GCS upload failed", { venueKey, err: String(err) });
    process.exit(1);
  }

  try {
    let rowCount = 0;
    if (table === "activity") {
      const result = await query(
        `UPDATE activities
           SET image_blurhash = $1,
               image_urls     = $2::jsonb
         WHERE venue_key = $3
         RETURNING activity_id`,
        [blurhash, JSON.stringify(imageUrls), venueKey]
      );
      rowCount = result.rowCount ?? 0;
    } else {
      const result = await query(
        `UPDATE restaurants
           SET image_blurhash = $1,
               image_urls     = $2::jsonb
         WHERE venue_key = $3
         RETURNING restaurant_id`,
        [blurhash, JSON.stringify(imageUrls), venueKey]
      );
      rowCount = result.rowCount ?? 0;
    }
    if (rowCount === 0) {
      throw new Error(`No ${table} row found with venue_key='${venueKey}'`);
    }
    console.log(`[venue-image-pipeline] done — ${table} venue_key=${venueKey} blurhash=${blurhash}`);
  } catch (err) {
    await notifySlack("venue-image-pipeline", "DB write failed", { venueKey, table, err: String(err) });
    process.exit(1);
  }

  process.exit(0);
}

run().catch((err) => {
  console.error("[venue-image-pipeline] unexpected error:", err);
  process.exit(1);
});
