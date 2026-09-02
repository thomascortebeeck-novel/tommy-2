# TechWolf — Design System

> The data layer for the AI era of work. This design system recreates the brand and
> UI language of **TechWolf** ([techwolf.ai](https://www.techwolf.ai/)), a Ghent-based
> (Gent, Belgium) enterprise AI company building skills, work and market intelligence
> for large enterprises.

---

## 1. Company & product context

**TechWolf BV** is an enterprise AI company headquartered in **Ghent, Belgium**. Their
product is a **"foundational data layer for workforce transformation"** — it connects three
datasets that historically lived in silos:

- **Skills Intelligence** — *look inward*: real-time visibility on the skills your workforce has vs. needs. Replaces static taxonomies with a dynamic, evidence-based view.
- **Work Intelligence** — *look outward*: what work actually happens and how AI is changing it, at task level (automate / augment / boost).
- **Market Intelligence** — *look forward*: where the labour market and competitors are heading.

The product lives **inside existing HR tech** (Workday Skills Cloud, SAP SuccessFactors,
Visier) and agent stacks rather than as a standalone app. The core engine is branded
**Skill Engine™** (a registered trademark). Customers are Fortune-500 enterprises:
HSBC, Ericsson, Workday, Atlas Copco, GSK, Booking.com, UCB, Synopsys, KBC, T-Mobile,
Telenet, Takeaway, Genesys, Manulife, IQVIA.

Tagline lines in active use:
- *"The data layer for the AI era of work"* (hero)
- *"The intelligence to act with confidence"* (title)
- *"Make skills work"* (brand/OG)
- *"Let's talk skills"* / *"The wolf pack is moving fast. Are you in?"* (recruiting)

### Sources used to build this system
- **Website:** https://www.techwolf.ai/ (Webflow site, CDN host `cdn.prod.website-files.com`, site id `678a30b5f0a91f3580bfdf17`). Scraped for copy, structure, asset URLs, and rendered visuals.
- No codebase, Figma, or slide deck was provided. Everything here is reconstructed from the
  live marketing site. **The brand's own marks (wordmark, "T" tile) are recreated in CSS**;
  photographic/customer-logo assets are referenced from the public Webflow CDN (see `assets/`).
- Related product surfaces (not rebuilt here): `developers.techwolf.ai`, `work-intelligence.demo.techwolf.ai`, `workforce-intelligence.demo.techwolf.ai`, `huggingface.co/TechWolf` (open source).

---

## 2. Content fundamentals — how TechWolf writes

**Voice:** confident, calm, authoritative — an enterprise partner that has *already* done
the hard thing. Big-picture framing ("AI is rewriting work faster than organisations can
adapt") grounded immediately by concrete proof (named F500 customers, hard metrics).

**Person:** Speaks as **"we"** to the customer **"you"** / **"your workforce"**.
First-person-plural product claims: *"We connect three datasets…"*, *"We help you understand…"*.

**Tone & register:**
- **Plain, declarative sentences.** Short. Often a punchy fragment for rhythm: *"Look inward."* / *"Well, that's changed."* / *"We don't guess."*
- **British/European spelling** — *organisation, labour, optimise, targetted* (note: the site itself has minor typos like "targetted", "transparant" — do **not** replicate typos in new copy; use *organisation/labour* spelling though).
- **Evidence over hype.** Every claim is paired with a number or a named customer. *"32% time to hire reduced"*, *"100k+ employees with skills signatures"*, *"250k+ employees mapped"*.
- **Anti-hype positioning.** Actively distances from generic AI: *"TechWolf isn't built on generic LLMs"*, *"We don't guess. We use the Stanford Human Agency Scale…"*.

**Casing:** Sentence case for headlines and body (*"The intelligence to act with confidence"*, *"Each data set unlocks new solutions."*). **UPPERCASE letterspaced eyebrows** label every section (*"Why TechWolf"*, *"The problems we solve"*, *"Where the data lives"*, *"INSIGHTS ON 1500+ companies"*). The wordmark is always uppercase: **TECHW●LF**.

**Recruiting voice** loosens up: the **"wolf pack"** metaphor runs throughout — *"The wolf pack is moving fast. Are you in?"*, *"Come run with us"*, *"Join the pack"*. Occasional wink: *"We'll add you to the list ;)"*.

**Emoji:** essentially none in product/marketing copy (one `;)` in a form confirmation). **Do not use emoji** in TechWolf interfaces.

**Punctuation/quirks:** ampersands in section labels, em-dashes for asides, occasional rhetorical question as a header (*"Want to see the AI opportunity in your workforce?"*).

**CTA verbs:** *Let's talk · Talk to us · Discover the product · Read story · Try it out · View open roles · Start reading*.

---

## 3. Visual foundations

**Overall vibe:** premium enterprise-AI. **Deep navy-black** canvases punctuated by **cool
aurora gradient glows** (teal → mint → periwinkle → lavender). Crisp white display type. A
single **teal-mint signature accent**. Restrained, spacious, confident. Light content
sections alternate with dark hero/feature/footer bands.

### Color
- **Ink/navy base** `#0A0E17` — the brand's dark canvas (hero, footer, product visuals) and the primary text color on light.
- **Signature accent: teal-mint** `#16D8B0` — the dot in TECHW●LF, focus rings, highlights, small accents. Used *sparingly* as a jewel, not a fill.
- **Gradient partners** — periwinkle/indigo `#5667F2`, soft violet `#9A8CF0`, sky `#6FA8F5`, blue `#4F7BF0`. These only ever appear inside soft **aurora washes** and the **blue→mint text gradient** ("Ask TechWolf").
- **Neutrals** — a slate ramp for muted text (`#6B7588`), hairline borders (`#E6E9EF`), and a barely-there page tint (`#F6F8FB`).
- Light mode = white surfaces, ink text. Dark mode (`.tw-dark`) = ink surfaces, white text, translucent-white borders.

### Type
- **General Sans** (Fontshare) — clean geometric neo-grotesque — for everything (display, headings, body, UI). ⚠ This is a **substitution** for the licensed brand font; it's a very close match. *Flag: ask the user for the real font files.*
- Display is **large and tight** (`-0.022em` tracking, `1.04` line-height). Headlines in semibold. Body regular. **Uppercase eyebrows** are letterspaced `+0.14em`.
- Optional **Geist Mono** for data/metric/code contexts.

### Backgrounds
- **No flat brand color fields.** Backgrounds are either clean white/near-white, or **dark navy with a soft radial glow**. Product visuals sit on **aurora gradient washes** (mint→sky→lavender) that feel luminous and atmospheric — never harsh.
- Subtle **grid/dot textures** appear behind some sections (`*-grid.webp` assets). Generous negative space.

### Imagery
- Two registers: (1) **abstract product UI** rendered as glassy dark cards floating on aurora gradients (chips, profile cards, automation lists); (2) **warm candid team photography** (the "wolf pack" — ski trips, office, hanging chairs) for recruiting. Customer logos are monochrome white-on-dark.
- Color grade of product imagery is **cool** (teal/blue/lavender). Team photography is **warm and natural**.

### Components & surfaces
- **Cards:** rounded `16px` (`--tw-radius-lg`); large panels/visuals `24px`. On dark: `#131A27` fill, faint white border, soft drop shadow + optional glow. On light: white, hairline border `#E6E9EF`, soft cool shadow.
- **Chips/pills:** **fully rounded** (`999px`). Signature pattern is **`muted-label + bold-value`** inside one pill (e.g. `Role  Financial Analyst`, `Automate  Data Collection`). Dark translucent fill on dark.
- **The "T" tile:** a **squircle** (~28% radius) holding a bold T — dark-on-light or light-on-dark depending on background.
- **Buttons:** medium radius (`12px`) or pill. Primary = solid ink (on light) / solid white (on dark); subtle. Accent-mint used for emphasis, not every button.

### Motion & states
- **Gentle ease-out** (`cubic-bezier(0.22,0.61,0.36,1)`), ~200ms. Soft fades and small rises; **no bounces, no flashy motion**. Respect `prefers-reduced-motion`.
- **Hover:** slight opacity drop (links ~0.7) or a step-up in surface/shadow; mint glow intensifies on accent elements.
- **Press:** subtle — a small scale-down (~0.98) or a darker step. Nothing dramatic.
- **Focus:** mint ring `0 0 0 3px rgba(22,216,176,0.35)`.

### Radii, borders, shadows, blur
- Radii: `6 / 8 / 12 / 16 / 24 / 32 / 999px` + `28%` squircle.
- Borders: `1px` hairlines — `#E6E9EF` on light, `rgba(255,255,255,0.10)` on dark.
- Shadows: **soft, low, cool-tinted** on light; **luminous glows** (mint/indigo) on dark. No hard or pure-black shadows.
- **Glass/blur:** light frosted blur (`8–28px`) on overlay pills and floating UI over imagery.

### Layout rules
- Centered container ~`1200px`, generous section padding (`~96px` vertical). 4px spacing grid. Alternating light/dark section bands. Sticky top nav with mega-menu dropdowns.

---

## 4. Iconography

See **ICONOGRAPHY** below — TechWolf uses thin-stroke line icons (Phosphor-family
style: `file-text`, `shield-check`, `plugs-connected`, `users`). We substitute
**Lucide** (CDN), the closest free match. ⚠ Flagged substitution.

---

## 5. Index — what's in this system

> **Runtime namespace:** components compile to `window.TechWolfDesignSystem_acad32`
> (e.g. `const { Button, Pill } = window.TechWolfDesignSystem_acad32`). Link `styles.css`
> and `_ds_bundle.js` to consume them. 12 exports · 139 tokens · 22 specimen cards.

| Path | What |
|---|---|
| `styles.css` | Global entry — `@import`s all tokens. Consumers link this. |
| `tokens/colors.css` | Color ramps + semantic aliases + `.tw-dark` context + gradients |
| `tokens/typography.css` | Font imports, families, scale, helper classes |
| `tokens/spacing.css` | Spacing, radii, layout, control sizing |
| `tokens/effects.css` | Shadows, glows, rings, blur, motion |
| `tokens/base.css` | Element resets + brand primitives (wordmark, logo tile, aurora) |
| `assets/` | Logos, customer marks, brand imagery (see `assets/README.md`) |
| `components/` | React UI primitives — Button, Badge/Pill, Card, Input, etc. |
| `ui_kits/website/` | Click-through recreation of the techwolf.ai marketing site |
| `guidelines/` | Foundation specimen cards (Design System tab) |
| `SKILL.md` | Agent-Skill manifest for downloadable use |

### Components (12 exports across 5 groups)
- `buttons/` — **Button** (primary · accent · secondary · ghost), **IconButton**
- `data/` — **Pill** (label+value & tags), **Badge**, **Stat**, **LogoTile**
- `content/` — **Card** (light · dark · aurora · glass), **Eyebrow**
- `forms/` — **Input** (text & search, mint focus ring)
- `navigation/` — **NavBar** (light & dark), **TextLink**

Each component directory carries a `.jsx`, `.d.ts`, `.prompt.md`, and a `@dsCard` HTML demo.

### UI kits
- **website** — TechWolf marketing site: nav, hero, customer logo wall, product trio, customer-story cards, integrations, CTA, footer.

---

## 6. Known substitutions (need user files to finalize)
- **Font:** `General Sans` (Fontshare, remote `@font-face`) substitutes the licensed brand
  display font — a close geometric-grotesque match. Verified loading via Fontshare's CDN.
  Upload the real font files to localise & perfect.
- **Imagery:** customer logos and product visuals are referenced from the public Webflow
  CDN (`cdn.prod.website-files.com`); they can't be downloaded into the project here. The
  TechWolf wordmark and "T" tile are recreated in CSS, so they need no binary.
- **Icons:** thin-stroke line glyphs drawn inline / via Lucide-style SVG; swap for the
  brand's real icon set when available.

*The biggest unlock: the user's official font files + logo/imagery assets make this
fully offline and pixel-perfect.*
