# Image brief — data-in-image asset (asset-account, ADR-0007)

The account image is **B2 hybrid**: a Higgsfield-generated BASE visual + the exact stat composited locally
by `scripts/composite-image.mjs` (the number is guaranteed accurate; generative models mangle text).

## 1. Base visual (Higgsfield — operator's account, PREP time)
Generate ONCE before the demo and save to `output/<slug>/<slug>-account-image-base.png`.
Prompt direction (calm, enterprise, infrastructure mindset — not hype):
> A calm, modern enterprise data-infrastructure scene for a financial-services workforce:
> abstract teal data layers over a deep navy background, clean and credible, no text, 16:9,
> leaving the lower-left third darker for an overlaid headline.

Keep it on-brand: deep navy (#0B1320), TechWolf teal accent (#63FFD9), no stock-photo cliché, no faces.

## 2. The stat to composite (must be Index-traceable)
Lead stat (default): **"36% of Bank of America's work is augmentable"** — real Work Intelligence Index output.
Subline: **"Source: TechWolf Work Intelligence Index"**.
Alternative hook: the directional "JPM ~5×" market comparison (label directional if used).

## 3. Composite command
```
node scripts/composite-image.mjs --company "Bank of America" \
  --stat "36% of Bank of America's work is augmentable" \
  --sub "Source: TechWolf Work Intelligence Index" \
  --base output/bank-of-america/bank-of-america-account-image-base.png
```
If no base exists, the script draws a branded gradient fallback so the demo still has an image.
The composited number must match `data/<slug>-work-intelligence.md` and passes the same tone/claim gate.
