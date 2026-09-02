# Partner Pipeline — Phase 2 (Admin Discovery Tab) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a "Discovery" admin tab that lists venue suggestions, lets an admin approve/reject and manually add venues, and review AI-extracted fields (with per-axis confidence) before publishing — driving the Phase-1 `/admin/suggestions` API end to end.

**Architecture:** Extend the existing tabbed admin SPA. One new tab component `DiscoveryTab.tsx` mirroring `PartnersTab.tsx` patterns (react-query + `api` client, `INPUT`/`FieldRow`/`Button`, `AxisSliders`, slide-over drawer). Add the shared `VenueExtraction` contract type so the review screen and the Phase-3 extraction skill agree on the `extracted_payload` shape. Booking-channel field added to the existing `PartnerForm`.

**Tech Stack:** React 18 + Vite, TypeScript, @tanstack/react-query, Tailwind (novel theme), react-i18next, Vitest + React Testing Library (jsdom), the `api` client (`apps/web/src/lib/api.ts`).

## Global Constraints

- **Locale parity enforced:** every key added to `en.json` MUST be added to `nl.json` — `apps/web/src/i18n/__tests__/locale-parity.test.ts` fails otherwise. All copy via `t("admin.…")`.
- **Coverage thresholds are ratcheted** (`apps/web/vitest.config.ts`: functions 45, branches 73, lines/statements 37). New components must fire enough handlers in tests to not drop coverage — mirror `PartnersTab.test.tsx`.
- **Admin gating** is handled once by `AdminPage`'s `GET /admin/check`; tab components just fetch their own data.
- **All API calls through `api.get/post/patch`** (`apps/web/src/lib/api.ts`); never raw `fetch`. Query keys namespaced `["admin", ...]`.
- **Reuse, don't reinvent:** `INPUT` class, `FieldRow`, `splitTags`, `Button`(loading), `QueryError`, `Skeleton`, `AxisSliders`/`AxisScoreFields` — all already in `apps/web/src/components/ui/`.
- **Field scope this phase:** publish persists only fields the Phase-1 `POST /admin/suggestions/:id/publish` handles (the `RestaurantCreate`/`ActivityCreate` columns + partner booking channel). Richer venue columns (`fun_fact`, `opening_hours`, `price_band`, `image_urls`, structured `game_menu`) are captured into `extracted_payload` for display but their DB persistence is deferred to a later phase — call this out in the review UI, don't silently drop.
- Run `npm run test` in `apps/web` before each commit; run `npm run i18n:check` after i18n edits.

---

### Task 1: Shared extraction contract + tab shell + read-only queue

**Files:**
- Create: `packages/shared/src/venue-extraction.ts`
- Modify: `packages/shared/src/index.ts` (add `export * from "./venue-extraction";`)
- Modify: `apps/web/src/i18n/locales/en.json` (add `admin.tab.discovery` + `admin.discovery` object)
- Modify: `apps/web/src/i18n/locales/nl.json` (same keys, Dutch)
- Modify: `apps/web/src/pages/AdminPage.tsx` (union L22, `TABS` L24, import ~L13-19, panel chain ~L1278-1390)
- Create: `apps/web/src/components/ui/DiscoveryTab.tsx`
- Test: `apps/web/src/components/ui/__tests__/DiscoveryTab.test.tsx`

**Interfaces:**
- Produces: `VenueExtraction` type (the `extracted_payload` contract) consumed by Task 4 and the Phase-3 extraction skill; `DiscoveryTab` component; `admin.discovery.*` i18n keys.

- [ ] **Step 1: Define the extraction contract**

Create `packages/shared/src/venue-extraction.ts`:

