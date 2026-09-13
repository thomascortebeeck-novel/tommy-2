/**
 * Admin discovery-jobs queue (Phase 6, 2026-07-27).
 *
 * POST  /admin/discovery-jobs        — enqueue a discovery run ({ kind, count?, city? })
 * GET   /admin/discovery-jobs         — list (paginated, ?status=&kind=) — admin history + routine polling
 * PATCH /admin/discovery-jobs/:id     — routine sets running/done/failed + result
 *
 * The app only enqueues. A scheduled Claude routine drains 'pending' jobs, runs
 * the partner-discovery skill, POSTs finds to /admin/suggestions, then PATCHes
 * the job. Nothing here runs the skill in-process.
 *
 * HARD RAIL: zero DELETE SQL. All bodies Zod-validated.
 */
import { Router, type IRouter } from "express";
import { query } from "@novel/db";
import type { AppDeps } from "../app.js";
import { serviceOrAdmin, type AuthRequest } from "./middleware.js";
import { notifySlack } from "../lib/notifySlack.js";
import { DiscoveryJobCreate, DiscoveryJobUpdate, type DiscoveryJobStatus } from "@novel/shared";

function parsePage(raw: unknown): { page: number; limit: number; offset: number } {
  const page = Math.max(1, parseInt(String(raw ?? "1"), 10) || 1);
  const limit = 20;
  return { page, limit, offset: (page - 1) * limit };
}

// Terminal states can't transition again; a routine may only advance a live job.
const JOB_TRANSITIONS: Record<DiscoveryJobStatus, DiscoveryJobStatus[]> = {
  pending: ["running", "done", "failed"],
  running: ["done", "failed"],
  done: [],
  failed: [],
};

export function discoveryJobsRouter(deps: AppDeps): IRouter {
  const router = Router();
  // Reachable by human admins OR the scoped discovery service token. Applied PER-ROUTE
  // (not router.use) so this router only handles its own paths and lets other /admin
  // requests fall through — and so it must be mounted BEFORE the blanket-requireAuth
  // admin routers (see app.ts) or they'd 401 the service token first.
  const gate = serviceOrAdmin(deps);

  // POST /admin/discovery-jobs
  router.post("/discovery-jobs", gate, async (req, res, next) => {
    const parsed = DiscoveryJobCreate.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(422).json({ error: "validation", issues: parsed.error.issues });
      return;
    }
    const d = parsed.data;
    const requestedBy = d.trigger === "cron" ? null : ((req as AuthRequest).uid ?? null);
    try {
      // One in-flight job per kind: don't let a double-click (or the cron racing a
      // manual click) stack duplicate runs.
      const active = await query<{ job_id: number }>(
        `SELECT job_id FROM discovery_jobs
          WHERE kind = $1 AND status IN ('pending','running') LIMIT 1`,
        [d.kind],
      );
      if ((active.rowCount ?? 0) > 0) {
        res.status(409).json({ error: "job_in_flight", kind: d.kind, jobId: active.rows[0]!.job_id });
        return;
      }
      const row = await query<{ job_id: number; kind: string; count: number; status: string }>(
        `INSERT INTO discovery_jobs (kind, count, city, trigger, requested_by)
         VALUES ($1,$2,$3,$4,$5)
         RETURNING job_id, kind, count, city, status, trigger, created_at`,
        [d.kind, d.count, d.city, d.trigger, requestedBy],
      );
      void notifySlack("admin/discovery-jobs", "discovery job enqueued", {
        jobId: row.rows[0]!.job_id, kind: d.kind, count: d.count, trigger: d.trigger,
      });
      res.status(201).json({ job: row.rows[0] });
    } catch (err) {
      next(err);
    }
  });

  // GET /admin/discovery-jobs?status=&kind=&page=
  router.get("/discovery-jobs", gate, async (req, res, next) => {
    const status = typeof req.query["status"] === "string" ? req.query["status"] : "";
    const kind = typeof req.query["kind"] === "string" ? req.query["kind"] : "";
    const { page, limit, offset } = parsePage(req.query["page"]);
    try {
      const countRow = await query<{ total: string }>(
        `SELECT count(*) AS total FROM discovery_jobs
          WHERE ($1 = '' OR status = $1) AND ($2 = '' OR kind = $2)`,
        [status, kind],
      );
      const listRow = await query(
        `SELECT job_id, kind, count, city, status, trigger, requested_by, result,
                created_at, started_at, finished_at
           FROM discovery_jobs
          WHERE ($1 = '' OR status = $1) AND ($2 = '' OR kind = $2)
          ORDER BY created_at DESC
          LIMIT $3 OFFSET $4`,
        [status, kind, limit, offset],
      );
      res.json({
        jobs: listRow.rows,
        total: parseInt(countRow.rows[0]?.total ?? "0", 10),
        page, limit,
      });
    } catch (err) {
      next(err);
    }
  });

  // PATCH /admin/discovery-jobs/:id
  router.patch("/discovery-jobs/:id", gate, async (req, res, next) => {
    const id = parseInt(req.params["id"] ?? "", 10);
    if (isNaN(id)) { res.status(400).json({ error: "invalid_id" }); return; }

    const parsed = DiscoveryJobUpdate.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(422).json({ error: "validation", issues: parsed.error.issues });
      return;
    }
    const d = parsed.data;
    try {
      const cur = await query<{ status: DiscoveryJobStatus }>(
        `SELECT status FROM discovery_jobs WHERE job_id = $1`, [id],
      );
      if ((cur.rowCount ?? 0) === 0) { res.status(404).json({ error: "not_found" }); return; }
      const from = cur.rows[0]!.status;
      if (!JOB_TRANSITIONS[from].includes(d.status)) {
        res.status(409).json({ error: "illegal_transition", from, to: d.status });
        return;
      }

      // started_at stamps on first move to running; finished_at on a terminal state.
      const startedClause = d.status === "running" ? ", started_at = now()" : "";
      const finishedClause = d.status === "done" || d.status === "failed" ? ", finished_at = now()" : "";
      const resultValue = d.result === undefined ? null : JSON.stringify(d.result);
      // Only literal clause fragments concatenated — no user data interpolated (§15.4 safe).
      const updateSql =
        "UPDATE discovery_jobs SET status = $2, result = COALESCE($3::jsonb, result)" +
        startedClause + finishedClause +
        " WHERE job_id = $1 RETURNING job_id, status, result, started_at, finished_at";
      const row = await query<{ job_id: number; status: string }>(updateSql, [id, d.status, resultValue]);
      res.json({ job: row.rows[0] });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
