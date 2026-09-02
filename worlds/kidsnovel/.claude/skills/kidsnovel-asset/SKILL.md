---
name: kidsnovel-asset
description: Use when generating, regenerating, or improving any visual marketing asset for kidsnovel — ad image, hero shot, lifestyle still, carousel card, Reels / TikTok / Shorts / YouTube video, UGC clip, product photo, app-mock screenshot, or any image-to-image / image-to-video request scoped to kidsnovel. Use when the kidsnovel logo, brand colors, or app UI must appear in-frame. Use when picking a Higgsfield model for a kidsnovel asset, or when a previously generated kidsnovel image hallucinated the wordmark and needs a real-logo redo.
---

# kidsnovel-asset

Sibling skill to `kidsnovel-copy`. Where `kidsnovel-copy` owns voice/idiom for text fields, this owns **visual fidelity + brand reference + model choice + production guard-rails** for every kidsnovel image and video.

## Generation transport — `higgsfield` CLI, never the MCP

All image/video generation, cost checks, and media uploads run through the **`higgsfield` CLI** (Bash), which is authenticated to the **paid** Higgsfield account. Do **not** use the Higgsfield MCP tools (`generate_image`, `generate_video`, `media_upload`, `media_confirm`, `job_display`, …) — that connector is bound to a separate **free** account and will fail on credits. Confirm the CLI account once per session with `higgsfield account status` (expects the paid account); if it prints `Session expired`, ask the user to run `higgsfield auth login` (interactive, opens a browser) and wait.

Canonical calls:
- **Image:** `higgsfield generate create <model> --prompt "<prompt>" [--image <logo_uuid_or_path>] --aspect_ratio <r> [--quality medium --resolution 1k] --wait --json`
- **Video (img2vid):** `higgsfield generate create <video_model> --prompt "<prompt>" --start-image <keyframe_job_id_or_path> --duration <n> --aspect_ratio <r> --wait --json`
- **Cost (free):** `higgsfield generate cost <model> --prompt "<prompt>" [params]`
- **Upload (free):** `higgsfield upload create <path> --json` → returns the media UUID.

`--wait` blocks until the job reaches a terminal status and (with `--json`) prints the final job object; read the result URL and job `id` from it for slate write-back. Media flags (`--image`, `--start-image`, `--end-image`, `--video`, `--audio`) accept a **UUID** (upload id or a prior job id) or a **local file path** (auto-uploaded) — **not** a raw https URL. For an https reference, download it to a temp file first (`curl -L -o <tmp> <url>`), then pass the path or upload it.

## When to invoke

Trigger on:
- Any request to generate, regenerate, or improve an image/video for kidsnovel (ads, hero shots, carousel cards, Reels/TikTok/Shorts video, UGC, product showcase)
- Anywhere the kidsnovel-campaign skill enters Stage C (per-row generation against the Creative Slate)
- Any "image-to-image", "logo overlay", "brand reference", "product photo" request scoped to kidsnovel

