# PRD — techwolf (Account Insight Engine, Prototype v1)

> Build target for Claude Code. A local prototype that demonstrates a repeatable AI playbook for TechWolf growth marketing. Companion file: `techwolf-growth-case-INFO.md` (full context and decisions). Branding is handled separately in Claude Design, so this PRD covers logic and structure, not visual design.

---

## 1. Summary

A local Claude Code prototype that turns TechWolf market data for one account into a complete, on-brand marketing **asset set**, demonstrating a repeatable engine. v1 uses **Bank of America** data pulled from the Market Intelligence Agent (the hero account; a TechWolf pipeline target, ICP-fit), runs **locally** (no Google Cloud infrastructure, no live API), and proves repeatability by running for a second account (a US-megabank peer) with no code changes.

The point of the prototype is to make the "AI in practice" claim concrete in the 75-minute working session: show real Claude Code internals doing real work, end to end, in minutes.

---

## 2. Goals and non-goals

**Goals (v1):**
- Demonstrate end to end: account data → insight brief → asset pack (LinkedIn post, paid ad copy, 1:1 outreach sequence, AE talking points) → brand-QA gate → output.
- Prove repeatability: run for Bank of America, then a second bank (a US-megabank peer), in minutes, by swapping the data file only.
- Show the Claude Code internals live: the skills, a subagent, the brand spec, and the human approval gate catching/fixing an issue.

**Non-goals (v1), intentionally deferred:**
- No live API to the Agent or Index (the Agent password/API is not yet available). Mock with stored data.
- No Google Cloud infrastructure, no CRM integration, no auto-publishing, no DM automation.
- No account microsite (the Work Intelligence Index already personalises per company).
- No measurement/scoring pipeline (roadmap item).

---

## 3. Users

- **Primary (v1):** the operator running the demo.
- **Conceptual future users:** SDRs and marketers self-serving the engine; RevOps consuming scored accounts.

---

## 4. Inputs (v1)

- `/data/bank-of-america-market-intelligence.md` — **Source 1, Market Intelligence** for BoA (what BoA hires for, the JPMorgan ~5x AI/ML gap, risk-first +14pp, the VP-distributed persona). **A manual input you paste in** (the Agent is internal/login-gated; a live API later). What they hire for, not what they have.
- `/data/bank-of-america-work-intelligence.md` — **Source 2, Work Intelligence. Empty at first.** It is **populated at run time by `analyse-account`**, which triggers a **scrape agent** against the company's public Work Intelligence onboarding page and writes the automate/augment/human profile here. Demo URL is **static for BoA**: `https://work-intelligence.demo.techwolf.ai/onboarding?company=Bank%20of%20America&step=1`. (Future: dynamic per company.)
- **Acquisition is dynamic.** A local interface takes a **company name** the user types ("Bank of America"); that name drives `analyse-account` — it reads the market file for the company and scrapes the work page for the company (static BoA URL in the demo).
- `/brand/voice.md` — the TechWolf voice and tone spec; claim discipline and do/don't list.
- *(optional, post-demo)* `/data/peer-bank.md` — a second account (a US-megabank peer) for the repeatability run.

---

## 5. Architecture (local)

**Build from scratch** (no existing codebase as a base). Before writing any build code, run a **`/grill-me` architecture-interrogation step**: Claude Code interrogates the operator about requirements, constraints and trade-offs (language/runtime, skills vs scripts, file-based vs lightweight store, how the tone-of-voice review inside the asset skills is enforced, how outputs render) and only then commits to an architecture. The structure below is a **starting hypothesis** for grill-me to challenge and revise, not a fixed decision.

Starting-hypothesis structure, organised on the Four Cs:

```
/CLAUDE.md                      # Context: brand, ICP, Index/Agent boundary, guardrails
/brand/voice.md                 # tone, claim discipline, do/don't
/data/                          # Connections (v1 = local files; the two live sources)
  bank-of-america-market-intelligence.md   # source 1: what BoA hires for (manual paste; API later)
  bank-of-america-work-intelligence.md     # source 2: EMPTY at first; analyse-account scrapes the onboarding page into it
  peer-bank.md                  # optional: second account for the repeatability run
/.claude/skills/                # Capabilities (the AI playbooks): 4 jobs x 2 scopes
  analyse-account/SKILL.md      # 1:1 insight, triggered on acquisition
  analyse-market/SKILL.md       # 1:many sector trends, daily cron
  asset-account/SKILL.md        # 1:1 assets (tone-of-voice review built in)
  asset-market/SKILL.md         # 1:few assets (tone-of-voice review built in)
  publish-account/SKILL.md      # to HubSpot (auto page, email) + channels
  publish-market/SKILL.md       # to channels + owned pages
  learn-account/SKILL.md        # read account engagement, improve
  learn-market/SKILL.md         # read content performance, improve
/templates/                     # asset + page templates
/output/<account>/              # generated assets + pages land here
```

