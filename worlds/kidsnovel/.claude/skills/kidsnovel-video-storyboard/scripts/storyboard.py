#!/usr/bin/env python3
"""Decompose a Path-B kidsnovel video slate row into N scene rows.

Usage:
  python storyboard.py decompose < slate_row.json > scenes.json
  python storyboard.py selftest

Pipe `scenes.json` into `slate_io.py append-scenes` to land them in the
Scene Storyboard tab.
"""
from __future__ import annotations

import argparse
import json
import re
import sys

# Windows console defaults to cp1252; force UTF-8 for stdout so emojis / arrows
# in test names + Dutch text (Élke, é) don't crash the script on print().
try:
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
except AttributeError:
    pass  # older Python; ignore


# ---- vocab / rules (loaded from references/*.md conceptually; inlined here) ----

CAMERA_MOTIONS = [
    "static", "slow_push", "slow_pull",
    "pan_left", "pan_right", "tilt_up", "tilt_down",
    "dolly_in", "dolly_out", "tracking",
    "handheld_ugc", "crane_up", "whip_pan",
]

CAMERA_PHRASE = {
    "static":       "locked-off camera, no motion",
    "slow_push":    "slow smooth zoom in, ~35mm equivalent crop",
    "slow_pull":    "slow smooth zoom out, reveal",
    "pan_left":     "tripod pan from right to left",
    "pan_right":    "tripod pan from left to right",
    "tilt_up":      "vertical tilt up, base to top",
    "tilt_down":    "vertical tilt down, top to base",
    "dolly_in":     "physical dolly forward with parallax",
    "dolly_out":    "physical dolly backward with parallax",
    "tracking":     "camera tracks subject sideways, maintaining frame",
    "handheld_ugc": "slight handheld wobble, native phone-shot feel",
    "crane_up":     "rising crane move, low to high angle",
    "whip_pan":     "rapid horizontal pan with motion blur, scene transition",
}

PURPOSE_CAMERA_DEFAULTS = {
    "open":    ["slow_push", "slow_pull", "dolly_in"],
    "build":   ["static", "tracking", "tilt_down", "pan_right"],
    "reveal":  ["dolly_in", "slow_push", "crane_up"],
    "close":   ["slow_pull", "crane_up", "static"],
}

PURPOSE_VIDEO_MODEL = {
    "open":   "cinematic_studio_video_v2",
    "build":  "seedance_2_0",
    "reveal": "seedance_2_0",  # logo on keyframe; seedance preserves image seed best
    "close":  "cinematic_studio_video_v2",
}

DEFAULT_LIGHTING = (
    "warm motivated lamp from upper-left as key, cool window backlight as rim, "
    "soft fill, golden hour wash"
)

DEFAULT_STYLE = (
    "warm whimsical children's-publishing aesthetic inspired by Wonderbly + Hooray Heroes, "
    "soft pastels, no neon, no oversaturated colors"
)

NEGATIVE = (
    "neon, oversaturated, 3D plastic look, real identifiable children, harsh shadows, "
    "hallucinated kidsnovel wordmark, generic stock-photo feel, "
    "hyperrealistic illustrations on the app screen"
)

MAX_NARRATION_WPS = 2.5
MAX_LOGO_SCENES = 2
MIN_SCENES = 2
MAX_SCENES = 6


# ---- helpers ----

def _parse_target_duration(notes: str) -> int:
    """Pull target_duration=N from the Notes column; default 12."""
    m = re.search(r"target_duration=(\d+)", notes or "")
    return int(m.group(1)) if m else 12


def _parse_include_logo(notes: str) -> bool:
    m = re.search(r"include_logo=(true|false)", (notes or "").lower())
    return m.group(1) == "true" if m else True