Do NOT use for:
- Story-content illustration (the children's-book illustrations themselves) — that's product, generated server-side via `04-story-generation`
- In-app UI mocks / wireframes — that's design tooling, not marketing
- Avatar/Soul-character training (route to `higgsfield-soul-id` directly)

## Hard rules (overrule everything below)

These are the rules text-to-image gets wrong. Enforce them.

1. **Never let a model render the kidsnovel wordmark from a text prompt.** When the wordmark must be in-frame, pass the real logo PNG via the `--image` media flag (image-to-image). Validated failure mode in row 7 v1: a text-only prompt produced a hallucinated "kidsnovel" wordmark that did not match the per-letter brand colors.
2. **Never recolor, distort, rotate, or invent a wordmark.** The wordmark is a hand-drawn artifact — only the source PNG/SVG is correct.
3. **Logo placement rules:**
   - Color version → light, low-clutter backgrounds.
   - White version → dark or busy backgrounds.
   - Black version → monochrome / print only.
   - Minimum clear space = ½ logo height on all sides.
   - On-screen min height = 32 px equivalent.
4. **Brand colors locked** — only this palette in scene props/accents. AI-bias toward neon/oversaturated must be negative-prompted.
   - Brand Blue `#b3d5f6` · Brand Yellow `#fbf2a6` · Brand Yellow Light `#fdf8dc` · Brand Lavender `#e2ddf7` · Brand Orange `#da805a` · Brand Green `#64754c`
5. **No real identifiable children** without a parental release on file. Stylised, illustrated, or back-of-head/silhouette children are fine.
6. **Text-on-image rules:** for any text we want rendered (not just decoration), use `gpt_image_2` or `nano_banana_2` — they have working text-rendering. `marketing_studio_image` will mangle text past short captions.
7. **iPad / app-mock shots:** the app screen contents are part of the brand. Always pass the real logo as media + describe story-cover illustrations as "soft pastel storybook art" so the model doesn't go neon/3D.

## Brand-asset registry

Source of truth for visual references. The skill auto-uploads these to Higgsfield on first use and caches UUIDs.

| Asset | Path | When to use as media |
|-------|------|---------------------|
| Logo color PNG | `src/assets/logos/Logopackage/RGB/color/Kidsnovel_C_RGB.png` | Default for light/clean backgrounds. ~59 KB. |
| Logo white PNG | `src/assets/logos/Logopackage/RGB/white/Kidsnovel_W_RGB.png` | Dark or busy scenes (night-time, dark mode mock). ~54 KB. |
| Logo black PNG | `src/assets/logos/Logopackage/RGB/black/Kidsnovel_B_RGB.png` | Monochrome / print only. |
| Logo color SVG | `…/color/Kidsnovel_C_RGB.svg` | Vector reference (4 KB) — useful for asset-pack generation but Higgsfield prefers PNG. |

**Cache:** UUIDs returned from `higgsfield upload create` are stored at `.claude/skills/kidsnovel-asset/.brand-cache.json` (gitignored) so we upload once per machine.

### Per-letter logo color spec (for AI brief, never auto-render)

`K`=Orange `#da805a` · `i`=Lavender `#e2ddf7` · `d`=Green `#64754c` · `s`=Yellow `#fbf2a6` · `N`=Blue `#b3d5f6` · `o`=Lavender `#e2ddf7` · `v`=Orange `#da805a` · `e`=Green `#64754c` · `l`=Yellow `#fbf2a6`

Surface this in the negative prompt: *"do not redraw the kidsnovel wordmark; the per-letter colors are fixed and any deviation is wrong"*.

## Model picker

| Use case | Model | Why | Defaults | Observed cost |
|----------|-------|-----|----------|---------------|
| **Image with logo / app-mock screen / typography** | `gpt_image_2` | Best text-rendering + typography + editing | **batch:** `quality: medium`, `1k` · **hero:** `quality: high`, `2k` | medium+1k ≈ 2–3 cr · **high+2k = 7 cr** (validated 2026-05-06 row 7 v2). Reserve high+2k for hero rounds only. |
| **Lifestyle still (no logo, no rendered text)** | `marketing_studio_image` | Cheapest, prompt-enhanced, fine when wordmark isn't in-frame | `1k` | ≈ 2 cr (validated 2026-05-06 row 7 v1) |
| **Photoreal hero with brand product** | `nano_banana_2` (Nano Banana Pro) | Photorealistic + 4K + image-to-image; great alternative to gpt_image_2 | `1k`/`2k` |
| **Soul-locked character image** | `soul_2` (with trained soul_id) | Identity-faithful re-use across creatives | — |
| **UGC video (parent talking head)** | `marketing_studio_video` mode `ugc` | Native phone-shot feel + audio | `720p`, 5–8 s, `generate_audio: true` |
| **Cinematic / Hyper-Motion video** | `cinematic_studio_video_v2` (or `seedance_2_0` for motion+audio in one pass) | CGI camera physics, brand-launch hero pieces | `720p`/`1080p`, 6–10 s |
| **TV-spot narrative** | `marketing_studio_video` mode `tv_spot` | Full ad framing | `1080p`, 15 s |

**Decision rule:** if the slate row has the kidsnovel logo in-frame → `gpt_image_2` with the logo as media. If not → `marketing_studio_image`. Never default to `marketing_studio_image` for a logo shot — that's what burnt row 7 v1.

## Prompt template (image)

Build the prompt from this skeleton. Lines marked `[fixed]` are non-negotiable across every kidsnovel image.

```
{Concept/Visual from slate row H, in NL or EN — the actual scene description}

[fixed: brand-overlay block]
Brand colors locked to: pastel blue #b3d5f6, soft yellow #fbf2a6, lavender #e2ddf7, warm orange #da805a, deep green #64754c, neutral cream #fdf8dc.
Visual style: warm, whimsical, premium-but-attainable. Children's-publishing aesthetic referencing Wonderbly and Hooray Heroes — soft pastels, hand-drawn feel, editorial cleanliness.
Composition: {ratio} aspect ratio, respect Reels/Stories safe zone (no critical content in top 14 percent or bottom 20 percent), single subject focus, generous negative space.
Lighting: warm natural daylight unless the brief says otherwise.

[fixed: logo handling — only when logo is in-frame]
A real kidsnovel logo asset is provided as a media reference. Place that logo verbatim — do not recreate, redraw, recolor, rotate, or distort it. The per-letter colors of the wordmark are fixed and any deviation is incorrect. Respect a clear-space margin equal to half the logo's height around it.

[fixed: app-mock contents — only when an iPad/phone screen is in-frame]
The on-screen app shows the kidsnovel home screen: the provided logo at the top, with 4 soft-pastel storybook covers in a 2x2 grid below. Cover illustrations are simple watercolor or flat-colour, NOT 3D, NOT photoreal, NOT neon. Title text uses Schoolbell display, body uses Urbanist. UI chrome stays minimal — battery / time at the very top, a 3-tab bottom nav.

[fixed: negatives]
Negative: hallucinated kidsnovel wordmark from text, recolored or distorted logo letters, generic stock-photo feel, oversaturated colors, neon, harsh shadows, real identifiable children, cluttered text, busy backgrounds behind the logo, hyperrealistic 3D illustrations on the app screen, AI-jargon overlays.
```

## Prompt template (video)

Same skeleton plus:
```
Duration: {n} seconds. {audio: yes / no — yes for UGC, false for cinematic without VO}.
Subject behavior: {what the person/object does in the clip}.
Camera: {static / slow push / handheld native phone-shot — handheld for UGC mode}.
First 1.5s hook: {from slate row I — the visual hook beat, not the narration}.
```

## Pre-flight checklist

Before submitting any job, verify:
- [ ] Is the logo in-frame? → load `.brand-cache.json`. If empty or stale → run `scripts/upload_brand_assets.py` first.
- [ ] Logo color version chosen correctly (color for light, white for dark)?
- [ ] Aspect ratio matches the slate row (don't override)?
- [ ] Brand-overlay block appended to the prompt?
- [ ] Negative-prompt block appended?
- [ ] If iPad/phone screen in-frame → app-mock block appended?
- [ ] If video → audio decision (true for UGC, false for cinematic without VO)?
- [ ] Cost estimated via `higgsfield generate cost <model> --prompt "…"`? Total under cap?

If any check fails, fix before submit.

## Scripts in this skill

| Path | Purpose |
|------|---------|
| `SKILL.md` | This file |
| `scripts/upload_brand_assets.py` | One-time: uploads `Kidsnovel_{C,W,B}_RGB.png` via `higgsfield upload create`, caches UUIDs to `.brand-cache.json` |
| `.brand-cache.json` | (created by upload) `{ "logo_color": "<uuid>", "logo_white": "<uuid>", "logo_black": "<uuid>", "uploaded_at": "<iso>" }` |

## Per-row reference workflow

Beyond the always-on brand-asset registry, every slate row supports per-row reference media (mood-board pictures, user-uploaded photos, web URLs, character refs from earlier rows). These are tracked in two new Sheet columns and passed as `--image`/`--start-image` reference(s) on generation.

### Sheet columns (added to Creative Slate)

| Col | Header | Type | Purpose |
|-----|--------|------|---------|
| AE | Reference Sources | string (csv, human readable) | "kidsnovel logo color · pinterest mood-pic linen daylight · user upload 2026-05-06 desk.jpg". Read by humans only — never passed to Higgsfield. |
| AF | Reference Media | string (csv, machine readable) | "1a1b1e16-... · 7c4e9a02-...". Higgsfield upload UUIDs (and/or prior job ids). Each entry is passed via a media flag — typically `--image` for marketing_studio_image / gpt_image_2 / nano_banana_2, or `--start-image` for img2vid. Raw https URLs must be downloaded + uploaded first (see Adding a reference). |

The brand logo UUID from `.brand-cache.json` is **automatically prepended** for any row whose Concept describes the logo in-frame. Don't re-list the logo in `Reference Media` unless the row needs a different logo variant (white/black).

### Adding a reference (interactive flow during chat)

When the user provides a new reference for a row, follow this routing:

1. **Web URL provided** (Pinterest, Unsplash, public CDN, kidsnovel.com asset):
   - The CLI media flags do not accept raw https URLs. Download the file to a temp path first (`curl -L -o <tmp> <url>`), then `higgsfield upload create <tmp> --json` to get a UUID.
   - Append the returned UUID to `Reference Media`; record the source URL + a human description in `Reference Sources`.

2. **Local file path provided** (user dragged/dropped, or refers to a project asset like `src/assets/...`):
   - Run `higgsfield upload create <path> --json` → returns the media UUID (the CLI does the presigned PUT + confirm in one step).
   - Append the returned UUID to `Reference Media`.
   - Record source path in `Reference Sources`.
   - Cache the UUID in `.brand-cache.json` (under a custom key) if the asset will be reused across rows.

3. **"Search online for X" requested**:
   - Use ctx_fetch_and_index or web search to surface candidates.
   - Show the user 3–5 thumbnail-quality URLs in chat for selection.
   - On user pick → URL goes into Reference Media + descriptive name into Reference Sources.

### Updating the row programmatically

Use `slate_io.py update-rows` with a JSON payload:

```json
[{
  "row": 7,
  "updates": {
    "Reference Sources": "kidsnovel logo (color, RGB) · pinterest mood-pic linen daylight",
    "Reference Media": "1a1b1e16-8eed-4075-97ac-eb114e552a21,https://i.pinimg.com/...jpg"
  }
}]
```

Existing values in those cells are **overwritten** (the script doesn't append). To preserve, read the current value first via `slate_io.py read-slate --status … --limit N`, append in memory, then write back.

### Reading references at generation time

Before submitting a job for a row, the asset skill must:

1. Read `Reference Media` (col AF) for the row.
2. If the Concept mentions the logo in-frame → prepend the logo UUID from `.brand-cache.json`.
3. Split the cell on comma (or `·` separator), trim whitespace.
4. Resolve each entry to a UUID or local path (download https URLs first — see above). The CLI takes one reference per role: pass the primary reference (logo first, by priority) as `--image` for image gen, or as `--start-image` for img2vid. If a model accepts multiple same-role references, repeat the flag; most kidsnovel models take a single `--image`.
5. Submit via `higgsfield generate create <model> …` (see **Generation transport** above — image and video share the command, differing by model + `--start-image`/`--duration`).

The same `Reference Media` cell drives both image and video generation. For video, the references typically anchor: scene mood, character look, brand consistency, or a literal first-frame seed (Higgsfield uses image-to-video for many of its video models — `seedance_2_0`, `kling3_0`, `veo3_1`).

## Scene-mode operation (Path-B video pipeline)

Triggered when invoked against a **Scene Storyboard row** (not a Creative Slate row). Detection: input row has `Scene ID`, `Video Prompt JSON`, and a `Parent Slate Row` field — that's the contract emitted by `kidsnovel-video-storyboard`.

### Three sub-operations per scene

A single Scene Storyboard row goes through up to 3 Higgsfield calls:

| Step | Higgsfield model | What the asset skill does | Output column |
|------|------------------|---------------------------|---------------|
| **1. Keyframe** | `gpt_image_2` (logo in frame) or `marketing_studio_image` (no logo) | Submit with prompt from `Keyframe Image Prompt`; pass logo UUID as `--image` if `logo_in_frame=true` in scene Notes | `Keyframe Image URL`, `Keyframe Image Job ID` |
| **2. Image-to-video** | per `Video Model` column (`seedance_2_0` default for logo-bearing; `cinematic_studio_video_v2` / `veo3_1` / `kling3_0` for other purposes) | Submit with prompt from `Video Prompt JSON`, pass the step-1 keyframe **job id** as `--start-image` (image seed). Honor `Duration (sec)` and parent slate's Aspect. | `Video URL`, `Video Job ID` |
| **3. (narration handled by `kidsnovel-narration`)** | — | Skip — voiceover synthesis is the narration skill's job. Asset skill returns once Video URL is populated. | — |

### Scene-mode hard rules

- **Never overwrite an existing Keyframe URL or Video URL** without `--force` — re-runs cost credits. If the column has a value and the row's Status is `Complete`, skip.
- **Keyframe MUST complete before image-to-video.** The video step uses the keyframe **job id** as the `--start-image` seed. If keyframe failed, halt the scene — don't generate video without a seed.
- **Image-to-video seed = the keyframe job id from the SAME row** (passed as `--start-image`). Continuity across scenes (using scene N's last frame as scene N+1's seed) is opt-in via a `--continuity-seed` flag and ONLY when storyboard explicitly stamped it.
- **Aspect inherits from the parent slate row, not the scene.** Scenes don't carry their own Aspect column — pull from the parent.
- **Cost-check before submit.** Run `higgsfield generate cost` once per (model + resolution + duration) combo per scene batch; surface total to user.

### Model picker (scene mode)

Same as the main picker but the rows come in as scenes — defaults align with the storyboard skill's purpose tags:

| Scene purpose (from Notes) | Keyframe model | Video model | Why |
|----------------------------|---------------|-------------|-----|
| `open` | `gpt_image_2` (logo in-frame) | `cinematic_studio_video_v2` | Establishing shot benefits from cinematic camera physics |
| `build` | `marketing_studio_image` | `seedance_2_0` | Mid-scenes; cheap, fast, preserves seed |
| `reveal` | `gpt_image_2` (logo + name on iPad) | `seedance_2_0` | Logo correctness matters most; img2vid preserves keyframe |
| `close` | `gpt_image_2` (logo in-frame) | `cinematic_studio_video_v2` | Cinematic landing |

The storyboard skill already stamps `Video Model` per scene — asset skill respects it. Only override with `--force-model` when debugging.

### Scene-mode submission flow

1. Parse scene row JSON.
2. Resolve logo UUID from `.brand-cache.json` if scene Notes contain `logo_in_frame=true`.
3. `higgsfield generate create <keyframe_model> --prompt "<Keyframe Image Prompt>" --aspect_ratio <parent> [--image <logo_uuid>] --wait --json` → parse result URL + job `id`; write Keyframe URL + Job ID back to the Scene Storyboard row via `slate_io.py update-scene-rows`.
4. `higgsfield generate create <Video Model> --prompt "<from Video Prompt JSON>" --start-image <keyframe_job_id> --duration <Duration (sec)> --aspect_ratio <parent> --wait --json` → parse → write Video URL + Job ID + Cost.
5. Update Status: `Pending` → `Keyframe Generating` → `Video Generating` → `Complete` (or `Failed` with error in Notes).

### When a scene fails

- **Keyframe fails (logo wrong colors / hallucinated wordmark)**: do NOT proceed to video. Set Status=`Failed`, write error to Notes. Surface to user — they decide regenerate-keyframe or kill-scene.
- **Video fails (Meta rejected URL, model error)**: keyframe is already produced. Set Status=`Failed` but preserve Keyframe URL — operator can retry video-only with `--video-only`.

## Output handling (when invoked from kidsnovel-campaign)

When the campaign skill calls this for a slate row:
1. Read row's H (Concept), F (Aspect), G (Type), Q (Higgs Model), R (Higgs Mode), L (Platform Fit).
2. Apply the prompt template above.
3. If logo in-frame → resolve logo UUID from `.brand-cache.json` → pass as `--image <uuid>`.
4. Submit via `higgsfield generate create <model> … --wait --json` (see **Generation transport**).
5. `--wait` blocks until terminal status; parse the final JSON for the result URL and job `id`.
6. Return `{job_id, result_url, cost_credits, status}` to the campaign skill, which writes them to the Sheet.

The campaign skill owns the Sheet I/O. This skill owns the *visual correctness*.

## Self-check (run after generation, before reporting success)

Look at the result URL output and check:
- [ ] Logo in-frame matches the source PNG (per-letter colors correct, no distortion)? If wrong → flag, do NOT mark as Approved in the Sheet.
- [ ] Brand colors only — no neon, no oversaturated competitors-of-the-palette?
- [ ] Composition respects safe zone for the chosen aspect?
- [ ] No real-child likeness without release?
- [ ] Text legible and not garbled (especially for `marketing_studio_image` outputs)?

If a check fails: re-prompt with sharper negative + retry once. After two failed retries: flag the row, surface to the user, do not auto-burn more credits.

## Common rationalizations (and the reality)

| Excuse | Reality |
|--------|---------|
| "marketing_studio_image is cheaper, just this once for a logo shot." | Validated failure: row 7 v1. The model hallucinated a fake "kidsnovel" wordmark in the wrong colors. Cheap is not the metric — brand correctness is. Use gpt_image_2 + real logo media. |
| "I'll describe the per-letter colors in the prompt instead of uploading the logo." | Models will not hand-place the orange-K, lavender-i, green-d, yellow-s, blue-N pattern correctly even when prompted. The wordmark is a hand-drawn artifact — only the source PNG is correct. Pass the PNG. |
| "The logo is small in the frame, no one will notice if it's slightly wrong." | Min logo height is 32 px equivalent. If it's that small, drop it from this shot entirely rather than render it badly. |
| "I'll skip uploading and just paste the kidsnovel.com asset URL." | Project assets at `src/assets/...` are NOT public URLs — they're bundled with hashed filenames at build time. Run `higgsfield upload create <path>` to make the file Higgsfield-accessible, or use the cached UUID from `.brand-cache.json`. |
| "Quality high + 2k for every shot — better is always better." | Validated cost: 7 credits per high+2k vs 2 credits per medium+1k. 3.5× cost premium. Reserve high+2k for hero rounds. Default batches to medium+1k. |
| "It's a lifestyle still without the logo, but I'll add a 'pastel storybook on iPad' just in case." | If the iPad screen is in-frame, the logo IS in-frame — apps have logos on home screens. Either pass the logo as media, or remove the iPad. No middle ground. |
| "Neon pops in the feed — let me push the colors a bit." | Brand palette is locked. Pastel blue / soft yellow / lavender / warm orange / deep green / cream. Anything more saturated is not on-brand. Negative-prompt it. |
| "I'll use a real-child stock photo for emotional resonance." | No real identifiable children without parental release on file. Use stylized / Soul-generated children, or back-of-head / silhouette framing. |

## Red flags — STOP and rewrite the prompt

If you catch yourself doing any of these, the brief is wrong:

- About to call `marketing_studio_image` for a row whose Concept describes the kidsnovel logo or app screen
- The prompt contains "render the kidsnovel wordmark" or "with the text 'kidsnovel' on screen"
- No `--image` logo reference in the generate call when the logo is in-frame
- About to use `quality: high` + `resolution: 2k` for a non-hero batch row
- The scene description includes "neon", "vibrant", "saturated", "3D photoreal" alongside brand colors
- A real child (not stylized) is in the brief
- `.brand-cache.json` is empty or missing and you skipped re-uploading

## Sources / chain

1. `BRAND_GUIDELINES.md` (project root) — logo rules, color palette, per-letter color breakdown, design tokens
2. `docs/marketing-studio-playbook.md` §1, §10 — ratios cheat sheet, Higgsfield Marketing Studio modes
3. `~/.claude/plugins/cache/marketingskills/marketing-skills/1.9.0/skills/image/` — generic image generation principles + format guide
4. `~/.claude/plugins/cache/marketingskills/marketing-skills/1.9.0/skills/ad-creative/` — paid-ad creative production workflow
5. `higgsfield-product-photoshoot` skill (~/.agents/skills/) — for any "professional brand visual involving a product" — routes to `gpt_image_2`
6. `higgsfield-generate` skill — for one-off generations or non-product visuals
7. This skill — kidsnovel-specific overlay (real logo as media, model picker, prompt template, forbidden patterns)

When sources conflict, **this skill's hard rules win**. The brand registry overrides any text-prompt invention.
