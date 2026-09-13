# Onboarding Crayon-Doodle 5-Point Scales — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the onboarding quiz's continuous MysteryExplorerScale with a discrete 5-point crayon-doodle scale: 25 hand-authored SVG scenes (5 axes × 5 positions), radio-group semantics, spring-snapped crossfades.

**Architecture:** A pure-presentational scene registry (`doodleScenes.tsx`) + one control component (`DoodleScale.tsx`) that stacks the 5 scenes per axis and crossfades on selection. OnboardingPage swaps the old scale for the new one; flow (progress → questions → phone/consent → `POST /quiz`) is untouched. Axis values map to the same `QuizSubmission.axes` floats.

**Tech Stack:** React 18 + Tailwind, inline SVG, CSS-only motion (no animation libs), vitest + @testing-library/react, i18next (NL/EN parity enforced).

## Global Constraints (from spec §8)

- Repo: `C:\Users\ThomasCortebeeck\novel-experience-paperclip`, branch `feat/web-landing-design-overhaul`. Commits local only — **no push without explicit approval**.
- Character canon: round head, face = big "?", **no hair** (gender-neutral), thick round-cap ink strokes, **exactly one magenta accent prop per scene**.
- Ink `#2B1B45`, magenta accent `#C2187A`, character stroke-width 4.5 (props 2.5–3.5), `stroke-linecap="round" stroke-linejoin="round"`.
- Positions ↔ values: `[-1, -0.5, 0, 0.5, 1]` (index 0–4, default index 2 = 0).
- Motion: transform/opacity only, spring feel via `cubic-bezier(.34,1.56,.64,1)`, everything gated for `prefers-reduced-motion` (reducedMotion prop → no transitions).
- Accessibility: real radio inputs (WAI-ARIA APG radiogroup pattern), scenes `aria-hidden`; each radio's accessible name = that position's copy line.
- i18n: every new/changed key in **both** `nl.json` and `en.json` (`pnpm --filter web i18n:check` + locale-parity test must pass). Copy arrays go 6 → 5 entries, no emoji.
- Gate per task: relevant vitest run; final gate `pnpm verify` + bundle budgets (JS 1120 KB / CSS 56 KB).

---

### Task 1: i18n — copy arrays 6 → 5 (NL + EN)

**Files:**
- Modify: `apps/web/src/i18n/locales/nl.json` (the 5 `onboarding.<axis>.copy` arrays)
- Modify: `apps/web/src/i18n/locales/en.json` (same)

**Interfaces:**
- Produces: `onboarding.<axis>.copy` is a 5-string array per axis; index i = scale position i. Consumed by Task 4 (`DoodleScale` copy prop) via `t("onboarding.<axis>.copy", { returnObjects: true })`.

- [ ] **Step 1: Replace the five NL copy arrays** in `nl.json` (keep every other `onboarding.*` key untouched):

```json
"active_calm":       { "q": "Hoe mag de avond voelen?", "poleL": "Chill", "poleR": "Avontuurlijk",
  "copy": ["Volledig achterover. Cocktail binnen handbereik.", "Voetjes omhoog, geen plannen.", "Rechtop en op pad.", "Echte wandelenergie.", "We rijden de grote golf."] },
"handson_spectator": { "q": "Toekijken, of erin duiken?", "poleL": "Toeschouwer", "poleR": "Zelf doen",
  "copy": ["Achterste rij, popcorn, zalig.", "Prima om gewoon te kijken.", "Ik tik met mijn voet mee.", "Handen in de klei.", "Volledige breakdance. Geen rem."] },
"novelty_comfort":   { "q": "Comfortzone, of plot twist?", "poleL": "Vertrouwd", "poleR": "Verrassing",
  "copy": ["Zelfde plek, kaartje op de telefoon.", "Comfortabel onderweg.", "Een klein omweggetje…", "Van de gebaande paden af.", "X markeert de plek."] },
"heady_sensory":     { "q": "Zintuigen, of grote ideeën?", "poleL": "Zintuiglijk", "poleR": "Intellectueel",
  "copy": ["Walsen, nippen, genieten.", "Laat de zintuigen leiden.", "Nu nieuwsgierig.", "Puzzelbrein aan.", "Escape room gekraakt."] },
"lively_intimate":   { "q": "Met z'n tweeën, of een menigte?", "poleL": "Intiem", "poleR": "Levendig",
  "copy": ["Kaars laag, alleen wij.", "Knus en dichtbij.", "Het warmt op.", "Een beetje reuring.", "Het dakterras gaat los."] }
```

