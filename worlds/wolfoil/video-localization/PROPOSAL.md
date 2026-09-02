# Proposal — AI-Automated Video Localization
## Wolf Oil Corporation / Champion — 1,764 video assets × 6 languages

**Prepared by:** Thomas Cortebeeck — AI Engineering
**Date:** 30 July 2026 · **Validity:** 30 days

---

## 1. Executive summary

Wolf Oil has ±1,764 marketing video assets whose on-screen ad copy must be localized
into six languages (NL, FR, ES, IT, DE, RU) — **10,584 localized videos** in total
(1,764 × 6). Producing these manually in a motion-graphics workflow costs €50–150 per
video at market rates (€530k–1.6M total) and months of studio time.

I propose an **AI-engineered automation pipeline** that produces the same deliverables —
final MP4s *and* localized After Effects project files — for a fixed engineering effort of
**€21,000 (175 hours @ €120/h)** plus a capped AI-compute budget of **€2,500** and
±€500 software pass-through: **≈ €24,000 all-in, ≈ €2.27 per localized video**.

The approach is proven: a working pilot has already produced Dutch, Spanish and Russian
versions of a Champion product video with frame-identical animations, automated
quality control, and a per-language turnaround of minutes.

---

## 2. Scope & deliverables

| # | Deliverable |
|---|-------------|
| 1 | **10,584 localized MP4 videos** — all 1,764 assets in NL, FR, ES, IT, DE, RU, animations and audio identical to the masters |
| 2 | **Localized After Effects project files** (.aep) per master project per language, with live editable text layers |
| 3 | **Automated QC report** per video (pixel-integrity check outside text zones, text-fit verification, duration/stream checks) |
| 4 | **The localization pipeline itself** (scripts + documentation), enabling future languages or asset updates at marginal cost |
| 5 | Structured **translation workbooks** per master project for Wolf Oil's translators to fill in / approve |

## 3. Approach

1. **After Effects automation (primary route).** Wolf Oil's master AE projects are driven
   headlessly by scripted automation: text layers are swapped per language from
   translation files, projects saved per language, and MP4s batch-rendered — no manual
   motion-graphics work. Animations are untouched by construction because only text
   *content* changes, never layers or keyframes.
2. **AI-assisted onboarding.** Each master project ("template family") is mapped once by
   AI tooling — text layers identified, matched to translation keys, per-language
   width/fit rules generated. This is where automation makes 1,764 assets tractable:
   assets sharing a template localize as a batch, not one by one.
3. **Language-fit engine.** Automatic detection of text overflow per language (German/
   Russian run 20–30% longer), with rule-based line re-breaking and flagged exceptions
   for human review. Cyrillic support verified per font.
4. **Pixel-pipeline fallback.** For any asset whose AE source is missing, a proven
   computer-vision pipeline localizes directly from the MP4 (this produced the pilot
   videos). Slower per asset — used only where sources can't be provided.
5. **Layered QC.** 100% automated checks on every render + human review of a 5% sample
   and every machine-flagged exception + Wolf Oil approval loop per language batch.

## 4. Pricing

| Phase | Description | Hours |
|---|---|---|
| P1 | Pipeline foundation: AE scripting engine, render orchestration, batch runner, QC harness | 40 |
| P2 | Master-project onboarding (assumed ≤50 template families, ~1.5 h each: layer mapping, fit rules, verification) | 60 |
| P3 | Translation ingestion & language-fit engine; overflow exception handling across 6 languages | 30 |
| P4 | Batch rendering & QC of 10,584 videos (orchestration, sample review, flag triage) | 30 |
| P5 | Delivery packaging, documentation, project management | 15 |
| | **Total engineering** | **175 h** |

| Cost item | Amount |
|---|---|
| Engineering: 175 h × €120 | **€21,000** |
| AI compute (LLM token usage for onboarding, mapping, QC triage) — billed at actual cost, **capped** | ≤ €2,500 |
| Software pass-through (Adobe After Effects licence for project duration, storage/transfer) | ± €500 |
| **Total** | **≈ €24,000** |

**≈ €2.27 per localized video** — versus €50–150/video for manual motion-graphics
localization (€530k–1.6M at market rates).

*AI-compute basis: current Anthropic API pricing (Claude Opus-tier, $5 input / $25 output
per million tokens); estimated 150–250M tokens across onboarding and QC. Unused budget
is not charged.*

**Re-quote triggers** (price protected otherwise): more than 50 distinct template
families; assets requiring voice-over localization; redesign/reflow work beyond text
fitting; translation authoring (see §6).

## 5. Timeline (indicative: ~10 weeks)

| Weeks | Milestone |
|---|---|
| 1–2 | Pipeline foundation + first template family end-to-end in all 6 languages (**acceptance gate**) |
| 3–6 | Template onboarding + translation ingestion as Wolf Oil delivers sources & translations |
| 5–9 | Rolling batch renders + QC, delivered per language batch |
| 10 | Final QC, delivery of full asset set, .aep archives, documentation |

Rendering runs unattended (overnight/parallel); the critical path is source-material and
translation delivery from Wolf Oil.

## 6. Dependencies on Wolf Oil

1. **Collected After Effects projects** (File → Dependencies → Collect Files: .aep +
   linked footage + fonts) for all template families, incl. font licences (Geogrotesque
   for Champion — with Cyrillic cut or an approved substitute for RU).
2. **Official translations** for all copy, delivered in the structured workbooks we
   provide (§2.5). Translation *authoring* is out of scope; AI-drafted translations for
   review can be provided as an option (+€0.02/video/language, human review by Wolf Oil).
3. **Canonical copy confirmation** where project files and published videos differ
   (already observed in pilot materials).
4. **Asset manifest**: the list of 1,764 assets mapped to master projects.
5. Review & approval within 10 business days per language batch.

## 7. Payment terms

- 30% on commissioning (pipeline foundation)
- 40% on acceptance of the first complete language batch
- 30% on final delivery
- AI-compute and software pass-through invoiced at cost with the final instalment.

## 8. Why this works — proof

A pilot on Champion's "E-Pulse Key Benefits" video has already delivered NL, ES and RU
versions with animations reproduced frame-accurately (measured motion paths, staggered
fades, motion-blur transitions), automated pixel-level QC against the original, and
re-render per language in minutes. The same engineering underpins this proposal.
