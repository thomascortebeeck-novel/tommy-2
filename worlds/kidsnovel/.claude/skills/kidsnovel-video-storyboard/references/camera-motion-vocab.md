# Camera motion vocabulary (locked)

Used as the `Camera Motion` column enum in the `Scene Storyboard` tab. Every value maps to a phrase the downstream video prompter rolls into the per-scene prompt string for Seedance 2.0 / Kling 3.0 / Veo 3.1 / Cinematic Studio v2.

| Enum | Phrase the prompter emits | When to use | Avoid when |
|------|--------------------------|-------------|-----------|
| `static` | "locked-off camera, no motion" | Establishing shots; product hero stills that need life via subject motion | Long scenes (>6s) — feels lifeless |
| `slow_push` | "slow, smooth zoom in, ≈35mm equivalent crop" | Build tension; reveal a detail (kidsnovel name on iPad screen) | Already-tight framing |
| `slow_pull` | "slow, smooth zoom out, reveal" | Open a scene; show context after a tight detail | Already-wide framing |
| `pan_left` | "tripod pan from right to left" | Reveal a second subject or product | Mid-action — disorienting |
| `pan_right` | "tripod pan from left to right" | Mirror of pan_left | Same as above |
| `tilt_up` | "vertical tilt up, base to top" | Reveal scale (bookshelf, growing child) | Tight indoor framing |
| `tilt_down` | "vertical tilt down, top to base" | Reveal something at floor / lap level (open book, iPad on lap) | Wide outdoor shots |
| `dolly_in` | "physical dolly forward, parallax visible" | Heavier, more cinematic than slow_push | Static UGC feel needed |
| `dolly_out` | "physical dolly backward, parallax visible" | Reveal with weight | UGC tone |
| `tracking` | "camera tracks subject sideways, maintaining frame" | Subject in motion (child running, walking) | Static subject |
| `handheld_ugc` | "slight handheld wobble, native phone-shot feel" | Path-A UGC mode only (rare in Path-B storyboards) | Anything cinematic |
| `crane_up` | "rising crane move, low to high angle" | Reveal scope / emotion | Tight indoor; no production budget aesthetic |
| `whip_pan` | "rapid horizontal pan with motion blur, scene transition" | END a scene to motion-cut into the next | Use sparingly — at most once per video |

## Variety rule

Avoid 3+ scenes in a row with the same camera motion. The storyboard skill enforces this — if 3 adjacent scenes would all be `static`, it auto-swaps one to `slow_push`.

## Default per scene-purpose

| Scene purpose | Default motion |
|---------------|----------------|
| Open / establishing | `slow_push` or `slow_pull` |
| Reveal (logo / name / product on screen) | `dolly_in` or `slow_push` |
| Action beat (child looking up, smiling) | `static` or `tracking` |
| Transition between locations | `whip_pan` |
| Brand close-out / final CTA | `slow_pull` or `crane_up` |
