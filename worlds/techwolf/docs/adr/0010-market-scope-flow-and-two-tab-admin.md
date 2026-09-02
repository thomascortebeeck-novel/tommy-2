# Market-scope flow (1:many) + two-tab admin (Accounts / Market)

The engine gains a **market** pipeline alongside **account**, mirroring it but driven only by Market Intelligence (no Work Intelligence). The admin console splits into two tabs — **Accounts** and **Market** — and the dashboard + learn fold into each tab (no separate `/dashboard`).

## Market pipeline (parallel to accounts)
- **Source:** a manual Market Intelligence file `data/<sector>-market-intelligence.md` (demo: `banking-market-intelligence.md`). **No Work Intelligence, no scrape** — the Agent output is the only source.
- **Markets are auto-discovered** from `data/*-market-intelligence.md` (slug = `<sector>`, e.g. `banking`). No registry file; pipeline status lives in `output/market/<slug>/status.json`.
- **Trigger:** operator-driven from the Market tab ("Analyse" button) — markets are 1:many, not acquisition-triggered. (PRD's daily cron is a later automation.)
- **Skills:** `analyse-market` → market **Insight Brief** of publishable insights (the A–G content hooks); approve → `asset-market` → **(a) a branded sector landing page, (b) a LinkedIn post (links to the page), (c) a data-in-image**; review gate; approve → `publish-market` → publish the page + **prepare** the LinkedIn post (engine drafts, human posts — no LinkedIn MCP available; a LinkedIn API is a later wire-up) → `learn-market`.
- **Assets live in** `output/market/<slug>/`: `market-brief.{md,json}`, `landing-page.html`, `linkedin-post.md`, `market-image.png`, `review.json`, `approved.json`, `status.json`.
- **Landing page** served at `/market/<slug>` (UTM capture + engagement events, like `/account`). The LinkedIn post's link points here.

## Admin restructure
- `/admin` → **Accounts** tab (subscriptions list + accounts dashboard + accounts learn) and **Market** tab (markets list + market dashboard + market learn).
- Per-scope cockpits: `/admin/accounts/<slug>` and `/admin/market/<slug>`.
- **Dashboard is folded into each tab** (scope-filtered engagement), and **learn is part of the dashboard** — `learn-account` vs `learn-market`. Events carry a `scope` field (`account` | `market`).

## Consequences
- The orchestrator (ADR-0008) gains a `scope` so it spawns the right skill + writes to the right output dir + status file. Account behaviour is unchanged.
- Market assets reuse `composite-image.mjs` (`--scope market`) and the Higgsfield base pattern (ADR-0007).
- Email/Work-Intelligence are account-only; LinkedIn is market-only (deferred from accounts).
