---
name: learn-account
description: Read captured engagement Events (page views + Let's-talk clicks) for a company, report the activation signal with attribution, and write a learn summary. Use to close the acquisition -> activation loop or when the operator asks how the campaign performed.
---

# learn-account [company]

Reads the captured **Events** and reports campaign performance — the activation signal. Governed by [ADR-0004](../../../docs/adr/0004-interface-is-a-view-over-shared-files.md). The dashboard at `/dashboard` is the live view; this skill produces a written summary + next-step guidance.

## Steps

1. **Read events.** Load `data/events.jsonl` (append-only). Filter to this company. Each event is `{ts, type, company, visitId, utm, score}` where `type` is `page_view` (25) or `lets_talk` (120).

2. **Compute the signal.**
   - Counts: page views, Let's-talk conversions.
   - **Total engagement score** and **band** (Cold <50, Warm 50–100, Strong >100).
   - **Attribution:** the traffic source (`utm_content`) of the visit that led to the latest `lets_talk` conversion — i.e. which email link drove the conversion. The UTM is the source, set once; the conversion inherits it (CONTEXT.md).

3. **Write** `output/<slug>/learn-summary.md`: the activation signal (did they reach Strong / hand to sales?), the winning traffic source, and a short **what-to-do-next** per the PRD learn loop — tune messaging (what converted), the content plan (what to make next), and paid budget (shift to what converts / brings seniors). Keep it directional and honest about thin samples.

4. **Report** the one-line signal and point the operator to `/dashboard`.

## Guardrails
- Read-only on events; never fabricate engagement. If there are no events yet, say so.
