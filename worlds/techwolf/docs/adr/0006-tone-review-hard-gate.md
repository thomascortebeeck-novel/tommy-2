# Tone-of-voice review runs inside asset-account as a hard, marker-enforced gate

The tone-of-voice and claim-discipline review is a step inside `asset-account`, in two parts:

1. **Deterministic linter** (pure local Node, no model call) for the enumerable hard rules: banned hype words, the "you're lagging" failure mode, any 2026 figure (excluded by claim discipline), and any automate/augment/human number not traceable to the Work Intelligence source (must link to the Index, not be presented as inferred).
2. **Nuance reviewer** — a subagent dispatched inside the operator's interactive Claude Code session (per ADR-0005), pinned to a small model, judging tone (curiosity not scorecard), directional labelling on thin samples, and overall voice. Returns structured flags `{issue, severity, suggested_fix}`.

Flags are written to `output/<company>/review.json`. The operator resolves them and approves in the interface, which writes `output/<company>/approved.json`. **`publish-account` refuses to run unless `approved.json` exists and matches the current asset hash.** The gate is a mechanism, not a convention, and cannot be skipped.

## Consequences

- The deterministic linter alone can surface the demo's "live catch," so the gate works even with zero AI calls; the in-session subagent adds nuance.
- The approval marker makes the human-in-the-loop gate auditable and unbypassable.
- The same review binds image assets (any number shown in the Higgsfield image passes the same gate before publish).