**Skills (Capabilities) — four jobs, two scopes (`account` = 1:1, `market` = 1:many/1:few):**
- **`analyse-account [company]`** (1:1) — the company is a **dynamic parameter** (typed at the acquisition step). It (1) reads **Source 1** (Market Intelligence, the manual file now / API later); (2) **triggers a scrape agent** against the company's public Work Intelligence onboarding page (`...onboarding?company=<Company>&step=1`; **static BoA URL in the demo**) and **writes the result into the empty `*-work-intelligence.md`** as **Source 2**; (3) writes the 3-layer **Insight Brief** (Market hook e.g. JPMorgan ~5x BoA; Work AI-impact + the Index link; the Skills gap as the CTA). Output: JSON + short narrative. **Triggered on acquisition** (see Cadence). *Demo reliability: cache the scrape result so a live run cannot fail on stage; the page is deliberately scrape-resistant.*
- **`analyse-market [sector]`** (1:many) — queries the Agent on a **daily cron** for what's rising/declining; outputs ranked, timely content opportunities. Feeds awareness, and can enhance acquisition/activation. Keeps everything current (beats the score's ~monthly decay). *Post-90-day: deepen this with more sector/segment approaches.*
- **`asset-account [company]`** (1:1) — the per-account assets from the brief: personalised account landing page (with the "Let's talk" event), paid ads, 1:1 LinkedIn + email sequence (Claude drafts, human sends), a **sales deck / 1-pager**, the **AE air-cover kit** (brief, peer battlecard, what the buyer engaged with, monthly "what changed"), **and a generated image (via Higgsfield) with the account's own data in it** (e.g. the "JPM 5x" or "risk +14pp" stat as a shareable visual). Text **and** image are part of asset creation. **Tone-of-voice review and claim discipline are built into this skill** and apply to the image too (no separate gate).
- **`asset-market [sector]`** (1:few) — sector landing page, "State of Work" report, and programmatic **SEO/GEO** pages (role / skill / country / role x sector), powered by `analyse-market`. **Tone-of-voice review built in.**
- **`publish-account` / `publish-market`** — push the assets out: to **HubSpot** (create the automated landing page, email/push, where Engagement Scoring V2 lives) and **direct to channels** (LinkedIn via MCP, paid ad platforms, organic). v1 mocks the push; it is the model the live system becomes.
- **`learn-account` / `learn-market`** (the self-learning loop) — ingest engagement + north-star behaviour from **HubSpot and the channels** and, each cycle, **update three things: the skills themselves (what messaging works), the content plan (what to make next), and the paid budget (shift spend to what converts / brings seniors).**

**Tone-of-voice review** is a step **inside the `asset-*` skills** (tone: never "you're lagging"; claim discipline: directional on thin samples, exclude 2026, never present inferred AI-impact as a scored Index output; voice; brand facts). No separate `brand-qa` skill to maintain. Nothing ships until the human approves what the review surfaces.

