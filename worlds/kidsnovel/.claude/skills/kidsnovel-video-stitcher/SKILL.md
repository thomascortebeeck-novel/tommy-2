---
name: kidsnovel-video-stitcher
description: Use when concatenating per-scene videos + per-scene narration MP3s from a Path-B kidsnovel video pipeline into a single master MP4. Use when emitting the ffmpeg concat manifest + shell script for an operator to run locally. Use when appending the brand stinger / closing card to a stitched master. Use when a Scene Storyboard parent slate row has all scenes complete and needs a final video URL.
---

# kidsnovel-video-stitcher

Phase B.5 of the kidsnovel content pipeline. Reads all Scene Storyboard rows for a given parent slate row, builds an ffmpeg concat manifest + shell script, and writes it to `.cache/stitch-<parent_row>.sh` for the operator to run. v1 is operator-driven (script + commands written to disk; operator runs). Phase 2 will wrap this in a Cloud Run worker.

## When to invoke

- All Scene Storyboard rows for a parent slate row have `Status=Complete` (Video URL + Audio MP3 URL populated)
- User asks to "stitch", "concat the scenes", "finalize the video for row N"
- A parent slate row has `video_path=B` and its scenes are ready

Do NOT use for: Path-A (single-render) videos. Path-B where any scene is still `Generating` (stitcher refuses — fail loud). Image-only slate rows.

## Hard rules

1. **All scenes must be `Complete` before stitching.** Refuse if any scene Status != Complete.
2. **Scene order = `Scene Order` column** (1, 2, 3…). Not row order in the Sheet.
3. **Audio track is per-scene** in v1: each scene's MP3 is overlaid only across its own duration. Phase 2 may switch to a single continuous narration (one ElevenLabs call across the full script) for better intonation continuity.
4. **Video tracks use `-c copy`** (no re-encode) when scenes share codec/resolution. Faster + lossless. Re-encode only if mismatch detected.
5. **Output filename = `master_<parent_row>_<yyyymmdd>.mp4`.** Stored under `marketing/videos/<parent_row>/` in Firebase Storage (Phase 2) or local `.cache/stitched/` (v1).
6. **Brand stinger optional, opt-in.** Configured via `--stinger <path>`; if not passed, no outro.
7. **Never auto-publish.** The stitched master goes back into the parent slate row's `Result URL`; admin reviews + publishes through the standard pipeline.

## Workflow

1. Read parent slate row ID from `--parent-row N`
2. Load all scenes for that parent via `slate_io.py read-scenes --parent-row N`
3. Validate: all scenes Status=Complete + non-empty Video URL + non-empty Audio MP3 URL
4. Sort by Scene Order
5. Emit `.cache/stitch-<parent>.sh` containing:
   - `mkdir` for working dir
   - `curl -o` for each scene video + each scene audio (download from Higgsfield CDN / Firebase Storage)
   - `concat` manifest text (`file 'scene_s01.mp4'\nfile 'scene_s02.mp4'\n...`)
   - `ffmpeg -f concat -i manifest.txt -c copy concat.mp4` (video-only concat)
   - Per-scene audio concat with silence padding to match scene durations
   - `ffmpeg` mux concat.mp4 + full_audio.mp3 → master_<id>_<date>.mp4
   - Optional stinger append (if `--stinger` set)
   - Final `ls -la master*` for the operator to confirm
6. Print stitch script path + a one-line "run this" instruction
7. (Operator runs it locally; uploads master back to the parent slate row's Result URL manually OR via Phase 2 worker)

## Pre-flight checklist

- [ ] Parent slate row exists in Creative Slate and has `Type=video` + `Notes` contains `video_path=B`
- [ ] At least 2 scene rows exist for the parent
- [ ] Every scene Status=`Complete`
- [ ] Every scene has non-empty `Video URL`
- [ ] Every scene has non-empty `Audio MP3 URL` (or `--no-audio` flag passed)
- [ ] ffmpeg installed on the operator's machine (`ffmpeg -version` returns non-error)

## Common rationalizations (and the reality)

| Excuse | Reality |
|--------|---------|
| "One scene is still Generating — close enough." | NO. Stitcher refuses. Audit log gets confused with partial masters. Wait for Complete. |
| "Re-encode everything to be safe." | `-c copy` is lossless + 10x faster. Only re-encode on codec mismatch. The script detects + branches. |
| "Skip the audio padding; just concat MP3s." | Per-scene MP3 durations rarely match scene video durations exactly. Padding aligns audio with video. |
| "Inline brand stinger always." | Stinger is OPT-IN. Not every campaign needs it. Default: no outro. |
| "Just run the ffmpeg commands inline — don't write the .sh." | The .sh is the audit trail + reproducibility. Always emit it. |

## Red flags — STOP

- About to stitch with any scene Status != Complete
- About to overwrite a master.mp4 that already exists for this parent row (without --force)
- A scene's Video URL returns 404 on HEAD check
- ffmpeg not installed on operator machine
- Scenes use mismatched aspect ratios (e.g. mixed 9:16 + 16:9 across scenes — refuse, surface to user)

## Files in this skill

| Path | Purpose |
|------|---------|
| `SKILL.md` | This file |
| `scripts/build_stitch_script.py` | Reads scenes → emits `.cache/stitch-<parent>.sh` + manifest text |

## Sources

- `slate_io.py read-scenes --parent-row N` — scene rows source
- ffmpeg docs: `-f concat` demuxer, `-c copy` stream copy, audio mux with `-shortest`
- Sibling skill `kidsnovel-video-storyboard` (emits scenes this skill consumes)
- Sibling skill `kidsnovel-narration` (emits MP3 paths this skill mixes in)
