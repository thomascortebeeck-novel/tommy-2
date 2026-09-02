# Slice 3a — AIOS Landing Content Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the AIOS marketing surface to the agency-site. A teaser section on the home page (3 skill cards + CTA to `/aios`) and a dedicated `/aios` page with the full 4-audience header strip + 7-skill card grid + a placeholder intake-form section (real form lands in slice 3b). No backend, no DB, no JS beyond what Astro ships by default.

**Architecture:** Pure static Astro additions. Two new components (`AudienceGrid.astro`, `SkillGrid.astro`) plus a new page (`aios.astro`) plus an inline section composed on `index.astro`. All copy is in Dutch from the design doc section 9. Skill descriptions are informational, never promise that any one skill ships in the free AIOS.

**Tech Stack:** Astro 5 components, no runtime JS, no DB. Existing site components in `apps/agency-site/src/components/*.astro` are the pattern to follow.

**Workspace note:** Changes touch only `apps/agency-site/`. Branch off `develop`. CF Pages dev project picks it up automatically on push.

**Reference doc:** `aiwebatelier-spec/docs/superpowers/specs/2026-06-01-agency-site-blog-aios-intake-design.md` (section 9 "Use case grid").

---

## Task 1: Branch + add page route shell

**Files:**
- Create: `apps/agency-site/src/pages/aios.astro`

- [ ] **Step 1: Branch**

```bash
cd "C:/Users/ThomasCortebeeck/aiwebatelier"
git checkout develop
git pull
git checkout -b feat/aios-landing-content
```

- [ ] **Step 2: Create the page shell**

```astro
---
import Base from "../layouts/Base.astro";
import AudienceGrid from "../components/AudienceGrid.astro";
import SkillGrid from "../components/SkillGrid.astro";
---

<Base
  title="Bouw je eigen AIOS — AI Web Atelier"
  description="Een gratis AI-besturingssysteem op maat van jouw bedrijf. Op basis van het Vier C's-kader van Nate Herk, gekalibreerd op jouw stack en jouw stem."
>
  <section class="aios-hero">
    <h1>Bouw je eigen AIOS</h1>
    <p class="lead">
      Een gratis startersrepo onder jouw GitHub-account, gepersonaliseerd met je
      bedrijf, je prioriteiten en je schrijfstijl. Op basis van het Vier C's-kader
      van <a href="https://youtu.be/bCljOfCH8Ms" target="_blank" rel="noopener">Nate Herk</a>.
    </p>
  </section>

  <AudienceGrid />
  <SkillGrid />

  <section class="aios-form-placeholder">
    <h2>Vul de intake in</h2>
    <p>Het intakeformulier komt hier in een volgende update. Voorlopig: <a href="mailto:thomas@aiwebatelier.com">stuur me een mailtje</a> en ik zet je handmatig op de lijst.</p>
  </section>
</Base>
```

