# Logged-in IA restructure — design

**Date:** 2026-07-04 · **Status:** approved by Thomas · **Repo:** novel-experience (paperclip checkout), branch off `feat/web-landing-design-overhaul`

## Goal

Re-wire the logged-in information architecture so each page has one job:

- **/home** — *your* experiences: upcoming + past bookings, nothing else.
- **/browse** — the discovery hub: swim lanes + search + filters, public (no login).
- **/quiz** — retired; onboarding is the only full quiz. Taste is editable on **/profile**.
- One shared mystery card everywhere (the landing "vibe" card, extended).

Follow-up (explicitly out of scope here): whole-app design/code audit report, persisted favorites, server-side search, React Router v7 future-flag warnings, admin nav link.

## 1. Routes & navigation

| Route | Before | After |
|---|---|---|
| `/home` | Bookings + 4 discovery lanes | Bookings only (upcoming, past, book-new CTA). Empty state links to `/browse`. |
| `/browse` | `ProtectedRoute` + `OnboardingGuard`, chips + grid | **Public** (both guards removed). Lanes + search + filters (§3). |
| `/quiz` | Standalone retakeable QuizPage, in nav | `<Navigate to="/home" replace />`. QuizPage deleted. |
| `/onboarding` | New-user quiz | Unchanged — the only full quiz. |
| `/profile` | 7 sections | + compact editable taste-scales widget (§5). |

**Navbar** (`src/components/Navbar.tsx`):
- Remove the `/quiz` ("Smaaktest") link.
- Show **"Ontdekken" (`/browse`) for logged-out users too** — today the whole link block is wrapped in `{user && …}`; Browse moves outside it. Logged-in nav: Home · Ontdekken · Profiel.
- LandingPage keeps its own header; its browse CTA can point straight to `/browse` (no `/signin` detour) since Browse is public.

## 2. Shared card: extend `FocusCard`, delete `BrowseCard`

`FocusCard` (`src/components/ui/FocusCard.tsx`) becomes the single experience card. It keeps: vibe-SVG art background, legibility scrim, sealed "?" + price-tier badge, title/teaser reveal on hover **and** tap, mystery-safe canon (tease a vibe, never a venue).

New **optional** props (all additive; existing Landing call sites unchanged):

```ts
image?: { urls: { 400?: string; 800?: string; 1200?: string }; blurHash?: string | null };
chips?: string[];            // pre-localized labels: entity type, ≤2 theme tags, distance
ctaLabel?: string;           // "Deze kiezen" — renders an always-visible pill CTA
onCta?: () => void;
```

- `image` present → real image background (blurhash placeholder, lazy srcset — port from BrowseCard); absent → `art` (vibe SVG).
- Browse/lane items map `theme_tags[0]` → vibe-SVG key (`/vibes/<key>.svg`, the existing 11) with `arty` fallback, so items without images still get atmospheric art.
- CTA is **always visible** (not hover-gated — conversion element). Logged-out → `/signin`; logged-in → `/book`.
- **Favorite heart is dropped** (was local, never persisted — approved). Real favorites → follow-up report.
- `BrowseCard.tsx` deleted; its testids move to the new card (`browse-card` naming kept where tests rely on it).

## 3. Browse page (`src/pages/BrowsePage.tsx`)

Two states:

- **Default (no search, no filters):** four swim lanes via existing `Lane` — *Populair* (first 10), *Nieuw* (last 10 reversed), *Activiteiten*, *Restaurants* — moved from HomePage, rendering the shared card. Data: existing `GET /browse` query, 5-min staleTime (same as home used).
- **Active (any search term or filter):** lanes collapse; filtered grid of shared cards (existing grid, restyled).

**Filters:** keep Gelegenheid + Budget chips; add theme-tag chips from `GET /browse/taxonomy`; active-filter count + "Wis filters" reset; chip rows horizontally scrollable on mobile (`no-scrollbar`).

**Search (vocabulary search — approved):** client-side, mystery-safe. Matches the localized *visible* vocabulary only: theme-tag labels, entity-type labels, occasion names — never sealed venue data. Normalized (case/diacritics-insensitive) match over loaded results + taxonomy. Placeholder sets expectations ("Zoek op sfeer, thema…"). Server-side `?q=` → follow-up report.

Theme-tag filter applies client-side over loaded results (API `type`/`budgetTier` params unchanged).

## 4. API: optional auth on browse

`services/api/src/routes/browse.ts` — `GET /browse` and `GET /browse/taxonomy` switch `requireAuth` → new **`optionalAuth(deps)`** middleware (same token verification; missing/invalid token ⇒ `req.uid = undefined` instead of 401).

- **With token:** exactly today's behavior — user lookup, distance from home, cuisine blocklist, history de-dup.
- **Without:** skip the user queries; no `distance_km`, no blocklist/history filtering; same Zod query validation; same LRU venue cache (already user-independent by design).
- The 404 `user_not_found` short-circuit applies only when a token *is* present.
- Booking/quiz/profile endpoints stay strictly auth-only. Tests: existing auth tests keep passing; add public-mode cases (200 without token, no personalization fields).

## 5. Quiz retirement + Profile taste widget

