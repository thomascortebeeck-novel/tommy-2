---
name: kidsnovel-video-storyboard
description: Use when decomposing a Path-B kidsnovel video slate row into per-scene rows for storyboarded production — image keyframe + image-to-video + narration per scene, then stitched. Use when picking scene count, per-scene duration, camera motion, lighting language, and video model per scene. Use when a slate row has video_path=B set by the brief refiner, or when a user explicitly asks for a multi-scene kidsnovel video with logo in-frame.
---

# kidsnovel-video-storyboard

Phase B.1 of the kidsnovel content pipeline. Takes ONE Path-B slate row and emits N scene rows ready for the `Scene Storyboard` tab. Each scene row carries everything downstream phases need: keyframe image prompt, video prompt JSON, narration text + ElevenLabs config, duration, model pick.

## When to invoke

- A slate row has `video_path == "B"` (set by `kidsnovel-brief-refiner`)
- A target video duration > 10 seconds
- Brand logo must appear in-frame (single-render video models hallucinate the wordmark — multi-scene with gpt_image_2 keyframes is the fix)
- A reference image / character must stay consistent across scenes
- Voiceover with intonation control is needed (ElevenLabs MP3 per scene + stitched)

Do NOT use for: Path-A (≤10s UGC) — defer to `kidsnovel-asset` directly. Image-only slate rows. Stitching scenes (defer to `kidsnovel-video-stitcher`). Generating the actual keyframe or video (defer to `kidsnovel-asset`).

## Hard rules

1. **Scene count = target_duration ÷ 4, clamped to [2, 6].** Never fewer than 2; never more than 6 in v1.
2. **Each scene = ONE primary subject + ONE primary action.** If a scene tries to do two things, split it.
3. **Camera motion varies across adjacent scenes** — never 3+ static in a row. Storyboard auto-swaps to keep variety.
4. **Logo in-frame in at most 2 scenes** (typically opener + closer). Mid-video logo plastering is noise.
5. **Narration words ≤ 2.5 × scene duration in seconds.** Kidsnovel cadence is warm/unhurried; faster than this reads as ad-jingle.
6. **Always emit the lighting line.** Per the research, lighting is the single highest-leverage prompt element. Default = warm motivated lamp + cool window backlight rim + soft fill.
7. **Negative prompt is non-negotiable.** Every scene's video prompt JSON includes the negative anchors from `references/seedance-cheatsheet.md`.
8. **Model pick per scene** (locked):
   - Keyframe with logo or text → `gpt_image_2` (downstream — emitted in column N as `Keyframe Model`)
   - Video with logo-on-keyframe → `seedance_2_0` (image-to-video preserves keyframe)
   - Cinematic hero, no logo → `cinematic_studio_video_v2` or `veo3_1`
   - Long action scene (>6s) → `kling3_0`

## Inputs / outputs

Stdin: single slate-row JSON (the parent Path-B row).

```json
{
  "_row": 14,
  "Priority": "P0",
  "Product": "kidsnovel.com (homepage launch)",
  "Angle": "Daily ritual + passion",
  "Concept / Visual": "<the brief's visual description>",
  "Hook Line (first 1.5s)": "Pak jouw kleine erbij, en laat de magie beginnen.",
  "On-Screen Text": "Élke avond een nieuw verhaal, helemaal over jullie.",
  "Aspect": "9:16",
  "Type": "video",
  "Higgs Model": "marketing_studio_video",
  "Notes": "video_path=B; target_duration=16; include_logo=true",
  "Reference Media": "1a1b1e16-8eed-4075-97ac-eb114e552a21"
}
```

Stdout: array of scene-row JSONs matching `SCENE_HEADERS` in `slate_io.py`, ready to pipe into `slate_io.py append-scenes`.

## Algorithm

1. Parse `target_duration` from Notes (regex `target_duration=(\d+)`) — default 12 if absent.
2. Compute `scene_count = clamp(round(target_duration / 4), 2, 6)`. Distribute remainder duration evenly.
3. For each scene index `i` in `[1, scene_count]`:
   - Pick scene purpose by position: open (i=1), build (i=2..n-1), reveal-close (i=n).
   - Pick camera motion from the per-purpose defaults (`references/camera-motion-vocab.md`). Apply variety rule: if motion matches both prior scenes, swap to next-best.
   - Pick video model by purpose (cinematic_studio_video_v2 for hero open/close; seedance_2_0 for logo-bearing reveal; kling3_0 for long actions).
   - Compose keyframe image prompt: derive subject + scene env from parent Concept, apply brand-overlay block (per `kidsnovel-asset`), include logo media UUID if scene is opener or closer.
   - Compose video prompt JSON (6-step formula): subject, scene, action, camera object, lighting, style, duration_seconds, negative.
   - Compose narration text: split the parent Hook + OST into N beats. Keep under 2.5 × duration words. Leave space for `[whispers]` or `[soft]` audio tags before brand mentions.
   - Stamp ElevenLabs config: model_id (eleven_multilingual_v2 default; eleven_v3 if audio tags present), voice_id (campaign default), voice_settings (mapped from delivery notes — see `kidsnovel-narration`).

## Rationalizations (and the reality)

| Excuse | Reality |
|--------|---------|
| "8 scenes — it'll be richer." | Hard cap 6. More scenes = more credit burn + harder continuity. Stick to the cap; if 6 isn't enough, the brief is too ambitious for one ad. |
| "Logo in every scene = stronger brand." | Reads as desperate ad-stamping. Open + close is enough. Trust the rule. |
| "This narration is 4 words/sec — punchier." | Cap 2.5 wps. Kidsnovel voice is warm, slow. Punchy reads off-brand. |
| "Three static shots in a row is fine, the action carries it." | No. Variety rule swaps one to slow_push or dolly_in. Don't bypass. |
| "I'll skip the negative prompt — the scene is simple." | Always include. Cheap insurance against neon / wordmark hallucination / fake-child. |

## Red flags — STOP

- About to emit 7+ scenes
- Scene narration > 2.5 words per second
- 3+ adjacent scenes with identical camera motion
- Logo would be in-frame in more than 2 scenes
- No `duration_seconds` on any scene
- Missing lighting line on any scene
- Missing negative prompt on any scene

## Files in this skill

| Path | Purpose |
|------|---------|
| `SKILL.md` | This file |
| `references/camera-motion-vocab.md` | Locked enum + per-purpose defaults + variety rule |
| `references/seedance-cheatsheet.md` | Per-model prompt formula + lighting language + negative anchors |
| `scripts/storyboard.py` | The decomposition itself — stdin slate row → stdout scene-row array |

## Sources

- `docs/superpowers/plans/2026-06-01-content-pipeline.md` — pipeline plan
- `references/seedance-cheatsheet.md` — Seedance 2.0 6-step formula, Kling 3.0 / Veo 3.1 prompt style
- `references/camera-motion-vocab.md` — 13 motion enum values
- Sibling skill `kidsnovel-narration` for ElevenLabs settings derivation
- Sibling skill `kidsnovel-asset` for keyframe model picker + brand-overlay prompt rules