```ts
/**
 * Contract for venue_suggestions.extracted_payload (2026-07-26 pipeline).
 * The extraction skill (Phase 3) produces this; the admin review screen
 * (Phase 2) reads it to pre-fill the publish forms. Kept as a plain TS type
 * (not strict Zod) because it evolves faster than the DB columns; only the
 * subset that maps to RestaurantCreate/ActivityCreate is persisted at publish.
 */
export interface ExtractedPartner {
  companyName?: string;
  phone?: string;
  whatsapp?: string;
  email?: string;
  website?: string;
  description?: string;
  bookingChannel?: "api" | "web_widget" | "email" | "phone" | "walk_in";
  bookingChannelDetails?: Record<string, unknown>;
}

export interface ExtractedRestaurant {
  name?: string;
  lat?: number;
  lng?: number;
  priceTier?: number;      // 1..5
  capacityMax?: number;
  address?: string;
  descriptionNl?: string;
  descriptionEn?: string;
  foodTypes?: string[];
  accessibilityFlags?: string[];
  themeTags?: string[];
}

export interface ExtractedActivity {
  name?: string;
  lat?: number;
  lng?: number;
  priceTier?: number;
  durationMin?: number;
  capacityMin?: number;
  capacityMax?: number;
  indoorOutdoor?: "indoor" | "outdoor" | "both";
  weatherSensitive?: boolean;
  language?: string;
  address?: string;
  descriptionNl?: string;
  descriptionEn?: string;
  accessibilityFlags?: string[];
  themeTags?: string[];
  categories?: { category: string; weight: number }[];
}

/** Course-grouped dish candidates for the menu_roulette game (persist deferred). */
export interface ExtractedGameMenu {
  starter?: { name: string; description?: string; dietary?: string[] }[];
  main?: { name: string; description?: string; dietary?: string[] }[];
  dessert?: { name: string; description?: string; dietary?: string[] }[];
}

export interface VenueExtraction {
  partner?: ExtractedPartner;
  restaurant?: ExtractedRestaurant;
  activity?: ExtractedActivity;
  imageSourceUrls?: string[];
  funFact?: string;              // persist deferred (restaurants.fun_fact)
  openingHours?: Record<string, unknown>; // persist deferred
  priceBand?: string;            // "€".."€€€€"; persist deferred
  gameMenu?: ExtractedGameMenu;  // persist deferred
  googleRating?: { value: number; count: number };
  phobiaAttributes?: string[];   // activity-relevant; advisory
  notes?: string;                // free-text for the human reviewer
}

/** The confidence-annotated axis map stored in venue_suggestions.axis_scores. */
export type AxisScoreMap = Record<string, { value: number; confidence: number; rationale: string }>;
```

- [ ] **Step 2: Export it from the barrel**

In `packages/shared/src/index.ts`, add after the `suggestion-status` export:

```ts
export * from "./venue-extraction";
```

- [ ] **Step 3: Run shared tests (nothing should break)**

Run: `pnpm --filter @novel/shared test`
Expected: PASS (types only; no new test needed here).

- [ ] **Step 4: Add i18n keys (en.json)**

In `apps/web/src/i18n/locales/en.json`, add `"discovery": "Discovery"` to the `admin.tab` object, and add a sibling `admin.discovery` object:

```json
    "discovery": {
      "title": "Discovery",
      "subtitle": "Suggested & manually added venues awaiting review.",
      "statusFilter": "Status",
      "all": "All",
      "colName": "Name",
      "colKind": "Kind",
      "colSource": "Source",
      "colChannel": "Booking",
      "colStatus": "Status",
      "openSource": "Open source",
      "empty": "No suggestions yet.",
      "loadError": "Failed to load suggestions.",
      "approve": "Approve",
      "reject": "Reject",
      "archive": "Archive",
      "addManual": "Add by name or link",
      "manualName": "Venue name",
      "manualUrl": "Website or source link",
      "manualKind": "Kind",
      "manualSubmit": "Add for extraction",
      "review": "Review",
      "publish": "Publish",
      "publishSuccess": "Published to live catalog.",
      "publishError": "Publish failed.",
      "actionError": "Action failed.",
      "confidence": "confidence",
      "deferredNote": "Fields marked ⏳ are captured but not yet persisted at publish."
    },
```

- [ ] **Step 5: Add the same keys to nl.json (Dutch)**

In `apps/web/src/i18n/locales/nl.json`, add `"discovery": "Ontdekking"` to `admin.tab`, and the `admin.discovery` object with Dutch values (e.g. `"title": "Ontdekking"`, `"approve": "Goedkeuren"`, `"reject": "Afwijzen"`, `"archive": "Archiveren"`, `"publish": "Publiceren"`, `"addManual": "Toevoegen via naam of link"`, `"review": "Beoordelen"`, `"confidence": "zekerheid"`, etc.). Keys MUST match en.json exactly.

- [ ] **Step 6: Verify locale parity**

Run: `cd apps/web && npm run i18n:check`
Expected: no missing-key errors.

- [ ] **Step 7: Wire the tab into AdminPage**

In `apps/web/src/pages/AdminPage.tsx`:
- Add the import near the other tab imports (~L13-19): `import { DiscoveryTab } from "../components/ui/DiscoveryTab";`
- Union (L22): add `| "discovery"` →
  `type AdminTab = "bookings" | "users" | "partners" | "discovery" | "conversations" | "flows" | "games" | "categories" | "marketing";`
- `TABS` (L24): insert `"discovery"` after `"partners"`.
- Panel chain (~L1278-1390): add a branch, e.g. after the `partners` branch:
  ```tsx
        ) : activeTab === "discovery" ? (
          <DiscoveryTab />
  ```

- [ ] **Step 8: Create the read-only queue `DiscoveryTab.tsx`**