- Extract QuizPage's `BipolarScale` (hero-axis slider) into `src/components/ui/BipolarScale.tsx` **before** deleting `QuizPage.tsx`.
- `/quiz` route → redirect to `/home`. Remove nav link + `nav.quiz` i18n keys and QuizPage-only i18n keys (parity in both locales).
- `useQuizDraft` + `QuizResumeBanner`: keep only if OnboardingPage uses them; otherwise delete (verify at implementation time).
- **ProfilePage** gains a "Jouw smaak" section after CompletenessSection: the 5 axes (Energie/Chill↔Avontuurlijk, Sfeer samen/Gezellig↔Levendig, etc.) as compact `BipolarScale`s. Prefill `GET /me/taste-profile`; save with explicit **Save** button → existing `PATCH /me/taste-profile` (axes only; category vector/occasion/themes unchanged by this widget). Success/error feedback consistent with other Profile sections. CompletenessSection's "Retake quiz" CTA (points at `/quiz`) is replaced by a link that scrolls to / focuses this widget.

## 6. i18n

New keys (both `nl.json` + `en.json`, `pnpm i18n:check` enforces parity): browse search placeholder + aria, "Wis filters", theme-filter label, lane titles (rename `home.lanes.*` → `browse.lanes.*`; card-level keys under `home.lanes.*` used by the shared card move to `experienceCard.*`), profile taste-widget title/description/save/saved/error, home empty-state CTA. Removed keys: `nav.quiz`, QuizPage-only strings.

## 7. Testing & verification

- Unit/component: update HomePage tests (lanes gone), BrowsePage tests (lanes + search + public), Navbar (no quiz link; logged-out shows Ontdekken), new BipolarScale + Profile-widget tests, card tests moved from BrowseCard.
- API: optional-auth cases for `/browse` + `/browse/taxonomy`.
- Gate: `pnpm verify` (lint, typecheck, tests, i18n parity) + bundle budgets (JS 1120 KB / CSS 56 KB — raise consciously only if needed).
- Visual: Playwright screenshots — Browse logged-out + logged-in, Home, Profile widget; desktop + mobile; reduced-motion unaffected (all motion stays `motion-safe:`-gated).

## 8. Onboarding revamp: crayon-doodle 5-point scales (added 2026-07-04, approved)

Research-backed redesign of the onboarding taste quiz (and later the Profile widget). Evidence: discrete 5-point ≥ continuous sliders on data quality and completion (MeasuringU/Funke); graphic scales rate most enjoyable; Apple State of Mind proves world-reacts-per-position; Duolingo proves mascot emotional contagion. Style chosen by Thomas: **B — crayon doodle** (wobbly marker-line characters matching the marker/handwriting brand fonts).

**Character canon:** round head whose face is a big "?" (mystery mark = the face), **no hair** (gender-neutral), thick round-cap ink strokes (`#2B1B45`-ish ink on the brand cream), exactly one magenta accent prop per scene. Scenes must depict the *meaning* of the copy (beach-cocktail chill vs extreme sports), each an authored visual joke.

**Interaction:** 5 discrete positions per axis (values −1, −0.5, 0, 0.5, 1 → same `QuizSubmission.axes`). Input = 5 real radio inputs (visually hidden) + styled dot labels — WAI-ARIA APG radiogroup pattern (not a range slider). Scene = 5 stacked inline SVGs, crossfade + spring (`linear()` easing, `cubic-bezier` overshoot fallback), transform/opacity only, `motion-safe:` gated. Background wash + caption change per position. No animation library (Rive/Lottie rejected: 35–75KB gzip + WASM against budget).

**The 25 scenes** (left → right per axis):
1. `active_calm` — hammock on beach + sunglasses on the ?-head + cocktail · deck chair, feet up, book · strolling with ice cream · uphill hike, backpack + stick · **surfing a huge wave**.
2. `handson_spectator` — slumped in cinema seat, popcorn, 3D glasses · polite clap on a stool · foot-tapping + finger snap · pottery wheel, clay splats · **breakdance headspin on the ?-head**.
3. `novelty_comfort` — armchair + slippers + map-pin on phone · walking the dotted line · peeking down a side path at a signpost · bushwhacking with compass · **pirate: eyepatch on the ?-head, treasure map, shovel at the X**.
4. `heady_sensory` — nose inside a huge wine glass, scent squiggles · eyes closed smelling a flower · chin-scratch with a "?" thought bubble (a ?-head thinking "?") · hunched over a puzzle, gear doodles · **triumphant escape: key raised, open padlock, confetti**.
5. `lively_intimate` — two doodles, tiny table, one candle · under one blanket, two mugs · three glasses clinking · at the bar, music notes · **crowd-surfing under a disco ball**.

**Components:**
- `src/components/onboarding/DoodleScale.tsx` — the control: scene stage (5 stacked SVGs), caption line (`aria-hidden` scenes; the radio label carries semantics), radiogroup, pole labels. Props: `axisKey, value, onChange, labels/copy (localized), reducedMotion`.
- `src/components/onboarding/doodleScenes.tsx` — the 25 scenes as a `Record<AxisKey, Scene[5]>` of pure-SVG components.
- `OnboardingPage` swaps `MysteryExplorerScale` → `DoodleScale`; flow (progress, back/next, phone+consent, `POST /quiz`) unchanged. `MysteryExplorerScale` + `ONBOARDING_AXES_VISUAL` deleted.
- i18n: `onboarding.<axis>.copy` arrays 6 → 5 entries (NL+EN), emoji removed (the drawing is the punchline). Radio position labels: reuse copy lines as the per-position accessible label.
- Profile taste widget (§5) uses the same `DoodleScale` in a compact variant (smaller stage) — one character system everywhere.
- Micro-beat between questions (wax-seal stamp) = stretch goal, only if budget allows.

## 9. Rails

No pushes without explicit per-push approval; no prod merges (admin merges PRs in GitHub UI); no DB row deletion. Work lands on a feature branch as focused commits.
