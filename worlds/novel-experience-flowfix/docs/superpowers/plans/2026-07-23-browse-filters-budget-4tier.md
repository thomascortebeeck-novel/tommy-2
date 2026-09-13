# Browse Filters (G1) + 4-Tier Budget (G2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship spec sections G1+G2 of `docs/superpowers/specs/2026-07-23-gift-budget-profile-design.md` as one PR: browse kind-chips filter WITHIN lanes (themes count as both kinds), € chips removed from /browse, and the app-wide budget/price consolidation from 5 tiers to 4 (bands € 0–25 · €€ 25–50 · €€€ 50–100 · €€€€ 100+; data remap old 1,2→1 · 3→2 · 4→3 · 5→4).

**Architecture:** Frontend-only lane-visibility change on BrowsePage (the aggregation already filters cards); a mechanical 5→4 sweep across shared Zod schemas, web UI pill arrays, admin form bounds, and i18n; one DO-free idempotent SQL migration (guard-runner compatible) mirrored into schema.sql with constraint-existence guards so the double-apply replay contract holds.

**Tech Stack:** pnpm + Turborepo monorepo; apps/web (Vite/React/vitest/Playwright), services/api (Express/Zod/vitest), packages/shared, packages/db (guarded prod migration runner), Postgres 15.

## Global Constraints

- Worktree: `C:\Users\ThomasCortebeeck\novel-experience-flowfix`. Branch `feat/gift-budget-profile` (exists locally, empty, off develop). Base = develop.
- New bands (verbatim from spec): **€ 0–25 · €€ 25–50 · €€€ 50–100 · €€€€ 100+** — for activities AND restaurants.
- Data remap (verbatim): **old 1,2→1 · 3→2 · 4→3 · 5→4** (i.e. old ≥ 2 ⇒ new = old − 1).
- Worker matcher gate `|priceTier − budgetTier| > 1` (filters.ts:66) is UNCHANGED. Browse API `price_tier <=` filter UNCHANGED.
- `budgetTier` query param stays server-side on GET /browse (other callers use it) — only the /browse UI chips go.
- Hard rails: every GitHub push needs explicit per-push OK; no `gh pr merge`; prod DB writes only via `pnpm db:migrate-prod` (additive allow-list: CREATE/ALTER/INSERT/UPDATE/COMMENT/DROP INDEX; **no DO blocks**; DROP CONSTRAINT must be IF EXISTS).
- schema.sql replay contract (memory rule): any schema.sql change is verified by double-apply on throwaway Postgres + `RUN_DB_TESTS=1` booking-state-machine suite before push. The migration must be idempotent WITHOUT DO blocks (constraint-existence guards on the UPDATEs).
- No 'avonden/vanavond' copy in new user-facing strings.
- Commit style: conventional commits (`feat(browse): …`, `feat(budget): …`), no Claude attribution line unless the repo asks for it — repo convention is plain conventional commits.

---

### Task 1: Branch setup

**Files:** none (git only)

**Interfaces:**
- Produces: clean `feat/gift-budget-profile` branch at origin/develop tip; all later tasks commit here.

- [ ] **Step 1: Sync and reset the branch onto current develop**

```bash
cd /c/Users/ThomasCortebeeck/novel-experience-flowfix
git fetch origin
git checkout feat/gift-budget-profile
git reset --hard origin/develop
git log --oneline -1   # note the SHA — must equal origin/develop
```

Note: PR #81 (`fix/dashboard-gaps-ci-debt`) may or may not be merged yet. If it merged, `origin/develop` already contains it. If not, this branch simply doesn't contain #81's HomePage/e2e changes — no file overlap with this plan except i18n (different keys → no conflict).

- [ ] **Step 2: Verify the workspace builds before touching anything**

```bash
pnpm --filter @novel/web test -- --run src/pages/__tests__/BrowsePage.test.tsx
```

Expected: all BrowsePage tests PASS (baseline green).

---

### Task 2: G1 — BrowsePage lane visibility + remove € chips (unit-test first)

**Files:**
- Modify: `apps/web/src/pages/__tests__/BrowsePage.test.tsx`
- Modify: `apps/web/src/pages/BrowsePage.tsx`

**Interfaces:**
- Consumes: `aggregateDiscovery` from `../lib/discovery` (unchanged).
- Produces: BrowsePage with no `filterBudget` state; lane rules — Activities chip: Populair(activity cards)+Activiteiten+Nieuw+Thema's; Restaurants chip: Populair(restaurant cards)+Restaurants+Nieuw+Thema's; Thema's chip: Nieuw+Thema's only; no chip: everything. `data-testid="browse-filter-budget"` no longer exists.