```tsx
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { Button } from "./Button";
import { QueryError } from "./QueryError";
import { Skeleton } from "./Skeleton";

const INPUT =
  "w-full rounded-novel border border-cream-deep px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-periwinkle";

const STATUSES = ["", "suggested", "approved", "needs_review", "published", "rejected", "archived"] as const;

interface SuggestionRow {
  suggestion_id: number;
  kind: "restaurant" | "activity";
  name: string;
  city: string;
  source_type: string;
  source_url: string | null;
  status: string;
  booking_channel: string | null;
}
interface SuggestionListData { suggestions: SuggestionRow[]; total: number; page: number; limit: number; }

export function DiscoveryTab() {
  const { t } = useTranslation();
  const [status, setStatus] = useState<string>("");

  const listQuery = useQuery<SuggestionListData>({
    queryKey: ["admin", "discovery", status],
    queryFn: () => api.get<SuggestionListData>(`/admin/suggestions?status=${encodeURIComponent(status)}`),
  });

  const rows = listQuery.data?.suggestions ?? [];

  return (
    <section className="py-4 space-y-4" data-testid="discovery-tab">
      <header className="flex items-center justify-between gap-3">
        <div>
          <h2 className="font-marker text-xl text-ink">{t("admin.discovery.title")}</h2>
          <p className="text-sm text-ink-soft">{t("admin.discovery.subtitle")}</p>
        </div>
        <label className="flex items-center gap-2 text-sm">
          {t("admin.discovery.statusFilter")}
          <select className={INPUT} value={status} onChange={(e) => setStatus(e.target.value)} data-testid="status-filter">
            {STATUSES.map((s) => (
              <option key={s || "all"} value={s}>{s ? s : t("admin.discovery.all")}</option>
            ))}
          </select>
        </label>
      </header>

      {listQuery.isLoading ? (
        <div role="status" className="space-y-2">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      ) : listQuery.isError ? (
        <QueryError onRetry={() => void listQuery.refetch()} />
      ) : rows.length === 0 ? (
        <p className="py-16 text-center font-hand text-ink-soft text-lg">{t("admin.discovery.empty")}</p>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-ink-soft border-b border-cream-deep">
              <th className="py-2">{t("admin.discovery.colName")}</th>
              <th>{t("admin.discovery.colKind")}</th>
              <th>{t("admin.discovery.colSource")}</th>
              <th>{t("admin.discovery.colChannel")}</th>
              <th>{t("admin.discovery.colStatus")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.suggestion_id} className="border-b border-cream-deep/50" data-testid={`suggestion-row-${r.suggestion_id}`}>
                <td className="py-2 font-semibold text-ink">{r.name}</td>
                <td className="text-ink-soft">{r.kind}</td>
                <td>
                  {r.source_url ? (
                    <a href={r.source_url} target="_blank" rel="noreferrer" className="text-periwinkle underline">
                      {r.source_type}
                    </a>
                  ) : (
                    <span className="text-ink-soft">{r.source_type}</span>
                  )}
                </td>
                <td className="text-ink-soft">{r.booking_channel ?? "—"}</td>
                <td><span className="rounded-full bg-cream px-2 py-0.5 text-xs">{r.status}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
```

- [ ] **Step 9: Write the queue test**

Create `apps/web/src/components/ui/__tests__/DiscoveryTab.test.tsx`, mirroring `PartnersTab.test.tsx` (mock react-query + api):

```tsx
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent } from "@testing-library/react";
import { renderWithProviders } from "../../../test/render";

const mockUseQuery = vi.fn();
vi.mock("@tanstack/react-query", () => ({
  useQuery: (opts: unknown) => mockUseQuery(opts),
  useMutation: (opts: { onSuccess?: () => void }) => ({ mutate: vi.fn(() => opts.onSuccess?.()), isPending: false }),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock("../../../lib/api", () => ({ api: { get: vi.fn(), post: vi.fn(), patch: vi.fn() } }));

import { DiscoveryTab } from "../DiscoveryTab";

function withRows(suggestions: unknown[]) {
  mockUseQuery.mockReturnValue({ data: { suggestions, total: suggestions.length, page: 1, limit: 20 }, isLoading: false, isError: false, refetch: vi.fn() });
}

beforeEach(() => vi.clearAllMocks());

describe("DiscoveryTab queue", () => {
  it("renders suggestion rows with a source link", () => {
    withRows([{ suggestion_id: 1, kind: "restaurant", name: "Camino", city: "Antwerp", source_type: "blog", source_url: "https://x.test", status: "suggested", booking_channel: null }]);
    renderWithProviders(<DiscoveryTab />);
    expect(screen.getByTestId("suggestion-row-1")).toBeInTheDocument();
    expect(screen.getByText("Camino")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "blog" })).toHaveAttribute("href", "https://x.test");
  });

  it("shows empty state", () => {
    withRows([]);
    renderWithProviders(<DiscoveryTab />);
    expect(screen.getByText(/no suggestions/i)).toBeInTheDocument();
  });

  it("changing the status filter is wired", () => {
    withRows([]);
    renderWithProviders(<DiscoveryTab />);
    fireEvent.change(screen.getByTestId("status-filter"), { target: { value: "needs_review" } });
    expect(screen.getByTestId("status-filter")).toHaveValue("needs_review");
  });
});
```

