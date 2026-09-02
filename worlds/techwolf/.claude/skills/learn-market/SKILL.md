---
name: learn-market
description: Read captured market Events (scope = market) for a sector, report performance (page views, conversions, UTM/post attribution, total score + band), and recommend what to make next based on which insight/hook performed. Use to close the market publish -> learn loop or when the operator asks how the sector campaign performed.
---

# learn-market [market]

Reads the captured **Events** for the sector and reports campaign performance. Governed by [ADR-0010](../../../docs/adr/0010-market-scope-flow-and-two-tab-admin.md) (market flow). The Market-tab dashboard at `/admin/market/<slug>` is the live view; this skill produces a richer written summary + next-step guidance. (The deterministic version is `node scripts/learn.mjs` and the dashboard's **Run-learn** button; this is the richer on-demand version.)

## Steps

1. **Read events.** Load `data/events.jsonl` (append-only). Filter to **`scope === "market"`** and this slug. Each event is `{ts, type, scope, company|market, slug, visitId, utm, score}` where `type` is `page_view` (25) or `lets_talk` (120). If there are no market events yet, say so.

2. **Compute performance.**
   - Counts: **page views**, **conversions** (`lets_talk`).
   - **Total engagement score** and **band** (Cold <50, Warm 50–100, Strong >100).
   - **Attribution:** which traffic source drove the clicks — the `utm_source`/`utm_content`/`utm_campaign` on the page views (e.g. `linkedin` / `linkedin-post` / `<slug>-radar`). Surface which **post / hook** brought traffic. The UTM is the source, set once; conversions inherit it (CONTEXT.md).

3. **Tie performance back to the insight/hook.** Map the winning UTM to the `market-brief.json` insight/hook it came from — i.e. **which insight performed**. That informs the next asset.

4. **Write** `output/market/<slug>/learn-summary.md`: page views + conversions + total score + band; the winning traffic source and the insight/hook behind it; and **what to make next** per the PRD learn loop — which insight/hook to lead with, which post/page to make next, and (directionally) where to shift paid budget. Keep it honest about thin samples.

5. **Report** the one-line performance signal and point the operator to `/admin/market/<slug>`.

## Guardrails
- Read-only on events; never fabricate engagement. If there are no market events for the slug, say so plainly.
- Keep figures directional; don't over-read small samples.
