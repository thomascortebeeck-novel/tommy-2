# AI Web Atelier — Design System ("Studio Human")

> The visual half of the brand. `PERSONALITY.md` (in `../`) governs **how it sounds**; this file governs **how it looks**.
> Drop this file into any AI tool (Claude Code, chat, a skill) when building or restyling `aiwebatelier.com`, OG images, decks, or any branded visual.
> Single source of truth. The live site (`apps/agency-site/`) **implements** these tokens; it does not redefine them.

Direction: **Studio Human** (Direction 03 of the original three-direction brand kit). Warm, people-first, soft. Sage + cream + a hug of terracotta.

---

## 0 — Files in this folder

| File | What it is | How to use |
|---|---|---|
| `DESIGN-SYSTEM.md` | This doc. Human + AI readable guidelines. | Reference / paste as project knowledge. |
| `design-tokens.css` | `:root` custom properties, copy-paste ready. | Paste into `apps/agency-site/app/globals.css`. The CSS is the floor for implementation. |
| `design-tokens.json` | Same tokens, machine-readable. | Feed into Tailwind theme, build tooling, or other generators. |
| `studio-human-brand-kit.html` | The original visual reference (open in a browser). | Look here for live motion, component feel, spacing. The **canvas**, not the spec. |
| `logos/` | The real logo SVGs (see §2). | Use these files directly. Do not recreate. |

---

## 1 — When to use this direction (and the honest caveat)

Studio Human leads with warmth and people. It is lovely, and it **leans soft** — handled carelessly it can read "wellness studio" rather than "AI studio with authority." Two consequences:

1. **It partially conflicts with the earlier Dreamflow PRD** (`docs/design/dreamflow-agency-site-prd.md`), which specced a *sober Belgian-editorial* direction (Fraunces + Inter, cream/gold, explicitly "no blobs, no soft wellness"). **Studio Human is the current decision and wins.** The PRD's *visual* sections (7, 8) are superseded; its *content/audience/voice* sections (2–6, 9–13, appendices) still hold. Treat that PRD as the brief, this file as the answer.
2. **Keep the authority.** Counter the softness with: real numbers shown big (`€499`, `7 dagen`), real faces and names, plain confident Dutch copy. The warmth is the wrapper; the substance is concrete and honest. See `PERSONALITY.md` §04 and the PRD §5.

---

## 2 — Logo

The real marks are the SVGs in `logos/`. They are an **"A" monogram** (two strokes meeting at a peak) with a terracotta node, plus the full **"Atelier."** wordmark. Use them directly.

> Note: the `studio-human-brand-kit.html` reference draws a *different* inline "leaf / speech-bubble" mark. That was an exploration. The **`logos/` SVGs are canonical** — prefer them everywhere.

| File | Use |
|---|---|
| `logos/atelier-wordmark-clear.svg` | Primary wordmark, transparent bg. Header, footer, anywhere on cream/paper. |
| `logos/atelier-wordmark-on-cream.svg` | Same wordmark baked onto a `#FAF7EF` plate. Use when transparency is awkward (email, exports). |
| `logos/atelier-mark-clear.svg` | Monogram only, transparent. Favicon, app icon, avatar, tight spaces. |
| `logos/atelier-mark-on-cream.svg` | Monogram on a cream plate. Social avatar, favicon fallback. |