- [ ] **Step 1: Update the unit tests to the new contract**

In `apps/web/src/pages/__tests__/BrowsePage.test.tsx`:

(a) Replace the first test (lines 73–81) with:

```tsx
  it("renders kind + city chips in one rail; occasion and budget filters are gone", () => {
    withExperiences([]);
    renderPage();
    expect(screen.getByTestId("browse-filter-kind")).toBeInTheDocument();
    expect(screen.getByTestId("browse-filter-city")).toBeInTheDocument();
    expect(screen.queryByTestId("browse-filter-budget")).toBeNull();
    expect(screen.queryByTestId("browse-filter-occasion")).toBeNull();
    expect(screen.queryByRole("button", { name: "All evenings" })).toBeNull();
  });
```

(b) DELETE the whole test `"budget chips (€…€€€€€, no 'Any' chip) toggle and land in the queryKey"` (lines 108–122).

(c) Replace the test `"the kind filter narrows lanes client-side"` (lines 140–154) with:

```tsx
  it("the kind filter narrows lanes client-side; themes count as both kinds", async () => {
    const user = userEvent.setup();
    withExperiences(ROWS);
    renderPage();
    await user.click(screen.getByRole("button", { name: "Activities" }));
    expect(screen.getByTestId("browse-section-categories")).toBeInTheDocument();
    expect(screen.queryByTestId("browse-section-cuisines")).toBeNull();
    // Themed evenings contain an activity → they stay visible under Activities.
    expect(screen.getByTestId("browse-section-themes")).toBeInTheDocument();
    expect(screen.getByTestId("browse-lane-new")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Activities" })); // off
    await user.click(screen.getByRole("button", { name: "Restaurants" }));
    // …and they contain a restaurant → visible under Restaurants too.
    expect(screen.getByTestId("browse-section-themes")).toBeInTheDocument();
    expect(screen.queryByTestId("browse-section-categories")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Restaurants" })); // off
    await user.click(screen.getByRole("button", { name: "Themes" }));
    // Thema's chip narrows to themes ONLY.
    expect(screen.queryByTestId("browse-lane-popular")).toBeNull();
    expect(screen.getByTestId("browse-section-themes")).toBeInTheDocument();
    expect(screen.queryByTestId("browse-section-categories")).toBeNull();
    expect(screen.queryByTestId("browse-section-cuisines")).toBeNull();
  });
```

(d) Update the file header comment (lines 2–4) to:

```tsx
/**
 * BrowsePage — kind-chip filter rail + swim lanes (operator 2026-07-23).
 * Kind chips filter WITHIN lanes (themes count as both activity and restaurant);
 * the € budget chips are gone. Also covers the branded empty state in NL and EN.
 */
```

- [ ] **Step 2: Run tests to verify the new ones fail**

```bash
pnpm --filter @novel/web test -- --run src/pages/__tests__/BrowsePage.test.tsx
```

Expected: FAIL — "browse-filter-budget" still present; themes lane null under Activities.

- [ ] **Step 3: Implement in `apps/web/src/pages/BrowsePage.tsx`**

(a) Delete line 25 (`type BudgetFilter = number | "";`) and line 37 (`const [filterBudget, setFilterBudget] = useState<BudgetFilter>("");`).

(b) Replace the useQuery block (lines 45–60) with (no budget param, stable queryKey):

```tsx
  const { data, isLoading, isError, refetch } = useQuery<{
    results: DiscoverySourceRow[];
    taxonomy?: DiscoveryTaxonomyImages;
  }>({
    queryKey: ["experiences"],
    queryFn: () => {
      const params = new URLSearchParams();
      // Aggregate over the whole catalog page (API max), not the default 50 —
      // otherwise a venue-heavy catalog starves the later sections.
      params.set("limit", "200");
      return api.get<{ results: DiscoverySourceRow[]; taxonomy?: DiscoveryTaxonomyImages }>(
        `/browse?${params}`
      );
    },
  });
```

(c) Replace the lane-visibility block (lines 94–98) with:

```tsx
  const showActivities = filterKind === "" || filterKind === "activity";
  const showRestaurants = filterKind === "" || filterKind === "restaurant";
  // Themed evenings bundle an activity AND a restaurant (operator 2026-07-23):
  // they stay visible under either kind chip; only the pure other-kind lanes
  // drop. The Thema's chip narrows to theme lanes only.
  const showPopular = popular.length > 0 && filterKind !== "theme";
  const showNew = newest.length > 0;
```

