/**
 * Flows v2 Phase 3 — admin media upload (spec §5).
 *
 * POST /admin/media — raw body upload (image/jpeg, image/png, video/mp4;
 * GIFs arrive as MP4). WhatsApp size caps enforced; sha256 dedupe returns the
 * existing asset instead of storing twice. The web app never touches storage
 * directly — no client keys.
 */
import { createHash } from "node:crypto";
import express, { Router, type IRouter } from "express";
import { query } from "@novel/db";
import type { AppDeps } from "../app.js";
import { requireAuth, requireAdmin } from "./middleware.js";
import { createMediaStorage, MEDIA_LIMITS, type MediaStorage } from "../lib/mediaStorage.js";

export function mediaRouter(deps: AppDeps, storage: MediaStorage = createMediaStorage()): IRouter {
  const router = Router();
  router.use(requireAuth(deps));
  router.use(requireAdmin(deps));

  router.post(
    "/media",
    express.raw({ type: ["image/jpeg", "image/png", "video/mp4"], limit: "17mb" }),
    async (req, res, next) => {
      try {
        const mime = (req.headers["content-type"] ?? "").split(";")[0]!.trim();
        const limit = MEDIA_LIMITS[mime];
        if (!limit) {
          res.status(415).json({ error: "unsupported_media_type", allowed: Object.keys(MEDIA_LIMITS) });
          return;
        }
        const buf = req.body as Buffer;
        if (!Buffer.isBuffer(buf) || buf.length === 0) {
          res.status(422).json({ error: "empty_body" });
          return;
        }
        if (buf.length > limit) {
          res.status(413).json({ error: "too_large", limitBytes: limit });
          return;
        }

        const sha256 = createHash("sha256").update(buf).digest("hex");
        const { rows: existing } = await query<{ id: string; url: string; mime: string; bytes: number }>(
          `SELECT id, url, mime, bytes FROM media_assets WHERE sha256 = $1 LIMIT 1`,
          [sha256],
        );
        if (existing[0]) {
          res.json({ asset: existing[0], deduped: true });
          return;
        }

        const stored = await storage.save(buf, mime);
        // created_by stays NULL: auth carries the firebase uid, not a DB
        // user_id — admin attribution can join on audit logs if ever needed.
        const { rows } = await query<{ id: string }>(
          `INSERT INTO media_assets (url, storage_path, mime, bytes, sha256)
           VALUES ($1, $2, $3, $4, $5)
           RETURNING id`,
          [stored.url, stored.storagePath, mime, buf.length, sha256],
        );
        res.status(201).json({
          asset: { id: rows[0]!.id, url: stored.url, mime, bytes: buf.length },
          deduped: false,
        });
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
