---
name: asset-market
description: Generate the market Asset Pack (TechWolf-branded sector landing page + LinkedIn post + a data-in-image) from the market Insight Brief, with a UTM-tagged link for click attribution, then run the tone-of-voice review hard gate. Use after analyse-market, when the admin triggers asset creation for a sector (often invoked headlessly via the local claude CLI, ADR-0008/0010).
---

# asset-market [market]

Turns the market **Insight Brief** into the market **Asset Pack** and runs the review gate. Governed by [ADR-0010](../../../docs/adr/0010-market-scope-flow-and-two-tab-admin.md) (market flow), [ADR-0006](../../../docs/adr/0006-tone-review-hard-gate.md) (the gate), [ADR-0007](../../../docs/adr/0007-higgsfield-image-prep-cached-composite.md) (the image). Obey `CONTEXT.md`.

## Brand inputs (BOTH mandatory — voice for the words, design system for the look)
The landing page and the LinkedIn post are public, sector-facing artifacts, so per CLAUDE.md they must use **both** brand sources together:
- **Voice — `brand/voice.md`:** confident, evidence-led, plain, human-centric, quietly anti-hype. Quantify. Name the method (Stanford Human Agency Scale) where relevant. Never "lagging" — helpful curiosity, never a scorecard.
- **Design system — `brand/design-system/`:** the interface stylesheet (`interface/public/style.css`) mirrors the tokens — **mint accent `#16D8B0`, ink navy `#0A0E17`, General Sans display type, periwinkle eyebrows, aurora gradients, the `TECHW●LF` wordmark, rounded pills**. The landing-page body uses the template's branded classes (`.account-hero`, `.eyebrow`, `.layer-cards`, `.layer-card`, `.stat-row`/`.stat-num`/`.stat-label`, `.source`) which the stylesheet styles from those tokens — do not invent ad-hoc colours or inline styles.

> **Work fast, single pass.** Do not explore the codebase. Read only `market-brief.json` (+ `.md`). Apply the voice rules and the design-system classes directly; write each file once. The data-in-image uses **Higgsfield** for the visual (image-to-image from the TechWolf style reference) and a local composite for the exact sector text on top (ADR-0007).

## Steps

1. **Load the brief.** Read `output/market/<slug>/market-brief.json` (+ `.md`). If missing, stop and say to run `analyse-market` first.

2. **Write the sector landing page** → `output/market/<slug>/landing-page.html`, using `templates/sector-landing-page.html`. A TechWolf-branded body: an eyebrow (e.g. "BANKING SKILLS RADAR"), a headline, one-line subcopy, a row of stat cards (the standout movers), and 2–3 insight sections carrying real numbers. Do NOT add a CTA button or the hero image — **the interface injects both**. Use the template's classes.

3. **Write the LinkedIn post** → `output/market/<slug>/linkedin-post.md`, using `templates/linkedin-post.md`. Shape: a strong **hook line**; **2–3 punchy data bullets** (the standout stats); an **on-brand takeaway**; a **CTA**; and a **LINK** to the page:
   `http://localhost:3000/market/<slug>?utm_source=linkedin&utm_medium=social&utm_campaign=<slug>-radar&utm_content=linkedin-post`
   plus **3–5 hashtags**. Voice: confident, evidence-led, never hype, never "lagging".

3b. **Write the SEO meta** → `output/market/<slug>/seo.json`. The tags the interface injects into the landing-page `<head>` and shows on the Assets → SEO tab. Shape:
   ```json
   { "title": "<≤60 chars, lead with the sector + the radar angle>",
     "description": "<≤155 chars, lead with the standout number; curious, never fear-mongering>",
     "keywords": ["<5–8 lowercase phrases, e.g. 'us banking ai skills', 'rag banking hiring'>"],
     "canonical": "http://localhost:3000/market/<slug>",
     "ogTitle": "<social title>", "ogDescription": "<social description>" }
   ```
   Numbers trace to `market-brief.json`; no "2026".