def _split_narration(hook: str, ost: str, scene_count: int, scene_durations: list[int]) -> list[str]:
    """Distribute hook + OST across N scenes. Cap at MAX_NARRATION_WPS per scene."""
    # combine hook + OST as the spoken script; split on sentence boundaries
    text = " ".join([s for s in [hook, ost] if s]).strip()
    if not text:
        return [""] * scene_count
    sentences = re.split(r"(?<=[.!?])\s+", text)
    sentences = [s.strip() for s in sentences if s.strip()]
    # if fewer sentences than scenes, leave later scenes silent or with brand line
    out = [""] * scene_count
    for i, s in enumerate(sentences[:scene_count]):
        out[i] = s
    # cap each to MAX_NARRATION_WPS × duration
    for i in range(scene_count):
        max_words = int(MAX_NARRATION_WPS * scene_durations[i])
        words = out[i].split()
        if len(words) > max_words:
            out[i] = " ".join(words[:max_words]).rstrip(",.!?") + "."
    return out


def _purposes(scene_count: int) -> list[str]:
    """Tag each scene with its purpose by position."""
    if scene_count == 2:
        return ["open", "close"]
    out = ["open"]
    middle = scene_count - 2
    if middle >= 1:
        # second-to-last is the reveal beat
        out += ["build"] * (middle - 1) + ["reveal"]
    out += ["close"]
    return out


def _camera_with_variety(purposes: list[str]) -> list[str]:
    """Pick camera motion per scene with the variety rule (no 3+ adjacent same)."""
    out: list[str] = []
    for i, p in enumerate(purposes):
        defaults = PURPOSE_CAMERA_DEFAULTS[p]
        pick = defaults[0]
        # variety rule: if same as prior two, advance to next default
        if len(out) >= 2 and out[-1] == pick and out[-2] == pick:
            for cand in defaults[1:] + ["static", "tracking", "slow_pull"]:
                if cand != pick:
                    pick = cand
                    break
        out.append(pick)
    return out


def _logo_in_scene(scene_index: int, scene_count: int, include_logo: bool) -> bool:
    """Logo in opener + closer only — at most MAX_LOGO_SCENES."""
    if not include_logo:
        return False
    return scene_index == 0 or scene_index == scene_count - 1


def _durations(target: int, scene_count: int) -> list[int]:
    """Distribute target seconds across N scenes, integer seconds, sum == target."""
    base = target // scene_count
    rem = target - base * scene_count
    out = [base] * scene_count
    for i in range(rem):
        out[i] += 1
    return out


def _clamp_scene_count(target: int) -> int:
    raw = round(target / 4)
    if raw < MIN_SCENES:
        return MIN_SCENES
    if raw > MAX_SCENES:
        return MAX_SCENES
    return raw


# ---- core ----