(d) In the JSX, the two theme lanes lose their kind gate:
- `{showNew && (` stays (definition changed above).
- Change `{showThemes && discovery.presets.length > 0 && (` to `{discovery.presets.length > 0 && (`.

(e) Delete the budget chip block and its divider (lines 129–141):

```tsx
        <span className="h-6 w-px flex-none bg-cream-deep" aria-hidden="true" />
        <div className="flex items-center gap-2" data-testid="browse-filter-budget">
          {[1, 2, 3, 4, 5].map((tier) => (
            <Chip
              key={tier}
              selected={filterBudget === tier}
              onClick={() => setFilterBudget(filterBudget === tier ? "" : tier)}
              className="flex-none"
            >
              {"€".repeat(tier)}
            </Chip>
          ))}
        </div>
```

(the divider before the city chip at line 142 STAYS — it now separates kind chips from the city chip).

(f) Update the filter-rail comment (lines 110–111) to `{/* Filter rail — one horizontal chip row (kind · city), scrolls on narrow screens like the e-commerce filter bars it mirrors. */}` and the top-of-lane comment at line 74 keeps its date.

- [ ] **Step 4: Run tests to verify they pass**

```bash
pnpm --filter @novel/web test -- --run src/pages/__tests__/BrowsePage.test.tsx
```

Expected: PASS (all tests).

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/pages/BrowsePage.tsx apps/web/src/pages/__tests__/BrowsePage.test.tsx
git commit -m "feat(browse): kind chips filter within lanes, themes count as both kinds, drop € chips"
```

---

### Task 3: G1 — e2e browse spec update

**Files:**
- Modify: `apps/web/e2e/browse.spec.ts`

**Interfaces:**
- Consumes: `data-testid` contract from Task 2.

- [ ] **Step 1: Replace the third describe block (lines 49–73)**

The old test "browse grid shows results with budgetTier filter param" tests a UI that no longer exists. Replace the whole `test.describe("browse page — filters and params", …)` block with:

```ts
test.describe("browse page — filter rail (operator 2026-07-23)", () => {
  test("no € budget chips; themes stay visible under the Activities chip", async ({ page }) => {
    await setLanguage(page, "en");
    await stubApi(page);

    // Stub the /browse data fetch (never the /browse document navigation itself)
    await page.route(/\/browse(\?.*)?$/, async (route) => {
      const req = route.request();
      if (req.method() !== "GET" || req.resourceType() === "document") return route.fallback();
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          results: [
            { entityType: "activity", activity_id: 1, price_tier: 2, theme_tags: ["artsy"], categories: ["art"], distance_km: 1.2 },
            { entityType: "themed", theme_id: 9, name: "Artist's Evening", slug: "artists-evening", price_tier: "themed", theme_tags: ["artsy"] },
          ],
        }),
      });
    });

    await page.goto("/browse");
    await page.locator("[data-testid='browse-grid']").waitFor({ state: "visible" });
    await expect(page.locator("[data-testid='browse-filter-budget']")).toHaveCount(0);
    // Themed evenings contain an activity → the Themes lane survives the kind filter.
    await page.getByRole("button", { name: "Activities" }).click();
    await expect(page.locator("[data-testid='browse-section-themes']")).toBeVisible();
    await expect(page.locator("[data-testid='browse-section-cuisines']")).toHaveCount(0);
  });
});
```

- [ ] **Step 2: Run the spec**

```bash
cd apps/web && npx playwright test e2e/browse.spec.ts --reporter=line; cd ../..
```

Expected: all browse tests PASS. (If the local `.env.e2e.local` stub-API confounder bites — it points VITE_API_BASE_URL at :8091 — these specs stub their own routes and are unaffected; if the run fails on unrelated auth, check that file was left restored.)

- [ ] **Step 3: Commit**

```bash
git add apps/web/e2e/browse.spec.ts
git commit -m "test(e2e): browse filter rail — no budget chips, themes persist under kind chips"
```

---

### Task 4: G2 — shared schemas, constants, voucher route, worker test hygiene

**Files:**
- Modify: `packages/shared/src/schemas.ts:86,126,559,592`
- Modify: `packages/shared/src/constants.ts:161-170`
- Modify: `services/api/src/routes/vouchers.ts:42`
- Modify: `services/worker/src/__tests__/app.test.ts:1544`

**Interfaces:**
- Produces: `BookingCreate.budgetTier` / browse `budgetTier` / `VenueUpsert.priceTier` all `min(1).max(4)`; `VOUCHER_AMOUNTS_EUR` = `{1: 29.99, 2: 49.99, 3: 74.99, 4: 99.99}` (tier-5 149.99 deleted; whole map dies in G4); `VoucherCreateBody.budgetTier` max 4.

- [ ] **Step 1: schemas.ts — four one-token edits**

At each of lines 86, 126, 559, 592 change `.max(5)` to `.max(4)`:

```ts
// line 86  (browse query param)
budgetTier: z.coerce.number().int().min(1).max(4).optional(),
// line 126 (BookingCreate)
budgetTier: z.number().int().min(1).max(4),
// lines 559 & 592 (VenueUpsert activity/restaurant)
priceTier: z.number().int().min(1).max(4),
```

- [ ] **Step 2: constants.ts — shrink the voucher map**

Replace lines 161–170 with:

```ts
/** NOVA-39: gift-voucher face values in EUR, keyed by budget tier 1–4
 *  (bands 2026-07-23: € 0–25 · €€ 25–50 · €€€ 50–100 · €€€€ 100+ p.p.).
 *  Charged to the buyer at checkout; the "budget unlocked" for the recipient.
 *  Keep in sync with gift.tier*Price i18n keys. Superseded by the 3-product
 *  gift model (G4, spec 2026-07-23) — delete this map when that lands. */
