#!/usr/bin/env python3
"""Build an ffmpeg stitch script from completed Scene Storyboard rows.

Reads scene rows for a given parent slate row (from the Sheet), validates,
and emits `.cache/stitch-<parent>.sh` + `.cache/manifest-<parent>.txt`. The
operator runs the .sh locally to produce a master MP4.

Usage:
  python build_stitch_script.py emit --parent-row N [--stinger PATH] [--no-audio]
  python build_stitch_script.py selftest
"""
from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

try:
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
except AttributeError:
    pass

SCRIPT_DIR = Path(__file__).resolve().parent
SKILL_DIR = SCRIPT_DIR.parent
CACHE_DIR = SKILL_DIR / ".cache"

# Python 3.12 absolute path to slate_io.py for read-scenes
SLATE_IO = (SKILL_DIR.parent / "kidsnovel-campaign" / "scripts" / "slate_io.py").resolve()


def fetch_scenes(parent_row: int) -> list[dict]:
    """Shell out to slate_io.py read-scenes --parent-row N."""
    py = sys.executable
    out = subprocess.run(
        [py, str(SLATE_IO), "read-scenes", "--parent-row", str(parent_row)],
        capture_output=True, text=True, check=True, encoding="utf-8",
    )
    return json.loads(out.stdout)


def validate_scenes(scenes: list[dict], no_audio: bool) -> list[str]:
    """Return list of validation errors. Empty == pass."""
    errors: list[str] = []
    if not scenes:
        errors.append("no scenes found for this parent_row")
        return errors
    if len(scenes) < 2:
        errors.append(f"need >=2 scenes for stitch, got {len(scenes)}")
    statuses = {s.get("Status") for s in scenes}
    if statuses != {"Complete"}:
        bad = [s.get("Scene ID") for s in scenes if s.get("Status") != "Complete"]
        errors.append(f"scenes not Complete: {bad}")
    for s in scenes:
        sid = s.get("Scene ID", "?")
        if not s.get("Video URL"):
            errors.append(f"{sid}: empty Video URL")
        if not no_audio and not s.get("Audio MP3 URL"):
            errors.append(f"{sid}: empty Audio MP3 URL (use --no-audio to skip)")
        try:
            int(s.get("Duration (sec)", ""))
        except (TypeError, ValueError):
            errors.append(f"{sid}: invalid Duration (sec)")
    return errors


