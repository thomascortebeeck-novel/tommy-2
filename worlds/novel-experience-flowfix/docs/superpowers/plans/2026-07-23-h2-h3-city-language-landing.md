# H2+H3 — Booking city + experience language · Landing 3 steps Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** /book gains a required city card (Antwerp-only launch) and an explicit experience-language picker; the landing "Hoe werkt het?" section becomes the three-step story (tell us about you → book → the Big Reveal).

**Architecture:** Additive `bookings.city` column (default 'antwerp') + zod enum widened later; language is UI-only (BookingCreate.language exists and the form already sends the UI locale silently — the picker makes it explicit state). Landing change is i18n + markup + the palette-guard count pin.

**Tech Stack:** zod (@novel/shared), Express API, React/i18next, Playwright.

## Global Constraints

- Spec: `docs/superpowers/specs/2026-07-23-comms-city-landing-stripe-design.md` §H2–H3.
- H2: NO migration for language; city column is additive with schema.sql mirror + double-apply verification (throwaway PG + RUN_DB_TESTS=1) before any push.
- H3 step copy (exact, from spec): NL titles "Vertel ons over jullie" / "Boek jullie ervaring" / "De grote onthulling"; bodies per spec §H3. Title "Hoe werkt het?" unchanged.
- H3 ships with H4's promise pending — acceptable inside the same release train per spec.
- Branch: `feat/h2-h3-city-language-landing` stacked on `feat/h1-comms-always-send`.

---

### Task 1: Shared schema + migration + API insert (city)

**Files:**
- Modify: `packages/shared/src/schemas.ts` (BookingCreate, after `language`)
- Create: `services/api/src/db/migrations/2026-07-23-booking-city.sql`
- Modify: `services/api/src/db/schema.sql` (append mirror block)
- Modify: `services/api/src/routes/bookings.ts:178-206` (INSERT)
- Test: `services/api/src/__tests__/api.test.ts` (new test after the audienceType one, line ~233)

**Interfaces:**
- Produces: `BookingCreate.city: "antwerp"` (zod `z.enum(["antwerp"]).default("antwerp")`); bookings INSERT persists `city` as `$17`.

- [ ] **Step 1: Failing API test** (mirror the audienceType test at api.test.ts:194 — same insertParams capture, distinct uids `user-city-1/2/3`):

```ts
  it("persists city — zod default 'antwerp', explicit value ok, junk 422s (spec H2)", async () => {
    const insertParams: unknown[][] = [];
    mockWithTransaction.mockImplementation(async (fn: (c: unknown) => Promise<unknown>) => {
      const fakeClient = {
        query: vi.fn().mockImplementation((text: string, params?: unknown[]) => {
          if (/INSERT INTO bookings/.test(text)) insertParams.push(params ?? []);
          return Promise.resolve({ rows: [{ booking_id: 99 }], rowCount: 1 });
        }),
      };
      return fn(fakeClient);
    });

    stubVerify.mockResolvedValue({ uid: "user-city-1", email: "c@example.com" });
    const r1 = await request(app)
      .post("/bookings").set("Authorization", "Bearer tok")
      .send({ ...BASE_BOOKING, date: nextFriday() });
    expect(r1.status).toBe(201);
    expect(insertParams[0]).toContain("antwerp");

    stubVerify.mockResolvedValue({ uid: "user-city-2", email: "c@example.com" });
    const r2 = await request(app)
      .post("/bookings").set("Authorization", "Bearer tok")
      .send({ ...BASE_BOOKING, date: nextFriday(), city: "antwerp" });
    expect(r2.status).toBe(201);

    stubVerify.mockResolvedValue({ uid: "user-city-3", email: "c@example.com" });
    const r3 = await request(app)
      .post("/bookings").set("Authorization", "Bearer tok")
      .send({ ...BASE_BOOKING, date: nextFriday(), city: "brussels" });
    expect(r3.status).toBe(422);
  });
```

