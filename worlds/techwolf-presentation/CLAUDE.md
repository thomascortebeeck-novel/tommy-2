# techwolf-presentation — the case pitch deck

The slide deck for the TechWolf Growth Marketeer case. **Sibling repo to `../techwolf`** (the prototype this deck pitches).

## What it is
- **An HTML deck, not PowerPoint.** Single self-contained file **`index.html`** driven by **`deck-stage.js`** (slide engine: fullscreen, arrow-key nav, a `#speaker-notes` JSON block, built-in PDF export).
- On-brand via the imported design-system tokens in **`_ds/`** (deep navy canvases, mint `#16D8B0`, General Sans, rounded pills). Demo screenshots in **`assets/`** (`demo-1.png`, `demo-2.png`).
- Git-versioned here. Commit after each round of edits.

## How to work on it
- Edit `index.html` directly. Each `<section>` = one slide; slide number is in `.s-num` and the nav label in `data-screen-label`. Slide-specific CSS lives in the two `<style>` blocks.
- Serve locally: `python -m http.server 4321` → `http://localhost:4321/`.
- Present from the browser (fullscreen); export to **PDF** for sharing. Do **not** rebuild as `.pptx` unless explicitly asked (lossy).
- After edits, sanity-check: `<div>`/`</div>` balance, `<section>` count vs `.s-num` count vs speaker-notes count, and **zero dashes** (below).

## Rules (enforced)
- **Never use em/en dashes ("—" / "–") as separators.** Rewrite with commas, periods, colons, or `&middot;`. Sweep before delivering.
- **Every claim traceable** to the case brief, the `../techwolf` build, or a cited source. No invented stats or fake-data charts.
- Keep it **simplistic with strong visuals** (the user's standing preference): bigger text, cards that are filled (not tiny text in giant cards), not over-spread.

## Current state — 10 slides
1 Title · 2 Opportunity & 2026 challenge (engaged-lead definition) · 3 One connected system (3 data layers → Claude engine → PESO → learn) · 4 Asset sequence (channels by phase) · 5 The 4 C's (Context/Capabilities/Connections/Cadence) · 6 Skills matrix (4 jobs × 2 scopes) · 7 Bank of America insight + live-demo screenshots + GitHub link · 8 How it's built (method + Brain-vs-Hands + track record) · 9 The 90-day plan (Prove/Expand/Automate, owned-first channel ladder, Beyond-90) · 10 Vision (brief-checked + "let's build it" CTA).

## Audience / context
~75-min working session with Reinhard De Milt (VP Marketing) + Julius Schelstraete / Amaury Hellebuyck (RevOps). They value judgment, AI-in-practice, and a collaborative (not pitch) tone. Mission anchor: **help sellers sell**; KPI: **engaged accounts**.
