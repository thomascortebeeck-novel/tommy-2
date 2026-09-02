# Partner Pipeline — Phase 1 (Foundations) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the `venue_suggestions` queue table, partner booking-channel fields, and the `/admin/suggestions` API (CRUD + publish) so the discovery/extraction pipeline has a backend to write to and publish from.

**Architecture:** Extend the existing admin API. New idempotent DDL in `schema.sql` (+ mirrored prod migration). New Zod validators + a status-transition module in `@novel/shared`. New `suggestions.ts` Express router mounted at `/admin`, following the exact patterns in `partners.ts` (router factory, `requireAuth`+`requireAdmin`, `buildSet`, `withTransaction`, parameterized SQL, Zod 422). Booking fields wired into the existing partner CRUD. Publish composes existing partner+restaurant/activity inserts in one transaction.

**Tech Stack:** TypeScript, Express, Postgres 15 (`@novel/db` `query`/`withTransaction`), Zod, Vitest + supertest (fully-mocked `@novel/db`, no live PG in unit tests), pnpm workspaces + turbo.

## Global Constraints

- **Append-only / archive-not-delete (§24.2):** zero `DELETE` SQL anywhere. Hide via `active`/`status`, never delete rows.
- **All SQL parameterized** — column names are internal constants only; never interpolate user input (§15.4).
- **Every request body Zod-validated** — validation failure → `422 { error: "validation", issues }`.
- **Schema is idempotent:** base `CREATE TABLE IF NOT EXISTS` + appended `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`. Every `schema.sql` change is mirrored by a dated file in `services/api/src/db/migrations/`.
- **Schema-replay rule:** before any push, double-apply `schema.sql` on a throwaway PG and run `RUN_DB_TESTS=1` — the API unit suite silently skips live DB otherwise.
- **Admin gating:** all routes behind `requireAuth(deps)` + `requireAdmin(deps)` (env `ADMIN_UIDS` allowlist).
- **Dev/local target only** this phase. No prod writes.
- **Lint locally before commit;** run `pnpm --filter @novel/api test` (and `@novel/shared` build) before each commit.

---

### Task 1: Schema — `venue_suggestions` table + partner booking columns

**Files:**
- Modify: `services/api/src/db/schema.sql` (append at end, after line 1828)
- Create: `services/api/src/db/migrations/2026-07-26-venue-suggestions.sql`

**Interfaces:**
- Produces: table `venue_suggestions` and columns `partners.booking_channel`, `partners.booking_channel_details` used by Tasks 3-5.

- [ ] **Step 1: Append DDL to `schema.sql`**

Append exactly this block to the end of `services/api/src/db/schema.sql`:

```sql

-- ============ 2026-07-26: Partner discovery/extraction pipeline ============
-- Mirrors migrations/2026-07-26-venue-suggestions.sql (prod).
-- venue_suggestions = admin review queue for discovered/manual venues.
-- Publishing a suggestion creates the real partners + restaurants/activities
-- rows via the existing admin CRUD, then records published_* ids here.
ALTER TABLE partners ADD COLUMN IF NOT EXISTS booking_channel TEXT
  CHECK (booking_channel IN ('api','web_widget','email','phone','walk_in'));
ALTER TABLE partners ADD COLUMN IF NOT EXISTS booking_channel_details JSONB;

CREATE TABLE IF NOT EXISTS venue_suggestions (
  suggestion_id           BIGSERIAL PRIMARY KEY,
  kind                    TEXT NOT NULL CHECK (kind IN ('restaurant','activity')),
  name                    TEXT NOT NULL,
  city                    TEXT NOT NULL DEFAULT 'Antwerp',
  source_type             TEXT NOT NULL CHECK (source_type IN
                            ('instagram','blog','press','maps','curator','manual')),
  source_url              TEXT,
  dedupe_key              TEXT NOT NULL UNIQUE,
  status                  TEXT NOT NULL DEFAULT 'suggested' CHECK (status IN
                            ('suggested','approved','extracting','needs_review',
                             'published','rejected','archived')),
  bookable_online         BOOLEAN,
  upfront_payment         BOOLEAN,
  booking_channel         TEXT CHECK (booking_channel IN
                            ('api','web_widget','email','phone','walk_in')),
  booking_channel_details JSONB,
  discovery_notes         TEXT,
  extracted_payload       JSONB,
  axis_scores             JSONB,
  reviewer_notes          TEXT,
  published_partner_id    BIGINT REFERENCES partners(partner_id),
  published_restaurant_id BIGINT REFERENCES restaurants(restaurant_id),
  published_activity_id   BIGINT REFERENCES activities(activity_id),
  created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  reviewed_at             TIMESTAMPTZ,
  published_at            TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_venue_suggestions_status ON venue_suggestions(status);
CREATE INDEX IF NOT EXISTS idx_venue_suggestions_kind   ON venue_suggestions(kind);
-- ============ end 2026-07-26 pipeline ============
```

- [ ] **Step 2: Create the mirrored prod migration**

Create `services/api/src/db/migrations/2026-07-26-venue-suggestions.sql` with the **identical** DDL block from Step 1 (drop the leading blank line and the "Mirrors ..." comment; keep the header comment). This file is what an admin applies to prod later.

- [ ] **Step 3: Verify idempotent double-apply on a throwaway PG**

Run (adjust `DATABASE_URL` to a scratch DB):

```bash
cd services/api
psql "$DATABASE_URL" -f src/db/schema.sql
psql "$DATABASE_URL" -f src/db/schema.sql
psql "$DATABASE_URL" -c "\d venue_suggestions"
psql "$DATABASE_URL" -c "\d partners" | grep booking_channel
```