def decompose(slate_row: dict) -> list[dict]:
    target = _parse_target_duration(slate_row.get("Notes", ""))
    include_logo = _parse_include_logo(slate_row.get("Notes", ""))
    scene_count = _clamp_scene_count(target)
    durations = _durations(target, scene_count)
    purposes = _purposes(scene_count)
    cameras = _camera_with_variety(purposes)
    narrations = _split_narration(
        slate_row.get("Hook Line (first 1.5s)", ""),
        slate_row.get("On-Screen Text", ""),
        scene_count, durations,
    )

    aspect = slate_row.get("Aspect", "9:16")
    parent_row = slate_row.get("_row")
    concept = slate_row.get("Concept / Visual", "")
    angle = slate_row.get("Angle", "")
    reference_media = slate_row.get("Reference Media", "")
    audience_slug = slate_row.get("_audience_slug", "engaged-parent")

    scenes = []
    for i in range(scene_count):
        purpose = purposes[i]
        camera = cameras[i]
        camera_phrase = CAMERA_PHRASE[camera]
        duration = durations[i]
        narration = narrations[i]
        logo_in = _logo_in_scene(i, scene_count, include_logo)

        # subject + action derived from parent concept (first sentence usually the subject sketch)
        subject = (concept.split(".")[0] or "kidsnovel subject").strip()
        if purpose == "open":
            action = "establishing posture, looks toward the focus point, breath of motion"
        elif purpose == "build":
            action = "natural progression of the moment, subtle interaction with the iPad/book"
        elif purpose == "reveal":
            action = "looks at the kidsnovel app on the iPad, smiles when the name appears on the cover"
        else:  # close
            action = "warm closing beat, soft glance up, brand mark settles into frame"

        environment = "warm Vlaamse woonkamer (Belgian living room) at evening hour, lavender cushion + soft pastels"

        # Keyframe image prompt (gpt_image_2 will handle it; brand-overlay block per kidsnovel-asset)
        keyframe_prompt = (
            f"{subject} in {environment}. {action}. "
            f"Aspect {aspect}, vertical composition with safe zones respected. "
            f"Style: {DEFAULT_STYLE}. Brand colors only: pastel blue #b3d5f6, soft yellow #fbf2a6, "
            f"lavender #e2ddf7, warm orange #da805a, deep green #64754c. "
            + ("Real kidsnovel logo PNG provided as media reference — place verbatim, do not recreate. "
               if logo_in else "")
            + f"Negative: {NEGATIVE}"
        )

        # Video prompt JSON (Veo-friendly + Seedance-flatten-able downstream)
        video_prompt_json = {
            "subject": subject,
            "scene": environment,
            "action": action,
            "camera": {
                "motion": camera,
                "phrase": camera_phrase,
                "framing": "medium close-up, 35mm" if purpose == "reveal" else "medium",
                "angle": "eye-level",
            },
            "lighting": DEFAULT_LIGHTING,
            "style": DEFAULT_STYLE,
            "duration_seconds": duration,
            "negative": NEGATIVE,
        }

        # ElevenLabs config (defaults — kidsnovel-narration will refine via delivery notes)
        audio_tags = "[whispers]" in narration or "[soft]" in narration
        eleven_model = "eleven_v3" if audio_tags else "eleven_multilingual_v2"
        voice_settings = {
            "stability": 0.4,
            "similarity_boost": 0.75,
            "style": 0.4,
            "use_speaker_boost": True,
        }

        delivery_notes = "warm, bedtime-soft, slow pace"
        if purpose == "reveal":
            delivery_notes = "intimate, confiding, hushed — whisper the brand mention if present"
        elif purpose == "close":
            delivery_notes = "warm, gentle landing, slightly slower"

        # Determine references: logo media + any user-supplied refs
        ref_media = []
        if logo_in and reference_media:
            # reference_media is csv of UUIDs/URLs — pass first one (logo) when logo_in
            ref_media = [r.strip() for r in str(reference_media).split(",") if r.strip()][:1]

        scenes.append({
            "Parent Slate Row":      str(parent_row),
            "Scene ID":              f"s{i+1:02d}",
            "Scene Order":           str(i + 1),
            "Duration (sec)":        str(duration),
            "Subject":               subject,
            "Action":                action,
            "Environment":           environment,
            "Camera Motion":         camera,
            "Lighting":              DEFAULT_LIGHTING,
            "Style Notes":           DEFAULT_STYLE,
            "Keyframe Image Prompt": keyframe_prompt,
            "Keyframe Image URL":    "",
            "Keyframe Image Job ID": "",
            "Video Model":           PURPOSE_VIDEO_MODEL[purpose],
            "Video Prompt JSON":     json.dumps(video_prompt_json, ensure_ascii=False),
            "Video URL":             "",
            "Video Job ID":          "",
            "Narration Text":        narration,
            "ElevenLabs Voice ID":   "",  # filled by kidsnovel-narration from campaign config
            "ElevenLabs Model ID":   eleven_model,
            "Voice Settings JSON":   json.dumps(voice_settings),
            "Delivery Notes":        delivery_notes,
            "Audio MP3 URL":         "",
            "Status":                "Pending",
            "Cost (credits)":        "",
            "Notes":                 f"purpose={purpose}; logo_in_frame={logo_in}; refs={ref_media}",
        })

    return scenes


# ---- CLI ----

def cmd_decompose(args):
    raw = sys.stdin.read().strip()
    if not raw:
        sys.stderr.write("decompose expects slate row JSON on stdin.\n")
        sys.exit(1)
    row = json.loads(raw)
    scenes = decompose(row)
    print(json.dumps(scenes, indent=2, ensure_ascii=False))


# ---- self-tests ----

SAMPLE_ROW = {
    "_row": 14,
    "Priority": "P0",
    "Product": "kidsnovel.com (homepage launch)",
    "Angle": "Daily ritual + passion",
    "Concept / Visual": "5j jongetje in voetbaltenue op de zetel met iPad, kidsnovel app open, naam op cover",
    "Hook Line (first 1.5s)": "Pak jouw kleine erbij, en laat de magie beginnen.",
    "On-Screen Text": "Élke avond een nieuw verhaal, helemaal over jullie.",
    "Aspect": "9:16",
    "Type": "video",
    "Notes": "video_path=B; target_duration=16; include_logo=true",
    "Reference Media": "1a1b1e16-8eed-4075-97ac-eb114e552a21",
}


