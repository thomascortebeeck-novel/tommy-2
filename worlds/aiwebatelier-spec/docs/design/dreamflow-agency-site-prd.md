# Dreamflow PRD — AI Web Atelier public site

> Design brief for **dreamflow.app** to generate a new design for `aiwebatelier.com` (the public marketing + blog site).
> The site already exists and ships content. This brief is about **redesigning the look and feel**, not changing the information architecture or copy.
> Implementation target: Next.js 15 App Router on Firebase App Hosting. The output of Dreamflow should be visual/component direction, not Flutter code.

---

## 1. What this brief is for

We have a working public site at `aiwebatelier.com` built with Next.js 15. The structure, copy and routes are in place. What's missing is a distinctive visual identity. The current design uses placeholder typography (Fraunces + Inter), a cream/gold palette and component layouts that work but don't yet feel like a brand.

**Goal:** generate a design direction (component compositions, mood, typography pairings, color exploration, illustration / iconography style) that we can then implement in CSS over the existing React component structure.

We are not changing pages, routes, copy or content. We're changing how it looks.

---

## 2. The product in one paragraph

**AI Web Atelier** is a one-person studio in Antwerp that builds custom websites for Belgian SMEs using AI as the production engine. Flat pricing: **€499 one-time** for the full build including one revision round, plus **€9,99/month optional** for hosting and maintenance. Typical delivery is **7 working days**. The customer always gets full code ownership and can host elsewhere if they want. Audience is Belgian small business owners (bakers, plumbers, florists, lawyers, restaurants) who need a real website but find €2-5k agencies out of reach. The site is the storefront for cold outreach: a prospect lands here from an email, evaluates whether this is real, and either books a call or doesn't. The whole funnel is **trust and clarity over hype**.

---

## 3. Who visits this site

**Primary audience.** Belgian small-business owners and operators, age 35-60, mostly Flemish (Dutch-speaking). Not technical. They have an old website or no website. They've been burned by overpriced agencies before, or by a cousin's nephew who built a Wix site and disappeared. They want:
- A clear price (not "let's talk about your budget")
- Proof the person behind this is real and reachable
- A sense of taste — the site itself should look like the kind of work they'd want
- An understandable process with a defined endpoint

**Secondary audience.** Fellow Belgian builders who read the blog. Slightly more technical, but they're not the buyers. They're community.

**What they're NOT.** Silicon Valley founders. Series-A startups. Web3. International SaaS buyers. The design must not borrow visual cues from those contexts.

---

## 4. What success looks like

A visitor lands on the homepage from a cold email. Within 10 seconds they should know:
1. **What this is.** A studio that makes websites with AI.
2. **What it costs.** €499 once, €9,99/month if they want hosting.
3. **Who is behind it.** A real person in Antwerp, name + face.
4. **Whether it's for them.** "Small business in Belgium" should be obvious.

Within 30 seconds they should have seen:
- One concrete example or screenshot of past work
- The 5-step process laid out
- A way to contact (email or form)

The design should feel **like a printed brochure from a small craft studio**, ported to the web — editorial, considered, warm, not flashy.

---

## 5. Brand voice & feeling