def build_script(scenes: list[dict], parent_row: int, no_audio: bool, stinger: str | None) -> dict:
    """Build the stitch script + manifest text."""
    scenes_sorted = sorted(scenes, key=lambda s: int(s.get("Scene Order", 0)))
    date = datetime.now(timezone.utc).strftime("%Y%m%d")
    work = f".cache/stitched/{parent_row}"
    master = f"master_{parent_row}_{date}.mp4"

    lines = [
        "#!/usr/bin/env bash",
        "set -euo pipefail",
        f"# kidsnovel video stitcher — parent slate row {parent_row}",
        f"# generated {datetime.now(timezone.utc).isoformat()}",
        "",
        f"WORK={work}",
        'mkdir -p "$WORK"',
        'cd "$WORK"',
        "",
        "# --- download scene videos + audios ---",
    ]

    manifest_lines: list[str] = []
    audio_inputs: list[str] = []
    total_duration = 0

    for i, s in enumerate(scenes_sorted, start=1):
        sid = s.get("Scene ID", f"s{i:02d}")
        duration = int(s.get("Duration (sec)", 0))
        total_duration += duration
        video_url = s.get("Video URL", "")
        audio_url = s.get("Audio MP3 URL", "")
        video_file = f"{sid}.mp4"
        audio_file = f"{sid}.mp3"

        lines.append(f'curl -sSL "{video_url}" -o "{video_file}"')
        if not no_audio and audio_url:
            lines.append(f'curl -sSL "{audio_url}" -o "{audio_file}"')
            audio_inputs.append(audio_file)
        manifest_lines.append(f"file '{video_file}'")

    manifest_path = f"manifest_{parent_row}.txt"

    lines += [
        "",
        "# --- write concat manifest ---",
        f'cat > {manifest_path} <<EOF',
        *manifest_lines,
        "EOF",
        "",
        "# --- concat video tracks (lossless, -c copy) ---",
        f'ffmpeg -y -f concat -safe 0 -i {manifest_path} -c copy concat.mp4',
        "",
    ]

    if not no_audio and audio_inputs:
        # Per-scene audios concat with concat demuxer (works for MP3 too)
        audio_manifest = f"audio_manifest_{parent_row}.txt"
        lines += [
            "# --- concat per-scene narration MP3s ---",
            f'cat > {audio_manifest} <<EOF',
            *[f"file '{a}'" for a in audio_inputs],
            "EOF",
            f'ffmpeg -y -f concat -safe 0 -i {audio_manifest} -c copy full_audio.mp3',
            "",
            "# --- mux video + audio (audio length governs; if shorter, -shortest trims) ---",
            f'ffmpeg -y -i concat.mp4 -i full_audio.mp3 -c:v copy -c:a aac -shortest pre_stinger.mp4',
            "",
        ]
        intermediate = "pre_stinger.mp4"
    else:
        lines.append("cp concat.mp4 pre_stinger.mp4")
        lines.append("")
        intermediate = "pre_stinger.mp4"

    if stinger:
        stinger_path = Path(stinger).resolve()
        lines += [
            "# --- append brand stinger ---",
            f'cp "{stinger_path}" stinger.mp4',
            f'cat > stinger_manifest.txt <<EOF',
            f"file '{intermediate}'",
            "file 'stinger.mp4'",
            "EOF",
            f'ffmpeg -y -f concat -safe 0 -i stinger_manifest.txt -c copy {master}',
            "",
        ]
    else:
        lines += [
            "# --- no stinger; finalize ---",
            f'mv {intermediate} {master}',
            "",
        ]

    lines += [
        "# --- show result ---",
        f'ls -la "{master}"',
        f'ffprobe -v error -show_entries format=duration -of default=noprint_wrappers=1:nokey=1 "{master}"',
        f'echo "MASTER: $PWD/{master}"',
    ]

    return {
        "script": "\n".join(lines) + "\n",
        "manifest": "\n".join(manifest_lines) + "\n",
        "master_filename": master,
        "total_duration_seconds": total_duration,
        "scene_count": len(scenes_sorted),
        "has_audio": not no_audio and bool(audio_inputs),
        "has_stinger": bool(stinger),
    }


def cmd_emit(args):
    parent_row = args.parent_row
    scenes = fetch_scenes(parent_row)
    errs = validate_scenes(scenes, no_audio=args.no_audio)
    if errs:
        sys.stderr.write("validation failed:\n" + "\n".join(f"  - {e}" for e in errs) + "\n")
        sys.exit(1)
    result = build_script(scenes, parent_row, args.no_audio, args.stinger)

    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    script_path = CACHE_DIR / f"stitch-{parent_row}.sh"
    script_path.write_text(result["script"], encoding="utf-8")

    summary = {
        "ok": True,
        "script_path": str(script_path).replace("\\", "/"),
        "master_filename": result["master_filename"],
        "total_duration_seconds": result["total_duration_seconds"],
        "scene_count": result["scene_count"],
        "has_audio": result["has_audio"],
        "has_stinger": result["has_stinger"],
        "run_with": f"bash {script_path.name}",
    }
    print(json.dumps(summary, indent=2))


# ---- self-tests ----

SCENES_FIXTURE = [
    {
        "Scene ID": "s01", "Scene Order": "1", "Duration (sec)": "4",
        "Status": "Complete",
        "Video URL": "https://cdn.example.com/s01.mp4",
        "Audio MP3 URL": "https://cdn.example.com/s01.mp3",
    },
    {
        "Scene ID": "s02", "Scene Order": "2", "Duration (sec)": "4",
        "Status": "Complete",
        "Video URL": "https://cdn.example.com/s02.mp4",
        "Audio MP3 URL": "https://cdn.example.com/s02.mp3",
    },
    {
        "Scene ID": "s03", "Scene Order": "3", "Duration (sec)": "4",
        "Status": "Complete",
        "Video URL": "https://cdn.example.com/s03.mp4",
        "Audio MP3 URL": "https://cdn.example.com/s03.mp3",
    },
]