**The nurture sequence (orchestration).** Assets are produced as a **behaviour-triggered sequence**, not a batch:
- **On acquisition (lead captured via a form):** (1) first email tailored to *which form* they filled (e.g. a report download); (2) the **2-source combo** that only TechWolf can send: a link to their company's **Work Intelligence score** + a **personalised Market Intelligence insight from their own job trends**; (3) *post-90-day:* a dynamic personalised **account page** + a dynamic **market page**.
- **On activation (Strong > 100, handed to sales):** (1) after the sales call is booked; (2) the AE adds the lead and we start **organic sector posts**; (3) the **AE air-cover kit** = a single document with everything the engine knows, built from real engagement:
  - **engagement evidence (what converted them):** which assets and pages they touched, e.g. *opened email 2, clicked the Work Intelligence score link, read it fully (~4 min), replied asking about the personal insights report* — the buying signals
  - **the 3-layer insight brief** (the "so what")
  - **the peer battlecard** (BoA vs JPM/Citi/Wells; the 5x AI/ML gap; BoA's risk over-index +15.7pp)
  - **tailored discovery questions** ("you've shifted +14pp into risk, how do you know your people have the risk + AI skills to execute it?")
  - **the personalised account page** + the exact assets the buyer engaged with
  - **"what changed this month"** (fresh trend deltas to re-open the conversation)
  - **persona / multithread map** (the VP-distributed model: Director of Digital Transformation + VP Data Science, who else to loop in)
  - **objection handling** (where the data comes from, ISO 42001, privacy) + a **forwardable one-pager / business-case starter**
  - (4) *later:* bespoke assets from requirements captured in the first call.
- **On cold (no engagement):** retarget with **paid ads**.

**Agents, workflows & automation.** Each skill is an **agent**. The **workflow** chains them by scope: `analyse -> asset (tone review inside) -> publish -> learn`. **Automations are the triggers (Cadence below).** v1 is human-in-the-loop on every step; proven low-risk steps move to automation over the 90 days; the gate on public posts + 1:1 stays.

**Connections (the engine is the hub).** The engine *creates* every asset and page, then connects in parallel: to **HubSpot via API** (landing pages, email/push, CRM where **Engagement Scoring V2** lives) and **direct to channels** (LinkedIn via MCP; organic, 1:1 Sales Navigator human-sent, paid media, webinars, partner co-marketing). Engagement flows back from HubSpot + channel analytics into the `learn-*` skills. (v1 mocks this; it's the model the live system becomes.)

**Cadence (the triggers that wire it together):**
- `analyse-market` runs on a **daily cron** (trends, awareness).
- **An acquisition (a lead captured via a form) triggers the `account` (1:1) skills** — `analyse-account -> asset-account -> publish-account` — to start the nurture sequence above. *(This is the essential 1:1 trigger.)*
- **Activation (Strong > 100) triggers the sales assets** (sales deck + AE air-cover kit) and signals sales.
- `learn-*` runs **weekly**; paid budget reallocates **monthly**.
- v1: manual run per account, human-in-the-loop. Nothing is "final" until the human approves what the tone review surfaces. Autonomy is added later; the gate on public posts + 1:1 stays.

---

## 6. Outputs (v1)

Per account, in `/output/<account>/`:
- `insight-brief.md` (the analysis the operator reviews in the interface before assets are made)
- `email.md` (the personalised nurture email, e.g. the 2-source combo)
- `account-image.png` (a **Higgsfield-generated image with the account's own data in it**, e.g. the "JPM 5x" visual)
- `account-page.md` / `account-page.html` (personalised, 3 layers + "Let's talk" event; the link the email points to)
- `outreach-sequence.md` (1:1 LinkedIn + email, human-sent)
- `air-cover-kit.md` (engagement evidence, insight brief, battlecard, discovery questions, "what changed")

**Test-harness surfaces (v1 demo):**
- an **acquisition step**: a simple "I'm interested" interface with a **company name input** (dynamic; the user types "Bank of America"), which fires `analyse-account`
- an **interface** that shows the analysis output, then a control to **trigger asset creation**, then **review/approve**, then **publish**
- on publish, a **real test email** to `thomas.cortebeeck93@gmail.com` containing the email + image + the "Let's talk" page link
- a **"Let's talk" page**; the click is captured and saved
- a **learn dashboard** for the campaign showing how it performed (the activation signal)

*(optional, post-demo)* the same set for a second account, generated by swapping only the data file (repeatability).

---

## 7. Guardrails (must implement)

- **Directional discipline:** label thin-sample and single-digit-point gaps as directional; exclude partial 2026 data; never present inferred AI-impact as a scored Index output (link to the Index instead). This mirrors TechWolf's own "explainable, we don't guess" positioning, so it is a feature, not a caveat.
- **Tone:** helpful curiosity, insight not scorecard.
- **Tone-of-voice review (inside the `asset-*` skills) is a hard gate** — nothing ships until the human approves what it surfaces.
- **Confidentiality:** the Agent's data and outputs are internal; do not expose raw Agent content in any public artifact without confirmation.
- **Don't build a mass scraper of the Work Intelligence Index** (it is deliberately scrape-resistant; harvesting it would expose TechWolf's distinctiveness). For per account personalisation, `analyse-account` reads **one company's own public onboarding page**, dynamic by company (static BoA URL in the demo). **Cache the scrape result** so the live run cannot fail. Describe it as "the engine reads the public Work Intelligence page TechWolf publishes," and keep TechWolf's proprietary internals (Skills Intelligence, internal scoring) off limits.
- **No automated LinkedIn DMs:** the engine drafts, a human sends.
- **Generated images (Higgsfield) obey the same claim discipline and tone** as text: any data point shown in an image (e.g. "5x") must be accurate and directional where the sample is thin; the image passes the same review gate before publish.

---

## 8. Demo flow (the 75-minute session) — acquisition to activation

**Scope: we demo acquisition -> activation only** (not the cold/retarget branch, and not `asset-market`, since we are not querying sector/trends in the demo).

1. Show the inputs: the **market-intelligence file** (manual) and the **empty work-intelligence file**, plus the **brand voice**.
2. **Acquisition (dynamic):** in the local interface the user says "I'm interested" and **types a company name ("Bank of America")**. That fires the run.
3. `analyse-account "Bank of America"` (a) reads the market file, (b) **triggers the scrape agent** on BoA's public Work Intelligence onboarding page (static URL) and **fills the empty work file**, (c) writes the **Insight Brief** (incl. the JPMorgan ~5x hook). **Shown in the interface for review.**
4. Operator triggers `asset-account "Bank of America"` (not `asset-market`) -> the **personalised email** (the 2-source combo) **+ a Higgsfield image with their data in it**; the **built-in tone review** catches a flag and it is fixed live; operator **reviews and approves**.
5. **Publish:** a real test email is sent to `thomas.cortebeeck93@gmail.com` with the email, image and the "Let's talk" page link.
6. Click the link -> the **"Let's talk" page** opens; the click is **saved**.
7. Open the **learn dashboard**: the click shows up as the activation signal, with how the campaign performed.
8. Walk the internals: `CLAUDE.md`, the `analyse-account` and `asset-account` skills (tone + image review inside).

*(Optional, if time: re-run for a second bank by swapping the data file, to show repeatability.)*

---

## 9. Success criteria

- Produces a credible, on-brand, accurate BoA **email + Higgsfield image** (and account page) a marketer could ship with light edits.
- Runs **end to end from an acquisition trigger to a measured "Let's talk"**: analysis -> review -> assets -> approve -> publish (real test email) -> click captured -> learn dashboard.
- Visibly enforces the guardrails (catches at least one claim or tone issue live).
- *(Optional)* runs for a second account with no code changes (swap the data file) for repeatability.

---

## 10. Tech notes

- Keep it lightweight and local: Claude Code skills + markdown/JSON data + templates, with a thin script only if needed to assemble or render. Optional static HTML for the demo surface. No infrastructure.
- **Image generation: Higgsfield (via MCP)** for the data-in-image asset inside `asset-account`.
- **Work Intelligence scrape:** `analyse-account` runs a scrape agent (e.g. a headless browser / fetch step) on the company's public onboarding URL and writes the result into the empty `*-work-intelligence.md`. The page is scrape-resistant, so **cache the result** to disk for a reliable live demo. Dynamic by company; static BoA URL for the demo.
- **Test harness (v1):** a thin interface to view analysis -> trigger assets -> review/approve -> publish; a real email send to `thomas.cortebeeck93@gmail.com`; a hosted "Let's talk" page that captures the click; a simple learn dashboard reading those clicks. Exact stack decided in `/grill-me`.
- Language/runtime and project shape are decided in the `/grill-me` step rather than pre-committed. (Operator normally uses Google Cloud; v1 is local with no infrastructure.)
- Build from scratch, no existing codebase as a base.

---

## 11. Roadmap — next steps after the prototype

**First, within the 90 days (in order):**
1. **Wire the live data (both sources).** Replace the static demo files with live connections: a **Market Intelligence API** into `analyse-account` (if no API yet, script the Agent queries semi-manually), and **dynamic per company Work Intelligence** via approved access / API (the company is already a parameter, so only the fetch method changes).
2. **Connect HubSpot** (the central CRM/MAP, holding the 700 target accounts) so the engine runs off the real target list; add UTM/tracking.
3. **Feed the Engagement Scoring V2 model** — drive and track the high-value scored signals (the "Let's talk" contact-form fill = 120, `/talk-to-us` page visits, webinar attendance, senior LinkedIn engagement), and surface Strong-intent accounts (>100) with no AE engaged to sales. A simple local `/measure` step can mirror the score until it's done natively in HubSpot.
4. **Launch the banking pilot** — a sector report plus per-account packs for a Tier-1 slice; LinkedIn organic + paid ABM ads + human-sent outreach; one webinar.
5. **Stay in one vertical (financial services) for the 90 days:** expand the **sequences and assets**, build the dynamic **custom account and market landing pages** (day 60 to 90), learn from captured engagement, and **automate as much as proven** (human gate stays on public posts + 1:1). Document the skills as the "AI playbook library." New verticals come after 90 days, with the learnings baked in.

**Beyond 90 days:**
- Move to Google Cloud: BigQuery as the account-and-signal warehouse, Cloud Run for scheduled/agentic runs, Claude Code scheduled tasks for 24/7 self-healing runs.
- A self-serve internal interface so SDRs and marketers run the engine without the terminal.
- Programmatic and sector/metadata Index-style pages generated from raw data (SEO/GEO surface); a live "State of Work" data hub.
- Partner co-marketing automation (Workday/SAP/Visier).
- Scale to all 700, then thousands; new regions and verticals; the Index/Market data as a recurring media property.
- Possible: a curated public or partner-facing query experience (product decision).

---

## 12. Open dependencies and questions

- Market Intelligence Agent API/password availability (pending).
- Combining Agent + Index data (Reinhard may send anonymised Index exports for a few companies; treat as a next-step enhancement, manual pairing for now).
- The ~50 target-company extract Reinhard offered.
- (Stack is confirmed: HubSpot, with the homegrown Engagement Scoring V2; no separate ABM/intent platform.)