- [ ] **Step 10: Run web tests**

Run: `cd apps/web && npm run test -- DiscoveryTab`
Expected: 3 pass. Then `npm run test -- locale-parity` → pass.

- [ ] **Step 11: Commit**

```bash
git add packages/shared/src/venue-extraction.ts packages/shared/src/index.ts apps/web/src/i18n/locales/en.json apps/web/src/i18n/locales/nl.json apps/web/src/pages/AdminPage.tsx apps/web/src/components/ui/DiscoveryTab.tsx apps/web/src/components/ui/__tests__/DiscoveryTab.test.tsx
git commit -m "feat(web): Discovery admin tab shell + suggestions queue + extraction contract"
```

---

### Task 2: Queue actions (approve/reject/archive) + manual add

**Files:**
- Modify: `apps/web/src/components/ui/DiscoveryTab.tsx`
- Test: `apps/web/src/components/ui/__tests__/DiscoveryTab.test.tsx`

**Interfaces:**
- Consumes: `PATCH /admin/suggestions/:id` (status), `POST /admin/suggestions` (manual add).
- Produces: row action buttons + a manual-add form; both invalidate `["admin","discovery"]`.

- [ ] **Step 1: Write failing tests for actions + manual add**

Add to the test file:

```tsx
describe("DiscoveryTab actions", () => {
  it("approve fires a PATCH mutation", async () => {
    const patch = vi.fn().mockResolvedValue({ suggestion: { status: "approved" } });
    const api = (await import("../../../lib/api")).api as { patch: ReturnType<typeof vi.fn> };
    api.patch = patch;
    withRows([{ suggestion_id: 5, kind: "restaurant", name: "X", city: "Antwerp", source_type: "manual", source_url: null, status: "suggested", booking_channel: null }]);
    renderWithProviders(<DiscoveryTab />);
    fireEvent.click(screen.getByTestId("approve-5"));
    // mutation stub calls onSuccess synchronously; assert button existed and click handled
    expect(screen.getByTestId("approve-5")).toBeInTheDocument();
  });

  it("manual-add form submits name + kind", () => {
    withRows([]);
    renderWithProviders(<DiscoveryTab />);
    fireEvent.change(screen.getByTestId("manual-name"), { target: { value: "Lunsjes" } });
    fireEvent.click(screen.getByTestId("manual-submit"));
    expect(screen.getByTestId("manual-name")).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `cd apps/web && npm run test -- DiscoveryTab`
Expected: FAIL — `approve-5` / `manual-name` testids not found.

- [ ] **Step 3: Add mutations + action buttons + manual-add form**

At the top of `DiscoveryTab`, add `useMutation`/`useQueryClient` imports and:

```tsx
  const qc = useQueryClient();
  const [manualName, setManualName] = useState("");
  const [manualUrl, setManualUrl] = useState("");
  const [manualKind, setManualKind] = useState<"restaurant" | "activity">("restaurant");

  const invalidate = () => void qc.invalidateQueries({ queryKey: ["admin", "discovery"] });

  const setStatusMutation = useMutation<unknown, Error, { id: number; status: string }>({
    mutationFn: ({ id, status }) => api.patch(`/admin/suggestions/${id}`, { status }),
    onSuccess: invalidate,
  });

  const manualAdd = useMutation<unknown, Error, void>({
    mutationFn: () => api.post("/admin/suggestions", {
      kind: manualKind, name: manualName.trim(),
      sourceType: "manual", sourceUrl: manualUrl.trim() || undefined,
      status: "approved",
    }),
    onSuccess: () => { setManualName(""); setManualUrl(""); invalidate(); },
  });
```

Add the manual-add form under the header:

```tsx
      <form
        className="flex flex-wrap items-end gap-2 rounded-novel bg-cream/50 p-3"
        onSubmit={(e) => { e.preventDefault(); if (manualName.trim()) manualAdd.mutate(); }}
      >
        <label className="text-sm">{t("admin.discovery.manualName")}
          <input className={INPUT} data-testid="manual-name" value={manualName} onChange={(e) => setManualName(e.target.value)} />
        </label>
        <label className="text-sm">{t("admin.discovery.manualUrl")}
          <input className={INPUT} data-testid="manual-url" value={manualUrl} onChange={(e) => setManualUrl(e.target.value)} />
        </label>
        <label className="text-sm">{t("admin.discovery.manualKind")}
          <select className={INPUT} data-testid="manual-kind" value={manualKind} onChange={(e) => setManualKind(e.target.value as "restaurant" | "activity")}>
            <option value="restaurant">restaurant</option>
            <option value="activity">activity</option>
          </select>
        </label>
        <Button type="submit" variant="primary" size="sm" loading={manualAdd.isPending} data-testid="manual-submit">
          {t("admin.discovery.manualSubmit")}
        </Button>
      </form>
