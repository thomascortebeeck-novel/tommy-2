# TechWolf style reference image

`techwolf-style.png` is the **style seed** for Higgsfield image generation (ADR-0007).
`scripts/generate-base-image.mjs` passes it to the `higgsfield` CLI via `--image`, so each
generated account/market base inherits the TechWolf look (deep navy canvas, translucent
teal data layers, cinematic soft light) — image-to-image, not a cold text-to-image.

- The PNG is **git-ignored** (large binary). Set it on a new machine by copying any clean,
  on-brand base, e.g.:
  `cp output/bank-of-america/bank-of-america-account-image-base.png brand/reference/techwolf-style.png`
- If the file is absent, `generate-base-image.mjs` falls back to pure text-to-image (still
  on-brand via the prompt) — nothing breaks.
- The composite step (`scripts/composite-image.mjs`) then overlays the exact, account-specific
  text on top of the generated base.
