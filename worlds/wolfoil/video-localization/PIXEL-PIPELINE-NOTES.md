# Retired route: pixel-pipeline notes (archive)

The pixel pipeline edited the finished MP4s — erasing English text and
reconstructing the background underneath. It produced the first accepted
pilots, but the client's persistent complaint (a soft band where the old text
had been, visible when the background moves) is **inherent** to it: the true
background behind baked-in text does not exist in the master. Superseded on
2026-08-04 by the AE template route, which never touches the background.

Kept because the measurements and failure modes cost real time to learn.

## Scripts (still present, not in production)
`scripts/render_champion_nl.py --lang nl|es|ru` · `scripts/render_wolf_nl.py`
Need `SCRATCH` env pointing at a scratchpad (timing2.json) or they exit.
Correct startup print is `plates: NOT FOUND (per-frame fallback)`.
`plates_ABANDONED/` + `build_plates.py` = temporal-donor experiment the client
rejected (EN text ghosts + square tile seams). **Do not re-enable.**

## Rules learned (each came from a client complaint)
1. **Remove EN glow by inversion, not dilation**: observed = true×(1−g) →
   true = observed/(1−g) (`deglow_clean`); inpaint only thin stroke cores
   (soft alpha > 0.10, grow ~6 — must catch anti-aliased edges or faint ghost
   words survive). Wide-dilation fill smudges moving backgrounds.
2. Replacement text bakes a **measured glow per element** (`add_glow`):
   Champion title+body and Wolf title+bullets have glow; Wolf badge+menu have
   NONE (baking one reads as a "dark shade behind the text").
3. **Never upscale** rendered text; render native per phase, downscale only.
   All text 2× supersampled, LANCZOS-downscaled.
4. **Match the master's measured AA edge ramp** per element (`soften_edges`):
   Champion title 2.0px / body 1.0px; Wolf menu 4.4px, rest ~0.6px.
   Max-sharpness glyphs stair-step when players scale the video.
5. **Motion is eased, never linear** — table the FULL per-frame trajectory
   (position AND scale); Wolf title f94-105 is the reference case. Micro y-blur
   (L=vel/30) during fast moves matches the master.
6. Timing/paths come from **measurement** (template correlation, per-frame
   alpha curves), never estimation.
7. PIL `font.getbbox()` lies about left bearing — position by measured rendered
   ink (`probe_ink`), or text lands right of the master's alignment.
8. Translated copy is **reflowed** into the measured box (`balance_lines`,
   Champion budget x252..1430); translators' line breaks are only a fallback.

## What transferred to the AE route
Encoder settings, "verify motion sequences, not spot frames", and
"confirm canonical copy before localizing" — all three live in `CLAUDE.md`.
