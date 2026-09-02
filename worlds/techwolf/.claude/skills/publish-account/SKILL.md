---
name: publish-account
description: After human approval, prepare the ready-to-send nurture email (.eml + compose links) pointing at the account page. Never sends — a human presses send. Use when the operator has approved the Asset Pack in the interface.
---

# publish-account [company]

Prepares the approved email for sending. Governed by [ADR-0002](../../../docs/adr/0002-email-is-human-sent.md) (prepare, never send) and [ADR-0006](../../../docs/adr/0006-tone-review-hard-gate.md) (hard gate).

## Steps

1. **Hard gate check.** Verify `output/<slug>/approved.json` exists. If it does NOT, **stop** and tell the operator to review and approve at `/review/<slug>` first. Do not proceed without it.

2. **Assemble the email.** Run:
   ```
   node scripts/build-email.mjs --company "<company>"
   ```
   This reads `output/<slug>/email.md` and writes `output/<slug>/email.eml`, and prints a **Gmail compose link** and a **mailto:** link prefilled to the **webinar subscriber's email** (from `data/subscriptions.json`; ADR-0009). The account link carries UTM (`utm_content=wi-score-link`). In the new flow the admin console runs this automatically on approval; this skill is the terminal equivalent.

3. **Hand off to the human.** Report the `.eml` path + the compose links. State clearly: **the human presses send** (this AI must not send email by any means — it is an enforced rule). The interface `/publish/<slug>` page also shows these.

## Guardrails
- NEVER send the email (no SMTP, no mailer, no API). Prepare only.
- If `approved.json` is missing, refuse — the gate cannot be skipped.
