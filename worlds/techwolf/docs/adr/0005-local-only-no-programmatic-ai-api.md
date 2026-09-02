# Local-only: the app and its scripts never call the Anthropic/Claude API

> **Status: superseded by [ADR-0008](0008-app-orchestrates-skills-via-claude-cli.md).** The operator chose to let the app orchestrate the skills by shelling out to the **local `claude` CLI** ("we can add the Claude API if needed"). "Local-only" still holds in the sense that everything runs on the laptop and the deterministic scripts still make no model calls — but the app now does invoke Claude programmatically (via the local CLI), which this ADR previously forbade. The hard global rules (no email send, no push, no DB delete) remain enforced by the guard hook even under the CLI's bypass mode.

The demo runs on the operator's laptop. The Node/Express interface and every script (Work Intelligence fetch, deterministic linter, email renderer, click capture, dashboard) are pure local Node — **no Anthropic SDK, no API keys, no headless `claude` invoked by the app**. These run offline.

All AI *reasoning* (writing the Insight Brief, drafting assets, the nuance tone review) happens inside the operator's **interactive Claude Code session** in the terminal — which itself reaches Anthropic's API to think. That is "Claude Code working," not an API the app calls. The only unavoidable external dependency is that the interactive session needs internet for the model.

## Consequences

- No secrets management or API-key plumbing in the repo; the app is self-contained.
- Demo-critical deterministic steps (scrape cache, linter, email render, click capture, dashboard) cannot fail on a model outage — they make no model calls.
- AI subagents (e.g. the nuance tone reviewer) are dispatched **within** the interactive session via the Agent tool, never as a programmatic API integration from a script.
- Any cloud-dependent generative step (e.g. Higgsfield image) is run in-session during prep and **cached** so the live run is local and reliable (see ADR-0007).
