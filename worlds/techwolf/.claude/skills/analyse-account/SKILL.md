---
name: analyse-account
description: Account-scope analysis triggered on acquisition. Reads Source 1 (Market Intelligence) and fetches Source 2 (Work Intelligence) for a company, then writes the 3-layer Insight Brief. Use when the operator submits the acquisition form or asks to analyse a company.
---

# analyse-account [company]

Produces the **Insight Brief** for one account. Governed by [ADR-0001](../../../docs/adr/0001-execution-model.md), [ADR-0003](../../../docs/adr/0003-work-intelligence-via-json-api.md). Obey `CONTEXT.md` (language), `brand/voice.md` (tone + claim discipline), `CLAUDE.md` (guardrails).

## Steps

1. **Resolve the company.** Use the company given in the invocation (the orchestrator passes it explicitly when run headlessly via the local `claude` CLI — ADR-0008). Otherwise fall back to the newest webinar subscription in `data/subscriptions.json`. Compute the slug with the same rule as `lib/paths.mjs` (lowercase, non-alphanumeric → `-`).

2. **Fetch Source 2 (Work Intelligence).** Run:
   ```
   node scripts/fetch-work-intelligence.mjs "<company>"
   ```
   This calls the public WI Index JSON API, caches the raw JSON, and writes `data/<slug>-work-intelligence.md`. It falls back to cache if offline (ADR-0003). It hits ONLY this company — never enumerate the catalog.

3. **Read both sources.**
   - Source 1: `data/<slug>-market-intelligence.md` (manual; what they hire for — *inferred*, directional).
   - Source 2: `data/<slug>-work-intelligence.md` (just fetched; automate/augment/human — *scored Index output*).

4. **Write the Insight Brief** — the 3-layer "so what", in order:
   - **Market** (hook): the directional market move / peer comparison from Source 1 (e.g. the JPMorgan gap). Label thin-sample / single-digit gaps **directional**.
   - **Work** (proof): the automate/augment/human split + standout roles/departments from Source 2. These are Index output — cite them and link to the Index; do not infer them.
   - **Skills** (the CTA): what the workforce actually has vs needs is invisible from public data — the reason to talk.
   Keep claims accurate and quantified. Never frame the prospect as "lagging".

5. **Output two files** in `output/<slug>/`:
   - `insight-brief.md` — the human-readable brief the operator reviews in the interface.
   - `insight-brief.json` — structured: `{ company, slug, headlineStat, layers: { market, work, skills }, ctas: [...], sources: { market, work }, generatedAt }`. `asset-account` consumes this.

6. **Report** a one-line summary and tell the operator to review at `/analysis/<slug>` and then run `asset-account`.

## Links (use exact URLs — never invent one)
- **Work Intelligence Index** ("view the Index" / "View the Work Intelligence profile"): use the exact URL printed in Source 2 under "Public Work Intelligence Index page" — `https://work-intelligence.demo.techwolf.ai/onboarding?company=<URL-encoded company>&step=1`. Do NOT guess (never `app.techwolf.ai`).
- **"Let's talk" CTA**: `/talk-to-us` (the contact form; 120-pt signal).

## Guardrails
- WORK numbers must trace to Source 2 (the linter enforces this later).
- MARKET figures must appear in `data/<slug>-market-intelligence.md` — copy them, do not infer, round, or estimate. Label single-digit-pp peer/department gaps as directional.
- Market figures are directional; do not present them as scored Index output.
- Do not expose raw Market Intelligence Agent internals in any public artifact.
- Use only the exact links above; the brief must never link to a non-existent page.
