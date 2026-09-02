---
name: analyse-market
description: Market-scope (1:many) analysis. Reads the single source — the Market Intelligence file for a sector — and writes the market Insight Brief of the most interesting, publishable insights (the A–G content hooks). Use when the operator clicks Analyse on the Market tab or asks to analyse a sector (often invoked headlessly via the local claude CLI, ADR-0008/0010).
---

# analyse-market [market]

Produces the market **Insight Brief** for one sector — the most interesting, *publishable* insights. Governed by [ADR-0010](../../../docs/adr/0010-market-scope-flow-and-two-tab-admin.md) (market flow), [ADR-0008](../../../docs/adr/0008-headless-orchestration.md) (headless orchestration). Obey `CONTEXT.md` (language), `brand/voice.md` (tone + claim discipline), `CLAUDE.md` (guardrails).

> **Market is 1:many, not 1:1.** The ONLY source is the Market Intelligence file `data/<slug>-market-intelligence.md`. There is **no Work Intelligence and no scrape** — the Agent's output is everything. Don't fetch anything.

## Steps

1. **Resolve the market.** Use the market name/slug given in the invocation (the orchestrator passes it explicitly when run headlessly — ADR-0008/0010). Otherwise infer from the available `data/*-market-intelligence.md` files (markets are auto-discovered; slug = `<sector>`, e.g. `banking`). Compute the slug with the same rule as `lib/paths.mjs` (lowercase, non-alphanumeric → `-`).

2. **Read the source (the only one).** `data/<slug>-market-intelligence.md` — the Market Intelligence Agent's output for the sector (the A–G query framework: pulse, roles, skills-by-function, AI adoption, competitive shifts, volume, reliability gate). All figures are **directional, from public job-posting (vacancy) data** — not a scored Index.

3. **Pass the reliability gate first (Section G).** Note the sample sizes and date ranges. **Exclude partial 2026** from every trend/volume claim. Flag thin-sample / emerging-signal figures (e.g. GenAI sub-skills under ~0.3% share) as such. If a finding fails the gate, don't publish it.

4. **Pick the standout, publishable insights.** Choose 4–6 that are specific, quantified, and would make a strong post/page — the A–G hooks. Good examples: "Excel −2.0pp, the fastest-declining banking skill"; "RAG +449% YoY (187→1,360 mentions)"; "Goldman overtakes JPMorgan on ML intensity"; "Compliance +3.3pp since 2021 — now #2 skill". Lead with evidence; name the method where relevant. **Never frame any named company as "lagging"** — helpful curiosity, not a scorecard (e.g. BoA's flat data/AI hiring is described neutrally, with both-can-win framing).

5. **Map each insight to a content hook** — which asset to make (LinkedIn post, sector landing page, function guide). These become `asset-market`'s inputs.

6. **Output two files** in `output/market/<slug>/`:
   - `market-brief.md` — human-readable: a **headline**; the 4–6 **standout insights** (each with the stat); a **content hooks** list (which post/page to make); an **operator-notes** block covering sample size + directional/emerging-signal flags + the partial-2026 exclusion.
   - `market-brief.json` — structured: `{ market, slug, headline, insights:[{title, detail, stat}], hooks:[...], sources, generatedAt }`. `asset-market` consumes this.

7. **Report** a one-line summary and tell the operator to review at `/admin/market/<slug>` and then run `asset-market`.

## Claim discipline (hard rules)
- All figures are **directional** (vacancy data); single-digit-pp peer/department gaps labelled **directional**; GenAI sub-skill figures flagged as **emerging signal**.
- **Exclude partial 2026** — and do **not** print the literal "2026" in any *published* asset. The brief / operator-notes **may** reference the exclusion (so a downstream skill knows it was applied), but no published asset (page, post, image) may print "2026".
- Cite the Market Intelligence source. Never present these figures as a scored Index output — they are inferred from public postings.
- Copy figures from the source; do not infer, round, or estimate. Don't expose raw Market Intelligence Agent internals beyond the publishable insights.
