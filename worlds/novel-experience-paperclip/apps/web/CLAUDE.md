# apps/web — frontend guide

> Auto-loaded by Claude Code when working in `apps/web/`. Root rules still apply:
> [`../../CLAUDE.md`](../../CLAUDE.md).

## Where components live (review D1, 2026-08-06)

- `src/components/ui/` — **generic primitives ONLY** (Button, Card, Chip, Tag, Badge, Skeleton,
  EmptyState, QueryError, Logo, icons, Lane, AxisSliders, TasteChips, …).
- `src/components/admin/` — the admin CMS surface: `PartnersTab`, `GamesTab`, `UsersTab`,
  `CategoriesTab`, `FlowsTab`, `FlowPreview`, `TaxonEditForm`, `ThemesPanel`,
  `AdminQueueSkeleton`, plus the existing `admin/marketing/` folder. **New admin UI goes here,
  never in `ui/`.**
- ⚠️ `MysteryTimeline` intentionally stays in `ui/` — it is customer-facing
  (BookingStatusPage + StyleguidePage), not admin CMS.
- `src/lib/hooks/` — React hooks (`useBookingStatus`, `useConsent`,
  `usePrefersReducedMotion`, `useReveal`). Hooks do NOT belong loose in `lib/`.

## Bundle budget — a conscious, dated edit

Ceiling lives in `scripts/check-bundle-budget.mjs`: `BUDGET.js` (total raw JS, currently
**1440 kB**), `BUDGET.css` (60 kB), 200 kB gzip per chunk, 110 kB gzip landing entry.
Raising a ceiling is a deliberate edit WITH a dated comment explaining the growth — never
silent creep. Standing reduction lever: lazy-load `vendor-firebase` (~450 kB).
Run after `vite build`: `pnpm --filter @novel/web bundle:check`.

## Imports

No path aliases — imports are **relative** (`../../lib/api`). Moving a file means fixing every
specifier; `tsc` is the authoritative worklist (it catches multi-line imports, `vi.mock("…")`
path strings and dynamic `import("…")` refs that a line-grep misses).

## Testing

`pnpm --filter @novel/web test` (vitest + Testing Library). ⚠️ `BookingPage.test.tsx` and a few
page suites flake **locally on Windows** under parallel load (jsdom/userEvent timing) while
passing in CI — CI is the source of truth; re-run the file alone before believing a failure.

E2E: `pnpm --filter @novel/web test:e2e` (Playwright). Guest-surface specs need
`startSignedOut()` — see the `__E2E_SIGNED_OUT__` seam in `src/lib/e2e.ts`.

## Look & feel

## Design direction (operator-chosen)
The target UI aesthetic is the **"Mystery"** look in
[`docs/design-reference/trymystery.html`](../../docs/design-reference/trymystery.html) —
brief in [`DESIGN-TARGET.md`](../../docs/design-reference/DESIGN-TARGET.md). `ceo-plan.mjs`
reads it (first **6000 chars**) and prioritises evolving `apps/web` toward it:
violet→magenta gradient, Outfit/Inter type, pill buttons, a phone-mockup hero,
how-it-works/included/chips/cities/final-CTA. Keep the `novel?` name; adopt the
*look*. Apply palette/type via the single swap point
`packages/config/src/brand-tokens.css` (operator-approved, not a §15 violation).

**Operator direction 2026-07-01 (see `DESIGN-TARGET.md` §A–D — HIGH priority):**
- **Product = Activity and/or Restaurant ONLY.** A "Novel" is single (one Activity
  *or* Restaurant), multi (Activity + Restaurant), or themed. **No drinks/dessert/
  rides steps or tiles anywhere** (`booking_slots.slot_type ∈ {activity,restaurant}`).
- **Onboarding = the taste quiz right after sign-up** (gated on `tasteProfileDone`).
  *(The original "two-scale + secondary taps" QuizPage take on this was superseded by
  the doodle onboarding — see §Onboarding — and deleted 2026-07-07; the 5-axis model
  is unchanged.)*
- **Home = swim-lane discovery.** *(Superseded 2026-07-08: the four venue-row
  lanes (Popular/New/Activities/Restaurants) collapsed into ONE "Explore by
  vibe" lane of deduped `ThemeCard`s — venue rows are mystery-safe and thus
  indistinguishable; the theme is the discovery unit.)*
- **Profile page** ("Your Experience Profile"): stats, referral, hobbies→tags,
  restrictions (3 groups), completeness, loyalty. Feature-inspiration, Mystery look.


## Landing component library — reuse, don't rebuild

**Landing "Mystery" component library — reuse, don't rebuild** (DESIGN-TARGET §C). Swim-lanes:
`ui/Lane.tsx` (scroll-snap row; arrows/keyboard/reduced-motion; **scrollbar hidden** via `.no-scrollbar`)
+ `ui/ThemeCard.tsx` (the ONE discovery card since 2026-07-08 — one deduped card per canonical
theme via `lib/themeAggregate.ts`; the per-venue `BrowseCard` and the older
`FocusCard`/`ExperienceCard`/`WobblyCircle` are DELETED, superseded by it)
+ `TonightLanes.tsx` (ONE public landing vibe lane, centered in the page gutter). Also on the landing:
`GenreFanCarousel.tsx` (fanned genre deck — click/drag/arrows), `AnimatedTestimonials.tsx` (rotating
stack, gradient-monogram avatars — no stock faces), `ui/GooeyText.tsx` (SVG goo-morph text),
`ui/LiquidGlassButtonLink.tsx` (glass CTA), `ui/LanguageToggle.tsx` (**globe** language picker, scales
past NL/EN). Card art = **mystery-safe vibe SVGs** in `apps/web/public/vibes/*.svg` (regenerate with
`node apps/web/scripts/gen-vibe-art.mjs`) — a vibe/category, **never a real venue** (sealed until
`day_of`); photo-swappable via the same slots / `venue-image-pipeline`. No animation lib (pure CSS/SVG);
CSS bundle budget **60 kB**.

**Landing 2026-07-05 additions:** hero visual = `PhoneChat.tsx` (scrollable WhatsApp-authentic day-of
thread, `landing.phone.*` keys; replaced MysteryTimeline-in-hero + the old `WhatsAppDemo` section —
both `WhatsAppDemo.tsx` and `ProofStats.tsx` are DELETED, stats were invented). `PricingCards.tsx`
(3 tilted creative-pricing cards; fees imported from `SERVICE_FEE_EUR` in `@novel/shared` — never
hardcode), `HowStepDoodles.tsx` (4 crayon mini-scenes for #how), USP band = 3 GIF cards (GIPHY
hotlinks — see the gifScenes.ts caveat). Logged-in users see the app links (Home/Ontdekken/…) in the
landing header; logged-out users see marketing anchors in the app `Navbar` — one bar, one purpose.
