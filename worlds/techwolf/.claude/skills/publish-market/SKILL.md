---
name: publish-market
description: After human approval, publish the sector landing page (already served at /market/<slug>) and PREPARE the LinkedIn post for a human to publish — surface the copy, the image, and the page link. Never posts to LinkedIn; a human posts. Use when the operator has approved the market Asset Pack in the interface.
---

# publish-market [market]

Publishes the approved market assets. Governed by [ADR-0010](../../../docs/adr/0010-market-scope-flow-and-two-tab-admin.md) (market flow) and [ADR-0002](../../../docs/adr/0002-email-is-human-sent.md)-style **prepare, never send** (engine drafts, human sends — a `CLAUDE.md` guardrail; here it covers LinkedIn).

## Steps

1. **Hard gate check.** Verify `output/market/<slug>/approved.json` exists. If it does NOT, **stop** and tell the operator to review and approve at `/admin/market/<slug>` first. Do not proceed without it.

2. **The landing page is already live.** It is served at `/market/<slug>` by the interface (UTM capture + engagement events, like `/account`). No publish step is needed for the page itself — confirm it's reachable and note the public link `http://localhost:3000/market/<slug>`.

3. **Prepare the LinkedIn post for the human.** There is **no LinkedIn API/MCP**, so the AI **must not post** — it prepares. Surface, for a human to copy-paste into LinkedIn:
   - the post copy — `output/market/<slug>/linkedin-post.md` (includes the UTM-tagged page link `?utm_source=linkedin&utm_medium=social&utm_campaign=<slug>-radar&utm_content=linkedin-post`),
   - the image to attach — `output/market/<slug>/market-image.png`,
   - the page link the post points to — `/market/<slug>`.

4. **Report a "ready to post" summary.** List the three items above and state clearly: **the human posts to LinkedIn** (this AI must not post by any means). The interface `/admin/market/<slug>` page also shows these.

## Guardrails
- NEVER post to LinkedIn (no API, no MCP, no automation). Prepare only — engine drafts, human sends.
- If `approved.json` is missing, refuse — the gate cannot be skipped.