def cmd_selftest(args):
    def assert_eq(name, got, want):
        if got != want:
            sys.stderr.write(f"FAIL {name}: got {got!r}, want {want!r}\n")
            sys.exit(1)
        print(f"  PASS  {name}")

    def assert_true(name, cond, hint=""):
        if not cond:
            sys.stderr.write(f"FAIL {name} :: {hint}\n")
            sys.exit(1)
        print(f"  PASS  {name}")

    # 1. 16s target → 4 scenes of 4s each
    scenes = decompose(SAMPLE_ROW)
    assert_eq("16s → 4 scenes", len(scenes), 4)
    assert_eq("sum durations == 16", sum(int(s["Duration (sec)"]) for s in scenes), 16)

    # 2. logo in-frame: at most 2 scenes (opener + closer)
    logo_scenes = [s for s in scenes if "logo_in_frame=True" in s["Notes"]]
    assert_eq("logo in opener+closer only", len(logo_scenes), 2)
    assert_eq("logo on first scene", "logo_in_frame=True" in scenes[0]["Notes"], True)
    assert_eq("logo on last scene", "logo_in_frame=True" in scenes[-1]["Notes"], True)

    # 3. camera motion varies between adjacent scenes (variety rule)
    cams = [s["Camera Motion"] for s in scenes]
    for i in range(len(cams) - 2):
        assert_true(
            f"variety rule scene {i}..{i+2}",
            not (cams[i] == cams[i+1] == cams[i+2]),
            f"got 3 adjacent {cams[i]}",
        )

    # 4. narration cap = 2.5 wps × scene seconds
    for s in scenes:
        words = len(s["Narration Text"].split())
        cap = int(MAX_NARRATION_WPS * int(s["Duration (sec)"]))
        assert_true(
            f"scene {s['Scene ID']} narration ≤ {cap} words",
            words <= cap, f"got {words}",
        )

    # 5. every scene has lighting + negative + duration
    for s in scenes:
        vp = json.loads(s["Video Prompt JSON"])
        assert_true(f"{s['Scene ID']} lighting", bool(vp.get("lighting")))
        assert_true(f"{s['Scene ID']} negative", bool(vp.get("negative")))
        assert_true(f"{s['Scene ID']} duration_seconds", isinstance(vp.get("duration_seconds"), int))

    # 6. clamp: target=4 → MIN_SCENES=2
    short = {**SAMPLE_ROW, "Notes": "target_duration=4"}
    s2 = decompose(short)
    assert_eq("4s clamps to MIN_SCENES=2", len(s2), 2)

    # 7. clamp: target=40 → MAX_SCENES=6
    long = {**SAMPLE_ROW, "Notes": "target_duration=40"}
    s40 = decompose(long)
    assert_eq("40s clamps to MAX_SCENES=6", len(s40), 6)

    # 8. include_logo=false → 0 logo scenes
    no_logo = {**SAMPLE_ROW, "Notes": "target_duration=12; include_logo=false"}
    sn = decompose(no_logo)
    logo_in_sn = [s for s in sn if "logo_in_frame=True" in s["Notes"]]
    assert_eq("include_logo=false → 0 logo scenes", len(logo_in_sn), 0)

    # 9. video model picks per purpose
    purposes_count = {p: sum(1 for s in scenes if f"purpose={p}" in s["Notes"]) for p in ("open", "build", "reveal", "close")}
    assert_eq("4-scene structure has 1 open", purposes_count["open"], 1)
    assert_eq("4-scene structure has 1 close", purposes_count["close"], 1)
    assert_eq("4-scene structure has 1 reveal", purposes_count["reveal"], 1)

    print("storyboard self-tests PASS")


def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("decompose")
    sub.add_parser("selftest")
    args = ap.parse_args()
    {"decompose": cmd_decompose, "selftest": cmd_selftest}[args.cmd](args)


if __name__ == "__main__":
    main()
