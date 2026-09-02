# Handoff → Claude Code (techwolf, demo build)

Everything you need to build the live demo (acquisition → activation) for the TechWolf case.
The **slide deck is a separate track** (built in Claude Design from `techwolf-growth-case-SLIDES.md`), not part of this build.

---

## 1. Target project structure (in Claude Code)

```
techwolf/
  CLAUDE.md                                  # project memory, read first
  PRD.md                                     # the build spec
  brand/
    voice.md                                 # tone of voice + claim discipline
  data/
    bank-of-america-market-intelligence.md   # SOURCE 1 — you add this yourself (manual paste)
    bank-of-america-work-intelligence.md     # SOURCE 2 — EMPTY at first; analyse-account scrapes into it
  .claude/
    skills/
      grill-me/SKILL.md                       # architecture interrogation (already written)
      analyse-account/SKILL.md                # BUILT (reads source 1 + scrapes source 2)
      asset-account/SKILL.md                  # BUILT (email + Higgsfield image)
      publish-account/SKILL.md                # BUILT (real test email)
      learn-account/SKILL.md                  # BUILT (dashboard read)
  interface/                                  # BUILT — acquisition form + review/publish UI + Let's-talk page + dashboard
  templates/                                  # BUILT — email / page / image-brief templates
  output/bank-of-america/                     # generated assets land here
```

Market-scope skills (`analyse-market`, etc.) are in the PRD but **not built for this demo** — demo is account-scope only.

---

## 2. Files to bring IN (the build inputs)

| File (current name) | Put it at | Purpose |
|---|---|---|
| `CLAUDE.md` | `/CLAUDE.md` | Project memory. Read every session. |
| `techwolf-account-insight-engine-PRD.md` | `/PRD.md` | The build spec (scope, skills, demo flow, guardrails). |
| `brand/voice.md` | `/brand/voice.md` | Tone of voice + claim discipline the asset skill must obey. |
| `data/bank-of-america-market-intelligence.md` | `/data/...` | **Source 1.** A seed is provided, but **you add/replace the real data yourself** (manual input). |
| `data/bank-of-america-work-intelligence.md` | `/data/...` | **Source 2. Empty stub.** Leave empty; `analyse-account` fills it by scraping the onboarding page. |
| `grill-me-SKILL.md` | `/.claude/skills/grill-me/SKILL.md` | The architecture-interrogation skill. First thing you run. |

## 3. The two sources, how they differ
- **Market Intelligence (source 1) = a manual file.** The Agent is internal/login-gated, so you paste the BoA data in. You own this file.
- **Work Intelligence (source 2) = scraped by the skill.** `analyse-account` takes the company name, hits the public onboarding page (`...onboarding?company=<Company>&step=1`, **static BoA URL in the demo**), and writes the automate/augment/human profile into the empty file. **Cache the scrape** so a live run can't fail.

## 4. Reference (not required in the repo)
`techwolf-growth-case-INFO.md` (full context), `bank-of-america-insight-example.md` (target shape for the analysis), `bank-of-america-agent-questions.md` (how the market data was pulled, for the live Agent later).

## 5. Other track (Claude Design, not Claude Code)
`techwolf-growth-case-SLIDES.md`, `engine-loop.mermaid`, `funnel-score-aaa.mermaid`.

## 6. Do NOT bring (superseded)
`data/bank-of-america.md`, `financial-services-sector.md`, `peer-comparison.md`, `index-reference.md`, and the old `account-insight-engine.mermaid`, `communication-sequence.mermaid`.

---

## 7. Build runbook

**Step 0 — Set up.** Create `techwolf/`, drop the six "bring in" files at their paths. Paste your real data into the market file; leave the work file empty. Open Claude Code in the folder so it reads `CLAUDE.md` + `PRD.md`.

**Step 1 — Run `/grill-me` first (architecture before code).** It writes an approved **ADR**. Decide at least:
- language/runtime; skills vs scripts; file-based vs a tiny store
- **how the scrape agent works** (headless browser vs fetch; where the cache lives) and how it writes the empty work file
- how the **tone-of-voice review inside `asset-account`** is enforced (a step + human approve gate)
- how the **interface** renders: the acquisition form (company input) -> analysis view -> trigger -> review -> publish, plus the **Let's-talk page + dashboard** click capture
- how the **Higgsfield image** step is called (MCP) and reviewed
**Don't scaffold until the ADR is approved.**

**Step 2 — Scaffold** from the ADR (folders, empty skill files, `interface/`, `templates/`, `output/bank-of-america/`).

**Step 3 — Build the acquisition interface.** A simple local "I'm interested" page with a **company name input** (dynamic). On submit it calls `analyse-account "<company>"`. For the demo you type "Bank of America".

**Step 4 — Build `analyse-account`.** It (a) reads the market file, (b) **scrapes the work onboarding page** for the company and writes it into the empty work file, (c) writes `insight-brief.md` (the 3-layer "so what": JPM ~5x; risk +14pp + the Index link; the Skills gap as the CTA). Use `bank-of-america-insight-example.md` as the target shape. **Test on Bank of America.** Show the brief in the interface.

**Step 5 — Build `asset-account`.** From the brief it generates the **email** (the 2-source combo, exact copy on slide 10) **+ a Higgsfield image** with their data in it, plus the **account page** (the Let's-talk link target). The **tone-of-voice review runs inside the skill**, surfaces a flag, you approve.

**Step 6 — Build `publish-account` (test harness).** On approve, send a **real email to `thomas.cortebeeck93@gmail.com`** with the email + image + the **Let's-talk page** link. Build the Let's-talk page; the click is **saved**.

**Step 7 — Build `learn-account` + dashboard.** Read the saved click(s); show campaign performance (the activation signal). Closes acquisition -> activation.

**Step 8 — Rehearse end to end and time it.** Company input -> analyse (scrape + brief, review) -> asset-account (email + image, tone flag, approve) -> publish (real email) -> click -> dashboard.

**After the demo:** market-scope skills, dynamic pages (day 60-90), real Agent/Index/HubSpot wiring, second account/vertical.

---

## 8. One-line kickoff to paste into Claude Code

> Build `techwolf`, a local account-scope Account Insight Engine per `PRD.md`. Demo scope is acquisition -> activation for Bank of America. Acquisition is a local interface with a dynamic company-name input. `analyse-account` reads the manual market file and **scrapes** the company's public Work Intelligence onboarding page (static BoA URL) into the empty work file, then writes the insight brief. Then `asset-account` (email + Higgsfield image, tone review inside) -> `publish-account` (real test email + Let's-talk page) -> `learn-account` (dashboard). Start by running `/grill-me` for an approved ADR; no build code before that. Obey `brand/voice.md` and the guardrails (cache the scrape; don't touch proprietary internals).