3c. **Write the Google Ads keyword plan** → `output/market/<slug>/keywords.json` (shown on the Assets → Google Ads tab and the publish step). Build ad groups from STRUCTURED keyword combinations derived from the analysis — for a sector radar the useful structure is **topic + role + intent verb** (e.g. "rag banking engineer hire", "compliance analyst upskilling", "genai banking skills assessment"); group by theme (the standout movers). Each ad group gets one responsive ad: **3 headlines (≤30 chars), 2 descriptions (≤90 chars), and the landing page** (this market page, with `utm_source=google-ads`). Shape:
   ```json
   { "campaign": "<slug>-radar",
     "adGroups": [
       { "name": "<theme, e.g. GenAI / RAG hiring>",
         "structure": "topic + role + intent",
         "keywords": [ { "text": "rag banking engineer", "matchType": "exact" }, { "text": "genai banking skills", "matchType": "broad" } ],
         "ad": { "headlines": ["…","…","…"], "descriptions": ["…","…"],
                 "landingPage": "http://localhost:3000/market/<slug>?utm_source=google-ads&utm_medium=cpc&utm_campaign=<slug>-radar&utm_content=<ad-group-slug>" } }
     ] }
   ```
   Keep 3–5 ad groups; keywords must trace to brief themes; obey claim discipline.

4. **Make the data-in-image with Higgsfield** (ADR-0007) → `output/market/<slug>/market-image.png`. Two steps:
   **(a) Generate the branded base with Higgsfield** — image-to-image from the TechWolf style reference. Skip if `output/market/<slug>/<slug>-market-image-base.png` already exists (cached):
   ```
   node scripts/generate-base-image.mjs --scope market --company "<market name>" --slug <slug>
   ```
   **(b) Overlay the exact sector text on top**:
   ```
   node scripts/composite-image.mjs --scope market --company "<market name>" --slug <slug> --stat "<lead market stat, e.g. RAG mentions grew 449% in US banking hiring>" --eyebrow "MARKET INTELLIGENCE"
   ```
   The base is Higgsfield-generated in the TechWolf style; the on-top text is the sector stat (it must trace to `market-brief.json`). If Higgsfield is unavailable the composite falls back to a branded background, so the run never fails. The interface shows this PNG on the landing page and the post embeds it.

5. **Run the review hard gate** (ADR-0006). Deterministic linter (local) on both text assets — **no `--company`** (there is no Work Intelligence to trace to in market scope):
   ```
   node scripts/lint-asset.mjs output/market/<slug>/landing-page.html
   node scripts/lint-asset.mjs output/market/<slug>/linkedin-post.md
   ```
   Add a brief nuance self-check (tone = curiosity not scorecard; directional/emerging-signal labels where thin; no "2026" printed; the image stat traces to the brief). Merge into `output/market/<slug>/review.json`: `{ market, generatedAt, errorCount, warnCount, scores, suggestions, flags:[{rule,severity,message,fix}] }`. If any error-severity flag, **fix and re-run until `errorCount = 0`**. Do NOT write `approved.json`.
   - **`scores`** (0–100, the Review panel): `{ "tone": <tone-of-voice>, "seo": <SEO/GEO quality of seo.json + page>, "channel": <LinkedIn post + Google Ads plan quality> }`. Score honestly; 100 only if flawless.
   - **`suggestions`**: 2–4 concrete improvements `{ "dimension": "Tone of voice" | "SEO / GEO" | "LinkedIn & Google Ads", "text": "<one specific, actionable fix>" }`. These are the end-of-generation recommendations the operator sees.

6. **Done.** The admin reviews/approves in `/admin/market/<slug>`.

## Guardrails
- Nothing ships until the admin approves (`approved.json`) — `publish-market` hard-checks it.
- **Do not print "2026"** in any asset (page, post, image) — honours claim discipline (exclude partial 2026) and avoids the linter's 2026 rule.
- Any number in the image obeys claim discipline; the composited stat must trace to `market-brief.json`.
- Market figures are directional, from vacancy data — never present as scored Index output. Never frame a named company as "lagging".
