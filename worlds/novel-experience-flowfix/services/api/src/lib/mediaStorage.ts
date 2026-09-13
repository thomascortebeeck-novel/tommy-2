/**
 * Flows v2 Phase 3 — media storage adapter (spec §5).
 *
 * Admin-uploaded flow media (image/video/GIF-as-MP4) lands in Firebase
 * Storage in production (`{env}/whatsapp/flow-assets/{yyyy-mm}/{uuid}.{ext}`)
 * or on local disk in dev (no credentials needed to boot). The web app never
 * talks to storage directly — everything goes through POST /admin/media.
 */
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

export interface StoredMedia {
  url: string;
  storagePath: string;
}

/** Storage folder families. flow-assets keeps its yyyy-mm subfolders (bucket
 *  browsability for admin media); avatars are flat uuid names — unguessable
 *  by design, one URL per upload (spec G3, 2026-07-23). */
export type MediaFolder = "flow-assets" | "avatars";

export interface MediaStorage {
  save(buf: Buffer, mime: string, folder?: MediaFolder): Promise<StoredMedia>;
}

/** WhatsApp Cloud API media constraints (enforced at upload). */
export const MEDIA_LIMITS: Record<string, number> = {
  "image/jpeg": 5 * 1024 * 1024,
  "image/png": 5 * 1024 * 1024,
  // GIFs are uploaded/sent as looping MP4 — WhatsApp has no native GIF type.
  "video/mp4": 16 * 1024 * 1024,
};

export function extForMime(mime: string): string {
  switch (mime) {
    case "image/jpeg":
      return "jpg";
    case "image/png":
      return "png";
    case "video/mp4":
      return "mp4";
    default:
      return "bin";
  }
}

/** yyyy-mm folder keeps bucket listings browsable; uuid filenames mean
 *  renames never break URLs — media_assets is the source of truth. */
function monthFolder(now = new Date()): string {
  return now.toISOString().slice(0, 7);
}

/** Dev/local: writes under services/api/uploads, served by express.static
 *  at /media (see app.ts). */
export class LocalDiskStorage implements MediaStorage {
  constructor(
    private readonly rootDir: string,
    private readonly publicBase = "/media",
  ) {}

  async save(buf: Buffer, mime: string, folder: MediaFolder = "flow-assets"): Promise<StoredMedia> {
    const sub = folder === "avatars" ? "avatars" : monthFolder();
    const file = `${randomUUID()}.${extForMime(mime)}`;
    const dir = path.join(this.rootDir, sub);
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, file), buf);
    return {
      url: `${this.publicBase}/${sub}/${file}`,
      storagePath: `${sub}/${file}`,
    };
  }
}

/** Prod: Firebase Storage (GCS bucket). Lazy import so dev boots without
 *  credentials; bucket name comes from FIREBASE_STORAGE_BUCKET. */
export class FirebaseStorage implements MediaStorage {
  constructor(
    private readonly bucketName: string,
    private readonly envPrefix: string,
  ) {}

  async save(buf: Buffer, mime: string, folder: MediaFolder = "flow-assets"): Promise<StoredMedia> {
    const { Storage } = await import("@google-cloud/storage");
    const storage = new Storage();
    const bucket = storage.bucket(this.bucketName);
    const storagePath =
      folder === "avatars"
        ? `${this.envPrefix}/avatars/${randomUUID()}.${extForMime(mime)}`
        : `${this.envPrefix}/whatsapp/flow-assets/${monthFolder()}/${randomUUID()}.${extForMime(mime)}`;
    const file = bucket.file(storagePath);
    await file.save(buf, { contentType: mime, resumable: false });
    await file.makePublic();
    return {
      url: `https://storage.googleapis.com/${this.bucketName}/${storagePath}`,
      storagePath,
    };
  }
}

/** Firebase when FIREBASE_STORAGE_BUCKET is configured, local disk otherwise. */
export function createMediaStorage(
  env: Record<string, string | undefined> = process.env,
  localRoot = path.resolve(process.cwd(), "uploads"),
): MediaStorage {
  const bucket = env["FIREBASE_STORAGE_BUCKET"];
  if (bucket) {
    return new FirebaseStorage(bucket, env["NODE_ENV"] === "production" ? "prod" : "dev");
  }
  return new LocalDiskStorage(localRoot);
}
