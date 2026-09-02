---
name: kidsnovel-asset-critic
description: Use when reviewing a generated kidsnovel asset (image or stitched video master) for brand-correctness issues before human review — logo geometry, brand-color compliance, copy/image alignment, real-child likeness, Meta char-limit, safe-zone violations, negative-prompt satisfaction. Use to produce a verdict (pass / flag / reject) with per-check reasons that goes into the slate row's Notes before admin sees it.
---

# kidsnovel-asset-critic

Phase C of the kidsnovel content pipeline. Auto-reviews every newly-generated asset against 7 brand-correctness checks; writes the verdict + reasons into the slate row's `Notes` column. The skill **never** approves or rejects assets on behalf of the human — it surfaces issues so the admin's review takes 30 seconds instead of 5 minutes.

## When to invoke

- Right after a Creative Slate row's `Status` flips to `Complete` (image or stitched video)
- After a Path-B video's master is stitched (parent slate row's `Result URL` populated by the stitcher)
- When a human admin opens the asset detail view in the admin panel and the verdict is missing or stale
- When an admin clicks "re-critic" on a flagged asset after manual edits

Do NOT use for: generating assets (defer to `kidsnovel-asset`). Writing copy (defer to `kidsnovel-copy`). Approving or auto-publishing (humans only).

## Hard rules

1. **Never auto-approve.** Verdict `pass` means "no auto-rejection reason found" — humans still gate publish.
2. **Auto-fix only for check #5 (Meta char-limits).** Trimming via `copy_normaliser` is mechanical + safe. Every other check just surfaces the issue.
3. **`reject` severity = real-child likeness OR distorted/rotated logo.** Both are policy violations. The critic flips `Status=Failed` on the slate row and writes the reason. Admin must explicitly approve to override.
4. **Vision calls go through Anthropic Claude (or operator-equivalent).** The skill emits structured prompts; an operator-side worker fires them and pipes results back. v1 = operator-driven (skill writes prompts to `.cache/critic-<row>.json`); Phase 2 = server-side worker.
5. **No vision call on safe-zone for non-9:16 assets.** Skip the check; mark as `n/a`.
6. **Verdict written to `Notes` column** (not the slate row's `Verdict` column — that's the post-launch performance verdict).

## Pre-flight checklist

- [ ] Target slate row has `Status=Complete` and non-empty `Result URL`
- [ ] Result URL returns 200 on HEAD check (skill verifies — refuses 404s)
- [ ] Slate row's Aspect is one of the supported values (9:16, 4:5, 1:1, 16:9)
- [ ] For check #3 (copy alignment): row has non-empty Hook Line OR On-Screen Text
- [ ] For check #5 (Meta char-limits): row has Meta Primary Text + Meta Headline populated (else skip the check; it's not yet a Meta-ready row)

## Workflow

1. Read target slate row JSON (`slate_io.py read-slate --limit N`)
2. HEAD the `Result URL` — refuse on 404
3. For each check in `references/check-catalog.md`:
   - Skip if `applies_to` doesn't match the row's Aspect / Type
   - Build the vision prompt with row context (copy, palette, etc.)
   - Either: emit the prompt to `.cache/critic-<row>-<check>.json` (v1, operator runs it) OR call the vision API (Phase 2)
   - Parse the JSON response into a check result
4. Run check #5 (Meta char-limits) — pure Python, no vision needed; auto-fix and record what was fixed
5. Aggregate verdict: reject > flag > pass per the catalog
6. Write verdict block to slate row's `Notes` column via `slate_io.py update-rows` — preserve any existing Notes, append a `[critic]` block
7. If verdict=reject, also flip `Status` to `Failed` with reason
8. Emit summary JSON to stdout: `{verdict, checks: [...], auto_fixes_applied: [...], human_review_required: bool}`

## Output JSON shape

```json
{
  "verdict": "pass" | "flag" | "reject",
  "checks": [
    {"name": "logo_geometry", "status": "pass" | "flag" | "reject" | "n/a", "notes": "..."},
    {"name": "brand_color_compliance", "status": "flag", "notes": "Background reads neon yellow — closer to #ffeb3b than brand #fbf2a6"},
    {"name": "copy_image_alignment", "status": "pass", "notes": "Hook 'Pak jouw kleine erbij' matches the bedtime visual"},
    {"name": "real_child_likeness", "status": "pass", "notes": "Stylized illustration; no real face"},
    {"name": "meta_char_limits", "status": "flag", "notes": "Meta Headline 43 → 39 chars (auto-trimmed)"},
    {"name": "safe_zone_compliance", "status": "n/a", "notes": "non-9:16 asset"},
    {"name": "negative_prompt_satisfaction", "status": "pass", "notes": "no forbidden patterns detected"}
  ],
  "auto_fixes_applied": ["meta_headline_trimmed_from_43_to_39_chars"],
  "human_review_required": true
}
```

## Common rationalizations (and the reality)

| Excuse | Reality |
|--------|---------|
| "It's a stylized illustration of a child, totally fine." | Real-child detector returns `confidence`; if the model thinks photoreal-likeness ≥0.5 it flags. Don't bypass — the consent rules apply to anything readers might think is a real child. |
| "60% brand-color compliance is a low bar — it'll always pass." | That's intentional. Lifestyle scenes need natural skin tones, wood, fabric. 60% on-brand color presence is enough to catch neon disasters, not punish realism. |
| "I'll skip the safe-zone check; ad will be fine." | Reels/Stories/TikTok overlay UI on top 14% + bottom 20% — text there gets covered. Critic flags it now so we don't ship broken creative. |
| "Critic says pass = ship it." | Pass means no auto-rejection found. Humans still review. Critic is a filter, not a decider. |
| "Real-child reject is wrong — it's clearly AI." | Reject is reversible — admin can override after confirming. Default to safe; reviewer overrides if AI-confidence is high. |
| "Skip critic for re-generated rows." | Always run. Same row generated twice can have different issues. |

## Red flags — STOP

- About to call human-review-required=false (always true post-critic in v1)
- About to write a verdict to the `Verdict` column (that's for post-launch performance — use `Notes`)
- About to skip a check because "the asset looks fine to me" — checks are objective, not aesthetic
- About to auto-approve a row with verdict=reject
- About to apply auto-fixes silently (always record in `auto_fixes_applied`)

## Files in this skill

| Path | Purpose |
|------|---------|
| `SKILL.md` | This file |
| `references/check-catalog.md` | Seven checks: prompt + pass criteria + severity |
| `scripts/run_checks.py` | Orchestrates the 7 checks; emits prompts (v1) or runs vision (Phase 2); aggregates verdict |

## Sources

- `references/check-catalog.md` — locked check definitions
- `kidsnovel-asset` skill — produces the assets this critic reviews
- `kidsnovel-meta-publish/scripts/copy_normaliser.py` — reused for check #5 auto-fix
- Sibling skill `kidsnovel-asset` hard-rules (logo, palette, no real children) — critic enforces what asset is supposed to follow