**Rules**
- Mark colours are part of the logo: strokes `--color-forest` (#2F3B30), node `--color-accent` (#C97B4A). On dark grounds the strokes flip to cream; the node stays terracotta.
- Clear space ≥ the height of the monogram's node on all sides.
- Min wordmark width 120px; min mark 24px (favicon is the exception).
- Don't recolour outside the palette, stretch, add shadows, or rotate.

---

## 3 — Colour

No pure black anywhere. Cream is the air, forest carries the words, terracotta is the warm heartbeat (used sparingly).

| Token | Hex | Role |
|---|---|---|
| `--color-cream` | `#FAF7EF` | Ground / page background. |
| `--color-paper` | `#EBE3D2` | Cards — a step darker than ground so they lift. |
| `--color-paper-hi` | `#FDFBF6` | Elevated — inputs, inner cards, floating badges. |
| `--color-forest` | `#2F3B30` | Primary text + logo strokes. Not black. |
| `--color-forest-soft` | `#5C685A` | Secondary text, captions. |
| `--color-sage` | `#8AA08C` | Labels, eyebrows, calm mid-tone accents. |
| `--color-sage-tint` | `#E5EBE2` | Soft fills, pills, section blocks. |
| `--color-accent` | `#C97B4A` | Terracotta. The warmth: accents, metrics, one CTA, logo node. |
| `--color-peach` | `#E6C7B2` | Photo backers, warm highlights. |
| `--color-line` | `#D9D2C0` | Hairline borders, dividers. |

### Accessibility (read this before colouring text)
- ✅ `forest` on `cream` ≈ 9.8:1 — body text. Always use this for paragraphs.
- ✅ `forest-soft` on `cream` ≈ 5.3:1 — secondary text, passes AA.
- ✅ `cream` on `forest` — reversed text (dark cards, footer).
- ⚠️ **`accent` (terracotta) on `cream` ≈ 2.6:1 — fails AA for body.** Use terracotta only for: large display headings, single words, numbers/metrics, icons, borders, the hand-drawn underline. Never for paragraph or small text.
- ⚠️ `sage` on `cream` is low-contrast — fine for decorative labels/uppercase eyebrows, never for reading text.
- CTA pattern: forest background + cream text (passes); terracotta is the *hover* fill, applied to a large pill, not small text.

---

## 4 — Typography

One humanist pairing does everything. **No monospace** — it pulls the brand back toward "technical," which is the tension this direction avoids.

- **Display / headings:** `Bricolage Grotesque` (variable, Google Fonts). Friendly, slightly quirky warmth.
- **Body / UI:** `Hanken Grotesk` (variable, Google Fonts). Clean, gentle.
- Both cover the Dutch glyph set (`é è ï ö ü ç`).

```
<link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,300..600&family=Hanken+Grotesk:wght@300..600&display=swap" rel="stylesheet">
```

| Role | Family | Weight | Tracking | Size (clamp) | Line |
|---|---|---|---|---|---|
| Display (h1) | Bricolage | 430 | −0.025em | `clamp(42px, 6.6vw, 82px)` | 1.02 |
| Heading (h2) | Bricolage | 440 | −0.02em | `clamp(30px, 4.4vw, 50px)` | 1.06 |
| Subhead (h3) | Hanken | 600 | −0.005em | ~22px | 1.3 |
| Lead / sub | Hanken | 400 | — | `clamp(16px, 1.8vw, 20px)` | 1.6 |
| Body | Hanken | 400 | — | ~17px | **1.65** |
| Long-form reading (blog) | Hanken | 400 | — | 18–19px, max ~70ch | 1.7–1.8 |
| Label / eyebrow | Hanken | 500 | **0.16em**, UPPERCASE | 12.5px | — |

Accent word treatment: in a display headline, one key word goes terracotta with a hand-drawn underline (the self-drawing SVG stroke in the kit). Use **once** per headline, max.

---

## 5 — Shape & spacing

| Token | Value | Notes |
|---|---|---|
| `--radius` | `22px` | Default. Cards, buttons (pill = 100px), large blocks. Friendly, round. |
| `--radius-sm` | `16px` | Inputs, inner cards, small tiles. |
| Pill | `100px` | Buttons, eyebrows, tags. |
| Section padding | `~118px` vertical (desktop) | Generous. Whitespace is honest. |
| Content max width | `1180px` | |
| Reading column | `~70ch` | Blog prose only. |

Spacing follows a 4pt rhythm. Borders are 1px `--color-line`; shadows are warm and soft (tinted with forest at low alpha, e.g. `0 24px 50px -28px rgba(47,59,48,.4)`), never hard grey drop-shadows.

---

## 6 — Motion

Gentle, organic, never sharp. Slower curves than a typical SaaS site. **Always honour `prefers-reduced-motion`** — calm is the default.

- `--ease`: `cubic-bezier(.33, 1, .45, 1)` — soft settle.
- `--dur`: `1000ms` baseline for ambient motion; `.4–.6s` for hovers.
- **Reveal:** soft blur-fade up on scroll-in (`opacity + translateY(20px) + blur(8px)` → settled), staggered `.09s` per item.
- **Hero headline:** word-by-word blur-fade; the accent underline draws itself in.
- **Ambient:** slow breathing glow behind the hero; portraits bob softly; the eyebrow pill gets a slow shimmer sweep.
- **Hover:** cards lift `−5/7px` with a warm shadow; blobs morph; metric numbers count up once in terracotta; bars grow upward "like seedlings."

Reduced-motion block (ship this):
```css
@media (prefers-reduced-motion: reduce){
  *{ animation: none !important; transition-duration: .001ms !important; }
}
```

---

## 7 — Components (the kit)

Big radii, soft hover lifts, sage and peach fills. Patterns established in `studio-human-brand-kit.html` (open it to feel them):

- **Buttons** — `btn-primary`: forest pill, cream text, terracotta on hover, light sheen sweep + arrow nudge. `btn-ghost`: text + rotating circle icon.
- **Pills / tags** — sage-tint (`AI strategy`) or peach (`warm`) variants.
- **Eyebrow** — sage-tint pill, pulsing terracotta dot, uppercase label.
- **Cards** — paper bg, 1px line, lift + warm shadow on hover.
- **Service tile** — icon in a sage-tint rounded square + title + one line.
- **Proof strip** — 3-cell stat row, big terracotta numbers (`3×`, `40%`, `12`).
- **Capture input** — pill-shaped input + forest submit button.
- **People** — duotone portraits (terracotta/sage), tilt playfully on hover. **Faces are the trust signal** for an AI brand — leave room for real team/client photography, not stock.
- **Quote card** — round portrait + display-weight blockquote.

---

## 8 — Voice cross-reference

Visuals and words are one brand. When producing copy inside a design:
- English (LinkedIn, personal) → `../PERSONALITY.md`.
- Dutch brand-face (the site) → `../../docs/design/dreamflow-agency-site-prd.md` §5 + Appendix A (verbatim snippets).
- Core: warm Belgian directness, specifics over abstractions, confident pricing, honest scope, **with a smile**. No dashes-as-punctuation, no "game-changer / revolutionair" banned list.

---

## 9 — Implementation hand-off (→ live repo `aiwebatelier`)

This folder is the **source**. The site is the **consumer**. To apply:

1. Paste `design-tokens.css` `:root` block into `apps/agency-site/app/globals.css` (replaces the old Fraunces/Inter cream-gold tokens).
2. Swap the Google Fonts link to Bricolage Grotesque + Hanken Grotesk.
3. Restyle each component under `apps/agency-site/components/` to the §7 patterns — restyle, don't rewrite the data flow. Components are small (~50–150 lines).
4. Drop logo SVGs into `apps/agency-site/public/` (`logo.svg` ← wordmark-clear, `favicon` ← mark).
5. Add the reveal + reduced-motion CSS (§6).
6. Smoke-test on `dev.aiwebatelier.com` before promoting to prod.

The lift is CSS + assets, not a rewrite. Component contracts stay stable; the skin changes.

---

*Living document. When a pattern proves out on the site, fold it back here. When something feels too "wellness," add a rule that re-injects the authority (§1).*