- [ ] **Step 3: Verify the route exists (will 500 until components exist; that's expected)**

```bash
pnpm --filter agency-site dev
# Hit http://localhost:4321/aios → expect import error for AudienceGrid (next task fixes it)
```

---

## Task 2: `AudienceGrid.astro` component

**Files:**
- Create: `apps/agency-site/src/components/AudienceGrid.astro`

- [ ] **Step 1: Author the component**

```astro
---
const audiences = [
  { code: "solo",      label: "Solo-ondernemer of freelance consultant", sub: "Je doet alles zelf en je rekent op je geheugen." },
  { code: "sales",     label: "B2B-sales of agency lead-gen",            sub: "Pipeline, follow-up, research." },
  { code: "creator",   label: "Content creator of persoonlijk merk",     sub: "Ideeën omzetten in posts en blogs." },
  { code: "marketing", label: "Marketing of RevOps in een groeiend team", sub: "Reporting, brieven, briefing." },
] as const;
---

<section class="audience-grid">
  <h2>Voor wie is een AIOS interessant?</h2>
  <div class="grid">
    {audiences.map((a) => (
      <article class={`audience-card audience-${a.code}`}>
        <h3>{a.label}</h3>
        <p>{a.sub}</p>
      </article>
    ))}
  </div>
</section>

<style>
.audience-grid { padding: 4rem 0; }
.audience-grid h2 { font-size: 1.75rem; margin-bottom: 2rem; }
.audience-grid .grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: 1.5rem;
}
.audience-card {
  padding: 1.5rem;
  border: 1px solid var(--border, #e5e7eb);
  border-radius: 0.75rem;
  background: var(--card-bg, #fff);
}
.audience-card h3 { font-size: 1.05rem; margin: 0 0 0.5rem; }
.audience-card p { font-size: 0.95rem; color: var(--muted, #6b7280); margin: 0; }
</style>
```

- [ ] **Step 2: Verify**

Reload `/aios`. The four audience cards should render.

---

## Task 3: `SkillGrid.astro` component

**Files:**
- Create: `apps/agency-site/src/components/SkillGrid.astro`

- [ ] **Step 1: Author the component**

```astro
---
const skills = [
  {
    name: "Mailpersonalisatie",
    oneLine: "E-mails op maat van de ontvanger, geschreven in jouw stijl.",
    audiences: ["solo", "sales", "creator"],
    example: "Plak een LinkedIn-profiel + jouw aanbod, krijg een outbound mail van vier zinnen die niet aanvoelt als een template.",
  },
  {
    name: "Agenda en vergaderingen",
    oneLine: "Plannen, voorbereiden, samenvatten.",
    audiences: ["solo", "sales", "marketing"],
    example: "Plan een call van 30 min met Sara dinsdag → blokje gereserveerd, brief vooraf op basis van vorige meetings.",
  },
  {
    name: "Geautomatiseerde antwoorden",
    oneLine: "Reageert op terugkerende mails volgens jouw playbook.",
    audiences: ["solo", "sales", "marketing"],
    example: "Een nieuwe lead vraagt naar pricing → AIOS stuurt jouw standaard mail aangepast aan hun sector.",
  },
  {
    name: "Content voor LinkedIn, blog en socials",
    oneLine: "Van bron naar post in jouw stem.",
    audiences: ["solo", "creator", "marketing"],
    example: "Plak een transcript of artikel, krijg drie LinkedIn-varianten en een blogconcept dat past bij jouw stijl.",
  },
  {
    name: "Sales nurturing",
    oneLine: "Pipeline opvolgen, leads warm houden.",
    audiences: ["sales", "marketing"],
    example: "Wekelijkse digest: wie zit drie weken stil, voor wie staat de volgende stap klaar.",
  },
  {
    name: "Onderzoek",
    oneLine: "Achtergrond op klanten, markten en concurrenten.",
    audiences: ["solo", "sales", "creator"],
    example: "Vijf minuten voorbereiding op een call met Bakkerij Dellafaille — wie ze zijn, wat ze doen, waar ze onderscheidend zijn.",
  },
  {
    name: "Weekrapportage",
    oneLine: "Wekelijkse stand-van-zaken automatisch opgeleverd.",
    audiences: ["solo", "marketing", "sales"],
    example: "Maandagochtend in de inbox: omzet vorige week, top drie stuck deals, gepubliceerde content, één concrete actie.",
  },
];

const audienceLabel = {
  solo: "Solo",
  sales: "Sales",
  creator: "Creator",
  marketing: "Marketing",
};

interface Props {
  limit?: number;        // teaser mode: only show first N
  showHeading?: boolean;
}
const { limit, showHeading = true } = Astro.props as Props;
const shown = limit ? skills.slice(0, limit) : skills;
---

<section class="skill-grid">
  {showHeading && <h2>Wat een AIOS voor jou kan doen</h2>}
  <p class="grid-intro">Voorbeelden van skills die we samen kunnen bouwen op een AIOS Bouwdag. De gratis startersrepo bevat het skelet, de skills zelf bouwen we op maat van jouw werk.</p>
  <div class="grid">
    {shown.map((s) => (
      <article class="skill-card">
        <h3>{s.name}</h3>
        <p class="one-line">{s.oneLine}</p>
        <div class="audience-chips">
          {s.audiences.map((a) => (
            <span class={`chip chip-${a}`}>{audienceLabel[a as keyof typeof audienceLabel]}</span>
          ))}
        </div>
        <p class="example"><em>{s.example}</em></p>
      </article>
    ))}
  </div>
</section>

<style>
.skill-grid { padding: 4rem 0; }
.skill-grid h2 { font-size: 1.75rem; margin-bottom: 0.5rem; }
.grid-intro { color: var(--muted, #6b7280); margin-bottom: 2rem; }
.skill-grid .grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
  gap: 1.5rem;
}
.skill-card {
  padding: 1.5rem;
  border: 1px solid var(--border, #e5e7eb);
  border-radius: 0.75rem;
  background: var(--card-bg, #fff);
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}
.skill-card h3 { font-size: 1.1rem; margin: 0; }
.skill-card .one-line { font-size: 0.95rem; margin: 0; }
.audience-chips { display: flex; gap: 0.4rem; flex-wrap: wrap; }
.chip {
  font-size: 0.75rem;
  padding: 0.15rem 0.55rem;
  border-radius: 999px;
  background: var(--chip-bg, #f3f4f6);
  color: var(--chip-fg, #374151);
}
.example { font-size: 0.9rem; color: var(--muted, #6b7280); margin: 0; }
</style>
```

- [ ] **Step 2: Verify on `/aios`**

Reload. All 7 skill cards render with audience chips and micro-examples.

- [ ] **Step 3: Verify the teaser-mode prop**

The `limit` and `showHeading` props will be used by the home-page teaser in Task 4. Confirm the component accepts them without TypeScript errors.

---

## Task 4: Add the teaser section to the home page

**Files:**
- Modify: `apps/agency-site/src/pages/index.astro`

- [ ] **Step 1: Find the right position to compose the teaser**

The home page composes sections in order (Hero, About, WhatWeDo, Pricing, Process, Contact, Footer). The AIOS teaser fits naturally between **WhatWeDo** and **Pricing** — after the agency intro, before the price.

- [ ] **Step 2: Add the import + section**

In `index.astro`, add the import:

```astro
import SkillGrid from "../components/SkillGrid.astro";
```

Then add a section between `<WhatWeDo />` and `<Pricing />`:

```astro
<section class="aios-teaser">
  <div class="container">
    <h2>Of begin met je eigen AIOS — gratis</h2>
    <p class="lead">Een AI-besturingssysteem dat jouw bedrijf, prioriteiten en stem kent. We geven je het skelet, jij ziet meteen wat het kan.</p>
    <SkillGrid limit={3} showHeading={false} />
    <p class="cta-row">
      <a href="/aios" class="btn btn-primary">Bekijk alle gebruikssituaties →</a>
    </p>
  </div>
</section>
```

- [ ] **Step 3: Verify on home page**

```bash
pnpm --filter agency-site dev
# open http://localhost:4321/
# scroll past Hero → About → WhatWeDo → see "Of begin met je eigen AIOS — gratis" section with 3 skill cards
# verify the CTA link to /aios works
```

---

## Task 5: Attribution footer note on `/aios`

**Files:**
- Modify: `apps/agency-site/src/pages/aios.astro`

- [ ] **Step 1: Add an attribution block at the bottom of the `/aios` page**

```astro
<footer class="aios-attribution">
  <p>
    Het Vier C's-kader en het zeven-vragen-interview komen uit het werk van{" "}
    <a href="https://youtu.be/bCljOfCH8Ms" target="_blank" rel="noopener">Nate Herk</a>
    (Four Cs of an AI OS™ & Three Ms of AI™). Wij hebben het vertaald naar het
    Nederlands, gekalibreerd op Belgische KMO-realiteit en geïntegreerd in onze
    leveringsflow.
  </p>
</footer>

<style>
.aios-attribution {
  padding: 2rem 0 4rem;
  border-top: 1px solid var(--border, #e5e7eb);
  margin-top: 4rem;
  color: var(--muted, #6b7280);
  font-size: 0.9rem;
}
</style>
```

---

## Task 6: PR + verify

- [ ] **Step 1: Commit**

```bash
git add apps/agency-site/src
git commit -m "agency-site: add aios landing page + home teaser + audience/skill grids"
```

- [ ] **Step 2: Push and open PR against `develop`**

```bash
git push origin feat/aios-landing-content
gh pr create --base develop --head feat/aios-landing-content --title "Slice 3a: AIOS landing content"
```

- [ ] **Step 3: Verify CF Pages preview**

Open the preview URL Cloudflare attaches to the PR. Check:
- `/` shows the new teaser section between WhatWeDo and Pricing.
- `/aios` shows hero + audience grid + skill grid + form placeholder + attribution.

- [ ] **Step 4: Merge to `develop`**

```bash
gh pr merge --merge
```

- [ ] **Step 5: Verify on `dev.aiwebatelier.com`** (will require Cloudflare Access login)

```bash
# After CF dev build completes (~2 min):
# Open https://dev.aiwebatelier.com/aios in browser
```

- [ ] **Step 6: When ready to ship to prod, merge develop → main**

Done as part of the broader slice-3 push or independently. The slice is content-only; safe to ship to prod whenever you're happy with the dev preview.

```bash
git checkout main
git pull
git merge --no-ff develop
git push origin main
# CF prod auto-builds
```

---

## Self-review checklist (before declaring slice 3a done)

- [ ] `/aios` route serves on dev.
- [ ] All 4 audience cards render with correct Dutch labels.
- [ ] All 7 skill cards render with correct audience chips + micro-examples.
- [ ] Skill card descriptions are **informational only** — no implication that any of the 7 skills ship in the free AIOS delivery.
- [ ] Home page shows the teaser section with 3 skill cards (the `limit={3}` mode).
- [ ] Teaser CTA links to `/aios`.
- [ ] `/aios` attribution footer credits Nate Herk + framework names + link.
- [ ] Page is responsive on mobile (cards stack via `auto-fit`).
- [ ] No JavaScript loaded on either page (verify in browser devtools — Astro should ship 0 KB JS for these pure-static components).
- [ ] Form-placeholder section makes clear the real form lands in a follow-up.
