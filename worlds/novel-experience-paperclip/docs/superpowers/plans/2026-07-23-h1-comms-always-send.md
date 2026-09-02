# H1 — Comms Simplification (always-send day-of + 3-toggle profile) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Day-of WhatsApp sequences become unconditional (transactional), and the profile's Communicatievoorkeuren section shrinks to three marketing-class toggles (News from Novel / third parties / push).

**Architecture:** Remove the single `whatsappEnabled` gate in the worker's day-of sweep (plus its now-dead pref lookup and the redundant game-slot guard); in the web app, delete the "Speelse WhatsApp-verrassingen" toggle row and repurpose the marketing/advertising copy. No API change (`PATCH /me/consent` keeps accepting `whatsappEnabled` for compat), no migration (the `whatsapp_enabled` column stays, append-only posture).

**Tech Stack:** Express worker (vitest), React + i18next (vitest/RTL), Playwright e2e.

## Global Constraints

- Spec: `docs/superpowers/specs/2026-07-23-comms-city-landing-stripe-design.md` §H1.
- Acceptance criterion (spec): the day-of simulation test run with `whatsapp_enabled=false` still enqueues the full sequence.
- `whatsapp_enabled` column and `PATCH /me/consent` compat stay — nothing user-facing writes it anymore.
- Transactional note copy stays: "Boekingsbevestigingen en je dag-programma worden altijd verstuurd."
- Branch: `feat/h1-comms-always-send` stacked on `fix/e2e-guest-surface-debt` (unpushed, holds the spec).

---

### Task 1: Worker — day-of sequence always sends

**Files:**
- Modify: `services/worker/src/app.ts:2427` (declaration), `:2455-2481` (pref lookup), `:2651-2657` (gate), `:2828` (game-slot guard)
- Test: `services/worker/src/__tests__/app.test.ts:426-436`

**Interfaces:**
- Consumes: existing `makeSeqApp({ whatsappEnabled })` test factory — its `user_channel_prefs` mock branch stays so the test proves the pref is *ignored*, not just unread.
- Produces: day-of sweep behavior later tasks/PRs (H4 essentials sweep) rely on: sends gated only by `b.date === today && (status confirmed|day_of)`.

- [ ] **Step 1: Flip the test to pin always-send**

Replace the test at `services/worker/src/__tests__/app.test.ts:426-436` with:

```ts
  it("enqueues the full sequence even when whatsapp_enabled is false (day-of is transactional — operator 2026-07-23)", async () => {
    const { app, insertedSteps } = makeSeqApp({ whatsappEnabled: false });
    const res = await request(app)
      .post("/tasks/dayof")
      .set("X-Worker-Token", "test-secret")
      .send({ asOf: ASOF });

    expect(res.status).toBe(200);
    expect(res.body.sequenceMessages).toBe(4);
    expect(insertedSteps).toEqual([
      "day_of_reveal",
      "dayof_fact_leg1_1",
      "dayof_post_activity",
      "dayof_dinner_game_offer",
    ]);
  });
```

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm --filter @novel/worker exec vitest run src/__tests__/app.test.ts -t "transactional"`
Expected: FAIL — `sequenceMessages` is 0 (gate still active).

- [ ] **Step 3: Remove the gate in `services/worker/src/app.ts`**

3a. Delete line 2427: `let whatsappEnabled = false;`

3b. Collapse the `Promise.all` at 2455-2479 to the single slot query and delete the assignment at 2481:

```ts
      const { rows: seqSlotRows } = await dbQuery<SeqSlotRow>(
        `SELECT bs.slot_type, bs.confirmed_time, bs.matched_entity_id, ...unchanged SQL...`,
        [b.booking_id],
      );
```

(keep the SQL body byte-identical; only the `Promise.all` wrapper, the `prefRows` query, and `whatsappEnabled = prefRows[0]?...` go)

3c. Comment block 2651-2656: replace "Respects whatsapp_enabled channel pref;" with "Transactional — always sent (operator 2026-07-23), no channel-pref gate;"

3d. Line 2657: `if (whatsappEnabled && b.date === today && ...)` → `if (b.date === today && ...)`

3e. Line 2828: `if (dueGameSlots.length > 0 && whatsappEnabled)` → `if (dueGameSlots.length > 0)`

- [ ] **Step 4: Run the whole worker suite**

Run: `pnpm --filter @novel/worker test`
Expected: all pass (dayof.mediaSource.test.ts mocks `user_channel_prefs` — branch simply never fires now).

- [ ] **Step 5: Commit**

```bash
git add services/worker/src/app.ts services/worker/src/__tests__/app.test.ts
git commit -m "fix(worker): day-of sequence is transactional — remove whatsapp_enabled gate (H1)"
```

### Task 2: Web — Communicatievoorkeuren = 3 toggles + repurposed copy

**Files:**
- Modify: `apps/web/src/pages/ProfilePage.tsx:741-767,831-844` (CommunicationPreferencesSection)
- Modify: `apps/web/src/i18n/locales/nl.json:1437-1442`, `apps/web/src/i18n/locales/en.json:1437-1442`
- Test: `apps/web/src/pages/__tests__/ProfilePage.test.tsx`

**Interfaces:**
- Consumes: `renderPage(true)` helper (ProfilePage.test.tsx:84); testids `comm-prefs-*-row`.
- Produces: section with exactly `comm-prefs-marketing-row`, `comm-prefs-advertising-row`, `comm-prefs-push-row`; e2e (Task 3) relies on these three testids and the absence of `comm-prefs-whatsapp-row`.

- [ ] **Step 1: Write the failing test** (append to the comm-prefs describe block in ProfilePage.test.tsx, using the file's existing imports)

```tsx
  it("shows exactly three toggles — WhatsApp surprises row is gone (spec H1)", async () => {
    renderPage(true);
    await waitFor(() =>
      expect(screen.getByTestId("comm-prefs-marketing-row")).toBeInTheDocument(),
    );
    expect(screen.queryByTestId("comm-prefs-whatsapp-row")).not.toBeInTheDocument();
    expect(screen.getByTestId("comm-prefs-advertising-row")).toBeInTheDocument();
    expect(screen.getByTestId("comm-prefs-push-row")).toBeInTheDocument();
    expect(screen.getAllByRole("switch")).toHaveLength(3);
  });