The voice is calibrated in detail in `brand/PERSONALITY.md` (Thomas's personal voice kit). For the agency-site, translate that voice into Dutch brand-face copy:

### Tone in one line
> Warm Belgian directness. Specific over abstract. Confident in pricing, honest about scope. With a smile.

### What the writing feels like (already established on the site)
- **Dutch (nl-BE)**, not Flemish dialect, not Netherlands-Dutch either. Antwerp business register.
- **"Vakwerk"** is the key word. Craft. Handiwork. The brand name AI Web *Atelier* leans into this on purpose.
- Concrete numbers. "€499." "7 werkdagen." "Eén iteratieronde." Not "competitive pricing" or "fast turnaround."
- Acknowledges where AI sits. The brand uses AI to produce, but a human (Thomas) curates and ships. Don't oversell AI. Don't hide it either.

### Words/phrases the brand DOES use
- "Vakwerk", "atelier", "eerlijk", "klaar", "geen verrassingen"
- "Eenmalig €499", "€9,99 per maand, optioneel"
- "Online binnen 7 dagen"
- "U bezit de code", "volledig overgedragen"

### Words/phrases the brand does NOT use (carry over from PERSONALITY.md sec 04)
- "Revolutionair", "game-changer", "next-level", "innovatief" (Dutch equivalents of the same banned list)
- "Onze experts", "wij" (when really it's one person — be honest)
- "Transformeer uw business"
- Stock-photo-grade abstractions ("Solutions", "Empowerment", "Synergy")
- Hustle language ("druk druk druk", "geen tijd te verliezen")

### The feeling we want
Think of a tasteful one-page brochure left on the counter of a small Antwerp bookbinder. Heavy paper, considered typography, one good photograph, real numbers, a name and a face. Not slick. Not corporate. Not minimal-startup. **Crafted.**

---

## 6. Page inventory

Eight pages total. Designs needed for each.

### 6.1 Home (`/`)
Single long page composed of seven sections. This is the only page most visitors will see.

| Section | Job | Current content |
|---|---|---|
| Hero | Headline + subhead + primary CTA | "Vakwerk websites, gebouwd met AI" / "Custom AI-gegenereerde websites voor Belgische ondernemers. €499 eenmalig, inclusief één herzieningsronde. Online binnen 7 dagen." / CTA to contact |
| WhatWeDo | 3-4 bullets: what's included in a build | Domain, SSL, code ownership, 1 revision round |
| Process | 5-step timeline | Onderzoek → AI-generatie → Review MVP → Iteratie → Lancering |
| Pricing | Two-card layout: €499 build + €9,99/month optional maintenance | Each card lists what's included + what's not; no hidden costs |
| About | Who is behind this | Thomas, Antwerp, Streamz background, name + face + short paragraph |
| Contact | Email + simple form (name, email, message) | mailto + future intake form |
| Footer | Standard footer | nav, legal links, copyright |

**Hero is the load-bearing module.** It must do all four "10-second" jobs from section 4.

### 6.2 Privacy policy (`/privacy`)
Long Dutch legal text (GDPR/AVG). Editorial layout, generous line-height, h2 hierarchy. No design hero — straight into content with a clear page title. Last-updated date prominent.

### 6.3 Terms (`/terms`)
Same shape as privacy. Long legal Dutch text, ordered list of 10 sections, clear typography.

### 6.4 Blog list (`/blog`)
Index of published blog posts. Currently one post. Card-style or list-style — pick the more editorial of the two. Each card shows: title, excerpt (1-2 lines), publish date in Dutch (`2 juni 2026`).

### 6.5 Blog post detail (`/blog/[slug]`)
Long-form reading layout. Currently the post "Een eigen AI-besturingssysteem bouwen" — 4000 words of Dutch prose with 4 inline SVG diagrams (hand-drawn Excalidraw style — important brand signal). Needs:
- Generous reading width (max ~70ch for the prose column)
- Comfortable line-height (1.7-1.8) for long reading
- The SVG diagrams should feel **at home** in the layout, not jarring. They look hand-sketched — the surrounding design should not feel hyper-polished or it'll clash.
- An "← terug naar alle posts" affordance at the top
- Publication date and attribution line at top
- Footer reading affordances welcome (next post, RSS link)

### 6.6 RSS (`/blog/rss.xml`)
Not a designed page (it's an XML feed). Mentioned for completeness.

### 6.7 Health endpoint (`/_health.json`)
Not designed.

---

## 7. Visual direction

### Mood

| Word | Meaning here |
|---|---|
| **Crafted** | Looks made by hand, not generated by a template. Visible care in spacing and type. |
| **Editorial** | Layouts borrow from print magazines and small-press books, not from SaaS landing-page conventions. |
| **Belgian** | Sober, not loud. No bombast. A De Tijd article tells you the news without exclamation marks. The design should feel like it lives in that register. |
| **Warm** | Cream and warm neutrals over cold grey. Hint of gold or warm ochre over corporate blue. |
| **Honest** | Real names, real prices, real numbers visible. No "starting from" hedges. Whitespace is honest too — nothing crammed. |

### Do

- Editorial typography hierarchy: confident serif headlines (Fraunces is already loaded — open to alternatives that hold the same role), clean sans body (Inter loaded — also open to alternatives like Söhne, Inter Display, Sentinel)
- Asymmetric, slightly off-grid layouts where appropriate — feels designed, not framework-templated
- One photograph of Thomas, real, well-shot — not stock
- One hand-drawn / illustrated mark or logo treatment if it fits — borrow from the Excalidraw SVG aesthetic established in the blog post
- Generous whitespace
- Pricing displayed prominently and confidently. €499 should be a hero number, not buried.
- A small "Antwerpen, België" anchor somewhere visible — establishes locality
- Clear visual rhythm between sections: each section should have its own visual identity but be obviously part of the same site

### Don't

- Gradient meshes / Vercel-style hero gradients
- Dark-mode-as-default (we're nl-BE small businesses, not engineers)
- Bento-grid feature blocks (too startup-y)
- "Trusted by [logo wall]" — we have no logos yet, and that pattern doesn't fit the brand anyway
- Stock photos of generic team meetings in glass offices
- Floating glassy cards with heavy shadows
- 3D blob illustrations
- Particles, parallax, scroll-snapped fullscreen sections
- AI-generated illustrations that look AI-generated
- "Try for free" / "Get started" CTA copy — we're not SaaS

### Reference points

The design should feel adjacent to:
- **Print:** small Belgian publications like De Tijd Weekend, Knack, the layout sensibility of a good NPO book cover
- **Web:** sites with editorial weight, e.g., it's-nice-that.com, are.na, the readme.so kind of warmth, anything that looks more like a magazine than a marketing site
- **Typography:** the way Pentagram or Studio Brave Belgium handle small-studio identities
- **Illustration:** the Excalidraw sketched diagrams already in the blog post are the visual proof that **slightly-hand-drawn is on-brand**. Lean into that for any iconography.

The design should NOT feel adjacent to:
- Linear, Notion, Stripe, Vercel marketing pages (too SaaS, wrong audience)
- Wix / Squarespace template grids
- Any "AI startup" landing page from 2023-2026

---

## 8. Existing design tokens (current state)

These are placeholders in `app/globals.css`. **Dreamflow can propose to evolve or replace any of these.** They're the floor, not the ceiling.

### Colors (current placeholders)
```
--color-cream         (warm off-white background)
--color-ink           (primary text, near-black with warmth)
--color-ink-soft      (secondary text)
--color-ink-muted     (tertiary / meta text)
--color-gold-dark     (accent, links, headlines accent)
--color-border        (subtle dividers)
```

The cream + ink + gold combo is a starting point. Open to evolution: a second accent, a warm pop, a moodier scheme for the legal pages, etc.

### Type (current placeholders)
- **Headings:** Fraunces (variable serif, opsz + wght axes) — loaded from Google Fonts
- **Body:** Inter (400, 500, 600) — loaded from Google Fonts

Open to alternative pairings. The pairing must work for both **long-form reading** (blog posts, 4000+ Dutch words) and **marketing headlines** (Hero).

### Spacing scale (current)
4-pt scale: `--space-1` (0.25rem) through `--space-24` (6rem). Standard, can stay or be revised.

### Type scale (current)
`--text-xs` (0.75rem) through `--text-5xl` (3rem-ish). Standard, can stay or be revised.

---

## 9. Required components / page modules

Each of these exists as a React server component in the codebase. Dreamflow output should design each one as a standalone module that can also be visualized in composition (i.e., dropped into the home page in order).

1. **Hero** — headline, subhead, primary CTA, optional secondary CTA
2. **WhatWeDo** — short value statement + 3-4 bullets with optional icon
3. **Process** — 5-step timeline. Horizontal on desktop, vertical on mobile. Each step has number, title, one-line description
4. **Pricing** — two-card layout. Card 1 = €499 build (bold price, what's included list, "what's not included" footnote). Card 2 = €9,99/month maintenance (also bold price, what's included list, "opzegbaar per maand"). One card is primary (the build), one is secondary.
5. **About** — portrait photo (real, of Thomas), name, one paragraph of Dutch bio, location anchor "Antwerpen, België"
6. **Contact** — email link + simple form (name, email, message, submit)
7. **Footer** — small text nav (Home, Blog, Privacy, Terms), copyright line, social link to LinkedIn if relevant, RSS link

Plus three page-level layouts:
8. **Legal layout** (Privacy + Terms) — long-form text page with strong h2 hierarchy
9. **Blog index layout** — list of post cards
10. **Blog post layout** — long-form reading view with SVG diagrams inline

---

## 10. Accessibility & technical constraints

- **WCAG AA contrast.** All text/background combinations must pass 4.5:1 for body, 3:1 for large headings.
- **Responsive from 320px up.** No horizontal scroll on small screens. Hero must read on a 360px-wide Android.
- **No JavaScript-dependent layout.** This is server-rendered React; no client-side hydration animations as a base layer. Tasteful CSS transitions are fine.
- **Dutch character coverage.** All chosen fonts must include `é è ï ö ü ç` and any other Latin Extended glyphs Dutch needs.
- **Reduced motion respected.** Any animation should honor `prefers-reduced-motion`.
- **Print-friendly legal pages.** `/privacy` and `/terms` should print cleanly on A4 (small companies sometimes print these for review).
- **No proprietary icon font.** Use SVG icons if any, ideally hand-drawn / Excalidraw-flavored to match the blog diagrams.
- **OG images.** Each page needs a good Open Graph card image. Currently `/og-image.jpg` is referenced but not designed. Brief Dreamflow to deliver one OG image per page type (home, blog post, legal).

---

## 11. What Dreamflow should deliver

In the order most useful for implementation:

1. **Mood board / style frame** — one or two image references that crystallize the direction. Color swatches, type specimens, photographic style, illustration style.
2. **Type system proposal** — heading + body pairing with full type scale shown in context (h1 / h2 / h3 / body / small / caption / meta).
3. **Color system proposal** — primary background, primary text, accent, semantic colors (link, success, warning, error if needed). Light mode only is fine; dark mode out of scope.
4. **Component designs** — the 10 modules from section 9, designed at desktop (≥1280px), tablet (768px) and mobile (375px).
5. **Page compositions** — the home page (compose components in order), the blog post detail page (with the 4 SVG diagrams shown inline), the blog index, one legal page.
6. **OG image template** — one design that can be parameterized per page (title slot, optional excerpt slot).
7. **Notes on implementation** — anything non-obvious about how a design choice should be translated to CSS / Next.js.

Format flexibility welcome: Figma file, image exports, design tokens JSON — whatever Dreamflow's native output is.

---

## 12. Out of scope

- Logo redesign. "AI Web Atelier" wordmark exists in current site (referenced as `/logo.svg`, file actually missing — design the wordmark only if it's a small lift; otherwise leave logo as-is).
- Mobile app design. There is no app.
- Admin panel (`admin.aiwebatelier.com`). That's a separate app, not in this brief.
- Cloudflare-Pages-hosted per-customer micro-sites that AI Web Atelier *delivers* to clients. Those have their own design system; this brief is only for AI Web Atelier's own site.
- Brand strategy work. Voice, audience and positioning are settled (see `brand/PERSONALITY.md` and this PRD's sections 2-5). Don't re-question them.
- Content. Copy stays; only the visual layer changes.

---

## 13. Hand-off back to implementation

Once Dreamflow output exists, the next step is:
1. Implement the new design system tokens in `apps/agency-site/app/globals.css` (colors, type scale, spacing if revised).
2. Update each React server component under `apps/agency-site/components/` to match the new compositions. Each file is small (~50-150 lines) — restyle, don't rewrite the data flow.
3. Drop in the new SVG assets, OG images, photographic assets into `apps/agency-site/public/`.
4. Smoke test on dev backend (`dev.aiwebatelier.com`) before promoting to prod.

The implementation lift should be CSS + asset work, not a full rewrite. The component contract is stable; the skin changes.

---

## Appendix A — Real content snippets (use these literally in mockups, not lorem ipsum)

### Hero
> **Vakwerk websites, gebouwd met AI**
>
> Custom AI-gegenereerde websites voor Belgische ondernemers. €499 eenmalig, inclusief één herzieningsronde. Online binnen 7 dagen.
>
> [Plan een kennismaking →]

### Pricing card 1 (build)
> **€499** &nbsp; eenmalig
>
> Een complete website, gebouwd met AI, eigendom van u na betaling.
>
> Inbegrepen:
> - Domeinverbinding of nieuwe `.be`/`.com` registratie (1e jaar)
> - SSL-certificaat
> - Volledige broncode in uw bezit
> - Eén iteratieronde na MVP-review

### Pricing card 2 (maintenance, optional)
> **€9,99** &nbsp; per maand, optioneel
>
> Hosting, onderhoud en kleine inhoudswijzigingen — opzegbaar per maand.
>
> Inbegrepen:
> - Hosting op Cloudflare's wereldwijde CDN
> - SSL automatisch verlengd
> - Beveiligings- en software-updates
> - Uptime monitoring 24/7
> - Tot 1 kleine inhoudswijziging per maand
> - E-mailsupport binnen 24 uur

### About
> **Thomas Cortebeeck**
> Analytics & AI Engineer bij Streamz. Op de zij- en avondkant: AI Web Atelier en KidsNovel. Tien jaar Antwerpen, marathonloper, Ironman-finisher, vrijwillig Nederlands-lesgever.
> Eén persoon, één telefoon, één e-mail. Geen accountmanagers, geen sales pipeline. U mailt mij, ik mail terug.

### Process labels
1. **Onderzoek** — uw huidige aanwezigheid, sector, concurrenten
2. **AI-generatie** — een gepersonaliseerde voorstel-website
3. **Review (MVP)** — u bekijkt de eerste versie op een preview-URL
4. **Iteratie** — uw feedback in één keer; wij verwerken alles in één ronde
5. **Lancering** — domein gekoppeld, live binnen 7 werkdagen

### Footer copy
> AI Web Atelier — Antwerpen, België
> Een eenmanszaak van Thomas Cortebeeck.
> thomas@aiwebatelier.com

---

## Appendix B — How to prompt Dreamflow with this brief

When loading this document into Dreamflow:

1. Upload the full file as project context.
2. Also upload `brand/PERSONALITY.md` for the voice calibration.
3. Optionally upload one of the existing blog-post SVG diagrams (e.g., `apps/agency-site/public/blog/diagrams/mijn-aios-kaart.svg`) as a visual signal of the existing "hand-sketched" brand thread.
4. Prompt skeleton: *"Generate a design system and page compositions for the public marketing + blog site described in `dreamflow-agency-site-prd.md`. Honor sections 7 (visual direction) and 11 (deliverables) precisely. Use the Dutch content snippets in Appendix A verbatim in mockups. The site is Dutch (nl-BE), one-page-shop, audience is Belgian SMEs. The mood is 'crafted editorial, not SaaS'."*
5. Iterate: ask for two or three distinct directions in the first pass, pick one, refine.

The goal is **direction we can implement in a week**, not a 6-month rebrand. Lean toward proposals that are achievable in CSS with the existing component contracts.
