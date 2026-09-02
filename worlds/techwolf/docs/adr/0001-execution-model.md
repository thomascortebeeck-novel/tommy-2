# Execution model: skills orchestrate, thin Node scripts do the deterministic work

v1 runs locally on Node.js with no cloud infrastructure. The visible layer is Claude Code **skills** (markdown playbooks in `.claude/skills/`) — that "AI playbook" surface is what the demo exists to show. Where a step must be reliable and repeatable on a live stage (the Work Intelligence scrape + its cache, the email send, the "Let's talk" click capture, rendering the interface), the skill calls a small committed Node script rather than relying on Claude doing it live. State is file-based (markdown + JSON); no database.

## Considered Options

- **Skills-only / Claude-driven** (no server; Claude scrapes, writes, and renders HTML live) — rejected: too fragile for a 75-minute live demo; the scrape, email, and click capture would all depend on Claude executing flawlessly on stage.
- **Python (Flask + Playwright/requests)** — equivalent capability, rejected only to avoid a second runtime; Node covers the local web surface and the scrape as first-class.

## Consequences

- Deterministic, demo-critical steps are committed code that can be tested and cached ahead of time — the PRD's "cache the scrape so a live run cannot fail" is satisfied by construction.
- One tiny local Node/Express app serves all demo surfaces (acquisition form → analysis → review → publish, the Let's-talk page, the dashboard).
