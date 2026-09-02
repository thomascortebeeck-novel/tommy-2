---
name: techwolf-design
description: Use this skill to generate well-branded interfaces and assets for TechWolf, either for production or throwaway prototypes/mocks/etc. Contains essential design guidelines, colors, type, fonts, assets, and UI kit components for prototyping.
user-invocable: true
---

Read the `readme.md` file within this skill, and explore the other available files.

If creating visual artifacts (slides, mocks, throwaway prototypes, etc), copy assets out and create static HTML files for the user to view. If working on production code, you can copy assets and read the rules here to become an expert in designing with this brand.

If the user invokes this skill without any other guidance, ask them what they want to build or design, ask some questions, and act as an expert designer who outputs HTML artifacts _or_ production code, depending on the need.

## Quick map
- `readme.md` — full brand guide: company context, content fundamentals (voice/tone), visual foundations, iconography.
- `styles.css` — link this one file; it `@import`s every token + the webfonts.
- `tokens/` — `colors.css`, `typography.css`, `spacing.css`, `effects.css`, `base.css` (CSS custom properties + brand primitives `.tw-wordmark`, `.tw-logo-tile`, `.tw-aurora`).
- `components/` — React primitives (Button, IconButton, Pill, Badge, Stat, LogoTile, Card, Eyebrow, Input, NavBar, TextLink). Each has a `.prompt.md` with usage.
- `ui_kits/website/` — full marketing-site recreation (interactive homepage).
- `guidelines/` — foundation specimen cards.
- `assets/` — `assets.js` exports brand/customer-logo image URLs (Webflow CDN); `README.md` lists them.

## Brand in one breath
Deep navy-black canvases + cool aurora gradient glows (teal→mint→periwinkle), crisp white
display type (General Sans), one signature teal-mint accent (`#16D8B0`), the `TECHW●LF`
wordmark, fully-rounded `label + bold value` pills. Confident, evidence-led, no emoji,
British/European spelling, the "wolf pack" voice for recruiting.

## Using components outside this project
The compiled bundle is `_ds_bundle.js`; components live on `window.TechWolfDesignSystem_acad32`.
For throwaway HTML, either link `styles.css` + the bundle, or just copy the token values and
recreate the small primitives inline (they're simple). Always link `styles.css` so the fonts
and tokens resolve.

> ⚠ The display font is **General Sans** (Fontshare) as a close substitute for the licensed
> brand font, and binary brand imagery is referenced from the public Webflow CDN. Ask the
> user for official font files / logo SVGs when pixel-perfect, offline-safe output is required.