Expected: both applies succeed with no error; `\d venue_suggestions` lists all columns; `partners` shows `booking_channel` + `booking_channel_details`.

- [ ] **Step 4: Commit**

```bash
git add services/api/src/db/schema.sql services/api/src/db/migrations/2026-07-26-venue-suggestions.sql
git commit -m "feat(db): venue_suggestions queue + partner booking-channel columns"
```

---

### Task 2: Shared Zod validators + status-transition module

**Files:**
- Create: `packages/shared/src/suggestion-status.ts`
- Modify: `packages/shared/src/schemas.ts` (add after line 599, the end of the Restaurants CRM block)
- Modify: `packages/shared/src/index.ts` (export the new module — confirm barrel export style there first)
- Test: `packages/shared/src/__tests__/suggestion-status.test.ts`

**Interfaces:**
- Produces:
  - `BookingChannel` (zod enum), `BookingChannelDetails` (zod object), `BOOKING_CHANNELS`
  - `VenueSuggestionCreate`, `VenueSuggestionUpdate`, `VenueSuggestionPublish` (zod) + inferred types
  - `SUGGESTION_STATUSES`, `SUGGESTION_TRANSITIONS`, `assertSuggestionTransition(from,to)`, `suggestionDedupeKey(name,city)`
- Consumes: existing `PartnerCreate`, `RestaurantCreate`, `ActivityCreate` from `schemas.ts`.

- [ ] **Step 1: Write the failing transition test**

Create `packages/shared/src/__tests__/suggestion-status.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import {
  assertSuggestionTransition,
  suggestionDedupeKey,
} from "../suggestion-status.js";

describe("assertSuggestionTransition", () => {
  it("allows suggested -> approved", () => {
    expect(() => assertSuggestionTransition("suggested", "approved")).not.toThrow();
  });
  it("allows approved -> needs_review (extraction writeback)", () => {
    expect(() => assertSuggestionTransition("approved", "needs_review")).not.toThrow();
  });
  it("allows needs_review -> published", () => {
    expect(() => assertSuggestionTransition("needs_review", "published")).not.toThrow();
  });
  it("rejects suggested -> published (must be reviewed)", () => {
    expect(() => assertSuggestionTransition("suggested", "published")).toThrow();
  });
  it("rejects published -> approved", () => {
    expect(() => assertSuggestionTransition("published", "approved")).toThrow();
  });
});

describe("suggestionDedupeKey", () => {
  it("normalizes case, spaces and diacritics with city", () => {
    expect(suggestionDedupeKey("  Péti'do ", "Antwerp"))
      .toBe(suggestionDedupeKey("peti'do", "antwerp"));
  });
  it("differs across cities", () => {
    expect(suggestionDedupeKey("Camino", "Antwerp"))
      .not.toBe(suggestionDedupeKey("Camino", "Ghent"));
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @novel/shared test suggestion-status`
Expected: FAIL — cannot find module `../suggestion-status.js`.

- [ ] **Step 3: Create `suggestion-status.ts`**

```ts
/**
 * Venue-suggestion lifecycle (2026-07-26).
 * Mirrors the booking-status discipline: a fixed status set + a legal-transition
 * map asserted server-side, so the queue can never enter an impossible state.
 */
export const SUGGESTION_STATUSES = [
  "suggested", "approved", "extracting", "needs_review",
  "published", "rejected", "archived",
] as const;
export type SuggestionStatus = (typeof SUGGESTION_STATUSES)[number];

export const SUGGESTION_TRANSITIONS: Record<SuggestionStatus, SuggestionStatus[]> = {
  suggested:    ["approved", "rejected", "archived"],
  approved:     ["extracting", "needs_review", "rejected", "archived"],
  extracting:   ["needs_review", "approved", "rejected", "archived"],
  needs_review: ["published", "approved", "rejected", "archived"],
  published:    ["archived"],
  rejected:     ["suggested", "archived"],
  archived:     [],
};

export function assertSuggestionTransition(from: SuggestionStatus, to: SuggestionStatus): void {
  if (from === to) return;
  if (!SUGGESTION_TRANSITIONS[from]?.includes(to)) {
    throw new Error(`illegal_transition:${from}->${to}`);
  }
}

/** Stable idempotency key: lowercased, diacritics stripped, spaces collapsed, + city. */
export function suggestionDedupeKey(name: string, city: string): string {
  const norm = (s: string) =>
    s.normalize("NFD").replace(/[̀-ͯ]/g, "")
      .toLowerCase().trim().replace(/\s+/g, " ");
  return `${norm(name)}::${norm(city)}`;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @novel/shared test suggestion-status`
Expected: PASS (all 7 tests).

- [ ] **Step 5: Add the Zod validators to `schemas.ts`**

Insert after line 599 (end of the `RestaurantUpdate` block), before the WhatsApp flows section:

