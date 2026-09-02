# Social Content Pipeline — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Define the end-to-end social-content flow (Ideation → Content development → Review → Publish), the data model that carries a brief through every phase, and the skills that own each transformation. Each phase has exactly one skill that owns the brand-correctness decisions for that phase. Path A (single multi-scene video) and Path B (storyboard → keyframes → image-to-video → stitch) are both first-class for video content.

**Architecture:** A unified pipeline document carried in the existing Google Sheet (extended with a `Scene Storyboard` tab) + Postgres `social_briefs` envelope + Firestore realtime mirror. Skills are pure transformations between phases — each takes a structured input from the prior phase and emits a structured output for the next, with brand-correctness rules baked in. No phase can be skipped; a human can approve/reject between any two adjacent phases.

**Tech Stack:**
- Skills: 5 new (`kidsnovel-brief-refiner`, `kidsnovel-video-storyboard`, `kidsnovel-narration`, `kidsnovel-video-stitcher`, `kidsnovel-asset-critic`) + 3 existing (`kidsnovel-asset`, `kidsnovel-copy`, `kidsnovel-meta-publish`) + 1 orchestrator (`kidsnovel-campaign`)
- Higgsfield models: `marketing_studio_image`, `gpt_image_2`, `marketing_studio_video` (Path A), `seedance_2_0` / `kling3_0` / `veo3_1` / `cinematic_studio_video_v2` (Path B per-scene)
- Audio: ElevenLabs API (`eleven_multilingual_v2` default · `eleven_v3` when audio tags `[whispers]`/`[laughs]` are needed · `eleven_flash_v2_5` for quick iteration)
- Stitch: `ffmpeg` (local; server-side later)
- Storage: Higgsfield CDN for individual scenes + Firebase Storage for stitched master + audio MP3
- Sheet: extends the existing `1KdzwOdlywo0aqNLKmFV4U3a4_Jlm3a9DV1ddNnpy1h8` with a new `Scene Storyboard` tab
- DB: extends `social_briefs` schema from the prior plan (no new tables; new columns + new child table `scene_storyboards`)

**Architecture decisions (locked):**

1. **One skill per phase** — Ideation, Storyboard, Per-scene assets, Narration, Stitch, Critic, Publish. No phase has two competing skills.
2. **Path-A vs Path-B is decided in Ideation** by `kidsnovel-brief-refiner` based on heuristics (duration, logo presence, intent). The admin can override before content-dev kicks off.
3. **Per-scene continuity via image-to-video seeds.** Scene N's `keyframe_start` is either a fresh `gpt_image_2` keyframe OR scene N-1's last frame. Higgsfield video models all accept an image seed via the CLI `--start-image` flag (a keyframe job id or local path).
4. **Voiceover is separate from video.** ElevenLabs MP3 is generated independently of the video render; ffmpeg overlays at stitch time. This keeps voice-only iteration (different intonation, different voice) cheap — re-render audio, re-stitch, don't re-render video.
5. **Review phase is non-optional.** `kidsnovel-asset-critic` runs automatically after content dev; admin sees the critic's verdict + asset and decides approve/regenerate/reject.
6. **Higgsfield account gate.** Pre-flight on every video job: `higgsfield account status` (the CLI is the generation transport) must show the **paid** account (`info@houseofperformance.agency`) with enough credits, OR the brief explicitly accepted the cost. Do **not** gate on the `balance` MCP — that connector is a separate free account and is not used for generation.
7. **Sheet is canonical for scenes too.** A new `Scene Storyboard` tab — one row per scene, joined to parent slate row by `parent_slate_row` column. Keeps the human-review surface in one place.

---

## Pre-flight: Higgsfield account state

**Verified 2026-06-01** (two independent auth surfaces — do not conflate):

| Surface | Used by | Account | Credits |
|---------|---------|---------|---------|
| **`higgsfield` CLI** (Bash) | this pipeline's generation, cost, upload | ✅ `info@houseofperformance.agency` — basic plan | 65.1 |
| **claude.ai Higgsfield MCP** (`mcp__5446706a…`) | nothing in this pipeline | ❌ a separate **free** account | 1 |

**Decision:** the pipeline routes **all** image/video/upload through the **CLI** (already on the paid account). The MCP connector is left alone — it does not need fixing for this workload. `kidsnovel-asset` enforces this in its **Generation transport** section. If you later want the MCP on the paid account too, re-authorize the claude.ai Higgsfield connector (via `/mcp` or claude.ai → Connectors) as `info@houseofperformance.agency` — not required for the pipeline.