export const VOUCHER_AMOUNTS_EUR: Record<number, number> = {
  1: 29.99,
  2: 49.99,
  3: 74.99,
  4: 99.99,
};
```

- [ ] **Step 3: vouchers.ts line 42**

```ts
  budgetTier: z.number().int().min(1).max(4),
```

- [ ] **Step 4: worker test fixture hygiene (app.test.ts:1544)**

Tier 5 venues no longer exist; keep the same drop-behavior with a valid tier:

```ts
      preferredPriceTier: 4, // budget_tier 2 → |4−2| > 1, price filter drops it
```

- [ ] **Step 5: Run the affected suites**

```bash
pnpm --filter @novel/shared test 2>/dev/null || pnpm --filter @novel/shared build
pnpm --filter @novel/api test
pnpm --filter @novel/worker test
```

Expected: PASS. (api vouchers tests use tiers 2–4 only; worker integration test asserts SERVICE_FEE values, untouched here.)

- [ ] **Step 6: Commit**

```bash
git add packages/shared/src/schemas.ts packages/shared/src/constants.ts services/api/src/routes/vouchers.ts services/worker/src/__tests__/app.test.ts
git commit -m "feat(budget): 4-tier validation across shared schemas, voucher route, worker fixture"
```

---

### Task 5: G2 — web UI touchpoints (BookingPage, GiftPage, PartnersTab, i18n)

**Files:**
- Modify: `apps/web/src/pages/BookingPage.tsx:827-832`
- Modify: `apps/web/src/pages/GiftPage.tsx:16,129`
- Modify: `apps/web/src/components/ui/PartnersTab.tsx:599,912`
- Modify: `apps/web/src/i18n/locales/nl.json:503-507,1310,1516-1525`
- Modify: `apps/web/src/i18n/locales/en.json:503-507,1310,1516-1525`

**Interfaces:**
- Consumes: `t("book.budget1")..t("book.budget4")` — key `book.budget5` is DELETED, so no component may render tier 5 (Task 4 already caps validation at 4).

- [ ] **Step 1: BookingPage — four pills**

Line 832: `{[1, 2, 3, 4, 5].map((tier) => {` → `{[1, 2, 3, 4].map((tier) => {`.
Update the comment above (lines 827–829) to:

```tsx
        {/* Budget — four tappable €-pills (operator 2026-07-23: € 0–25 ·
            €€ 25–50 · €€€ 50–100 · €€€€ 100+ p.p.). The full range lives in
            the native hover tooltip (title) and in the ⓘ caption below,
            which also serves touch devices. */}
```

Default `useState(2)` at line 294 stays (€€ 25–50 is the sensible middle default).

- [ ] **Step 2: GiftPage — four tiles**

Line 16: `const TIERS = [1, 2, 3, 4, 5] as const;` → `const TIERS = [1, 2, 3, 4] as const;`
Line 129: `"grid grid-cols-1 sm:grid-cols-5 gap-3"` → `"grid grid-cols-1 sm:grid-cols-4 gap-3"`

- [ ] **Step 3: PartnersTab — admin bounds**

At BOTH line 599 (activity form) and line 912 (restaurant form): `max="5"` → `max="4"`.

- [ ] **Step 4: i18n — nl.json**

Replace lines 503–507:

```json
    "budget1": "€ · tot €25 p.p.",
    "budget2": "€€ · €25–50 p.p.",
    "budget3": "€€€ · €50–100 p.p.",
    "budget4": "€€€€ · €100+ p.p.",
```

(the `budget5` line is deleted — watch the trailing comma on `budget4`).

Line 1310: `"priceTier": "Prijsniveau (1–4)",`

Lines 1516–1525 (gift tiers): delete the `tier5Label` and `tier5Price` lines; the four remaining label/price pairs stay as-is (`"€ zuinig"` … `"€€€€ luxe"`, `"€29,99"` … `"€99,99"`).

- [ ] **Step 5: i18n — en.json (mirror)**

Replace lines 503–507:

```json
    "budget1": "€ · up to €25 p.p.",
    "budget2": "€€ · €25–50 p.p.",
    "budget3": "€€€ · €50–100 p.p.",
    "budget4": "€€€€ · €100+ p.p.",
```

Line 1310: `"priceTier": "Price tier (1–4)",`

Delete `tier5Label` / `tier5Price` (lines 1520, 1525); keep tier1–4 pairs.

- [ ] **Step 6: Verify no stragglers reference tier 5**

```bash
cd /c/Users/ThomasCortebeeck/novel-experience-flowfix
grep -rn "budget5\|tier5Label\|tier5Price\|budget-5" apps/web/src apps/web/e2e --include="*.ts*" --include="*.json"
```

Expected: NO matches. Also confirm gift.spec.ts assertions still hold (`"€€ moderate"` / `"€€ gemiddeld"` are tier-2 labels — unchanged).

- [ ] **Step 7: Run web suite + i18n checker**

```bash
pnpm --filter @novel/web test
node apps/web/scripts/check-i18n.mjs
```

Expected: PASS. BookingPage.test.tsx clicks `budget-4` (still the max pill) — passes unchanged.

- [ ] **Step 8: Commit**

```bash
git add apps/web/src/pages/BookingPage.tsx apps/web/src/pages/GiftPage.tsx apps/web/src/components/ui/PartnersTab.tsx apps/web/src/i18n/locales/nl.json apps/web/src/i18n/locales/en.json
git commit -m "feat(budget): 4-tier UI — booking pills, gift tiles, admin bounds, new band labels"
```

---

### Task 6: G2 — migration + schema.sql mirror + replay verification

**Files:**
- Create: `services/api/src/db/migrations/2026-07-23-budget-4tier.sql`
- Modify: `services/api/src/db/schema.sql:146,833` + append migration block at end

**Interfaces:**
- Produces: named CHECK constraints `activities_price_tier_1_4`, `restaurants_price_tier_1_4`, `bookings_budget_tier_1_4`, `vouchers_budget_tier_1_4`. The UPDATE remaps are guarded on the ABSENCE of those constraints — that is the idempotency marker (no DO blocks, AI-path runner accepts it, double-apply skips the remap).

- [ ] **Step 1: Write `services/api/src/db/migrations/2026-07-23-budget-4tier.sql`**

```sql
-- ─── 2026-07-23: budget/price tiers 5 → 4 (operator decision, spec G2) ───────
-- New bands: 1 = € 0–25 · 2 = €€ 25–50 · 3 = €€€ 50–100 · 4 = €€€€ 100+ p.p.
-- Data remap old→new: 1,2→1 · 3→2 · 4→3 · 5→4  (old ≥ 2 ⇒ new = old − 1).
--
-- Idempotency WITHOUT DO blocks (AI-path additive guard rejects DO): each
-- UPDATE only runs while the *_1_4 CHECK this file adds afterwards is absent.
-- On re-apply (schema.sql replay contract) the constraint exists → remap skips.
-- Statement order matters: remap BEFORE the new CHECK (tier-5 rows would
-- violate it), and the UPDATE guard is evaluated before its own DROP/ADD pair.

UPDATE activities SET price_tier = price_tier - 1
 WHERE price_tier BETWEEN 2 AND 5
   AND NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'activities_price_tier_1_4');
ALTER TABLE activities DROP CONSTRAINT IF EXISTS activities_price_tier_1_4;
ALTER TABLE activities ADD CONSTRAINT activities_price_tier_1_4 CHECK (price_tier BETWEEN 1 AND 4);

UPDATE restaurants SET price_tier = price_tier - 1
 WHERE price_tier BETWEEN 2 AND 5
   AND NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'restaurants_price_tier_1_4');
ALTER TABLE restaurants DROP CONSTRAINT IF EXISTS restaurants_price_tier_1_4;
ALTER TABLE restaurants ADD CONSTRAINT restaurants_price_tier_1_4 CHECK (price_tier BETWEEN 1 AND 4);

UPDATE bookings SET budget_tier = budget_tier - 1
 WHERE budget_tier BETWEEN 2 AND 5
   AND NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'bookings_budget_tier_1_4');
ALTER TABLE bookings DROP CONSTRAINT IF EXISTS bookings_budget_tier_check;   -- inline 1..5 (auto-named)
ALTER TABLE bookings DROP CONSTRAINT IF EXISTS bookings_budget_tier_1_4;     -- re-apply safety
ALTER TABLE bookings ADD CONSTRAINT bookings_budget_tier_1_4 CHECK (budget_tier BETWEEN 1 AND 4);

UPDATE vouchers SET budget_tier = budget_tier - 1
 WHERE budget_tier BETWEEN 2 AND 5
   AND NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'vouchers_budget_tier_1_4');
ALTER TABLE vouchers DROP CONSTRAINT IF EXISTS vouchers_budget_tier_check;   -- inline 1..5 (auto-named)
ALTER TABLE vouchers DROP CONSTRAINT IF EXISTS vouchers_budget_tier_1_4;     -- re-apply safety
ALTER TABLE vouchers ADD CONSTRAINT vouchers_budget_tier_1_4 CHECK (budget_tier BETWEEN 1 AND 4);
```

- [ ] **Step 2: Mirror into schema.sql**

(a) Line 146: `budget_tier        INT NOT NULL CHECK (budget_tier BETWEEN 1 AND 5),` → `… BETWEEN 1 AND 4),`
(b) Line 833: `budget_tier       SMALLINT      NOT NULL CHECK (budget_tier BETWEEN 1 AND 5),` → `… BETWEEN 1 AND 4),`
(c) Append at the very end of schema.sql the EXACT same block as the migration file, with the header comment's first line replaced by:

```sql
-- ─── 2026-07-23: budget/price tiers 5 → 4 (operator, spec G2) ────────────────
-- Mirrors migrations/2026-07-23-budget-4tier.sql (prod applies that file).
```

Replay reasoning (why this survives double-apply — the memory rule's failure class): fresh DB → inline CHECKs are already 1..4 (auto-named `*_check`), tables empty, UPDATEs no-op, DROP `*_check` + ADD `*_1_4` swaps names. Second apply over seeded data (integration suite seeds bookings with tier 2) → `*_1_4` exists ⇒ UPDATEs skip; DROP IF EXISTS + ADD re-create the same constraint over already-valid data. No DO-guard-on-dropped-index class of break: this block drops no indexes.

- [ ] **Step 3: Guard-runner pre-check (must accept the file)**

```bash
cd /c/Users/ThomasCortebeeck/novel-experience-flowfix
node -e "
const { assertAdditiveMigration } = require('./packages/db/dist/sync/guards.js');
" 2>/dev/null || npx tsx -e "
import { assertAdditiveMigration } from './packages/db/src/sync/guards.ts';
import { readFileSync } from 'fs';
assertAdditiveMigration(readFileSync('./services/api/src/db/migrations/2026-07-23-budget-4tier.sql','utf8'));
console.log('guard: ACCEPTED');
"
```

Expected: `guard: ACCEPTED` (UPDATE + guarded ALTER DROP CONSTRAINT IF EXISTS are on the allow-list).

- [ ] **Step 4: Double-apply on throwaway Postgres + seeded-remap check**

```bash
podman run -d --name novel-schema-check -e POSTGRES_USER=novel -e POSTGRES_PASSWORD=novel -e POSTGRES_DB=novel -p 5434:5432 postgres:15
sleep 5
podman exec -i novel-schema-check psql -v ON_ERROR_STOP=1 -U novel -d novel < services/api/src/db/schema.sql
# seed old-tier data BETWEEN applies to prove the guard skips the remap on replay
podman exec -i novel-schema-check psql -v ON_ERROR_STOP=1 -U novel -d novel -c "
INSERT INTO users (firebase_uid, email) VALUES ('replay-u1','replay@test.dev');
INSERT INTO bookings (user_id, type, group_size, budget_tier, date, language, status)
SELECT user_id, 'single', 2, 3, '2026-08-01', 'nl', 'submitted' FROM users WHERE firebase_uid='replay-u1';"
podman exec -i novel-schema-check psql -v ON_ERROR_STOP=1 -U novel -d novel < services/api/src/db/schema.sql
podman exec -i novel-schema-check psql -U novel -d novel -c "SELECT budget_tier FROM bookings;"
```

Expected: both applies exit 0; final SELECT shows `3` (NOT 2 — the replay must NOT re-remap seeded data). If the users INSERT fails on required columns, check `\d users` and add the minimal NOT NULL columns — adapt, the point is one bookings row with tier 3 seeded between applies.

Then prove the migration file itself remaps once and only once on a 1-AND-5 dataset:

```bash
podman exec -i novel-schema-check psql -v ON_ERROR_STOP=1 -U novel -d novel -c "
ALTER TABLE bookings DROP CONSTRAINT IF EXISTS bookings_budget_tier_1_4;
ALTER TABLE bookings ADD CONSTRAINT bookings_budget_tier_check CHECK (budget_tier BETWEEN 1 AND 5);
UPDATE bookings SET budget_tier = 5;"
podman exec -i novel-schema-check psql -v ON_ERROR_STOP=1 -U novel -d novel < services/api/src/db/migrations/2026-07-23-budget-4tier.sql
podman exec -i novel-schema-check psql -v ON_ERROR_STOP=1 -U novel -d novel < services/api/src/db/migrations/2026-07-23-budget-4tier.sql
podman exec -i novel-schema-check psql -U novel -d novel -c "SELECT budget_tier FROM bookings;"
```

Expected: `4` (5→4 once; second apply skipped, NOT 3).

- [ ] **Step 5: RUN_DB_TESTS=1 integration suite (memory rule — api suite silently skips it)**

```bash
cd services/api
RUN_DB_TESTS=1 DATABASE_URL=postgres://novel:novel@localhost:5434/novel npx vitest run src/__tests__/booking-state-machine.integration.test.ts
cd ../..
podman rm -f novel-schema-check
```

Expected: all integration tests PASS (they seed bookings with budget_tier 2, valid under 1..4).

- [ ] **Step 6: Commit**

```bash
git add services/api/src/db/migrations/2026-07-23-budget-4tier.sql services/api/src/db/schema.sql
git commit -m "feat(db): 5→4 budget/price tiers — guarded remap migration + schema.sql mirror"
```

---

### Task 7: Full verification

**Files:** none (verification only)

- [ ] **Step 1: Full monorepo suites**

```bash
cd /c/Users/ThomasCortebeeck/novel-experience-flowfix
pnpm turbo lint typecheck test build
```

Expected: all green. Known trap: `pnpm lint` at root also runs the i18n step in CI — `node apps/web/scripts/check-i18n.mjs` already verified in Task 5.

- [ ] **Step 2: Bundle budget**

```bash
node apps/web/scripts/check-bundle-budget.mjs
```

Expected: PASS (removals only — budget shrinks if anything; ceiling is 1400 kB).

- [ ] **Step 3: Targeted e2e (browse, gift, booking funnel)**

```bash
cd apps/web
npx playwright test e2e/browse.spec.ts e2e/gift.spec.ts e2e/booking.spec.ts --reporter=line
cd ../..
```

Expected: PASS. If a booking spec selects a budget pill by testid `budget-5`, it will fail loudly — change it to `budget-4` (grep in Task 5 Step 6 should already have caught this; expected: no such reference).

---

### Task 8: Push + PR — ⛔ REQUIRES PER-PUSH OK FROM THE OPERATOR

**Files:** none

- [ ] **Step 1: Ask the operator for the per-push OK** (hard rail — never push without it). Present: branch `feat/gift-budget-profile`, target `develop`, commit list.

- [ ] **Step 2: After OK — push and open the PR**

```bash
git push -u origin feat/gift-budget-profile
gh pr create --base develop --title "feat: browse kind-filters within lanes + 4-tier budget (spec G1+G2)" --body "$(cat <<'EOF'
## G1 — Browse filter fix
- Kind chips filter WITHIN lanes; themed evenings count as BOTH activity and restaurant (they contain both), so theme lanes survive either kind chip; Thema's chip narrows to themes only.
- € budget chips removed from /browse (the `budgetTier` query param stays server-side).

