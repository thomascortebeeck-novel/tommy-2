# Creative Slate — column schema

Mirrors `docs/marketing-studio-playbook.md` §9. **Don't rename columns** — `slate_io.py` matches by header.

## Tabs

| Tab | Purpose |
|-----|---------|
| `Creative Slate` | One row per variant. Production manifest + test ledger. |
| `Generations` | Append-only audit log of every Higgsfield job. |
| `By Product` | Pivot/filter view of Slate by SKU (sheet formula, not skill-written) |
| `By Style` | Pivot/filter view of Slate by Angle × Format × Hook (sheet formula) |
| `Planning` | Free-form campaign briefs / calendar / budget |
| `Learnings` | After-action winning patterns. Read by skill, written by humans. |

## Creative Slate columns

| Col | Header | Type | Skill writes | Human writes |
|-----|--------|------|--------------|--------------|
| A | Priority | P0/P1/P2/P3 | ✓ (defaults P0/P1) | ✓ (override) |
| B | Product | string | ✓ (from briefing) | |
| C | Angle | string | ✓ | |
| D | Hook Archetype | enum | ✓ | |
| E | Format | string | ✓ | |
| F | Aspect | 9:16/4:5/1:1/16:9/1.91:1 | ✓ | |
| G | Type | video/image/carousel | ✓ | |
| H | Concept / Visual | string | ✓ | ✓ (edit) |
| I | Hook Line (first 1.5s) | string | ✓ | ✓ |
| J | On-Screen Text | string | ✓ | ✓ |
| K | CTA | string | ✓ | ✓ |
| L | Platform Fit | string | ✓ | |
| M | Notes | string | ✓ (production hints) | ✓ (post-launch notes) |
| N | Status | enum | ✓ | |
| O | Result URL | URL | ✓ | |
| P | Job ID | UUID | ✓ | |
| Q | Higgs Model | string | ✓ | |
| R | Higgs Mode | string | ✓ | |
| S | Soul Refs | string (csv) | ✓ | |
| T | Cost (credits) | number | ✓ | |
| U | Created | ISO datetime | ✓ | |
| V | Spend (€) | number | | ✓ (post-launch) |
| W | Impressions | number | | ✓ |
| X | Thumbstop % | number | | ✓ |
| Y | Hold % | number | | ✓ |
| Z | CTR % | number | | ✓ |
| AA | CVR % | number | | ✓ |
| AB | CPA / ROAS | number | | ✓ |
| AC | Verdict | Winner/Iterate/Kill | | ✓ |
| AD | Why | one-line learning | | ✓ |
| AE | Reference Sources | string (csv, human readable) | ✓ | ✓ (manual entries) |
| AF | Reference Media | string (csv, mixed Higgsfield UUIDs + https URLs) | ✓ | ✓ (paste URLs) |
| AG | Landing Page URL | URL | ✓ (default kidsnovel.com) | ✓ |
| AH | Meta Primary Text | string ≤125 chars | ✓ (auto-derived from I+J) | ✓ |
| AI | Meta Headline | string ≤40 chars | ✓ (auto-derived from I) | ✓ |
| AJ | Meta Description | string ≤25 chars | | ✓ (optional) |
| AK | Meta CTA Type | enum (LEARN_MORE/SHOP_NOW/SIGN_UP/DOWNLOAD/GET_OFFER/WATCH_MORE/SUBSCRIBE) | ✓ (default LEARN_MORE) | ✓ |
| AL | UTM Tag | string | ✓ (auto-built) | ✓ |
| AM | Meta Image Hash | string (only if pre-uploaded) | ✓ (often empty — image_url used) | |
| AN | Meta Campaign ID | numeric | ✓ (after publish) | |
| AO | Meta Ad Set ID | numeric | ✓ (after publish) | |
| AP | Meta Ad ID | numeric | ✓ (after publish) | |
| AQ | Meta Status | enum (Draft/Submitted/Paused/Active/Failed) | ✓ | ✓ (manual override) |

## Status enum

`Pending` → `Submitted` → `Generating` → `Complete` → (human review) → `Approved` / `Rejected`

Failure path: any state → `Failed` (with error in Notes).

## Hook Archetype enum

From playbook §3:
- `Curiosity gap`
- `Contrarian`
- `Pattern interrupt`
- `Question w/ stakes`
- `Stat flash`
- `Problem agitation`
- `Sensory ASMR`
- `Emotional reveal`

## Format vocabulary (Column E)

Common values — extend per campaign:
- `UGC talking head + AI B-roll`
- `UGC unboxing`
- `UGC how-to`
- `Cinematic short`
- `Cinematic hero (Hyper Motion)`
- `Carousel slides`
- `Editorial photo carousel`
- `Motion graphic typography`
- `Macro product shot video`
- `Studio product photo`
- `Lifestyle still`
- `Gift moment still`
- `TV spot (15s)`
- `Wild card concept`

## Generations tab columns (audit log)

| Col | Header |
|-----|--------|
| A | timestamp (ISO) |
| B | slate_row | (link to Creative Slate row) |
| C | job_id |
| D | model |
| E | mode |
| F | aspect_ratio |
| G | resolution |
| H | duration |
| I | prompt (first 200 chars) |
| J | cost_credits |
| K | status |
| L | result_url |
| M | error |