```

(If `getAllByRole("switch")` picks up switches outside the section, scope with `within(screen.getByTestId("comm-prefs-marketing-row").closest("section")!)` — or drop that one assertion; the testid assertions carry the test.)

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm --filter @novel/web exec vitest run src/pages/__tests__/ProfilePage.test.tsx -t "three toggles"`
Expected: FAIL — whatsapp row present / 4 switches.

- [ ] **Step 3: Edit `ProfilePage.tsx`**

- Delete state line 741 (`const [whatsapp, setWhatsapp] = ...`), `handleWhatsapp` (764-767), the whatsapp row JSX (831-844), and `whatsappEnabled?: boolean;` from the save-mutation body type (753). Keep `whatsappEnabled` in `ProfileData` (API still returns it).

- [ ] **Step 4: Update i18n copy (both locales, keys 1437-1442)**

nl.json — delete `commPrefsWhatsappLabel`/`commPrefsWhatsappHint`, then:

```json
    "commPrefsMarketingLabel": "Nieuwtjes van Novel",
    "commPrefsMarketingHint": "Nieuwe ervaringen en inspiratie, via e-mail of WhatsApp. Pas dit altijd aan.",
    "commPrefsAdvertisingLabel": "Aanbiedingen via partners en advertenties",
    "commPrefsAdvertisingHint": "Relevante aanbiedingen via partners en advertenties elders, en meten hoe onze advertenties het doen. Niets persoonlijks, niets verkocht.",
```

en.json — delete the two WhatsApp keys, then:

```json
    "commPrefsMarketingLabel": "News from Novel",
    "commPrefsMarketingHint": "New experiences and inspiration, by email or WhatsApp. You can change this any time.",
    "commPrefsAdvertisingLabel": "Offers via partners and ads",
    "commPrefsAdvertisingHint": "Relevant offers via partners and ads elsewhere, and measuring how our ads do. Nothing personal, nothing sold.",
```

- [ ] **Step 5: Run web tests + lint**

Run: `pnpm --filter @novel/web exec vitest run src/pages/__tests__/ProfilePage.test.tsx` then `pnpm --filter @novel/web test` and `pnpm --filter @novel/web lint`
Expected: all pass (i18n key-parity check included in the suite).

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/pages/ProfilePage.tsx apps/web/src/i18n/locales/nl.json apps/web/src/i18n/locales/en.json apps/web/src/pages/__tests__/ProfilePage.test.tsx
git commit -m "feat(profile): Communicatievoorkeuren = 3 toggles; WhatsApp-surprises toggle removed (H1)"
```

### Task 3: E2E — comm-prefs spec matches the new contract

**Files:**
- Modify: `apps/web/e2e/comm-prefs.spec.ts`

**Interfaces:**
- Consumes: testids from Task 2; existing stub helpers in the spec file.
- Produces: green comm-prefs spec under CI conditions.

- [ ] **Step 1: Rewrite the stale assertions**

- Test "renders section with both toggles off by default (EN)" (line 79): drop the WhatsApp-switch assertion (92-93); assert instead `await expect(page.locator("[data-testid='comm-prefs-whatsapp-row']")).toHaveCount(0);` and keep the marketing-switch check. Rename to "renders section with marketing off by default and no WhatsApp row (EN)". Note: the marketing switch accessible name changes with the new copy — select by row testid, not `{ name: /New evenings/i }`:

```ts
    const marketingToggle = page
      .locator("[data-testid='comm-prefs-marketing-row']")
      .getByRole("switch");
    await expect(marketingToggle).toHaveAttribute("aria-checked", "false");
```

- Delete the "whatsapp toggle fires PATCH /me/consent" test (144-161) entirely.
- Test "toggle state reflects saved consent on reload" (163): keep `stubProfile(page, { marketingOptIn: true, whatsappEnabled: false })`, swap both name-based switch selectors for the row-testid pattern above, and replace the WhatsApp-switch assertion with the `toHaveCount(0)` check.

- [ ] **Step 2: Run the spec serially against a fresh e2e server**

Run (from `apps/web`): `pnpm exec playwright test e2e/comm-prefs.spec.ts --workers=1`
Expected: all pass (Playwright boots `vite --mode e2e` on :4173 itself if the port is free — kill any stale server first).

- [ ] **Step 3: Commit**

```bash
git add apps/web/e2e/comm-prefs.spec.ts
git commit -m "test(e2e): comm-prefs spec — 3-toggle contract, WhatsApp row gone (H1)"
```

### Task 4: Full verification

- [ ] **Step 1:** `pnpm turbo lint typecheck test` at the repo root — expected: all green.
- [ ] **Step 2:** Serial e2e of touched surfaces (from `apps/web`): `pnpm exec playwright test e2e/comm-prefs.spec.ts e2e/profile.spec.ts --workers=1` — expected: all pass.
- [ ] **Step 3:** Commit the plan doc if not yet committed; branch ready for per-push OK.