---

## The pipeline (high level)

```
┌─────────────────────────────────────────────────────────────────────────┐
│  Phase A — IDEATION                                                      │
│  Input: free-text prompt + audience slug + platforms + asset type +     │
│         ratios + count + A/B + logo flag + reference media               │
│  Skill: kidsnovel-brief-refiner                                          │
│  Output: N draft slate rows (one per asset). For video rows, decides    │
│          Path A vs Path B and stamps it on the row.                     │
└─────────────────────────────────────────────────────────────────────────┘
                                  │
                                  ▼
┌─────────────────────────────────────────────────────────────────────────┐
│  Phase B — CONTENT DEVELOPMENT                                           │
│                                                                          │
│   ┌─ image row ──────────────────────────────────────────────────────┐  │
│   │ Skill: kidsnovel-asset (gpt_image_2 with logo media)             │  │
│   │ Output: Result URL on slate row                                  │  │
│   └──────────────────────────────────────────────────────────────────┘  │
│                                                                          │
│   ┌─ video row · PATH A (single render, ≤10s, UGC-style) ────────────┐  │
│   │ Skill: kidsnovel-asset (marketing_studio_video, mode=ugc/tv_spot)│  │
│   │ Optional: narration via kidsnovel-narration → mux at stitch      │  │
│   │ Output: Result URL on slate row                                  │  │
│   └──────────────────────────────────────────────────────────────────┘  │
│                                                                          │
│   ┌─ video row · PATH B (storyboarded, >10s OR cinematic/logo) ──────┐  │
│   │ B.1 kidsnovel-video-storyboard → N scene rows in Scene tab       │  │
│   │ B.2 per scene: kidsnovel-asset (gpt_image_2 keyframe)            │  │
│   │ B.3 per scene: kidsnovel-asset (image-to-video, seedance/kling)  │  │
│   │ B.4 per scene: kidsnovel-narration → ElevenLabs MP3              │  │
│   │ B.5 kidsnovel-video-stitcher → ffmpeg concat + audio overlay      │  │
│   │ Output: master video URL on parent slate row                     │  │
│   └──────────────────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────────────┘
                                  │
                                  ▼
┌─────────────────────────────────────────────────────────────────────────┐
│  Phase C — REVIEW                                                        │
│  Skill: kidsnovel-asset-critic                                          │
│  Auto-checks: logo geometry, brand-color compliance, copy/image align,  │
│              real-child detector, Meta char-limit re-check, safe-zone.  │
│  Output: verdict (pass/flag/reject) + reasons. Writes to slate Notes.   │
│  Human reviews + clicks Approve / Regenerate / Kill in admin panel.      │
└─────────────────────────────────────────────────────────────────────────┘
                                  │
                                  ▼
┌─────────────────────────────────────────────────────────────────────────┐
│  Phase D — PUBLISH                                                       │
│  Skills: kidsnovel-meta-publish (Meta) · -tiktok-publish (Phase 2) ·    │
│          -snap-publish (Phase 2)                                         │
│  Existing SocialManager OAuth handles IG/TikTok org posting too.         │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## Phase A — Ideation skill

**Skill: `kidsnovel-brief-refiner`** (already planned in `2026-05-06-admin-social-ai-brief.md` — re-stated here for completeness).

Input (from admin form):
```json
{
  "raw_prompt": "...", "audience_slug": "engaged-parent",
  "platforms": ["instagram", "tiktok"], "asset_type": "video",
  "aspect_ratios": ["9:16"], "asset_count": 2, "ab_variants": 2,
  "include_logo": true, "reference_media_url": null,
  "language": "nl-BE"
}
```

Output: array of slate rows, each tagged with `video_path: "A" | "B"` and (if Path B) `target_duration_seconds`.

**Path A vs Path B heuristics (decided here):**

| Signal | Path A | Path B |
|--------|--------|--------|
| Target duration | ≤10 s | >10 s |
| Logo in-frame | optional | strongly preferred (more brand control) |
| UGC / talking-head intent | ✅ default | rare |
| Cinematic / hero / launch | rare | ✅ default |
| Has narration / voiceover | optional | ✅ default |
| Has reference image for character consistency | optional | ✅ default |

Admin can override `video_path` on the slate row before content-dev.

---

## Phase B — Content development

### Image rows: existing `kidsnovel-asset` flow. No changes.

### Video Path A: existing `kidsnovel-asset` (`marketing_studio_video`). No changes.

### Video Path B: new pipeline (the bulk of this plan)

Three new skills + one tab.

#### B.1 — `kidsnovel-video-storyboard` (NEW)

Input: a single Path-B slate row (Concept / Visual + Hook Line + OST + Target duration + Aspect + Audience slug).

Output: N **scene rows** in the new `Scene Storyboard` tab. AI decides scene count + per-scene duration to hit total target duration.

Scene-row schema (one row per scene in the `Scene Storyboard` tab):

| Col | Header | Type | Notes |
|----|--------|------|-------|
| A | Parent Slate Row | int | foreign key into Creative Slate tab |
| B | Scene ID | string | e.g. `s01`, `s02` (zero-padded for sort) |
| C | Scene Order | int | 1, 2, 3, … |
| D | Duration (sec) | int | 2–8 typical; 30s max per Higgsfield model spec |
| E | Subject | string | "5j jongetje in voetbaltenue" |
| F | Action | string | "looks down at iPad, smiles, then looks up" |
| G | Environment | string | "warm Vlaamse woonkamer, evening lamp glow, lavender cushion" |
| H | Camera Motion | enum | one of: `static` · `slow_push` · `slow_pull` · `pan_left` · `pan_right` · `tilt_up` · `tilt_down` · `dolly_in` · `dolly_out` · `tracking` · `handheld_ugc` · `crane_up` · `whip_pan` |
| I | Lighting | string | "warm motivated lamp + cool window backlight, golden hour wash" |
| J | Style Notes | string | "soft pastel, children's-publishing aesthetic, no neon" |
| K | Keyframe Image Prompt | string | full prompt for gpt_image_2 (brand-overlay block included) |
| L | Keyframe Image URL | URL | written by Phase B.2 |
| M | Keyframe Image Job ID | UUID | Higgsfield |
| N | Video Model | string | `seedance_2_0` / `kling3_0` / `veo3_1` / `cinematic_studio_video_v2` |
| O | Video Prompt JSON | JSON string | structured per video model (see below) |
| P | Video URL | URL | written by Phase B.3 |
| Q | Video Job ID | UUID | Higgsfield |
| R | Narration Text | string | Dutch/NL-BE for kidsnovel default |
| S | ElevenLabs Voice ID | string | from voice picker (see B.4) |
| T | ElevenLabs Model ID | enum | `eleven_multilingual_v2` / `eleven_v3` / `eleven_flash_v2_5` |
| U | Voice Settings JSON | JSON string | `{stability, similarity_boost, style, use_speaker_boost}` |
| V | Delivery Notes | string | "warm, bedtime-soft, slow pace; whisper the brand name" |
| W | Audio MP3 URL | URL | written by Phase B.4 |
| X | Status | enum | `Pending` / `Keyframe Generating` / `Video Generating` / `Narration Generating` / `Complete` / `Failed` |
| Y | Cost (credits) | int | sum of keyframe + video costs |
| Z | Notes | string | freeform |

**Scene decomposition rules** baked into the skill:
- Target total duration / 4 = approximate scene count, rounded to 2–6 scenes.
- Each scene shows ONE primary subject doing ONE primary action. Scenes that try to do two things get split.
- Camera motion changes between scenes (avoid 3 static shots in a row).
- Brand logo appears in at most 2 scenes (open + close) — never plastered across every scene.
- Audio narration totals ≤ 2.5 words per second of video (rough kidsnovel cadence — warm/unhurried).

**Camera motion vocabulary** (locked, normalized in column H so the prompter has clean inputs):
- `static` — locked-off shot, no camera move
- `slow_push` — slow zoom in toward subject (≈ 35-50mm crop)
- `slow_pull` — slow zoom out, reveal
- `pan_left` / `pan_right` — horizontal swing on tripod
- `tilt_up` / `tilt_down` — vertical swing on tripod
- `dolly_in` / `dolly_out` — physical-feeling camera move (different feel from zoom)
- `tracking` — camera follows subject sideways
- `handheld_ugc` — slight wobble, phone-shot feel (use for Path A UGC, rare in Path B)
- `crane_up` — rising camera
- `whip_pan` — fast horizontal motion blur transition (use to end a scene)

#### B.2 — Keyframe image generation

Per scene, call `kidsnovel-asset` (which routes to `gpt_image_2` for logo-in-frame OR `marketing_studio_image` otherwise). Prompt = the value in column K.

For continuity: scene N's `keyframe_start` can optionally seed from scene N-1's last frame — pass scene N-1's keyframe (or video) **job id** as `--start-image` on scene N. (The CLI media flags take a UUID/job-id or local path, not a raw https URL; download first if you only have a URL.) Toggle via a `--continuity-seed` flag on the storyboard skill; default off (keep scenes visually independent unless the script calls for a single sweep).

#### B.3 — Per-scene video generation (`kidsnovel-asset` extension)

For Path B video, the asset skill uses the scene row's keyframe **job id** (column M) as `--start-image` (image seed) and emits the video prompt from column O.

Video prompt JSON schema (Seedance 2.0 / Kling 3.0 friendly — model picker per cheatsheet):

```json
{
  "subject": "5-year-old boy in football kit",
  "action": "looking down at iPad on his lap, smiles when he sees his name on the cover, then looks up",
  "environment": "warm Belgian living room at dusk, lavender cushion left, oak coffee table, evening lamp glow",
  "camera": {
    "motion": "slow_push",
    "framing": "medium close-up, 35mm equivalent",
    "angle": "eye-level"
  },
  "lighting": "warm motivated lamp from upper-left as key, cool window backlight as rim, soft fill",
  "style": "warm whimsical children's-publishing aesthetic, soft pastels, no neon, brand colors only",
  "duration_seconds": 4,
  "negative": "neon, oversaturated, 3D plastic, real identifiable children, harsh shadows, hallucinated wordmark"
}
```

The skill flattens this into a Higgsfield-friendly prompt string per the cheatsheet (Veo accepts JSON-style; Seedance accepts the flattened version with the 6-step formula).

**Model picker per scene:**
- Logo in-frame on the keyframe (gpt_image_2 generated) → `seedance_2_0` for image-to-video (preserves keyframe well)
- Cinematic hero, no logo → `cinematic_studio_video_v2` or `veo3_1`
- Long action (8s+ scene) → `kling3_0` (strong motion physics)
- Default → `seedance_2_0`

#### B.4 — `kidsnovel-narration` (NEW)

Input: scene row's narration text + delivery notes + scene duration + audience slug + language.

Output: ElevenLabs API call JSON (POST `/v1/text-to-speech/{voice_id}`) + a per-scene MP3.

ElevenLabs spec:

| Field | Source | Default | Notes |
|-------|--------|---------|-------|
| `voice_id` | scene row col S | configured per-campaign | One voice per campaign for consistency. Recommended: `Sarah` (NL-BE friendly) or a custom-cloned kidsnovel voice. |
| `model_id` | col T | `eleven_multilingual_v2` for NL-BE; `eleven_v3` when audio tags needed; `eleven_flash_v2_5` for iteration | |
| `voice_settings.stability` | derived from `delivery_notes` | `0.5` | Lower (0.3-0.4) for expressive bedtime narration; higher (0.7-0.8) for steady ad-read |
| `voice_settings.similarity_boost` | | `0.75` | |
| `voice_settings.style` | derived | `0.4` for warm, `0.0` for neutral | |
| `voice_settings.use_speaker_boost` | | `true` | |
| `text` | scene row col R | — | Plain text; Eleven v3 audio tags inlined: `[whispers]`, `[laughs]`, `[soft]`, `[excited]` |
| `output_format` | | `mp3_44100_128` | |

**Delivery-notes-to-settings rules** (the skill bakes these):

| Delivery note keywords | stability | style | Example mapping |
|------------------------|-----------|-------|-----------------|
| "warm, bedtime, soft, slow" | 0.4 | 0.4 | Anchor voice for kidsnovel |
| "energetic, excited, upbeat" | 0.3 | 0.6 | Use sparingly — kidsnovel is rarely loud |
| "calm, narrator, professional" | 0.7 | 0.2 | TV-spot voiceover |
| "intimate, confiding, hushed" | 0.5 | 0.5 + `[whispers]` tags around brand name | Reels open |

**Voice picker:**

| Voice | Why |
|-------|-----|
| Custom-cloned kidsnovel voice | Eventually — single brand voice across all campaigns |
| `Sarah` (ElevenLabs library) | Strong NL/NL-BE warmth, default v1 |
| Male Vlaams (auditioned) | For "dad" / father-narrator angles |
| Soft warm female | Bedtime narrator default |

Save the chosen voice_id per-campaign in the campaign config so all scenes inherit it.

#### B.5 — `kidsnovel-video-stitcher` (NEW)

Input: parent slate row → fetches all child scenes from `Scene Storyboard` tab.

Output: master video URL (uploaded to Firebase Storage at `marketing/videos/<slate_row>/master.mp4`).

Algorithm (manual / scripted, NOT Higgsfield):
1. Download each scene's video (column P) into a temp dir
2. Download each scene's audio (column W) into the same temp dir
3. Build an `ffmpeg` concat manifest:
   ```
   file 'scene_01.mp4'
   file 'scene_02.mp4'
   …
   ```
4. Concat video tracks: `ffmpeg -f concat -i manifest.txt -c copy concat.mp4`
5. Build audio track: concat per-scene MP3s with silence-pad to match scene duration, OR generate one continuous narration MP3 from the full script (often better — Eleven v3 maintains intonation across the whole text)
6. Mux: `ffmpeg -i concat.mp4 -i full_audio.mp3 -c:v copy -c:a aac -shortest master.mp4`
7. Optional: add brand stinger at end (a 1-second outro card with logo + CTA — pre-rendered, kept in `marketing/assets/stinger_nl-be.mp4`)
8. Upload `master.mp4` to Firebase Storage; write URL back to parent slate row

For v1: skill writes the manifest + ffmpeg commands to a `.cache/stitch-<slate_row>.sh` file; operator runs locally. Phase 2: Cloud Run worker.

---

## Phase C — Review skill: `kidsnovel-asset-critic` (NEW)

Runs after content-dev completes for an asset (image or video master).

**Checks (auto, before human review):**

| Check | How | On fail |
|-------|-----|---------|
| Logo geometry (if expected in-frame) | Vision call: "Is the kidsnovel logo visible? Is it the exact source colors (orange-K, lavender-i, green-d, yellow-s, blue-N, lavender-o, orange-v, green-e, yellow-l)?" | flag |
| Brand color compliance | Sample dominant pixels via Pillow; check overlap with palette | flag if neon/oversaturated dominates |
| Copy/image alignment | Read OST + headline; vision call: "Does the image support this copy?" | flag if mismatch |
| Real-child likeness | Vision call: "Does this show a real, identifiable child (not stylized)?" | reject if yes (without release on file) |
| Meta char-limit re-check | Re-run `copy_normaliser` on Meta Primary Text + Headline | flag + auto-fix |
| Safe-zone violation (9:16) | Vision call: "Is critical text/product in the safe zone (no critical content in top 14% / bottom 20%)?" | flag |
| Negative prompts satisfied | Vision call: presence of forbidden patterns | flag |

**Output JSON:**
```json
{
  "verdict": "pass" | "flag" | "reject",
  "checks": [
    {"name": "logo_geometry", "status": "pass", "notes": "..."},
    {"name": "brand_color", "status": "flag", "notes": "Background reads neon yellow — closer to #ffeb3b than brand #fbf2a6"},
    ...
  ],
  "auto_fixes_applied": ["meta_headline_trimmed_from_43_to_39_chars"],
  "human_review_required": true
}
```

The critic writes verdict + reasons into the slate row's `Notes` column. Admin sees verdict badge in the panel and decides Approve / Regenerate / Reject. Skill never auto-publishes.

---

## Phase D — Publish

Existing flow for Meta (`kidsnovel-meta-publish`). Out of scope for this plan to add TikTok/Snap publishers — those land as Phase 2 (separate plans).

The existing `SocialManager` admin tab already handles IG / TikTok organic posting via OAuth. Generated assets get **promoted into** that flow via the existing `promote-to-post` action (from the prior plan).

---

## File structure

| Path | New / Modified | Responsibility |
|------|----------------|----------------|
| `.claude/skills/kidsnovel-video-storyboard/SKILL.md` | NEW | Decompose Path-B slate row into N scene rows |
| `.claude/skills/kidsnovel-video-storyboard/scripts/storyboard.py` | NEW | TDD-tested scene-decomposition logic |
| `.claude/skills/kidsnovel-video-storyboard/references/camera-motion-vocab.md` | NEW | Locked enum + when-to-use guidance |
| `.claude/skills/kidsnovel-video-storyboard/references/seedance-cheatsheet.md` | NEW | Seedance 2.0 / Kling 3.0 / Veo 3.1 prompt structure |
| `.claude/skills/kidsnovel-narration/SKILL.md` | NEW | Map scene narration + delivery → ElevenLabs API call |
| `.claude/skills/kidsnovel-narration/scripts/synthesize.py` | NEW | Wraps ElevenLabs `POST /v1/text-to-speech/{voice_id}` |
| `.claude/skills/kidsnovel-narration/references/voice-picker.md` | NEW | Voice catalog + delivery-notes → settings table |
| `.claude/skills/kidsnovel-video-stitcher/SKILL.md` | NEW | Stitch scenes via ffmpeg manifest |
| `.claude/skills/kidsnovel-video-stitcher/scripts/build_stitch_script.py` | NEW | Emits `.cache/stitch-<row>.sh` |
| `.claude/skills/kidsnovel-asset-critic/SKILL.md` | NEW | Auto-checks per asset before human review |
| `.claude/skills/kidsnovel-asset-critic/scripts/run_checks.py` | NEW | Vision-call orchestration; emits verdict JSON |
| `.claude/skills/kidsnovel-asset-critic/references/check-catalog.md` | NEW | Each check's name + prompt template + pass criteria |
| `.claude/skills/kidsnovel-campaign/scripts/migrate_headers.py` | (existing) | Already handles new tabs via `ensure_tabs` — reuse it for `Scene Storyboard` |
| `.claude/skills/kidsnovel-campaign/scripts/slate_io.py` | Modified | Add `SCENE_HEADERS` + new subcommands `read-scenes`, `append-scenes`, `update-scene-row` |
| `.claude/skills/kidsnovel-campaign/scripts/setup_sheet.py` | Modified | Add `Scene Storyboard` to TABS list with SCENE_HEADERS |
| `.claude/skills/kidsnovel-campaign/SKILL.md` | Modified | Add Stage B.2 "video storyboard" + Stage C "review" |
| `.claude/skills/kidsnovel-asset/SKILL.md` | Modified | Add per-scene operation modes (keyframe-only / video-only / image-to-video with seed) |
| `.claude/skills/kidsnovel-meta-publish/SKILL.md` | Modified | Update model picker — Path-B masters use `image_url` of the stitched master once ad video uploads are wired (Phase 2 stub) |
| `docs/marketing-studio-playbook.md` | Modified | §14 Pipeline overview + §15 Path A vs Path B decision tree |
| `docs/superpowers/plans/...` | this file | The plan |

---

## Tasks

> Bite-sized, TDD where possible. Sub-skills (B.1 → B.5 → C) ship sequentially. Each task ends with a commit.

### Task 0: Higgsfield CLI account verify + brand cache ✅ DONE 2026-06-01

- [x] `higgsfield account status` shows `info@houseofperformance.agency — basic plan` with credits (paid)
- [x] Pipeline routes generation through the CLI (not the MCP) — enforced in `kidsnovel-asset` **Generation transport**
- [x] `scripts/upload_brand_assets.py` run → `.brand-cache.json` populated with paid-account logo UUIDs (color/white/black)
- [x] Verified `higgsfield generate cost gpt_image_2 --aspect_ratio 1:1 --quality medium --resolution 1k` → 2 credits
- [ ] No commit (per-machine state: `.brand-cache.json` is gitignored)

### Task 1: Sheet schema — add `Scene Storyboard` tab + scene headers

**Files:** `slate_io.py`, `setup_sheet.py`, `migrate_headers.py`, `references/slate-schema.md`

- [ ] Step 1: Define `SCENE_HEADERS` list in `slate_io.py` (26 cols A–Z from the table above)
- [ ] Step 2: Add `Scene Storyboard` entry to `TABS` in `setup_sheet.py`
- [ ] Step 3: Add `SCENE_TAB = "Scene Storyboard"` constant + `read_scenes` / `append_scenes` / `update_scene_row` subcommands to `slate_io.py`
- [ ] Step 4: Document new tab in `references/slate-schema.md`
- [ ] Step 5: Run `migrate_headers.py` against the live Sheet — verify `Scene Storyboard` tab is created with 26 columns + headers
- [ ] Step 6: Commit

### Task 2: `kidsnovel-video-storyboard` skill — scene decomposition

**Files:** `SKILL.md`, `scripts/storyboard.py`, `references/camera-motion-vocab.md`, `references/seedance-cheatsheet.md`

- [ ] Step 1: Write camera-motion-vocab + seedance-cheatsheet references (from the research above)
- [ ] Step 2: Write SKILL.md with `Use when` description + hard rules + rationalization table (per writing-skills)
- [ ] Step 3: Write `storyboard.py` — input: single Path-B slate row JSON on stdin → output: array of scene-row JSONs on stdout
- [ ] Step 4: TDD self-tests covering: (a) 12s target → 3 scenes of 4s each, (b) logo in-frame respected on open + close only, (c) camera motion varies between adjacent scenes, (d) cumulative narration words ≤ 2.5 × total seconds
- [ ] Step 5: Run tests, verify pass
- [ ] Step 6: Commit

### Task 3: `kidsnovel-narration` skill — ElevenLabs prompter

**Files:** `SKILL.md`, `scripts/synthesize.py`, `references/voice-picker.md`

- [ ] Step 1: Write voice-picker reference with delivery-notes → settings rules
- [ ] Step 2: Write SKILL.md ("Use when..." description, hard rules, ration table)
- [ ] Step 3: Write `synthesize.py` — input: scene row JSON → output: ElevenLabs API call JSON ready to curl + a derived MP3 path. v1 emits the curl command; v2 executes it (requires `ELEVENLABS_API_KEY` env var)
- [ ] Step 4: TDD: stability=0.4 + style=0.4 when delivery_notes contains "warm" or "bedtime"; appropriate model selection (eleven_v3 if `[whispers]` tags present)
- [ ] Step 5: Commit

### Task 4: `kidsnovel-asset` extension — image-to-video with scene keyframe

**Files:** `kidsnovel-asset/SKILL.md` (modified)

- [ ] Step 1: Add new section "Scene-mode operation" describing the per-scene flow
- [ ] Step 2: Update model picker — image-to-video with logo-on-keyframe defaults to `seedance_2_0`; cinematic without logo defaults to `cinematic_studio_video_v2`
- [ ] Step 3: Add "Use when" trigger: scene row with non-empty `Keyframe Image URL`
- [ ] Step 4: Commit

### Task 5: `kidsnovel-video-stitcher` skill — ffmpeg manifest emitter

**Files:** `SKILL.md`, `scripts/build_stitch_script.py`

- [ ] Step 1: Write SKILL.md
- [ ] Step 2: Write `build_stitch_script.py` — input: parent slate row id → fetches scene rows from Sheet → emits `.cache/stitch-<row>.sh` with the ffmpeg pipeline
- [ ] Step 3: TDD: manifest preserves scene order, audio track matches total scene duration ±0.2s, stinger appended only when configured
- [ ] Step 4: Manual smoke test against a 2-scene dummy → produces a valid 8s mp4
- [ ] Step 5: Commit

### Task 6: `kidsnovel-asset-critic` skill — auto-checks

**Files:** `SKILL.md`, `scripts/run_checks.py`, `references/check-catalog.md`

- [ ] Step 1: Write check-catalog with one entry per check (prompt template + pass criteria)
- [ ] Step 2: Write SKILL.md
- [ ] Step 3: Write `run_checks.py` — input: slate row or scene row → vision-API orchestration → verdict JSON
- [ ] Step 4: TDD on fixture images: a known-good kidsnovel hero shot passes all 7 checks; an out-of-brand neon-pink image fails brand_color check; a wordmark-hallucinated image fails logo_geometry
- [ ] Step 5: Commit

### Task 7: Wire pipeline into `kidsnovel-campaign` Stage B (orchestration)

**Files:** `kidsnovel-campaign/SKILL.md`

- [ ] Step 1: Add Stage B.2 "Video storyboard (Path B)" section to campaign SKILL.md
- [ ] Step 2: Add Stage C "Auto-critic + human review" section
- [ ] Step 3: Update the decision flow — campaign skill detects video_path on the slate row and routes accordingly
- [ ] Step 4: Commit

### Task 8: End-to-end smoke (1 Path-B video)

- [ ] Step 1: Pick a slate row marked Path B with target_duration=8 + audience=engaged-parent
- [ ] Step 2: Run kidsnovel-video-storyboard → 2 scene rows appear in Scene Storyboard tab
- [ ] Step 3: Run kidsnovel-asset (keyframe mode) per scene → 2 keyframes
- [ ] Step 4: Run kidsnovel-asset (image-to-video mode) per scene → 2 scene videos
- [ ] Step 5: Run kidsnovel-narration per scene → 2 MP3 files
- [ ] Step 6: Run kidsnovel-video-stitcher → ffmpeg manifest emitted
- [ ] Step 7: Manually run the stitch script → master.mp4
- [ ] Step 8: Run kidsnovel-asset-critic against master.mp4 → verdict
- [ ] Step 9: Document any pipeline issues + commit a session log

### Task 9: Docs

**Files:** `docs/marketing-studio-playbook.md`

- [ ] Step 1: Add §14 — Content Pipeline (the high-level flow diagram from this plan)
- [ ] Step 2: Add §15 — Path A vs Path B decision tree
- [ ] Step 3: Cross-link from CLAUDE.md
- [ ] Step 4: Commit

---

## Self-review

**Spec coverage:**
- ✅ Ideation phase + skill — kidsnovel-brief-refiner (planned earlier)
- ✅ Content development phase — image (existing) + video Path A (existing) + video Path B (Tasks 2–5)
- ✅ Review phase + skill — kidsnovel-asset-critic (Task 6)
- ✅ Publish phase — existing kidsnovel-meta-publish, TikTok/Snap stubbed for Phase 2
- ✅ "Each phase a skill to optimise" — one skill per phase, each enforces brand rules for that phase
- ✅ Two video paths — Path A (single render) vs Path B (storyboard+keyframes+image2video+stitch), decision encoded in Ideation
- ✅ Per-scene fields — environment, action, camera motion, lighting, duration, brand-overlay block — all in the Scene Storyboard schema
- ✅ ElevenLabs integration — voice_id, model_id, voice_settings (stability/similarity/style), delivery_notes → settings mapping, audio tags via Eleven v3
- ✅ Continuity — image-to-video seed from prior scene's last frame (optional flag)
- ⚠️ Video stitching is operator-run in v1 (ffmpeg local). Server-side worker = Phase 2.
- ⚠️ ElevenLabs MP3 generation is operator-run in v1 (curl from emitted script). Server-side worker = Phase 2.
- ⚠️ TikTok / Snapchat publish skills not in this plan — separate plans.

**Placeholder scan:** none. Every step has concrete inputs + outputs.

**Type consistency:** Scene-row column letters (A–Z) match across Tasks 1, 2, 3, 4, 5, 6 and the schema reference in the SKILL.md files. Camera motion enum is locked in B.1's reference and consumed by B.3.

---

## Execution choice

Two options:

**1. Subagent-driven (recommended)** — Tasks 2, 3, 5, 6 are independent skills that can ship in parallel via 4 subagents. Tasks 1, 4, 7, 8, 9 require integration → main session. Estimated wall time: 1–2 days.

**2. Inline execution** — Tasks 0–9 sequential. Estimated wall time: 3–4 days.

Recommend subagent-driven. Each new skill is bounded enough to delegate cleanly; integration stitches them together at the end.

---

## Sources

- [Veo / Kling / Seedance prompting tips — Artlist](https://help.artlist.io/hc/en-us/articles/31558164653213-Prompting-tips-tailored-to-different-AI-Video-models-Kling-Veo-Sora-and-Seedance)
- [Seedance 2.0 prompt guide — RunDiffusion](https://www.rundiffusion.com/seedance-2-0-prompt-guide)
- [Seedance 2.0 6-step formula + 8 camera movements — apiyi.com](https://help.apiyi.com/en/seedance-2-0-prompt-guide-video-generation-camera-style-tips-en.html)
- [Kling 3.0 prompt guide — Atlabs](https://www.atlabs.ai/blog/kling-3-0-prompting-guide-master-ai-video-generation)
- [Kling AI prompts — Leonardo.AI](https://leonardo.ai/news/kling-ai-prompts)
- [ElevenLabs Text-to-Speech overview](https://elevenlabs.io/docs/overview/capabilities/text-to-speech)
- [ElevenLabs TTS best practices](https://elevenlabs.io/docs/overview/capabilities/text-to-speech/best-practices)
- [ElevenLabs cheat sheet 2026 — webfuse.com](https://www.webfuse.com/elevenlabs-cheat-sheet)
- `docs/personas.md` — audience-slug vocabulary referenced throughout the pipeline
- `docs/marketing-studio-playbook.md` §10 — Higgsfield model picker (informs the scene-level model choice)
- `docs/superpowers/plans/2026-05-06-admin-social-ai-brief.md` — admin form that feeds the Ideation phase