## G2 — Budget: 5 tiers → 4, app-wide
- New bands: € 0–25 · €€ 25–50 · €€€ 50–100 · €€€€ 100+ (activities AND restaurants).
- Validation max 4 in shared schemas + voucher route; 4 pills on /book; 4 gift tiles; admin price-tier bound 1–4; i18n band labels updated, tier-5 keys deleted.
- Migration `2026-07-23-budget-4tier.sql`: DO-free idempotent remap (old ≥2 ⇒ −1) + named 1..4 CHECKs; schema.sql mirrored; verified with double-apply on throwaway PG (seeded-between-applies guard test) + RUN_DB_TESTS=1 integration suite.
- Worker ±1 gate and browse `price_tier <=` untouched per spec.

Spec: docs/superpowers/specs/2026-07-23-gift-budget-profile-design.md (G1+G2)

⚠️ Deploy order after merge: deploy code FIRST, then apply the prod migration immediately (short window where stored old-band tiers are read by new-band code is accepted; the reverse order would let 5-tier UI writes hit a 1..4 CHECK).

🤖 Generated with [Claude Code](https://claude.com/claude-code)
EOF
)"
```

- [ ] **Step 3: Watch CI**

```bash
gh pr checks --watch
```

Expected: CI, Integration (this one exercises the schema.sql replay contract for real), E2E all green. Fix and re-push (with a fresh per-push OK) if not.

---

### Task 9: Post-merge ops — prod migration + canary (after operator merges + deploys)

**Files:** none (ops; uses existing guarded runner)

Sequence (operator merges the PR in the GitHub UI and triggers Deploy; then):

- [ ] **Step 1: Pre-migration canary (READ-ONLY) via cloud-sql-proxy**

Start proxy (binary at `AppData/Local/Google/Cloud SDK/google-cloud-sdk/bin/cloud-sql-proxy`, instance from secret; always `--project=novel-experience-c405f`; kill any stale listener on :5433 first). Fetch `database-url` secret IN-PROCESS (never print), rebuild host as `127.0.0.1:5433`. Then run:

```sql
SELECT 'activities' AS t, price_tier AS tier, count(*) FROM activities GROUP BY 2
UNION ALL SELECT 'restaurants', price_tier, count(*) FROM restaurants GROUP BY 2
UNION ALL SELECT 'bookings', budget_tier, count(*) FROM bookings GROUP BY 2
UNION ALL SELECT 'vouchers', budget_tier, count(*) FROM vouchers GROUP BY 2
ORDER BY 1, 2;
```

Record the counts (expected from earlier exploration: venues only on tiers 2/3/4).

- [ ] **Step 2: Apply via the guarded runner**

```bash
pnpm db:migrate-prod services/api/src/db/migrations/2026-07-23-budget-4tier.sql
```

(runner requires DATABASE_URL host 127.0.0.1/localhost — the proxy URL from Step 1).

- [ ] **Step 3: Post-migration canary**

Re-run the Step 1 query. Expected: every tier-N bucket moved to N−1 for N≥2 with IDENTICAL counts (tier 2/3/4 venues → 1/2/3); no tier outside 1..4; `SELECT conname FROM pg_constraint WHERE conname LIKE '%_1_4';` returns all four names. Then a live smoke: /book shows 4 pills, /browse has no € chips, /gift shows 4 tiles on app.novel-experience.com.

---

## Self-review notes (done at plan time)

- **Spec coverage G1:** within-lane filtering ✓ (Task 2), themes-as-both-kinds ✓ (Tasks 2–3), € chips removed with server param kept ✓ (Task 2 keeps schemas.ts:86 param, only max drops to 4).
- **Spec coverage G2:** every listed touchpoint has a task — schemas.ts:86/126/559/592 (T4), schema.sql:146/833 (T6), filters.ts:66 explicitly untouched, browse `<=` untouched, i18n budget1..4 + delete 5 (T5), booking pills ×4 (T5), admin 1–4 (T5), gift labels (T5), VOUCHER_AMOUNTS_EUR shrunk to 4 keys — NOT deleted yet: GiftPage/vouchers.ts still consume it until G4 replaces the gift model; the spec's "DELETED (superseded by G4)" is honored in the G4 PR, with a pointer comment left in constants.ts (T4 Step 2).
- **Migration path decision (spec left it open):** the allow-list permits UPDATE and guarded DROP CONSTRAINT → AI guarded-runner path, no operator psql needed.
- **Type consistency:** testids `budget-1..4`, constraint names `*_1_4`, i18n keys `book.budget1..4` used consistently across tasks.