- [ ] **Step 2: Run** `pnpm --filter @novel/api exec vitest run src/__tests__/api.test.ts -t "persists city"` — expect FAIL (unknown key stripped / no antwerp param).
- [ ] **Step 3: schemas.ts** — in BookingCreate after `language: Language.default("nl"),` add:

```ts
    // City scope (spec H2, 2026-07-23): Antwerp-only launch — the enum widens
    // when city #2 arrives. Additive bookings.city column, default 'antwerp'.
    city: z.enum(["antwerp"]).default("antwerp"),
```

- [ ] **Step 4: bookings.ts INSERT** — column list gains `city` after `accessibility_needs`, SELECT gains `$17`, params array gains `booking.city` after `booking.accessibilityNeeds ?? []`.
- [ ] **Step 5: Migration** `services/api/src/db/migrations/2026-07-23-booking-city.sql`:

```sql
-- Spec H2 (2026-07-23): city scope on bookings — Antwerp-only launch.
-- Additive; the app-level zod enum (["antwerp"]) is the write-path guard.
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS city TEXT NOT NULL DEFAULT 'antwerp';
```

Mirror the same statement at the end of `services/api/src/db/schema.sql` (pattern of the avatar_url block).

- [ ] **Step 6: Replay verification** — throwaway PG double-apply + `RUN_DB_TESTS=1` integration test per the schema-sql-replay rule.
- [ ] **Step 7: Run** API suite: `pnpm --filter @novel/api test` — expect green. Commit:

```bash
git add packages/shared/src/schemas.ts services/api/src/routes/bookings.ts services/api/src/db/migrations/2026-07-23-booking-city.sql services/api/src/db/schema.sql services/api/src/__tests__/api.test.ts
git commit -m "feat(booking): city on bookings — Antwerp-only enum + additive column (H2)"
```

### Task 2: Web /book — city card + language chips

**Files:**
- Modify: `apps/web/src/pages/BookingPage.tsx` (state ~294, payload ~455-473, form JSX — city card FIRST section, language chips near start-time)
- Modify: `apps/web/src/i18n/locales/nl.json` + `en.json` (book.* keys)
- Test: `apps/web/src/pages/__tests__/BookingPage.test.tsx`

**Interfaces:**
- Consumes: `BookingCreate.city` from Task 1.
- Produces: payload always carries `city: "antwerp"` and `language` from picker state (init = UI locale). Testids `city-card-antwerp`, `lang-chip-nl`, `lang-chip-en`.

- [ ] **Step 1: Failing unit test** (in the "form polish" describe):

```tsx
  it("city card is preselected (Antwerpen, sole option) and language chips default to the UI locale; both ride into the payload (spec H2)", async () => {
    renderPage(); // file's existing helper
    const cityCard = screen.getByTestId("city-card-antwerp");
    expect(cityCard).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("lang-chip-en")).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByTestId("lang-chip-nl"));
    await submitValidBooking(); // file's existing valid-submit helper pattern
    expect(lastBookingPayload()).toMatchObject({ city: "antwerp", language: "nl" });
  });
```