- [ ] **Step 2: Replace the five EN copy arrays** in `en.json`:

```json
"active_calm":       "copy": ["Full recline. Cocktail in reach.", "Feet up, zero plans.", "Up and strolling now.", "Proper hike energy.", "Riding the big one."]
"handson_spectator": "copy": ["Back row, popcorn, bliss.", "Happy to just watch.", "Tapping my foot.", "Hands in the clay.", "Full breakdance. No brakes."]
"novelty_comfort":   "copy": ["Same spot, maps on phone.", "Comfortably on-route.", "A small detour…", "Off the beaten path.", "X marks the spot."]
"heady_sensory":     "copy": ["Swirl, sip, savour.", "Let the senses lead.", "Curious now.", "Puzzle brain engaged.", "Cracked the escape room."]
"lively_intimate":   "copy": ["Candle low, just us.", "Cosy and close.", "Warming up.", "Bit of buzz.", "Rooftop's going off."]
```

(q/pole keys unchanged in EN.)

- [ ] **Step 3: Verify parity + old scale still renders** (bucketing in the old component is length-agnostic):

Run: `pnpm --filter web i18n:check && pnpm --filter web vitest run src/i18n/__tests__/locale-parity.test.ts`
Expected: PASS (arrays are leaf values; both locales 5 entries).

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/i18n/locales/nl.json apps/web/src/i18n/locales/en.json
git commit -m "feat(onboarding): 5-position copy per taste axis (NL/EN), emoji out"
```

---

### Task 2: Doodle primitives + scenes for axes 1–2 (10 scenes)

**Files:**
- Create: `apps/web/src/components/onboarding/doodleScenes.tsx`
- Test: `apps/web/src/components/onboarding/__tests__/doodleScenes.test.tsx`

**Interfaces:**
- Produces:
  - `export const INK = "#2B1B45"; export const MAGENTA = "#C2187A";`
  - `export type DoodleAxisKey = "active_calm" | "handson_spectator" | "novelty_comfort" | "heady_sensory" | "lively_intimate";`
  - `export function DoodleHead(props: { cx: number; cy: number; r?: number; mark?: string; markSize?: number; accessory?: "sunglasses" | "glasses3d" | "eyepatch"; tilt?: number }): JSX.Element` — circle head + "?" face (mark overridable to "!"), NO hair, optional accessory drawn over the "?".
  - `export const DOODLE_SCENES: Record<DoodleAxisKey, Array<() => JSX.Element>>` — 5 scene components per axis (this task fills `active_calm` + `handson_spectator`; Task 3 fills the rest — until then the other three keys hold the axis-1 scenes as placeholders is **not allowed**; instead export only the two filled keys via a partial and complete the Record in Task 3. Concretely: in this task declare `DOODLE_SCENES` with all five keys but the three later axes as empty arrays `[]`, and the completeness test in Task 3 asserts 5 everywhere).
- All scenes: `<svg viewBox="0 0 240 170" aria-hidden="true" focusable="false" className="h-full w-auto">`, character stroke set `fill="none" stroke={INK} strokeWidth={4.5} strokeLinecap="round" strokeLinejoin="round"`, ONE magenta accent element.

- [ ] **Step 1: Write the failing smoke test**

```tsx
// apps/web/src/components/onboarding/__tests__/doodleScenes.test.tsx
import { render } from "@testing-library/react";
import { DOODLE_SCENES, DoodleHead, INK } from "../doodleScenes";