def cmd_selftest(args):
    def ok(name, cond, hint=""):
        if cond:
            print(f"  PASS  {name}")
        else:
            sys.stderr.write(f"FAIL {name} :: {hint}\n")
            sys.exit(1)

    # validate happy path
    errs = validate_scenes(SCENES_FIXTURE, no_audio=False)
    ok("happy path validates", errs == [])

    # validate: single scene fails
    errs = validate_scenes([SCENES_FIXTURE[0]], no_audio=False)
    ok("single scene fails", any("need >=2" in e for e in errs))

    # validate: status not Complete fails
    bad = [{**s, "Status": "Generating"} for s in SCENES_FIXTURE]
    errs = validate_scenes(bad, no_audio=False)
    ok("non-complete fails", any("not Complete" in e for e in errs))

    # validate: missing Video URL fails
    bad = [{**SCENES_FIXTURE[0], "Video URL": ""}, *SCENES_FIXTURE[1:]]
    errs = validate_scenes(bad, no_audio=False)
    ok("empty Video URL fails", any("empty Video URL" in e for e in errs))

    # validate: missing audio only fails when audio required
    bad = [{**SCENES_FIXTURE[0], "Audio MP3 URL": ""}, *SCENES_FIXTURE[1:]]
    errs = validate_scenes(bad, no_audio=False)
    ok("empty MP3 URL fails when audio required", any("empty Audio MP3" in e for e in errs))
    errs2 = validate_scenes(bad, no_audio=True)
    ok("empty MP3 URL OK when --no-audio", errs2 == [])

    # build_script: scenes sorted by Scene Order
    shuffled = [SCENES_FIXTURE[2], SCENES_FIXTURE[0], SCENES_FIXTURE[1]]
    result = build_script(shuffled, parent_row=14, no_audio=False, stinger=None)
    # Manifest order should reflect Scene Order, not input order
    assert "file 's01.mp4'" in result["manifest"]
    pos_s01 = result["manifest"].index("'s01.mp4'")
    pos_s02 = result["manifest"].index("'s02.mp4'")
    pos_s03 = result["manifest"].index("'s03.mp4'")
    ok("manifest sorted by Scene Order", pos_s01 < pos_s02 < pos_s03)

    # build_script: total duration
    ok("total duration sums", result["total_duration_seconds"] == 12)

    # build_script: master filename
    ok("master filename includes parent row", "master_14_" in result["master_filename"])
    ok("master filename has .mp4", result["master_filename"].endswith(".mp4"))

    # build_script: with audio path included
    ok("audio inputs included by default", result["has_audio"] is True)
    ok("script references audio manifest",
       "audio_manifest_14.txt" in result["script"])
    ok("script muxes audio",
       "-c:a aac" in result["script"])

    # build_script: --no-audio strips audio mux
    no_audio_result = build_script(SCENES_FIXTURE, parent_row=14, no_audio=True, stinger=None)
    ok("--no-audio strips audio_manifest",
       "audio_manifest_14.txt" not in no_audio_result["script"])
    ok("--no-audio strips mux step",
       "-c:a aac" not in no_audio_result["script"])
    ok("--no-audio has_audio false",
       no_audio_result["has_audio"] is False)

    # build_script: stinger path appended
    s = build_script(SCENES_FIXTURE, parent_row=14, no_audio=False, stinger="C:/some/path/stinger.mp4")
    ok("stinger appended", "stinger.mp4" in s["script"])
    ok("stinger_manifest emitted", "stinger_manifest.txt" in s["script"])
    ok("has_stinger true", s["has_stinger"] is True)

    # build_script: env var safety — no hardcoded API keys
    ok("no API keys in script",
       "ELEVENLABS_API_KEY" not in result["script"]
       and "HIGGSFIELD" not in result["script"])

    print("video-stitcher self-tests PASS")


def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    p_e = sub.add_parser("emit")
    p_e.add_argument("--parent-row", type=int, required=True)
    p_e.add_argument("--stinger", help="optional path to brand stinger MP4 to append")
    p_e.add_argument("--no-audio", action="store_true",
                     help="skip narration MP3 mux (video-only stitch)")
    sub.add_parser("selftest")
    args = ap.parse_args()
    {"emit": cmd_emit, "selftest": cmd_selftest}[args.cmd](args)


if __name__ == "__main__":
    main()