```ts
/* --------------- Venue discovery/extraction pipeline (2026-07-26) --------------- */

export const BOOKING_CHANNELS = ["api", "web_widget", "email", "phone", "walk_in"] as const;
export const BookingChannel = z.enum(BOOKING_CHANNELS);
export type BookingChannel = z.infer<typeof BookingChannel>;

export const BookingChannelDetails = z.object({
  provider: z.string().max(100).optional(),
  bookingUrl: z.string().url().max(500).optional(),
  apiBase: z.string().url().max(500).optional(),
  reservationEmail: z.string().email().max(200).optional(),
  phone: z.string().max(50).optional(),
  notes: z.string().max(1000).optional(),
}).strict();
export type BookingChannelDetails = z.infer<typeof BookingChannelDetails>;

export const SUGGESTION_KINDS = ["restaurant", "activity"] as const;
export const SUGGESTION_SOURCE_TYPES =
  ["instagram", "blog", "press", "maps", "curator", "manual"] as const;

export const VenueSuggestionCreate = z.object({
  kind: z.enum(SUGGESTION_KINDS),
  name: z.string().min(1).max(200),
  city: z.string().max(100).default("Antwerp"),
  sourceType: z.enum(SUGGESTION_SOURCE_TYPES),
  sourceUrl: z.string().url().max(1000).nullable().optional(),
  bookableOnline: z.boolean().nullable().optional(),
  upfrontPayment: z.boolean().nullable().optional(),
  bookingChannel: BookingChannel.nullable().optional(),
  bookingChannelDetails: BookingChannelDetails.nullable().optional(),
  discoveryNotes: z.string().max(5000).nullable().optional(),
  // discovery inserts 'suggested'; manual-add enters 'approved'.
  status: z.enum(["suggested", "approved"]).default("suggested"),
});
export type VenueSuggestionCreate = z.infer<typeof VenueSuggestionCreate>;

export const AxisScoreEntry = z.object({
  value: z.number().min(-1).max(1),
  confidence: z.number().min(0).max(1),
  rationale: z.string().max(2000),
});
export type AxisScoreEntry = z.infer<typeof AxisScoreEntry>;

export const VenueSuggestionUpdate = z.object({
  status: z.enum(SUGGESTION_STATUSES).optional(),
  reviewerNotes: z.string().max(5000).nullable().optional(),
  bookableOnline: z.boolean().nullable().optional(),
  upfrontPayment: z.boolean().nullable().optional(),
  bookingChannel: BookingChannel.nullable().optional(),
  bookingChannelDetails: BookingChannelDetails.nullable().optional(),
  discoveryNotes: z.string().max(5000).nullable().optional(),
  extractedPayload: z.record(z.string(), z.unknown()).nullable().optional(),
  axisScores: z.record(z.string(), AxisScoreEntry).nullable().optional(),
});
export type VenueSuggestionUpdate = z.infer<typeof VenueSuggestionUpdate>;

export const VenueSuggestionPublish = z.object({
  partner: PartnerCreate,
  restaurant: RestaurantCreate.omit({ partnerId: true }).optional(),
  activity: ActivityCreate.omit({ partnerId: true }).optional(),
}).refine((d) => (d.restaurant ? 1 : 0) + (d.activity ? 1 : 0) === 1, {
  message: "provide exactly one of restaurant|activity",
});
export type VenueSuggestionPublish = z.infer<typeof VenueSuggestionPublish>;
```

Add the `SUGGESTION_STATUSES` import at the top of `schemas.ts` (near the other imports):

```ts
import { SUGGESTION_STATUSES } from "./suggestion-status.js";
```

- [ ] **Step 6: Add booking fields to `PartnerCreate`**

In `schemas.ts`, inside the `PartnerCreate` object (after line 526, the `imageUrl` line), add:

```ts
  bookingChannel: BookingChannel.nullable().optional(),
  bookingChannelDetails: BookingChannelDetails.nullable().optional(),
```

Note: `BookingChannel`/`BookingChannelDetails` are declared **below** `PartnerCreate` in the file. Move the `BOOKING_CHANNELS`/`BookingChannel`/`BookingChannelDetails` declarations to **above** `PartnerCreate` (just after the `MarketingTemplateTestSend` block, before `/* --------------- Partners CRM --------------- */`) so they are defined first. Leave the rest of the pipeline block (suggestion schemas) in place at line 599.

- [ ] **Step 7: Export the new module from the barrel**

Confirm how `packages/shared/src/index.ts` re-exports (`export * from "./schemas.js"` etc.), then add:

```ts
export * from "./suggestion-status.js";
```

(`schemas.js` is already exported, so the new zod schemas need no extra line.)

- [ ] **Step 8: Build shared + run its tests**

Run: `pnpm --filter @novel/shared build && pnpm --filter @novel/shared test`
Expected: build succeeds, all tests pass.

- [ ] **Step 9: Commit**

```bash
git add packages/shared/src/suggestion-status.ts packages/shared/src/schemas.ts packages/shared/src/index.ts packages/shared/src/__tests__/suggestion-status.test.ts
git commit -m "feat(shared): venue-suggestion validators + status transitions + booking channel"
```

---

### Task 3: Wire booking-channel fields into partner CRUD

**Files:**
- Modify: `services/api/src/routes/partners.ts` (GET/:id select ~148-151, POST insert ~199-208, PATCH colMap ~228-240)
- Test: `services/api/src/__tests__/partners.test.ts` (add a describe block)

**Interfaces:**
- Consumes: `PartnerCreate`/`PartnerUpdate` (now with `bookingChannel`, `bookingChannelDetails`).
- Produces: partner rows now persist + return booking channel. Publish (Task 5) relies on the same INSERT column list.

- [ ] **Step 1: Write the failing test**

Add to `services/api/src/__tests__/partners.test.ts`:

```ts
describe("POST /admin/partners booking channel", () => {
  it("persists booking_channel + details", async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ partner_id: 7, company_name: "Camino", active: true, created_at: "2026-07-26T00:00:00Z" }],
      rowCount: 1,
    });
    const res = await request(app).post("/admin/partners").set(adminAuth).send({
      companyName: "Camino",
      bookingChannel: "web_widget",
      bookingChannelDetails: { provider: "zenchef", bookingUrl: "https://bookings.zenchef.com/camino" },
    });
    expect(res.status).toBe(201);
    const sql = mockQuery.mock.calls[0][0] as string;
    expect(sql).toContain("booking_channel");
    const params = mockQuery.mock.calls[0][1] as unknown[];
    expect(params).toContain("web_widget");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @novel/api test partners`
Expected: FAIL — `booking_channel` not in INSERT SQL.

