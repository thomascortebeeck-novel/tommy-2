# Data-in-image: Higgsfield base (prep-time, operator's account) + local stat composite, cached

> **Status: active (v2.1).** Output is a **PNG** composited with `sharp` (so it embeds in the email and renders on the landing page). The Higgsfield base is **optional**: `scripts/composite-image.mjs` uses a cached base at `output/<slug>/<slug>-account-image-base.png` if present, otherwise it draws a **designed on-brand fallback** (navy + teal data-network). The base is generated via the local **`higgsfield` CLI** (`scripts/generate-base-image.mjs` → `npm run image -- --company "X"`), using the operator's authenticated account (`higgsfield auth login`). The base PNG is git-ignored (large, regenerable); the composited `account-image.png` is the committed asset. If no base is present, the designed fallback is used.

`asset-account`'s `account-image.png` is built B2-hybrid: Higgsfield generates the **branded base visual**, and the **exact stat is composited on locally** by the Node app so the number is guaranteed accurate and traceable to source (generative models mangle exact text). Lead stat: **"36% of Bank of America's work is augmentable"** (real Work Intelligence Index output; augment-not-replace, on-brand). The "JPM ~5×" market hook is the alternative.

The Higgsfield call uses the **operator's own Higgsfield account** and runs at **prep time** (connected via PowerShell or the in-session Higgsfield MCP), producing a cached base at `output/bank-of-america/account-image-base.png`. During the live demo, `asset-account` composites the precise stat onto the cached base and writes `output/bank-of-america/account-image.png` — no live cloud call on stage. The generated asset is written to `output/<company>/` and the interface renders it as soon as generate runs (view-over-files, ADR-0004).

The image passes the same tone/claim gate as text (ADR-0006): the composited number must be exact and traceable.

## Consequences

- Live demo is local and reliable; the only cloud touch (Higgsfield) happens during prep and is cached.
- Higgsfield is the operator's account, separate from the "no Claude Code API" rule (ADR-0005), which concerns the Anthropic API only.
- Deliberately simple: one clean stat on a branded base, not an elaborate composition.
