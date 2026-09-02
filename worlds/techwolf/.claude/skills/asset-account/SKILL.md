---
name: asset-account
description: Generate the account Asset Pack (nurture email + TechWolf-branded landing page + a data-in-image) from the Insight Brief, with UTM-tagged links for click attribution, then run the tone-of-voice review hard gate. Use after analyse-account, when the admin triggers asset creation for a company (often invoked headlessly via the local claude CLI, ADR-0008).
---

# asset-account [company]

Turns the **Insight Brief** into the **Asset Pack** and runs the review gate. Governed by [ADR-0006](../../../docs/adr/0006-tone-review-hard-gate.md) (the gate), [ADR-0009](../../../docs/adr/0009-webinar-acquisition-and-admin-console.md) (assets = email + landing page + image), [ADR-0007](../../../docs/adr/0007-higgsfield-image-prep-cached-composite.md) (the image), [ADR-0002](../../../docs/adr/0002-email-is-human-sent.md). Obey `CONTEXT.md`.

## Brand inputs (BOTH mandatory — voice for the words, design system for the look)
Every asset here (email + landing page) is a lead-facing artifact, so per CLAUDE.md it must use **both** brand sources together:
- **Voice — `brand/voice.md`:** confident, evidence-led, plain, human-centric, quietly anti-hype. Quantify. Helpful curiosity, never "you're lagging".
- **Design system — `brand/design-system/`:** the visual system. The interface stylesheet (`interface/public/style.css`) already mirrors the design-system tokens — **mint accent `#16D8B0`, ink navy `#0A0E17`, General Sans display type, periwinkle eyebrows, aurora gradients, the `TECHW●LF` wordmark, rounded pills**. The landing-page body you write uses the template's branded classes (`.account-hero`, `.layer-card.market/.work/.skills`, `.stat-row`/`.stat-num`, `.eyebrow`, `.source`) which the stylesheet styles from those tokens — do not invent ad-hoc colours or inline styles. The email's branded HTML wrapper (wordmark header, mint CTA) is applied by `lib/email.mjs`; you write the copy in `email.md`.

> **Work fast, single pass.** Do not explore the codebase. Read only `insight-brief.json` (+ `.md`). Apply the voice rules and the design-system classes directly; write each file once. The LinkedIn post is still deferred. The data-in-image uses **Higgsfield** for the visual (image-to-image from the TechWolf style reference) and a local composite for the exact account text on top (ADR-0007).

## Steps

1. **Load the brief.** Read `output/<slug>/insight-brief.json` (+ `.md`). If missing, stop and say to run `analyse-account` first.

2. **Write the email** → `output/<slug>/email.md`, using `templates/email.md`. Arc: MARKET hook (directional) → WORK AI-impact → SKILLS gap → **Let's talk**. Front-matter `subject:`. Plain, quantified, curious — never "lagging". **UTM-tagged links** (distinct `utm_content` per link so the dashboard attributes the click): base `http://localhost:3000/account/<slug>?utm_source=email&utm_medium=nurture&utm_campaign=<slug>-acquisition&utm_content=<link-name>`; use `wi-score-link` and `insight-link`.

3. **Write the landing page** → `output/<slug>/account-page.html`, using `templates/account-page.html`. A TechWolf-branded body carrying the three layers (Market → AI-impact → Skills gap) with real numbers; Work numbers cite the Index. Do NOT add a "Let's talk" button or the hero image — the interface injects both. Use the template's classes.

3b. **Write the SEO meta** → `output/<slug>/seo.json`. The tags the interface injects into the landing-page `<head>` and shows on the Assets → SEO tab. Shape:
   ```json
   { "title": "<≤60 chars, lead with the company + AI-impact angle>",
     "description": "<≤155 chars, lead with the standout number; curious, never fear-mongering>",
     "keywords": ["<5–8 lowercase phrases, e.g. 'bank of america ai skills'>"],
     "canonical": "http://localhost:3000/account/<slug>",
     "ogTitle": "<social title>", "ogDescription": "<social description>" }
   ```
   Numbers must trace to the brief; obey claim discipline (no "2026").

4. **Make the data-in-image with Higgsfield** (ADR-0007) → `output/<slug>/account-image.png`. Two steps:
   **(a) Generate the branded base with Higgsfield** — image-to-image from the TechWolf style reference (`brand/reference/techwolf-style.png`). Skip if `output/<slug>/<slug>-account-image-base.png` already exists (cached for speed):
   ```
   node scripts/generate-base-image.mjs --company "<company>" --slug <slug>
   ```
   **(b) Overlay the exact account text on top** of that base:
   ```
   node scripts/composite-image.mjs --company "<company>" --slug <slug> --stat "<lead stat from Source 2, e.g. 36% of <company>'s work is augmentable>" --sub "Source: TechWolf Work Intelligence Index"
   ```
   The base is Higgsfield-generated in the TechWolf style; the on-top text is the account-specific stat (it must trace to Source 2). If Higgsfield is unavailable the composite falls back to a branded background, so the run never fails. The interface shows this PNG on the landing page and the email embeds it.

5. **Run the review hard gate** (ADR-0006). Deterministic linter (local) on both text assets:
   ```
   node scripts/lint-asset.mjs output/<slug>/email.md --company "<company>"
   node scripts/lint-asset.mjs output/<slug>/account-page.html --company "<company>"
   ```
   Add a brief nuance self-check (tone = curiosity not scorecard; directional labels; the image stat traces to Source 2). Merge into `output/<slug>/review.json`: `{ company, generatedAt, errorCount, warnCount, scores, suggestions, flags:[{rule,severity,message,fix}] }`. If any error-severity flag, fix and re-run until `errorCount = 0`. Do NOT write `approved.json`.
   - **`scores`** (0–100, the Review panel): `{ "tone": <tone-of-voice>, "seo": <SEO/GEO quality of seo.json + page>, "channel": <email quality> }`. Score honestly; 100 only if flawless.
   - **`suggestions`**: 2–4 concrete improvements `{ "dimension": "Tone of voice" | "SEO / GEO" | "Email", "text": "<one specific, actionable fix>" }`. These are the end-of-generation recommendations the operator sees.

6. **Done.** The admin reviews/approves in `/admin/<slug>`.

## Guardrails
- Nothing ships until the admin approves (`approved.json`) — `publish-account` hard-checks it.
- Any number in the image obeys claim discipline; the composited stat must trace to Source 2.