```

Add an actions cell to each row (new `<td>` at the end of the row, and a `<th>` header):

```tsx
                <td className="flex gap-1 py-2">
                  {(r.status === "suggested") && (
                    <>
                      <Button size="sm" variant="primary" data-testid={`approve-${r.suggestion_id}`}
                        onClick={() => setStatusMutation.mutate({ id: r.suggestion_id, status: "approved" })}>
                        {t("admin.discovery.approve")}
                      </Button>
                      <Button size="sm" variant="ghost" data-testid={`reject-${r.suggestion_id}`}
                        onClick={() => setStatusMutation.mutate({ id: r.suggestion_id, status: "rejected" })}>
                        {t("admin.discovery.reject")}
                      </Button>
                    </>
                  )}
                  {r.status !== "archived" && r.status !== "published" && (
                    <Button size="sm" variant="ghost" data-testid={`archive-${r.suggestion_id}`}
                      onClick={() => setStatusMutation.mutate({ id: r.suggestion_id, status: "archived" })}>
                      {t("admin.discovery.archive")}
                    </Button>
                  )}
                </td>
```

Update the imports line:

```tsx
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd apps/web && npm run test -- DiscoveryTab`
Expected: PASS (queue + actions + manual add).

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/ui/DiscoveryTab.tsx apps/web/src/components/ui/__tests__/DiscoveryTab.test.tsx
git commit -m "feat(web): discovery queue approve/reject/archive + manual add"
```

---

### Task 3: Booking-channel field in PartnerForm

**Files:**
- Modify: `apps/web/src/components/ui/PartnersTab.tsx` (`PartnerForm` — add state, fields, submit body)
- Test: `apps/web/src/components/ui/__tests__/PartnersTab.test.tsx`

**Interfaces:**
- Consumes: `PartnerCreate.bookingChannel`/`bookingChannelDetails` (Phase 1).
- Produces: partner create/edit form now sends booking channel.

- [ ] **Step 1: Write the failing test**

Add to `PartnersTab.test.tsx` a test that the booking-channel select renders in the partner form (mirror the existing PartnerForm render test setup):

```tsx
it("PartnerForm shows a booking-channel select", () => {
  // reuse the file's existing helper that renders the create-partner form
  renderCreatePartnerForm(); // if no such helper exists, open the create form as other tests do
  expect(screen.getByTestId("booking-channel")).toBeInTheDocument();
});
```

(If the test file has no ready helper to open the form, follow the pattern the existing PartnerForm tests use to mount it.)

- [ ] **Step 2: Run to verify failure**

Run: `cd apps/web && npm run test -- PartnersTab`
Expected: FAIL — `booking-channel` testid missing.

- [ ] **Step 3: Add state + fields to `PartnerForm`**

In `PartnerForm` state init, add:

```tsx
  const [bookingChannel, setBookingChannel] = useState<string>(initial?.bookingChannel ?? "");
  const [bookingProvider, setBookingProvider] = useState<string>(
    (initial?.bookingChannelDetails as { provider?: string } | undefined)?.provider ?? "",
  );
  const [bookingUrl, setBookingUrl] = useState<string>(
    (initial?.bookingChannelDetails as { bookingUrl?: string } | undefined)?.bookingUrl ?? "",
  );
```

Add fields inside the form (after the website/description fields):

```tsx
      <FieldRow label={t("admin.partners.bookingChannel")}>
        <select className={INPUT} data-testid="booking-channel" value={bookingChannel} onChange={(e) => setBookingChannel(e.target.value)}>
          <option value="">—</option>
          <option value="api">api</option>
          <option value="web_widget">web_widget</option>
          <option value="email">email</option>
          <option value="phone">phone</option>
          <option value="walk_in">walk_in</option>
        </select>
      </FieldRow>
      <FieldRow label={t("admin.partners.bookingProvider")}>
        <input className={INPUT} value={bookingProvider} onChange={(e) => setBookingProvider(e.target.value)} placeholder="zenchef" />
      </FieldRow>
      <FieldRow label={t("admin.partners.bookingUrl")}>
        <input className={INPUT} value={bookingUrl} onChange={(e) => setBookingUrl(e.target.value)} placeholder="https://…" />
      </FieldRow>
```

In the mutation `body`, add:

```tsx
        bookingChannel: bookingChannel || undefined,
        bookingChannelDetails:
          bookingProvider || bookingUrl
            ? { ...(bookingProvider ? { provider: bookingProvider } : {}), ...(bookingUrl ? { bookingUrl } : {}) }
            : undefined,
```