- [ ] **Step 3: Extend the POST insert**

In `partners.ts` POST `/partners`, change the INSERT to include the two columns. Replace the SQL + params (lines ~199-208) with:

```ts
      const result = await query<{ partner_id: number; company_name: string; active: boolean; created_at: string }>(
        `INSERT INTO partners
           (company_name, contact_first, contact_last, phone, whatsapp, email, website, description, webhook_url,
            image_asset_id, image_url, booking_channel, booking_channel_details)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
         RETURNING partner_id, company_name, active, created_at`,
        [d.companyName, d.contactFirst ?? null, d.contactLast ?? null,
         d.phone ?? null, d.whatsapp ?? null, d.email ?? null,
         d.website ?? null, d.description ?? null, d.webhookUrl ?? null,
         d.imageAssetId ?? null, d.imageUrl ?? null,
         d.bookingChannel ?? null,
         d.bookingChannelDetails ? JSON.stringify(d.bookingChannelDetails) : null],
      );
```

- [ ] **Step 4: Extend the PATCH colMap**

In PATCH `/partners/:id`, after the `imageUrl` colMap line (~239) add:

```ts
    if (d.bookingChannel        !== undefined) colMap["booking_channel"]         = d.bookingChannel;
    if (d.bookingChannelDetails !== undefined) colMap["booking_channel_details"] =
      d.bookingChannelDetails === null ? null : JSON.stringify(d.bookingChannelDetails);
```

- [ ] **Step 5: Extend GET /:id select**

In GET `/partners/:id`, add the two columns to the SELECT and the row type. In the SQL (line ~150) append `, booking_channel AS "bookingChannel", booking_channel_details AS "bookingChannelDetails"` to the column list, and add to the row generic:

```ts
        bookingChannel: string | null;
        bookingChannelDetails: Record<string, unknown> | null;
```

- [ ] **Step 6: Run tests to verify they pass**

Run: `pnpm --filter @novel/api test partners`
Expected: PASS (existing + new booking test).

- [ ] **Step 7: Commit**

```bash
git add services/api/src/routes/partners.ts services/api/src/__tests__/partners.test.ts
git commit -m "feat(api): persist partner booking_channel in partner CRUD"
```

---

### Task 4: `suggestions.ts` router — CRUD (create/list/get/patch)

**Files:**
- Create: `services/api/src/routes/suggestions.ts`
- Modify: `services/api/src/app.ts` (import ~line 27-33 area; mount ~line 233)
- Test: `services/api/src/__tests__/suggestions.test.ts`

**Interfaces:**
- Consumes: `VenueSuggestionCreate`, `VenueSuggestionUpdate`, `suggestionDedupeKey`, `assertSuggestionTransition` from `@novel/shared`; `query`, `withTransaction` from `@novel/db`; `requireAuth`/`requireAdmin`; `AppDeps`.
- Produces: `suggestionsRouter(deps)` mounted at `/admin`. Task 5 adds the publish route to this same file.

- [ ] **Step 1: Write the failing tests**

Create `services/api/src/__tests__/suggestions.test.ts`:

```ts
/** Admin venue-suggestions endpoint tests. @novel/db fully mocked. */
import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import { createApp } from "../app.js";

vi.mock("@novel/db", () => ({
  query: vi.fn(),
  withTransaction: vi.fn(),
  getPool: vi.fn(),
  closePool: vi.fn(),
  fixtures: {},
}));
vi.mock("../lib/notifySlack.js", () => ({ notifySlack: vi.fn().mockResolvedValue(undefined) }));
vi.mock("../lib/browseCache.js", () => ({ clearBrowseCache: vi.fn() }));

import { query, withTransaction } from "@novel/db";
const mockQuery = query as ReturnType<typeof vi.fn>;
const mockWithTransaction = withTransaction as ReturnType<typeof vi.fn>;
const mockClient = { query: vi.fn() };

const stubVerify = vi.fn().mockResolvedValue({ uid: "admin-uid" });
const app = createApp({ verifyToken: stubVerify, dispatch: vi.fn(), adminUids: ["admin-uid"] });
const adminAuth = { Authorization: "Bearer tok" };

beforeEach(() => {
  vi.clearAllMocks();
  stubVerify.mockResolvedValue({ uid: "admin-uid" });
  mockWithTransaction.mockImplementation((fn: (c: typeof mockClient) => Promise<unknown>) => fn(mockClient));
});

describe("Auth guard", () => {
  it("401 without token", async () => {
    expect((await request(app).get("/admin/suggestions")).status).toBe(401);
  });
  it("403 when not admin", async () => {
    stubVerify.mockResolvedValue({ uid: "nope" });
    expect((await request(app).get("/admin/suggestions").set(adminAuth)).status).toBe(403);
  });
});

describe("POST /admin/suggestions", () => {
  it("creates one suggestion with a computed dedupe_key", async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ suggestion_id: 1, name: "Camino", kind: "restaurant", status: "suggested" }],
      rowCount: 1,
    });
    const res = await request(app).post("/admin/suggestions").set(adminAuth).send({
      kind: "restaurant", name: "Camino", sourceType: "blog",
      sourceUrl: "https://example.com/best-antwerp",
    });
    expect(res.status).toBe(201);
    expect(res.body.suggestions).toHaveLength(1);
    expect(res.body.created).toBe(1);
    const params = mockQuery.mock.calls[0][1] as unknown[];
    expect(params).toContain("camino::antwerp"); // dedupe_key
  });

  it("reports deduped when ON CONFLICT returns no row", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 }); // insert deduped
    const res = await request(app).post("/admin/suggestions").set(adminAuth).send({
      kind: "restaurant", name: "Camino", sourceType: "manual",
    });
    expect(res.status).toBe(201);
    expect(res.body.created).toBe(0);
    expect(res.body.deduped).toBe(1);
  });

  it("accepts a batch array", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ suggestion_id: 1, name: "A", kind: "restaurant", status: "suggested" }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [{ suggestion_id: 2, name: "B", kind: "activity", status: "suggested" }], rowCount: 1 });
    const res = await request(app).post("/admin/suggestions").set(adminAuth).send([
      { kind: "restaurant", name: "A", sourceType: "press" },
      { kind: "activity", name: "B", sourceType: "press" },
    ]);
    expect(res.status).toBe(201);
    expect(res.body.created).toBe(2);
  });

  it("422 on invalid body", async () => {
    const res = await request(app).post("/admin/suggestions").set(adminAuth).send({ name: "x" });
    expect(res.status).toBe(422);
  });
});

describe("PATCH /admin/suggestions/:id", () => {
  it("rejects an illegal status transition", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ status: "suggested" }], rowCount: 1 }); // current status load
    const res = await request(app).patch("/admin/suggestions/1").set(adminAuth).send({ status: "published" });
    expect(res.status).toBe(409);
  });

  it("approves a suggested row", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ status: "suggested" }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [{ suggestion_id: 1, status: "approved" }], rowCount: 1 });
    const res = await request(app).patch("/admin/suggestions/1").set(adminAuth).send({ status: "approved" });
    expect(res.status).toBe(200);
    expect(res.body.suggestion.status).toBe("approved");
  });

  it("404 when row missing", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 });
    const res = await request(app).patch("/admin/suggestions/999").set(adminAuth).send({ reviewerNotes: "x" });
    expect(res.status).toBe(404);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter @novel/api test suggestions`
