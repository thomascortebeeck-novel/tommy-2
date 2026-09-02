/**
 * Flows v2 Phase 3: media storage adapter (local disk variant + selection).
 */
import { describe, it, expect } from "vitest";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  LocalDiskStorage,
  FirebaseStorage,
  createMediaStorage,
  extForMime,
  MEDIA_LIMITS,
} from "../lib/mediaStorage.js";

describe("mediaStorage", () => {
  it("extForMime maps the three allowed types (GIF arrives as MP4)", () => {
    expect(extForMime("image/jpeg")).toBe("jpg");
    expect(extForMime("image/png")).toBe("png");
    expect(extForMime("video/mp4")).toBe("mp4");
  });

  it("MEDIA_LIMITS enforce the WhatsApp caps (5MB image, 16MB video)", () => {
    expect(MEDIA_LIMITS["image/jpeg"]).toBe(5 * 1024 * 1024);
    expect(MEDIA_LIMITS["video/mp4"]).toBe(16 * 1024 * 1024);
  });

  it("LocalDiskStorage writes under yyyy-mm and returns a /media URL", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "novel-media-"));
    const storage = new LocalDiskStorage(root);
    const saved = await storage.save(Buffer.from("fake-jpeg"), "image/jpeg");

    expect(saved.url).toMatch(/^\/media\/\d{4}-\d{2}\/[0-9a-f-]{36}\.jpg$/);
    expect(saved.storagePath).toMatch(/^\d{4}-\d{2}\/[0-9a-f-]{36}\.jpg$/);
    const onDisk = await readFile(path.join(root, saved.storagePath));
    expect(onDisk.toString()).toBe("fake-jpeg");
  });

  it("createMediaStorage picks Firebase only when the bucket is configured", () => {
    expect(createMediaStorage({}) instanceof LocalDiskStorage).toBe(true);
    expect(
      createMediaStorage({ FIREBASE_STORAGE_BUCKET: "novel-experience-media" }) instanceof FirebaseStorage,
    ).toBe(true);
  });
});