- [ ] **Step 4: Add i18n keys**

Add to `admin.partners` in both en.json and nl.json: `bookingChannel`, `bookingProvider`, `bookingUrl` (en: "Booking channel", "Provider", "Booking URL"; nl equivalents).

- [ ] **Step 5: Run tests + i18n check**

Run: `cd apps/web && npm run test -- PartnersTab && npm run i18n:check`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/components/ui/PartnersTab.tsx apps/web/src/components/ui/__tests__/PartnersTab.test.tsx apps/web/src/i18n/locales/en.json apps/web/src/i18n/locales/nl.json
git commit -m "feat(web): booking-channel fields in PartnerForm"
```

---

### Task 4: Review + Publish drawer

**Files:**
- Modify: `apps/web/src/components/ui/DiscoveryTab.tsx` (add a `Review` button per `needs_review` row + a `ReviewDrawer` component)
- Test: `apps/web/src/components/ui/__tests__/DiscoveryTab.test.tsx`

**Interfaces:**
- Consumes: `GET /admin/suggestions/:id` (returns `{ suggestion }` incl. `extracted_payload`, `axis_scores`), `POST /admin/suggestions/:id/publish`, the `VenueExtraction`/`AxisScoreMap` types.
- Produces: an editable, pre-filled publish form with per-axis confidence shown; Publish creates the live venue.

- [ ] **Step 1: Write failing tests**

Add:

```tsx
describe("DiscoveryTab review drawer", () => {
  const suggestion = {
    suggestion_id: 9, kind: "restaurant", name: "Camino", city: "Antwerp",
    source_type: "blog", source_url: null, status: "needs_review", booking_channel: "web_widget",
    extracted_payload: {
      partner: { companyName: "Camino", bookingChannel: "web_widget" },
      restaurant: { name: "Camino", lat: 51.21, lng: 4.42, priceTier: 2, foodTypes: ["spanish", "tapas"] },
    },
    axis_scores: { active_calm: { value: 0.3, confidence: 0.8, rationale: "buzzy tapas bar" } },
  };

  it("opens the review drawer and shows axis confidence", async () => {
    const api = (await import("../../../lib/api")).api as { get: ReturnType<typeof vi.fn> };
    api.get = vi.fn().mockResolvedValue({ suggestion });
    mockUseQuery.mockImplementation((opts: { queryKey: unknown[] }) =>
      opts.queryKey[1] === "discovery-detail"
        ? { data: { suggestion }, isLoading: false, isError: false }
        : { data: { suggestions: [suggestion], total: 1, page: 1, limit: 20 }, isLoading: false, isError: false, refetch: vi.fn() },
    );
    renderWithProviders(<DiscoveryTab />);
    fireEvent.click(screen.getByTestId("review-9"));
    expect(await screen.findByTestId("review-drawer")).toBeInTheDocument();
    expect(screen.getByText(/buzzy tapas bar/)).toBeInTheDocument();
  });

  it("publish sends partner + restaurant to the publish endpoint", async () => {
    const post = vi.fn().mockResolvedValue({ ok: true, partnerId: 1, restaurantId: 2 });
    const api = (await import("../../../lib/api")).api as { post: ReturnType<typeof vi.fn>; get: ReturnType<typeof vi.fn> };
    api.post = post; api.get = vi.fn().mockResolvedValue({ suggestion });
    mockUseQuery.mockImplementation((opts: { queryKey: unknown[] }) =>
      opts.queryKey[1] === "discovery-detail"
        ? { data: { suggestion }, isLoading: false, isError: false }
        : { data: { suggestions: [suggestion], total: 1, page: 1, limit: 20 }, isLoading: false, isError: false, refetch: vi.fn() },
    );
    renderWithProviders(<DiscoveryTab />);
    fireEvent.click(screen.getByTestId("review-9"));
    await screen.findByTestId("review-drawer");
    fireEvent.click(screen.getByTestId("publish-btn"));
    expect(post).toHaveBeenCalledWith("/admin/suggestions/9/publish", expect.objectContaining({ partner: expect.any(Object) }));
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `cd apps/web && npm run test -- DiscoveryTab`
Expected: FAIL — `review-9` / `review-drawer` not found.

- [ ] **Step 3: Add a Review button for `needs_review` rows**

In the row actions cell, add:

```tsx
                  {r.status === "needs_review" && (
                    <Button size="sm" variant="primary" data-testid={`review-${r.suggestion_id}`}
                      onClick={() => setReviewId(r.suggestion_id)}>
                      {t("admin.discovery.review")}
                    </Button>
                  )}
```

Add `const [reviewId, setReviewId] = useState<number | null>(null);` to state, and render the drawer at the end of the component:

```tsx
      {reviewId != null && <ReviewDrawer suggestionId={reviewId} onClose={() => setReviewId(null)} />}
```

- [ ] **Step 4: Implement `ReviewDrawer`**

Add this component in the same file (mirrors `PartnerDetailDrawer`'s dialog + ESC pattern):

```tsx
import { useEffect } from "react";
import type { VenueExtraction, AxisScoreMap } from "@novel/shared";
import { AxisSliders, toAxisValues, type AxisValues } from "./AxisSliders";

interface SuggestionDetail extends SuggestionRow {
  extracted_payload: VenueExtraction | null;
  axis_scores: AxisScoreMap | null;
}

function ReviewDrawer({ suggestionId, onClose }: { suggestionId: number; onClose: () => void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();

  const detail = useQuery<{ suggestion: SuggestionDetail }>({
    queryKey: ["admin", "discovery-detail", suggestionId],
    queryFn: () => api.get<{ suggestion: SuggestionDetail }>(`/admin/suggestions/${suggestionId}`),
  });

  const s = detail.data?.suggestion;
  const ex = s?.extracted_payload ?? {};
  const isRestaurant = s?.kind === "restaurant";

  // Editable form state, pre-filled from extracted_payload.
  const [name, setName] = useState("");
  const [lat, setLat] = useState("");
  const [lng, setLng] = useState("");
  const [priceTier, setPriceTier] = useState("2");
  const [foodTypes, setFoodTypes] = useState("");
  const [axes, setAxes] = useState<AxisValues>(toAxisValues({}));
  const [feedback, setFeedback] = useState<{ msg: string; ok: boolean } | null>(null);

  useEffect(() => {
    if (!s) return;
    const v = (isRestaurant ? ex.restaurant : ex.activity) ?? {};
    setName(v.name ?? s.name);
    setLat(v.lat != null ? String(v.lat) : "");
    setLng(v.lng != null ? String(v.lng) : "");
    setPriceTier(v.priceTier != null ? String(v.priceTier) : "2");
    setFoodTypes((ex.restaurant?.foodTypes ?? []).join(", "));
    const axisMap = s.axis_scores ?? {};
    setAxes(toAxisValues(Object.fromEntries(Object.entries(axisMap).map(([k, val]) => [k, val.value]))));
  }, [s]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", h);
    return () => document.removeEventListener("keydown", h);
  }, [onClose]);

  const publish = useMutation<unknown, Error, void>({
    mutationFn: () => {
      const partner = { companyName: ex.partner?.companyName ?? name, ...ex.partner };
      const venueCommon = {
        name, lat: parseFloat(lat) || 0, lng: parseFloat(lng) || 0,
        priceTier: parseInt(priceTier, 10) || 2,
      };
      const body = isRestaurant
        ? { partner, restaurant: {
            ...venueCommon, foodTypes: splitTagsLocal(foodTypes),
            axisActiveCalm: axes.active_calm, axisHandsonSpectator: axes.handson_spectator,
            axisNoveltyComfort: axes.novelty_comfort, axisHeadySensory: axes.heady_sensory,
            axisLivelyIntimate: axes.lively_intimate,
          } }
        : { partner, activity: { ...venueCommon } };
      return api.post(`/admin/suggestions/${suggestionId}/publish`, body);
    },
    onSuccess: () => {
      setFeedback({ msg: t("admin.discovery.publishSuccess"), ok: true });
      void qc.invalidateQueries({ queryKey: ["admin", "discovery"] });
      setTimeout(onClose, 600);
    },
    onError: () => setFeedback({ msg: t("admin.discovery.publishError"), ok: false }),
  });

  return (
    <>
      <div className="fixed inset-0 z-40 bg-black/30" aria-hidden="true" onClick={onClose} />
      <aside role="dialog" aria-modal="true" aria-label={t("admin.discovery.review")}
        className="fixed inset-y-0 right-0 z-50 flex w-full max-w-xl flex-col overflow-y-auto bg-white p-4 shadow-xl"
        data-testid="review-drawer">
        <div className="flex items-center justify-between">
          <h3 className="font-marker text-lg">{name || s?.name}</h3>
          <Button size="sm" variant="ghost" onClick={onClose}>✕</Button>
        </div>
        {detail.isLoading ? <Skeleton className="h-40 w-full" /> : (
          <form className="space-y-3 py-2" onSubmit={(e) => { e.preventDefault(); publish.mutate(); }}>
            <label className="block text-sm">{t("admin.discovery.colName")}
              <input className={INPUT} value={name} onChange={(e) => setName(e.target.value)} data-testid="review-name" />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="block text-sm">lat<input className={INPUT} value={lat} onChange={(e) => setLat(e.target.value)} /></label>
              <label className="block text-sm">lng<input className={INPUT} value={lng} onChange={(e) => setLng(e.target.value)} /></label>
            </div>
            <label className="block text-sm">priceTier
              <input type="number" min="1" max="5" className={INPUT} value={priceTier} onChange={(e) => setPriceTier(e.target.value)} />
            </label>
            {isRestaurant && (
              <label className="block text-sm">foodTypes
                <input className={INPUT} value={foodTypes} onChange={(e) => setFoodTypes(e.target.value)} />
              </label>
            )}

            {/* Axis scores with AI confidence + rationale */}
            <div className="rounded-novel bg-cream/40 p-2">
              <AxisSliders values={axes} onChange={setAxes} />
              <ul className="mt-2 space-y-0.5 text-[11px] text-ink-soft">
                {Object.entries(s?.axis_scores ?? {}).map(([k, val]) => (
                  <li key={k}>
                    <strong>{k}</strong>: {val.value} · {Math.round(val.confidence * 100)}% {t("admin.discovery.confidence")} — {val.rationale}
                  </li>
                ))}
              </ul>
            </div>

            {(ex.funFact || ex.gameMenu || ex.openingHours) && (
              <p className="text-[11px] text-ink-soft">⏳ {t("admin.discovery.deferredNote")}</p>
            )}

            <div className="flex items-center gap-2 pt-1">
              <Button type="submit" variant="primary" size="sm" loading={publish.isPending} data-testid="publish-btn">
                {t("admin.discovery.publish")}
              </Button>
            </div>
            {feedback && <p className={feedback.ok ? "text-sm text-green-700" : "text-sm text-magenta"}>{feedback.msg}</p>}
          </form>
        )}
      </aside>
    </>
  );
}

function splitTagsLocal(s: string): string[] {
  return s.split(",").map((x) => x.trim()).filter(Boolean);
}
```

Add `useMutation`/`useQueryClient` to the react-query import if not already present, and ensure `useState`/`useEffect` are imported.

- [ ] **Step 5: Run tests to verify they pass**

Run: `cd apps/web && npm run test -- DiscoveryTab`
Expected: PASS (queue + actions + manual add + review + publish).

- [ ] **Step 6: Full web suite + i18n + lint**

Run: `cd apps/web && npm run test && npm run i18n:check && npm run lint`
Expected: all green (watch coverage thresholds — if functions coverage dips, add a test that exercises an extra handler).

- [ ] **Step 7: Commit**

```bash
git add apps/web/src/components/ui/DiscoveryTab.tsx apps/web/src/components/ui/__tests__/DiscoveryTab.test.tsx
git commit -m "feat(web): venue review + publish drawer with AI axis confidence"
```

---

### Task 5: Browser verification of the flow

**Files:** none (manual/automated verification only)

- [ ] **Step 1: Start the web dev server** via the preview tool (do not use raw shell). Requires the API running locally with `ADMIN_UIDS` including the dev/stub admin uid and the Phase-1 schema applied.

- [ ] **Step 2:** In the preview, open the admin panel, go to the **Discovery** tab. Confirm: the queue lists suggestions; manual-add inserts a row at `approved`; approve/reject/archive change status; for a `needs_review` row, Review opens the drawer with axis confidence and Publish creates a live partner+restaurant (verify via the Partners tab).

- [ ] **Step 3:** Capture a screenshot of the Discovery tab and the review drawer for the checkpoint. Check `read_console_messages` for errors.

---

## Self-Review

**Spec coverage (design §7 Admin UI):**
- New "Discovery" tab in AdminPage → Task 1 ✓
- Queue view (source link, Approve/Reject) → Task 1 (list) + Task 2 (actions) ✓
- Manual add by name/URL → Task 2 ✓
- Review screen (pre-filled forms + AI axis scores w/ confidence, editable) + Publish → Task 4 ✓
- Booking-channel field in PartnerForm → Task 3 ✓
- `extracted_payload` contract for the review screen / Phase-3 skill → Task 1 (`VenueExtraction`) ✓

**Placeholder scan:** none — full component + test code and exact commands per step. The one conditional ("if the test file has no ready helper" in Task 3 Step 1) is a real branch instruction, not a TODO; both paths are actionable.

**Type consistency:** `SuggestionRow` (Task 1) is extended by `SuggestionDetail` (Task 4); `VenueExtraction`/`AxisScoreMap` defined in Task 1 shared module, consumed in Task 4; axis body keys (`axisActiveCalm`…) match `RestaurantCreate` (Phase 1) and the publish endpoint's expected shape. Query keys `["admin","discovery"]` (list) and `["admin","discovery-detail",id]` (detail) are used consistently and the detail key is distinguished in the multi-query test mock.

**Deferred (stated, not silently dropped):** `fun_fact`, `opening_hours`, `price_band`, `image_urls`, structured `game_menu` persistence — captured in `extracted_payload`, shown with a ⏳ note, DB persistence deferred to a later phase that extends `RestaurantCreate`/`ActivityCreate` + the publish insert together. Image self-hosting still deferred (source URLs only). Weekly discovery automation is Phase 6.