(Adapt helper names to the file's actual submit pattern used by the audience/start-time tests.)

- [ ] **Step 2:** Run → FAIL (testid missing).
- [ ] **Step 3: BookingPage.tsx** — add state `const [language, setLanguage] = useState<"nl" | "en">(locale);` (after locale derivation; sync once — locale is stable per mount), replace payload `language: locale` with `language,` and add `city: "antwerp" as const,`. JSX: city card section as the FIRST form field (button styled per the audience-card pattern, `aria-pressed`, 📍 Antwerpen, always selected — clicking is a no-op select); language chip pair below start time (two `aria-pressed` chips, labels from i18n).
- [ ] **Step 4: i18n keys** (both locales, in the `book` object):

nl: `"cityLabel": "In welke stad?"`, `"cityAntwerp": "Antwerpen"`, `"cityHint": "Voorlopig enkel Antwerpen — meer steden volgen."`, `"languageLabel": "Taal voor jullie berichten tijdens de ervaring"`, `"languageNl": "Nederlands"`, `"languageEn": "English"`.
en: `"cityLabel": "Which city?"`, `"cityAntwerp": "Antwerp"`, `"cityHint": "Antwerp only for now — more cities coming."`, `"languageLabel": "Language for your messages during the experience"`, `"languageNl": "Nederlands"`, `"languageEn": "English"`.

- [ ] **Step 5:** Web tests + lint green. Commit `feat(booking): city card (Antwerp) + experience-language picker on /book (H2)`.

### Task 3: Landing — three steps (H3)

**Files:**
- Modify: `apps/web/src/i18n/locales/nl.json:44-47` + `en.json:44-47` (landing.step*)
- Modify: `apps/web/src/pages/LandingPage.tsx:254-277`
- Modify: `apps/web/e2e/palette-guard.spec.ts:54` (count 4 → 3)

**Interfaces:**
- Produces: `landing.step1..3` (titles) + `landing.stepBody1..3`; `landing.step4` deleted. `#how` renders 3 `.bg-novel-01` chips.

- [ ] **Step 1: i18n** — nl:

```json
    "step1": "Vertel ons over jullie",
    "step2": "Boek jullie ervaring",
    "step3": "De grote onthulling",
    "stepBody1": "Doe de korte smaakquiz en deel wat we moeten weten — zo kennen we jullie stijl.",
    "stepBody2": "Kies datum, budget en het soort avond — activiteit, restaurant of thema. Wij doen de rest.",
    "stepBody3": "Onze curatoren stellen de perfecte ervaring samen. 24 uur vooraf ontvang je alle essentiële info.",
```

en:

```json
    "step1": "Tell us about you",
    "step2": "Book your experience",
    "step3": "The Big Reveal",
    "stepBody1": "Take the short taste quiz and share what we should know — so we know your style.",
    "stepBody2": "Pick a date, budget and the kind of experience — activity, restaurant or theme. We do the rest.",
    "stepBody3": "Our expert curators design the perfect experience — you get all the essentials 24 hours before.",
```

- [ ] **Step 2: LandingPage.tsx** — `md:grid-cols-4` → `md:grid-cols-3`; map `([1, 2, 3] as const)`; doodles indexed via `const HOW_DOODLES = [STEP_DOODLES[0]!, STEP_DOODLES[2]!, STEP_DOODLES[3]!]` (taste / date-booking / sealed-reveal); step `<p>` becomes title (`font-hand text-ink text-xl`) + body `<p className="text-sm text-ink-soft leading-relaxed max-w-[34ch]">{t(`landing.stepBody${step}`)}</p>`.
- [ ] **Step 3: palette-guard.spec.ts** — `await expect(chips).toHaveCount(4);` → `toHaveCount(3);` (comment "four" → "three").
- [ ] **Step 4:** locale-parity + web tests + lint; serial e2e `palette-guard` + `funnel` + `brand-voice` (grep first for other step-copy pins). Commit `feat(landing): how-it-works = 3 steps with body copy (H3)`.

### Task 4: Funnel e2e payload assertions + full verification

**Files:**
- Modify: `apps/web/e2e/funnel.spec.ts` (payload capture in the happy-path test)

- [ ] **Step 1:** In the happy-path test, before submit, capture the POST body:

```ts
      let bookingPayload: Record<string, unknown> | undefined;
      page.on("request", (req) => {
        if (req.method() === "POST" && /\/bookings$/.test(req.url())) {
          bookingPayload = req.postDataJSON() as Record<string, unknown>;
        }
      });
```

After the URL assertion: `expect(bookingPayload).toMatchObject({ city: "antwerp", language: lang });` plus an on-page check before submit: city card `aria-pressed=true`, language chip for `lang` `aria-pressed=true`.

- [ ] **Step 2:** Serial e2e: `pnpm exec playwright test e2e/funnel.spec.ts e2e/palette-guard.spec.ts e2e/booking*.spec.ts --workers=1` (whichever booking specs exist) — green.
- [ ] **Step 3:** `pnpm turbo lint typecheck test` — green. Commit remaining test files.