Expected: FAIL — cannot find `../routes/suggestions.js` / route 404s.

- [ ] **Step 3: Create `suggestions.ts`**

```ts
/**
 * Admin venue-suggestions queue (2026-07-26).
 *
 * POST  /admin/suggestions          — create one or a batch (discovery + manual-add)
 * GET   /admin/suggestions          — list (paginated, ?status=&kind=)
 * GET   /admin/suggestions/:id      — one suggestion (incl. extracted_payload)
 * PATCH /admin/suggestions/:id      — status transitions + edits + extraction writeback
 * POST  /admin/suggestions/:id/publish — (Task 5) create live rows
 *
 * HARD RAIL: zero DELETE SQL — archive via status. All bodies Zod-validated.
 */
import { Router, type IRouter } from "express";
import { query, withTransaction } from "@novel/db";
import type { AppDeps } from "../app.js";
import { requireAuth, requireAdmin } from "./middleware.js";
import { notifySlack } from "../lib/notifySlack.js";
import {
  VenueSuggestionCreate, VenueSuggestionUpdate,
  suggestionDedupeKey, assertSuggestionTransition,
  type SuggestionStatus,
} from "@novel/shared";

function parsePage(raw: unknown): { page: number; limit: number; offset: number } {
  const page = Math.max(1, parseInt(String(raw ?? "1"), 10) || 1);
  const limit = 20;
  return { page, limit, offset: (page - 1) * limit };
}

export function suggestionsRouter(deps: AppDeps): IRouter {
  const router = Router();
  router.use(requireAuth(deps));
  router.use(requireAdmin(deps));

  // POST /admin/suggestions  (single object OR array)
  router.post("/suggestions", async (req, res, next) => {
    const raw = req.body;
    const items = Array.isArray(raw) ? raw : [raw];
    const parsedAll = items.map((it) => VenueSuggestionCreate.safeParse(it ?? {}));
    const bad = parsedAll.find((p) => !p.success);
    if (bad && !bad.success) {
      res.status(422).json({ error: "validation", issues: bad.error.issues });
      return;
    }

    try {
      const created: unknown[] = [];
      let deduped = 0;
      for (const p of parsedAll) {
        if (!p.success) continue; // unreachable — guarded above
        const d = p.data;
        const dedupeKey = suggestionDedupeKey(d.name, d.city);
        const row = await query<{ suggestion_id: number; name: string; kind: string; status: string }>(
          `INSERT INTO venue_suggestions
             (kind, name, city, source_type, source_url, dedupe_key, status,
              bookable_online, upfront_payment, booking_channel, booking_channel_details, discovery_notes)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
           ON CONFLICT (dedupe_key) DO NOTHING
           RETURNING suggestion_id, name, kind, status`,
          [d.kind, d.name, d.city, d.sourceType, d.sourceUrl ?? null, dedupeKey, d.status,
           d.bookableOnline ?? null, d.upfrontPayment ?? null,
           d.bookingChannel ?? null,
           d.bookingChannelDetails ? JSON.stringify(d.bookingChannelDetails) : null,
           d.discoveryNotes ?? null],
        );
        if ((row.rowCount ?? 0) === 0) { deduped++; continue; }
        created.push(row.rows[0]);
      }
      void notifySlack("admin/suggestions", "venue suggestions ingested", { created: created.length, deduped });
      res.status(201).json({ created: created.length, deduped, suggestions: created });
    } catch (err) {
      next(err);
    }
  });

  // GET /admin/suggestions?status=&kind=&page=
  router.get("/suggestions", async (req, res, next) => {
    const status = typeof req.query["status"] === "string" ? req.query["status"] : "";
    const kind = typeof req.query["kind"] === "string" ? req.query["kind"] : "";
    const { page, limit, offset } = parsePage(req.query["page"]);
    try {
      const countRow = await query<{ total: string }>(
        `SELECT count(*) AS total FROM venue_suggestions
         WHERE ($1 = '' OR status = $1) AND ($2 = '' OR kind = $2)`,
        [status, kind],
      );
      const listRow = await query(
        `SELECT suggestion_id, kind, name, city, source_type, source_url, dedupe_key, status,
                bookable_online, upfront_payment, booking_channel,
                published_partner_id, published_restaurant_id, published_activity_id,
                created_at, updated_at
         FROM venue_suggestions
         WHERE ($1 = '' OR status = $1) AND ($2 = '' OR kind = $2)
         ORDER BY created_at DESC
         LIMIT $3 OFFSET $4`,
        [status, kind, limit, offset],
      );
      res.json({
        suggestions: listRow.rows,
        total: parseInt(countRow.rows[0]?.total ?? "0", 10),
        page, limit,
      });
    } catch (err) {
      next(err);
    }
  });

  // GET /admin/suggestions/:id
  router.get("/suggestions/:id", async (req, res, next) => {
    const id = parseInt(req.params["id"] ?? "", 10);
    if (isNaN(id)) { res.status(400).json({ error: "invalid_id" }); return; }
    try {
      const row = await query(
        `SELECT * FROM venue_suggestions WHERE suggestion_id = $1`, [id],
      );
      if ((row.rowCount ?? 0) === 0) { res.status(404).json({ error: "not_found" }); return; }
      res.json({ suggestion: row.rows[0] });
    } catch (err) {
      next(err);
    }
  });

  // PATCH /admin/suggestions/:id
  router.patch("/suggestions/:id", async (req, res, next) => {
    const id = parseInt(req.params["id"] ?? "", 10);
    if (isNaN(id)) { res.status(400).json({ error: "invalid_id" }); return; }

    const parsed = VenueSuggestionUpdate.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(422).json({ error: "validation", issues: parsed.error.issues });
      return;
    }
    const d = parsed.data;

    try {
      const cur = await query<{ status: SuggestionStatus }>(
        `SELECT status FROM venue_suggestions WHERE suggestion_id = $1`, [id],
      );
      if ((cur.rowCount ?? 0) === 0) { res.status(404).json({ error: "not_found" }); return; }

      if (d.status !== undefined) {
        try {
          assertSuggestionTransition(cur.rows[0]!.status, d.status);
        } catch {
          res.status(409).json({ error: "illegal_transition", from: cur.rows[0]!.status, to: d.status });
          return;
        }
      }

      const colMap: Record<string, unknown> = {};
      if (d.status                !== undefined) colMap["status"]                  = d.status;
      if (d.reviewerNotes         !== undefined) colMap["reviewer_notes"]          = d.reviewerNotes;
      if (d.bookableOnline        !== undefined) colMap["bookable_online"]         = d.bookableOnline;
      if (d.upfrontPayment        !== undefined) colMap["upfront_payment"]         = d.upfrontPayment;
      if (d.bookingChannel        !== undefined) colMap["booking_channel"]         = d.bookingChannel;
      if (d.discoveryNotes        !== undefined) colMap["discovery_notes"]         = d.discoveryNotes;
      if (d.bookingChannelDetails !== undefined) colMap["booking_channel_details"] =
        d.bookingChannelDetails === null ? null : JSON.stringify(d.bookingChannelDetails);
      if (d.extractedPayload      !== undefined) colMap["extracted_payload"]       =
        d.extractedPayload === null ? null : JSON.stringify(d.extractedPayload);
      if (d.axisScores            !== undefined) colMap["axis_scores"]             =
        d.axisScores === null ? null : JSON.stringify(d.axisScores);

      if (Object.keys(colMap).length === 0) { res.status(422).json({ error: "no_fields_to_update" }); return; }
      colMap["updated_at"] = new Date().toISOString();
      if (d.status === "needs_review" || d.status === "published" || d.status === "rejected") {
        colMap["reviewed_at"] = new Date().toISOString();
      }

      const clauses: string[] = [];
      const params: unknown[] = [];
      let idx = 1;
      for (const [col, val] of Object.entries(colMap)) { clauses.push(`${col} = $${idx++}`); params.push(val); }
      params.push(id);
      const result = await query(
        `UPDATE venue_suggestions SET ${clauses.join(", ")} WHERE suggestion_id = $${idx}
         RETURNING suggestion_id, status`,
        params,
      );
      res.json({ suggestion: result.rows[0] });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
```

