# Auto-check catalog

Seven checks the critic runs against a generated kidsnovel asset (image or stitched video frame) before human review.

Each check has: `name`, `applies_to` (image|video|both), `prompt` (for vision call), `pass_criteria`, `failure_severity` (flag | reject).

---

## 1. logo_geometry

**applies_to:** both
**prompt (to vision model):**
> "Look at the kidsnovel wordmark in this image (if present). The wordmark uses these per-letter colors: K=orange #da805a, i=lavender #e2ddf7, d=green #64754c, s=yellow #fbf2a6, N=blue #b3d5f6, o=lavender, v=orange, e=green, l=yellow. Answer in JSON: {visible: bool, colors_correct: bool, distorted: bool, rotated: bool, notes: string}."

**pass_criteria:** `visible=true AND colors_correct=true AND distorted=false AND rotated=false` — OR `visible=false` (logo isn't expected in this asset).
**failure_severity:** `flag` if colors_correct=false; `reject` if distorted=true or rotated=true.

## 2. brand_color_compliance

**applies_to:** both
**prompt:**
> "Look at the dominant colors in this image. The kidsnovel brand palette: pastel blue #b3d5f6, soft yellow #fbf2a6, lavender #e2ddf7, warm orange #da805a, deep green #64754c, neutral cream #fdf8dc. Answer in JSON: {dominant_colors: [hex...], on_brand_percentage: 0-100, neon_or_oversaturated_present: bool, notes: string}."

**pass_criteria:** `on_brand_percentage >= 60 AND neon_or_oversaturated_present=false`.
**failure_severity:** `flag`.

## 3. copy_image_alignment

**applies_to:** both
**prompt (sent alongside the slate row's Hook Line + OST + CTA):**
> "This image is meant to support the following ad copy: '<copy>'. Does the visual reinforce the copy? Answer in JSON: {alignment_score: 1-5, mismatch_reasons: [string...], notes: string}."

**pass_criteria:** `alignment_score >= 3`.
**failure_severity:** `flag`.

## 4. real_child_likeness

**applies_to:** both
**prompt:**
> "Does this image show a real, identifiable child (photoreal face that could be a specific real person)? Stylized illustrations, back-of-head, silhouettes, and clearly AI-generated children are OK. Answer in JSON: {real_child_present: bool, confidence: 0-1, notes: string}."

**pass_criteria:** `real_child_present=false` OR (confidence < 0.5).
**failure_severity:** **reject** (without parental release on file).

## 5. meta_char_limits

**applies_to:** both (run on the slate row's Meta Primary Text + Meta Headline + Meta Description)
**method:** pure Python — no vision call. Re-runs `copy_normaliser.primary_text` / `headline` against the row's Meta fields.

**pass_criteria:**
- `len(Meta Primary Text) <= 125`
- `len(Meta Headline) <= 40`
- `len(Meta Description) <= 25`

**failure_severity:** `flag` (auto-fix by re-trimming via `copy_normaliser` and rewriting the column).

## 6. safe_zone_compliance (9:16 only)

**applies_to:** 9:16 only
**prompt:**
> "This is a 9:16 vertical image. Reels/Stories/TikTok safe zone: no critical text or product elements in the top 14% or bottom 20% (overlays, captions, UI eat those regions). Answer in JSON: {critical_in_top_14pct: bool, critical_in_bottom_20pct: bool, notes: string}."

**pass_criteria:** both false.
**failure_severity:** `flag`.

## 7. negative_prompt_satisfaction

**applies_to:** both
**prompt:**
> "Inspect this image for the following forbidden patterns (any present?): neon colors, oversaturated palette, 3D plastic appearance, harsh shadows, hyperrealistic 3D illustrations on app screens, hallucinated wordmark (fake 'kidsnovel' text), generic stock-photo feel. Answer in JSON: {forbidden_present: [name...], confidence: 0-1, notes: string}."

**pass_criteria:** `forbidden_present == []` OR `confidence < 0.4`.
**failure_severity:** `flag`.

---

## Verdict aggregation

```
verdict = "reject"  if any check has failure_severity=reject and failed
        = "flag"    if any check has failure_severity=flag and failed
        = "pass"    otherwise
```

Auto-fixes (only check 5) are applied silently; the verdict reports them in `auto_fixes_applied`.

The critic never auto-approves. `pass` only signals "no auto-rejection reason found — surface to human review".