describe("doodleScenes", () => {
  it("provides 5 scenes for active_calm and handson_spectator, each rendering an aria-hidden svg", () => {
    for (const key of ["active_calm", "handson_spectator"] as const) {
      expect(DOODLE_SCENES[key]).toHaveLength(5);
      for (const Scene of DOODLE_SCENES[key]) {
        const { container, unmount } = render(<Scene />);
        const svg = container.querySelector("svg");
        expect(svg).not.toBeNull();
        expect(svg!.getAttribute("aria-hidden")).toBe("true");
        unmount();
      }
    }
  });

  it("DoodleHead draws a hairless head with a ? face by default", () => {
    const { container } = render(<svg>{<DoodleHead cx={100} cy={80} />}</svg>);
    expect(container.querySelector("circle")).not.toBeNull();
    expect(container.textContent).toContain("?");
    expect(container.innerHTML).toContain(INK);
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `pnpm --filter web vitest run src/components/onboarding/__tests__/doodleScenes.test.tsx`
Expected: FAIL — module not found.

- [ ] **Step 3: Create `doodleScenes.tsx`** — primitives + the 10 scenes. Primitives (exact code):

```tsx
import React from "react";

export const INK = "#2B1B45";
export const MAGENTA = "#C2187A";
export type DoodleAxisKey =
  | "active_calm" | "handson_spectator" | "novelty_comfort" | "heady_sensory" | "lively_intimate";

/** Shared stroke set for character linework — the "crayon" look. */
const line = { fill: "none", stroke: INK, strokeWidth: 4.5, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const thin = { ...line, strokeWidth: 2.5 } as const;

/** Hairless doodle head: wobbly circle + "?" face (the mystery mark IS the face). */
export function DoodleHead({ cx, cy, r = 15, mark = "?", markSize = 15, accessory, tilt = 0 }: {
  cx: number; cy: number; r?: number; mark?: string; markSize?: number;
  accessory?: "sunglasses" | "glasses3d" | "eyepatch"; tilt?: number;
}) {
  return (
    <g transform={tilt ? `rotate(${tilt} ${cx} ${cy})` : undefined}>
      <circle cx={cx} cy={cy} r={r} {...line} />
      <text x={cx} y={cy + markSize * 0.36} fontSize={markSize} fontWeight={700} fill={INK}
        textAnchor="middle" style={{ fontFamily: "inherit" }}>{mark}</text>
      {accessory === "sunglasses" && (
        <g {...thin}>
          <rect x={cx - r * 0.85} y={cy - r * 0.45} width={r * 0.7} height={r * 0.5} rx={2} fill={INK} />
          <rect x={cx + r * 0.15} y={cy - r * 0.45} width={r * 0.7} height={r * 0.5} rx={2} fill={INK} />
          <path d={`M${cx - r * 0.15} ${cy - r * 0.2} h${r * 0.3}`} />
        </g>
      )}
      {accessory === "glasses3d" && (
        <g {...thin}>
          <rect x={cx - r * 0.85} y={cy - r * 0.4} width={r * 0.7} height={r * 0.5} rx={1} fill="#7C83EB" opacity={0.85} />
          <rect x={cx + r * 0.15} y={cy - r * 0.4} width={r * 0.7} height={r * 0.5} rx={1} fill={MAGENTA} opacity={0.85} />
          <path d={`M${cx - r * 0.15} ${cy - r * 0.15} h${r * 0.3}`} />
        </g>
      )}
      {accessory === "eyepatch" && (
        <g>
          <circle cx={cx - r * 0.4} cy={cy - r * 0.15} r={r * 0.32} fill={INK} />
          <path d={`M${cx - r} ${cy - r * 0.45} L${cx + r * 0.9} ${cy - r * 0.6}`} {...thin} />
        </g>
      )}
    </g>
  );
}

/** Scene shell: fixed viewBox, decorative. */
function Scene({ children }: { children: React.ReactNode }) {
  return (
    <svg viewBox="0 0 240 170" aria-hidden="true" focusable="false" className="h-full w-auto">
      <path d="M36 152 q42 4 84 0 t84 0" stroke={`${INK}22`} strokeWidth={3} fill="none" strokeLinecap="round" />
      {children}
    </svg>
  );
}
```

Then author the 10 scenes as `() => JSX.Element` components using `Scene`, `DoodleHead`, `line`, `thin`. Composition contract per scene (coordinates are guidance; keep character centered ~x 100–140, ground at y≈152; every scene gets its ONE magenta accent):

**`active_calm`** (Chill → Avontuurlijk):
1. *Hammock & cocktail*: hammock curve slung between two post lines; character lying inside (head left, `accessory="sunglasses"`); magenta cocktail glass (triangle + stem + straw) on a small side-table line; sun = circle + 5 ray ticks top-right; "z z" text near head.
2. *Deck chair*: reclined chair (3 wobbly lines), character seated, legs up on a footstool line, open book (two-page "M" shape) in hands.
3. *Stroll with ice cream*: upright character mid-step; magenta ice-cream scoop on a cone in one hand; small motion tick behind back foot.
4. *Uphill hike*: ground line rises to the right (replace default ground with a slope `M36 158 L204 96`); character leaning forward on the slope, walking stick line, backpack (rounded rect behind torso, magenta), tiny summit flag at top.
5. *Big wave*: giant wave curl (big spiral-ish path) filling left 2/3; character crouched on a surfboard (magenta board line) low-right of the curl, both arms flailing up; 3 droplet ticks.
**`handson_spectator`** (Toeschouwer → Zelf doen):
1. *Cinema*: seat-back rectangles row in front; character slumped (deep torso curve), `accessory="glasses3d"` (the periwinkle+magenta lenses ARE the accent); popcorn box (flared trapezoid, 4 kernels).
2. *Polite clap*: character on a stool (3 legs), both forearms raised toward each other, 2×"clap" tick pairs between hands; tiny stage edge line at left.
3. *Foot tap*: standing, one knee bent with foot lifted, 3 arc ticks under the tapping foot; magenta music note beside head.
4. *Pottery wheel*: character kneeling at a wheel (ellipse on a stand), arms into a magenta clay lump on it; 4 splat dots flying.
5. *Breakdance headspin*: character UPSIDE-DOWN balanced on the head (?-mark upside down), legs scissored in a V, one arm out; big motion circle around; 2 magenta sweat drops.

- [ ] **Step 4: Declare the registry** (later axes empty until Task 3):

```tsx
export const DOODLE_SCENES: Record<DoodleAxisKey, Array<() => React.JSX.Element>> = {
  active_calm: [CalmHammock, CalmDeckChair, CalmStroll, CalmHike, CalmWave],
  handson_spectator: [SpecCinema, SpecClap, SpecFootTap, SpecPottery, SpecBreakdance],
  novelty_comfort: [],
  heady_sensory: [],
  lively_intimate: [],
};
```

- [ ] **Step 5: Run tests**

Run: `pnpm --filter web vitest run src/components/onboarding/__tests__/doodleScenes.test.tsx`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/components/onboarding/doodleScenes.tsx apps/web/src/components/onboarding/__tests__/doodleScenes.test.tsx
git commit -m "feat(onboarding): doodle primitives + 10 crayon scenes (chill/adventurous, spectator/hands-on)"
```

---

### Task 3: Remaining 15 scenes + registry completeness

**Files:**
- Modify: `apps/web/src/components/onboarding/doodleScenes.tsx`
- Modify: `apps/web/src/components/onboarding/__tests__/doodleScenes.test.tsx`

**Interfaces:**
- Consumes: `Scene`, `DoodleHead`, `line`, `thin`, `INK`, `MAGENTA` from Task 2.
- Produces: `DOODLE_SCENES` complete — every axis exactly 5 scenes.

- [ ] **Step 1: Extend the test — completeness across all five axes**

```tsx
it("every axis has exactly 5 scenes and each renders", () => {
  const keys = Object.keys(DOODLE_SCENES) as Array<keyof typeof DOODLE_SCENES>;
  expect(keys).toHaveLength(5);
  for (const key of keys) {
    expect(DOODLE_SCENES[key]).toHaveLength(5);
    for (const Scene of DOODLE_SCENES[key]) {
      const { container, unmount } = render(<Scene />);
      expect(container.querySelector("svg")).not.toBeNull();
      unmount();
    }
  }
});
```

- [ ] **Step 2: Run to verify failure** (three axes are `[]`)

Run: `pnpm --filter web vitest run src/components/onboarding/__tests__/doodleScenes.test.tsx`
Expected: FAIL — length 0 ≠ 5.

- [ ] **Step 3: Author the 15 scenes** (same primitives, same canon):

**`novelty_comfort`** (Vertrouwd → Verrassing):
1. *Armchair*: fat armchair outline, character sunk in with slippers (two small ovals at feet); phone rect in hand with a magenta map-pin drawn on it; mug with steam squiggle on armrest.
2. *Dotted line*: character walking calmly along a dotted path (`strokeDasharray="1 10"` ground overlay) that runs straight; phone in hand at waist.
3. *Signpost peek*: two-arrow signpost; character stopped, body facing forward, head tilted (`tilt={14}`) peeking down a thinner side-path that curves off; magenta arrow on the signpost.
4. *Bushwhack*: 3 leafy scribble bushes (looped curls); character mid-stride through them, one arm holding a compass (small circle + needle tick, magenta needle).
5. *Pirate X*: character with `accessory="eyepatch"`, holding a big unrolled map (rect with curled corner lines) — magenta X on the ground beside a stuck shovel line; small dashed treasure-trail curve.
**`heady_sensory`** (Zintuiglijk → Intellectueel):
1. *Wine nose-dive*: comically oversized wine glass (bowl bigger than the head), character's head fully inside the bowl; magenta wine level line; 3 scent squiggles rising.
2. *Flower smell*: character bent slightly, eyes-closed feel (head tilt −8), holding a magenta flower (circle + 5 petal loops); 2 scent squiggles.
3. *Hmm*: character upright, one hand at the chin; thought bubble (2 dots + cloud) containing a small "?" — a ?-head thinking "?". Magenta "?" in the bubble.
4. *Puzzle*: character hunched over a table line with 3 puzzle-piece outlines (rects with knobs); 2 gear circles + teeth above the head; magenta lightbulb doodle just switching on (bulb + 3 rays).
5. *Escape triumph*: swung-open door (rect in perspective, arc for swing); character bursting through, one arm raised holding a magenta key; open padlock on the floor; 4 confetti ticks.
**`lively_intimate`** (Intiem → Levendig):
1. *Candle for two*: tiny round table, magenta candle with flame teardrop; TWO DoodleHead characters facing each other across it (second head r=13).
2. *One blanket*: couch line; two characters side by side under one blanket (single wavy fill path covering both torsos); two mugs with steam.
3. *Three glasses*: three characters, arms extended to the middle, three tulip-glass shapes meeting; magenta "clink" ticks at contact point.
4. *At the bar*: bar counter line with 2 stools; main character + 2 background heads (r=10, farther, no mark) along the bar; magenta music notes ×2 floating.
5. *Crowd-surf*: 5 pairs of raised-arm lines from a crowd blob at bottom; main character horizontal on top of the hands, arms spread; magenta disco ball (circle + cross-hatch ticks + 4 sparkle rays) hanging top-center.

- [ ] **Step 4: Fill the registry, run tests**

Run: `pnpm --filter web vitest run src/components/onboarding/__tests__/doodleScenes.test.tsx`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/onboarding/doodleScenes.tsx apps/web/src/components/onboarding/__tests__/doodleScenes.test.tsx
git commit -m "feat(onboarding): complete 25-scene crayon set (comfort/surprise, senses/ideas, intimate/lively)"
```

---

### Task 4: `DoodleScale` control (radiogroup + crossfade stage)

**Files:**
- Create: `apps/web/src/components/onboarding/DoodleScale.tsx`
- Modify: `apps/web/src/index.css` (scene-state transition classes)
- Test: `apps/web/src/components/onboarding/__tests__/DoodleScale.test.tsx`

**Interfaces:**
- Consumes: `DOODLE_SCENES`, `DoodleAxisKey` (Task 2/3); copy arrays (Task 1).
- Produces:
  ```ts
  export const POSITION_VALUES = [-1, -0.5, 0, 0.5, 1] as const;
  export function DoodleScale(props: {
    axisKey: DoodleAxisKey;
    question: string;          // sr-only legend
    poleL: string; poleR: string;
    copy: string[];            // 5 localized lines; copy[i] = radio i's label + visible caption
    value: number;             // one of POSITION_VALUES
    onChange: (v: number) => void;
    reducedMotion?: boolean;
  }): JSX.Element
  ```
  Consumed by Task 5 (OnboardingPage).

- [ ] **Step 1: Write failing tests**

```tsx
// apps/web/src/components/onboarding/__tests__/DoodleScale.test.tsx
import { render, screen, fireEvent } from "@testing-library/react";
import { DoodleScale, POSITION_VALUES } from "../DoodleScale";

const props = {
  axisKey: "active_calm" as const,
  question: "Hoe mag de avond voelen?",
  poleL: "Chill", poleR: "Avontuurlijk",
  copy: ["c0", "c1", "c2", "c3", "c4"],
  value: 0,
  onChange: vi.fn(),
};

describe("DoodleScale", () => {
  it("renders 5 radios named by copy, middle one checked for value 0", () => {
    render(<DoodleScale {...props} />);
    const radios = screen.getAllByRole("radio");
    expect(radios).toHaveLength(5);
    expect(screen.getByRole("radio", { name: "c2" })).toBeChecked();
  });

  it("emits the mapped axis value when a position is chosen", () => {
    const onChange = vi.fn();
    render(<DoodleScale {...props} onChange={onChange} />);
    fireEvent.click(screen.getByRole("radio", { name: "c4" }));
    expect(onChange).toHaveBeenCalledWith(1);
    fireEvent.click(screen.getByRole("radio", { name: "c0" }));
    expect(onChange).toHaveBeenCalledWith(-1);
  });

  it("shows the caption for the current position and marks only that scene active", () => {
    const { container } = render(<DoodleScale {...props} value={0.5} />);
    expect(screen.getByTestId("doodle-caption").textContent).toBe("c3");
    expect(container.querySelectorAll(".doodle-state.on")).toHaveLength(1);
  });

  it("exposes the question as the group legend", () => {
    render(<DoodleScale {...props} />);
    expect(screen.getByRole("group", { name: "Hoe mag de avond voelen?" })).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `pnpm --filter web vitest run src/components/onboarding/__tests__/DoodleScale.test.tsx`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `DoodleScale.tsx`**

```tsx
import React, { useId } from "react";
import { DOODLE_SCENES, type DoodleAxisKey } from "./doodleScenes";

export const POSITION_VALUES = [-1, -0.5, 0, 0.5, 1] as const;
/** Stage tint per position — calm cream drifting toward warm magenta. */
const POSITION_BG = ["#FBF2E2", "#FAECDF", "#F8E3E0", "#F6D9E5", "#F3CBE3"];

const closestIndex = (v: number) =>
  POSITION_VALUES.reduce((best, pv, i) => (Math.abs(pv - v) < Math.abs(POSITION_VALUES[best]! - v) ? i : best), 0);

/**
 * DoodleScale — discrete 5-point taste axis (spec §8). Five authored crayon
 * scenes crossfade per position; input is a real radio group (APG pattern):
 * arrow keys + tap, each position announced by its copy line. Scenes are
 * decorative (aria-hidden); reducedMotion swaps states without transitions.
 */
export function DoodleScale({ axisKey, question, poleL, poleR, copy, value, onChange, reducedMotion = false }: {
  axisKey: DoodleAxisKey; question: string; poleL: string; poleR: string;
  copy: string[]; value: number; onChange: (v: number) => void; reducedMotion?: boolean;
}) {
  const name = useId();
  const active = closestIndex(value);
  const scenes = DOODLE_SCENES[axisKey];

  return (
    <fieldset className="w-full select-none border-0 p-0 m-0">
      <legend className="sr-only">{question}</legend>

      <div
        className="relative h-[230px] rounded-novel-lg overflow-hidden shadow-novel-long"
        style={{ background: POSITION_BG[active], transition: reducedMotion ? "none" : "background .4s ease" }}
      >
        {scenes.map((SceneComp, i) => (
          <div
            key={i}
            className={["doodle-state absolute inset-0 flex items-center justify-center p-3", i === active ? "on" : "", reducedMotion ? "no-motion" : ""].join(" ")}
            aria-hidden="true"
          >
            <SceneComp />
          </div>
        ))}
      </div>

      <p data-testid="doodle-caption" className="mt-3 min-h-[28px] text-center font-hand text-xl text-ink" aria-hidden="true">
        {copy[active]}
      </p>

      <div className="mt-2 flex items-center justify-center gap-4">
        <span className="font-hand text-sm text-ink-soft w-24 text-right">{poleL}</span>
        <div className="flex items-center gap-4">
          {POSITION_VALUES.map((pv, i) => (
            <label key={pv} className="cursor-pointer">
              <input
                type="radio"
                name={name}
                className="sr-only peer"
                checked={i === active}
                onChange={() => onChange(pv)}
                aria-label={copy[i]}
              />
              <span
                aria-hidden="true"
                className={[
                  "block h-7 w-7 rounded-full border-2 border-magenta/40 bg-white",
                  "peer-checked:bg-magenta peer-checked:border-magenta peer-checked:scale-125",
                  "peer-focus-visible:ring-2 peer-focus-visible:ring-periwinkle peer-focus-visible:ring-offset-2",
                  reducedMotion ? "" : "transition-transform duration-200",
                ].join(" ")}
              />
            </label>
          ))}
        </div>
        <span className="font-hand text-sm text-ink-soft w-24">{poleR}</span>
      </div>
    </fieldset>
  );
}
```

(If the Tailwind config lacks a `magenta` color alias used above, use the existing brand token class names from `brand-tokens.css` — check `tailwind.config` and reuse whatever `FocusCard`/`Button` use for magenta/periwinkle. Do not invent new hex in classNames.)

- [ ] **Step 4: Add scene-state CSS to `apps/web/src/index.css`** (near the existing novel-* animation blocks):

```css
/* DoodleScale (onboarding) — spring crossfade between authored scenes */
.doodle-state {
  opacity: 0;
  transform: scale(0.84) translateY(8px);
  transform-origin: 50% 82%;
  pointer-events: none;
}
.doodle-state.on { opacity: 1; transform: none; }
@media (prefers-reduced-motion: no-preference) {
  .doodle-state:not(.no-motion) {
    transition: opacity 0.3s ease, transform 0.42s cubic-bezier(0.34, 1.56, 0.64, 1);
  }
}
```

- [ ] **Step 5: Run tests**

Run: `pnpm --filter web vitest run src/components/onboarding/__tests__/DoodleScale.test.tsx`
Expected: PASS (4 tests).

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/components/onboarding/DoodleScale.tsx apps/web/src/components/onboarding/__tests__/DoodleScale.test.tsx apps/web/src/index.css
git commit -m "feat(onboarding): DoodleScale — 5-point radiogroup with spring scene crossfade"
```

---

### Task 5: Wire into OnboardingPage, delete the old scale, full verify

**Files:**
- Modify: `apps/web/src/pages/OnboardingPage.tsx`
- Delete: `apps/web/src/components/onboarding/MysteryExplorerScale.tsx`
- Test: existing suites (no OnboardingPage test exists; DoodleScale tests cover the control)

**Interfaces:**
- Consumes: `DoodleScale`, `POSITION_VALUES`, `DoodleAxisKey` (Task 4), i18n keys (Task 1).
- Produces: unchanged `QuizSubmission` POST — axes floats now ∈ {−1, −0.5, 0, 0.5, 1}.

- [ ] **Step 1: Swap the scale in `OnboardingPage.tsx`**

Replace the `MysteryExplorerScale` import block with:

```tsx
import { DoodleScale } from "../components/onboarding/DoodleScale";
import type { DoodleAxisKey } from "../components/onboarding/doodleScenes";

const AXES: DoodleAxisKey[] = [
  "active_calm", "handson_spectator", "novelty_comfort", "heady_sensory", "lively_intimate",
];
```

Then: `values` init maps over `AXES` (unchanged default 0); `total = AXES.length`; `const axisKey = AXES[step]!;` — delete the `visual`/`config` composition entirely; question stays `t(\`onboarding.${axisKey}.q\`)`. Replace the `<MysteryExplorerScale …/>` render with:

```tsx
<DoodleScale
  axisKey={axisKey}
  question={question}
  poleL={t(`onboarding.${axisKey}.poleL`)}
  poleR={t(`onboarding.${axisKey}.poleR`)}
  copy={t(`onboarding.${axisKey}.copy`, { returnObjects: true }) as string[]}
  value={values[axisKey] ?? 0}
  onChange={(v) => setValues((prev) => ({ ...prev, [axisKey]: v }))}
  reducedMotion={reducedMotion}
/>
```

Also: progress bar + consent screen loops swap `ONBOARDING_AXES_VISUAL.map((a…))` → `AXES.map((key…))`; drop the now-dead `mex-float` inline `<style>` block; leave the flow, phone, consent, submit untouched.

- [ ] **Step 2: Delete `MysteryExplorerScale.tsx`**

```bash
git rm apps/web/src/components/onboarding/MysteryExplorerScale.tsx
```

Then grep to prove nothing references it: `grep -rn "MysteryExplorerScale\|ONBOARDING_AXES_VISUAL" apps/web/src` → no hits.

- [ ] **Step 3: Full gate**

Run: `pnpm verify` (root — lint, typecheck, all tests, i18n parity)
Expected: PASS. Then `pnpm --filter web build` — bundle budgets pass (JS 1120 KB / CSS 56 KB).

- [ ] **Step 4: Visual verification (Playwright, existing pattern)**

Write a throwaway script in the scratchpad (import from `@playwright/test`, `vite preview` serve) that signs in via the E2E seam (`IS_E2E`), walks `/onboarding`, screenshots each of the 5 questions at 2–3 positions, desktop + mobile viewports. Inspect screenshots; fix any scene that reads badly (overlap, illegible joke) before committing.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/pages/OnboardingPage.tsx
git commit -m "feat(onboarding): swap continuous explorer for 5-point crayon-doodle scales"
```

---

## Self-review notes

- Spec §8 coverage: copy 6→5 (T1), 25 scenes + canon (T2/T3), radiogroup + spring + reduced-motion (T4), OnboardingPage swap + old-scale deletion (T5). Profile compact variant + wax-seal micro-beat are explicitly deferred to the IA-restructure plan (spec §5/§8 stretch).
- Type consistency: `DoodleAxisKey`, `DOODLE_SCENES`, `POSITION_VALUES`, `DoodleScale` props identical across T2–T5.
- The scenes' artistic paths are authored at implementation time against the composition contracts above (element list + accent + coordinates); primitives and every structural/code interface are fully specified.