- [ ] **Step 4: Mount the router in `app.ts`**

Add the import next to the other route imports (near line 27):

```ts
import { suggestionsRouter } from "./routes/suggestions.js";
```

Add the mount after the `partnersRouter` line (~230):

```ts
  app.use("/admin", suggestionsRouter(deps));
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `pnpm --filter @novel/api test suggestions`
Expected: PASS (auth guard, create, dedupe, batch, 422, transition-reject, approve, 404).

- [ ] **Step 6: Commit**

```bash
git add services/api/src/routes/suggestions.ts services/api/src/app.ts services/api/src/__tests__/suggestions.test.ts
git commit -m "feat(api): venue-suggestions CRUD router (create/list/get/patch)"
```

---

### Task 5: Publish endpoint — compose partner + venue in one transaction

**Files:**
- Modify: `services/api/src/routes/suggestions.ts` (add the publish route before `return router`)
- Test: `services/api/src/__tests__/suggestions.test.ts` (add a publish describe block)

**Interfaces:**
- Consumes: `VenueSuggestionPublish` from `@novel/shared`; `withTransaction`; the same partner/restaurant/activity INSERT column lists used in `partners.ts` Tasks 3 and the base file.
- Produces: `POST /admin/suggestions/:id/publish` → `{ ok, partnerId, restaurantId?, activityId? }`; sets suggestion `status=published` + `published_*` ids.

- [ ] **Step 1: Write the failing tests**

Add to `services/api/src/__tests__/suggestions.test.ts`:

```ts
describe("POST /admin/suggestions/:id/publish", () => {
  const body = {
    partner: { companyName: "Camino", bookingChannel: "web_widget" },
    restaurant: {
      name: "Camino", lat: 51.21, lng: 4.42, priceTier: 2,
      axisActiveCalm: 0.3, axisHandsonSpectator: 0.1, axisNoveltyComfort: -0.2,
      axisHeadySensory: 0.4, axisLivelyIntimate: 0.5,
      foodTypes: ["spanish", "tapas"],
    },
  };

  it("409 unless status is needs_review", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ status: "approved" }], rowCount: 1 });
    const res = await request(app).post("/admin/suggestions/1/publish").set(adminAuth).send(body);
    expect(res.status).toBe(409);
  });

  it("creates partner + restaurant and marks published", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ status: "needs_review" }], rowCount: 1 }); // status load
    mockClient.query
      .mockResolvedValueOnce({ rows: [{ partner_id: 10 }], rowCount: 1 })   // insert partner
      .mockResolvedValueOnce({ rows: [{ restaurant_id: 20 }], rowCount: 1 })// insert restaurant
      .mockResolvedValueOnce({ rowCount: 1 })                               // food type spanish
      .mockResolvedValueOnce({ rowCount: 1 })                               // food type tapas
      .mockResolvedValueOnce({ rowCount: 1 });                              // update suggestion
    const res = await request(app).post("/admin/suggestions/1/publish").set(adminAuth).send(body);
    expect(res.status).toBe(201);
    expect(res.body.partnerId).toBe(10);
    expect(res.body.restaurantId).toBe(20);
  });

  it("422 when neither restaurant nor activity provided", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ status: "needs_review" }], rowCount: 1 });
    const res = await request(app).post("/admin/suggestions/1/publish").set(adminAuth)
      .send({ partner: { companyName: "X" } });
    expect(res.status).toBe(422);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter @novel/api test suggestions`
Expected: FAIL — publish route 404s.

- [ ] **Step 3: Add the publish route**

In `suggestions.ts`, add before `return router;`. Also add `VenueSuggestionPublish` and `clearBrowseCache` to the imports:

```ts
import { clearBrowseCache } from "../lib/browseCache.js";
// add VenueSuggestionPublish to the existing @novel/shared import
```

```ts
  // POST /admin/suggestions/:id/publish
  router.post("/suggestions/:id/publish", async (req, res, next) => {
    const id = parseInt(req.params["id"] ?? "", 10);
    if (isNaN(id)) { res.status(400).json({ error: "invalid_id" }); return; }

    const parsed = VenueSuggestionPublish.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(422).json({ error: "validation", issues: parsed.error.issues });
      return;
    }
    const { partner, restaurant, activity } = parsed.data;

    try {
      const cur = await query<{ status: string }>(
        `SELECT status FROM venue_suggestions WHERE suggestion_id = $1`, [id],
      );
      if ((cur.rowCount ?? 0) === 0) { res.status(404).json({ error: "not_found" }); return; }
      if (cur.rows[0]!.status !== "needs_review") {
        res.status(409).json({ error: "not_publishable", status: cur.rows[0]!.status });
        return;
      }

      const out = await withTransaction(async (client) => {
        const pr = await client.query<{ partner_id: number }>(
          `INSERT INTO partners
             (company_name, contact_first, contact_last, phone, whatsapp, email, website, description, webhook_url,
              image_asset_id, image_url, booking_channel, booking_channel_details)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
           RETURNING partner_id`,
          [partner.companyName, partner.contactFirst ?? null, partner.contactLast ?? null,
           partner.phone ?? null, partner.whatsapp ?? null, partner.email ?? null,
           partner.website ?? null, partner.description ?? null, partner.webhookUrl ?? null,
           partner.imageAssetId ?? null, partner.imageUrl ?? null,
           partner.bookingChannel ?? null,
           partner.bookingChannelDetails ? JSON.stringify(partner.bookingChannelDetails) : null],
        );
        const partnerId = pr.rows[0]!.partner_id;

        let restaurantId: number | null = null;
        let activityId: number | null = null;

        if (restaurant) {
          const rr = await client.query<{ restaurant_id: number }>(
            `INSERT INTO restaurants
               (partner_id, name, lat, lng, price_tier, capacity_max,
                axis_active_calm, axis_handson_spectator, axis_novelty_comfort,
                axis_heady_sensory, axis_lively_intimate,
                accessibility_flags, theme_tags, address, description_nl, description_en,
                image_asset_id, image_url)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)
             RETURNING restaurant_id`,
            [partnerId, restaurant.name, restaurant.lat, restaurant.lng, restaurant.priceTier, restaurant.capacityMax,
             restaurant.axisActiveCalm, restaurant.axisHandsonSpectator, restaurant.axisNoveltyComfort,
             restaurant.axisHeadySensory, restaurant.axisLivelyIntimate,
             restaurant.accessibilityFlags, restaurant.themeTags, restaurant.address ?? null,
             restaurant.descriptionNl ?? null, restaurant.descriptionEn ?? null,
             restaurant.imageAssetId ?? null, restaurant.imageUrl ?? null],
          );
          restaurantId = rr.rows[0]!.restaurant_id;
          for (const foodType of restaurant.foodTypes) {
            await client.query(
              `INSERT INTO restaurant_has_food_type (restaurant_id, food_type)
               VALUES ($1,$2) ON CONFLICT DO NOTHING`,
              [restaurantId, foodType],
            );
          }
        } else if (activity) {
          const ar = await client.query<{ activity_id: number }>(
            `INSERT INTO activities
               (partner_id, name, lat, lng, price_tier, duration_min, capacity_min, capacity_max,
                indoor_outdoor, weather_sensitive, language, accessibility_flags,
                axis_scores, category_vector, theme_tags, address, description_nl, description_en,
                image_asset_id, image_url)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)
             RETURNING activity_id`,
            [partnerId, activity.name, activity.lat, activity.lng, activity.priceTier,
             activity.durationMin ?? null, activity.capacityMin, activity.capacityMax,
             activity.indoorOutdoor ?? null, activity.weatherSensitive, activity.language ?? null,
             activity.accessibilityFlags, activity.axisScores, activity.categoryVector,
             activity.themeTags, activity.address ?? null, activity.descriptionNl ?? null, activity.descriptionEn ?? null,
             activity.imageAssetId ?? null, activity.imageUrl ?? null],
          );
          activityId = ar.rows[0]!.activity_id;
          for (const { category, weight } of activity.categories) {
            await client.query(
              `INSERT INTO activity_has_category (activity_id, category, weight)
               VALUES ($1,$2,$3) ON CONFLICT (activity_id, category) DO UPDATE SET weight = EXCLUDED.weight`,
              [activityId, category, weight],
            );
          }
        }

        await client.query(
          `UPDATE venue_suggestions
             SET status = 'published', published_partner_id = $2,
                 published_restaurant_id = $3, published_activity_id = $4,
                 published_at = now(), updated_at = now()
           WHERE suggestion_id = $1`,
          [id, partnerId, restaurantId, activityId],
        );
        return { partnerId, restaurantId, activityId };
      });

      void notifySlack("admin/suggestions", "venue published", { suggestionId: id, ...out });
      clearBrowseCache();
      res.status(201).json({ ok: true, ...out });
    } catch (err) {
      next(err);
    }
  });
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm --filter @novel/api test suggestions`
Expected: PASS (publish 409, publish success, publish 422).

- [ ] **Step 5: Full API suite + lint**

Run: `pnpm --filter @novel/api test && pnpm --filter @novel/api lint`
Expected: all green.

- [ ] **Step 6: Commit**

```bash
git add services/api/src/routes/suggestions.ts services/api/src/__tests__/suggestions.test.ts
git commit -m "feat(api): publish a venue suggestion into partner + restaurant/activity"
```

---

### Task 6: Document accessibility-flag vocabulary (spec §8 alignment item)

**Files:**
- Read-only: `services/api/src/routes/quiz.ts` (a11y `a11y:` mapping ~line 93), `services/worker/src/matching/filters.ts` (accessibility hard gate ~74-78), `apps/web/src/pages/ProfilePage.tsx` (`PHYSICAL_OPTIONS`)
- Create: `docs/design-reference/venue-flag-vocabulary.md`

**Interfaces:**
- Produces: a documented canonical token list (physical/accessibility + food-restriction + phobia) that the extraction skill (Phase 3) must map to. No runtime code.

- [ ] **Step 1: Extract the exact tokens**

Read the three files above. Record: (a) the user-side `a11y:` need tokens produced by `quiz.ts`, (b) the exact string the accessibility hard gate compares against in `filters.ts`, (c) the `PHYSICAL_OPTIONS`, `PHOBIA_OPTIONS`, `FOOD_OPTIONS` values. Confirm whether a venue's `accessibility_flags` must contain the *same* token as the user need (e.g. `wheelchair`) or a mirror token (e.g. `no_stairs`).

- [ ] **Step 2: Write the reference doc**

Create `docs/design-reference/venue-flag-vocabulary.md` capturing, as tables: the canonical `accessibility_flags` tokens a venue may carry and which user-need each satisfies; the `food_types` restriction tokens; the phobia tokens (activity-relevant). Note the exact source file:line for each so extraction stays in sync.

- [ ] **Step 3: Commit**

```bash
git add docs/design-reference/venue-flag-vocabulary.md
git commit -m "docs: canonical venue flag vocabulary for extraction mapping"
```

---

## Self-Review

**Spec coverage (§ from design doc):**
- §4.1 `venue_suggestions` table → Task 1 ✓
- §4.2 `partners.booking_channel` + details → Task 1 (DDL), Task 2 (Zod), Task 3 (CRUD) ✓
- §5 suggestions API (POST/GET/GET:id/PATCH) → Task 4; publish → Task 5 ✓
- §5 booking fields in PartnerCreate/Update + partners.ts → Task 2 (Zod) + Task 3 (routes) ✓
- §4.1 status lifecycle + transition validation → Task 2 (`suggestion-status.ts`) + Task 4 (PATCH 409) ✓
- §5 dedupe idempotency (`ON CONFLICT`) → Task 4 ✓
- §5 publish composition (partner + venue + joins, one txn, requires needs_review) → Task 5 ✓
- §8/§10 accessibility token alignment → Task 6 ✓
- Non-goal: no image self-hosting, no menu table — respected (publish carries only existing venue columns; `game_menu` lives in `extracted_payload`, wired in a later phase) ✓

**Placeholder scan:** none — every step has concrete SQL/TS/test code and exact commands.

**Type consistency:** `assertSuggestionTransition`, `suggestionDedupeKey`, `SuggestionStatus`, `VenueSuggestionCreate/Update/Publish`, `BookingChannel`, `BookingChannelDetails`, `AxisScoreEntry` are defined in Task 2 and consumed with identical names in Tasks 3-5. Partner INSERT column list (13 cols) is identical in Task 3 POST and Task 5 publish. Restaurant/activity INSERT lists match the base `partners.ts`.

**Deferred to later phases (out of scope here):** admin Discovery tab UI (Phase 2), extraction skill (Phase 3), discovery skill (Phase 4), 40-restaurant backfill (Phase 5). This plan delivers a working, tested backend on its own.
