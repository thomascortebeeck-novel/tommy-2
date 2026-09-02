---
name: kidsnovel-brief-refiner
description: Use when an admin has submitted a social-asset brief from the kidsnovel admin panel's AI Briefs tab and a Claude Code operator must pick it up, refine it into generatable assets, run generation on the paid Higgsfield CLI, run the brand critic, and push results back to the panel. Use when running the operator loop that drains the social brief queue. Use on "process the social briefs", "run the brief queue", "pick up queued briefs".
---

# kidsnovel-brief-refiner

The **operator** half of the admin social pipeline. The panel writes briefs to Postgres; this skill pulls them, generates, and pushes results back via `scripts/brief_io.py`. Humans do all approvals in the panel — never email or auto-publish.

## Transport
- Generation = the paid **Higgsfield CLI** (see `kidsnovel-asset` → Generation transport). Never the MCP.
- Panel I/O = `scripts/brief_io.py` (operator token). Confirm `higgsfield account status` shows the paid account first.

## Loop
1. `python scripts/brief_io.py get-queued` → `{briefs, assets}`.
2. For each brief with `status=queued`:
   a. `brief_io.py set-status --brief <id> --status refining`.
   b. Refine the `raw_prompt` + form fields into asset stubs (one per platform×aspect×asset_type×variant). Use `kidsnovel-copy` for caption/hook/CTA in the brief's `language` + `target_audience_slug`, and `kidsnovel-asset` for model picks + brand overlay. Decide Path-A vs Path-B per asset (logo-in-frame multi-scene cinematic → B).
   c. Estimate cost: sum `higgsfield generate cost <model> ...` per stub.
   d. `brief_io.py push-refined --brief <id>` with `{refined_brief, estimated_cost_credits, asset_stubs:[{asset_type,video_path,aspect_ratio,platform_fit,caption,higgs_model}]}`. Brief → `awaiting_cost_approval`. STOP — wait for the human to approve cost in the panel.
3. For each brief with `status=approved` (or assets back in `pending` with `regenerate_notes`):
   a. `brief_io.py set-status --brief <id> --status generating`.
   b. Per asset, generate on the paid CLI via `kidsnovel-asset`:
      - Path-A / image: `higgsfield generate create <model> ... --wait --json`.
      - Path-B: `kidsnovel-video-storyboard` → keyframes → img2vid → `kidsnovel-narration` (ElevenLabs) → `kidsnovel-video-stitcher` (ffmpeg, local). The stitched master is the asset's `result_url`; per-scene rows go in `scenes`.
   c. Run `kidsnovel-asset-critic` on each finished asset → verdict JSON.
   d. `brief_io.py push-result --asset <id>` with `{higgs_model,higgs_job_id,result_url,scenes?,cost_credits,critic_verdict,caption}`. Asset → `needs_review`.
   e. When all assets for a brief are pushed: `brief_io.py set-status --brief <id> --status complete`.

## Hard rules
- **Never generate before the brief is `approved`** (cost gate). Honor the 2-retry cap from `kidsnovel-asset`.
- **Never publish or email.** Promotion to a post + publishing is a human action in the panel.
- Brand rules (real-logo media, no real children, palette) inherited from `kidsnovel-asset`.
- Respect `regenerate_notes` when an asset returns to `pending`.

## Files
| Path | Purpose |
|------|---------|
| `scripts/brief_io.py` | API client (get-queued / push-refined / push-result / set-status) |
| `scripts/.config.json` | (gitignored) `{api_base, operator_token}` |

## Chain
`kidsnovel-copy` · `kidsnovel-asset` · `kidsnovel-video-storyboard` · `kidsnovel-narration` · `kidsnovel-video-stitcher` · `kidsnovel-asset-critic`.
