#!/usr/bin/env python3
"""Emit an ElevenLabs TTS request + curl command for a Scene Storyboard row.

The skill is operator-driven in v1: this script writes a request JSON to
`.cache/scene_<id>_request.json` and prints the curl command. Operator runs the
curl manually with `ELEVENLABS_API_KEY` in their shell env.

Usage:
  python synthesize.py emit --campaign-config <path> < scene_row.json
  python synthesize.py selftest
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

try:
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
except AttributeError:
    pass

SCRIPT_DIR = Path(__file__).resolve().parent
SKILL_DIR = SCRIPT_DIR.parent
CACHE_DIR = SKILL_DIR / ".cache"

# Defaults (kidsnovel anchor)
DEFAULT_SETTINGS = {
    "stability": 0.4,
    "similarity_boost": 0.75,
    "style": 0.4,
    "use_speaker_boost": True,
}

# Delivery-notes keyword → overrides. Last match wins.
KEYWORD_OVERRIDES = [
    (["warm", "bedtime", "soft", "slow", "intimate"], {"stability": 0.4, "style": 0.4}),
    (["confiding", "hushed", "whisper"],              {"stability": 0.5, "style": 0.5}),
    (["energetic", "excited", "upbeat", "punchy"],    {"stability": 0.3, "style": 0.6}),
    (["calm", "narrator", "professional", "tv-spot", "tv spot"], {"stability": 0.7, "style": 0.2}),
    (["gentle landing", "closing", "soft close"],     {"stability": 0.5, "style": 0.3}),
    (["playful", "wonder"],                           {"stability": 0.4, "style": 0.5}),
]

AUDIO_TAG_RE = re.compile(r"\[[a-zA-Z _]+\]")
DEFAULT_OUTPUT_FORMAT = "mp3_44100_128"


def pick_model(narration_text: str) -> str:
    """eleven_v3 if any [audio_tag] in text; else eleven_multilingual_v2."""
    if AUDIO_TAG_RE.search(narration_text or ""):
        return "eleven_v3"
    return "eleven_multilingual_v2"


def resolve_settings(delivery_notes: str) -> dict:
    """Map delivery notes keywords → voice_settings overrides on top of defaults."""
    settings = dict(DEFAULT_SETTINGS)
    notes_low = (delivery_notes or "").lower()
    for keywords, overrides in KEYWORD_OVERRIDES:
        if any(kw in notes_low for kw in keywords):
            settings.update(overrides)
    # clamp
    settings["stability"] = max(0.3, min(0.8, settings["stability"]))
    settings["style"] = max(0.0, min(0.7, settings["style"]))
    return settings


def build_request(scene_row: dict, voice_id: str) -> dict:
    """Build the ElevenLabs request payload + curl command."""
    text = (scene_row.get("Narration Text") or "").strip()
    if not text:
        raise ValueError("scene row has empty Narration Text")
    model = pick_model(text)
    settings = resolve_settings(scene_row.get("Delivery Notes", ""))

    has_tags = bool(AUDIO_TAG_RE.search(text))
    if has_tags and model != "eleven_v3":
        # shouldn't happen given pick_model, but defensive
        raise ValueError("audio tags present but model is not eleven_v3")

    request_body = {
        "text": text,
        "model_id": model,
        "voice_settings": settings,
    }

    scene_id = scene_row.get("Scene ID", "scene")
    cache_file = CACHE_DIR / f"{scene_id}_request.json"
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    cache_file.write_text(json.dumps(request_body, ensure_ascii=False, indent=2))

    curl = (
        f"curl -X POST "
        f"\"https://api.elevenlabs.io/v1/text-to-speech/{voice_id}?output_format={DEFAULT_OUTPUT_FORMAT}\" "
        f"-H \"xi-api-key: ${{ELEVENLABS_API_KEY}}\" "
        f"-H \"Content-Type: application/json\" "
        f"-d @{cache_file} "
        f"-o {scene_id}.mp3"
    )

    return {
        "scene_id": scene_id,
        "voice_id": voice_id,
        "model_id": model,
        "voice_settings": settings,
        "audio_tags_detected": has_tags,
        "output_format": DEFAULT_OUTPUT_FORMAT,
        "request_path": str(cache_file).replace("\\", "/"),
        "curl": curl,
    }


def cmd_emit(args):
    raw = sys.stdin.read().strip()
    if not raw:
        sys.stderr.write("emit expects scene row JSON on stdin.\n")
        sys.exit(1)
    scene_row = json.loads(raw)

    # Voice ID resolution: prefer flag, fall back to campaign config
    voice_id = args.voice_id
    if not voice_id:
        cfg_path = Path(args.campaign_config) if args.campaign_config else None
        if not cfg_path or not cfg_path.exists():
            sys.stderr.write(
                "no voice_id provided and no campaign config readable. "
                "Pass --voice-id or --campaign-config.\n"
            )
            sys.exit(1)
        cfg = json.loads(cfg_path.read_text())
        voice_id = cfg.get("elevenlabs_voice_id")
        if not voice_id:
            sys.stderr.write(
                f"campaign config at {cfg_path} has no 'elevenlabs_voice_id'.\n"
            )
            sys.exit(1)

    result = build_request(scene_row, voice_id)
    print(json.dumps(result, indent=2, ensure_ascii=False))


# ---- self-tests ----

def cmd_selftest(args):
    def ok(name, cond, hint=""):
        if cond:
            print(f"  PASS  {name}")
        else:
            sys.stderr.write(f"FAIL {name} :: {hint}\n")
            sys.exit(1)

    # model picker
    ok("plain text → multilingual_v2",
       pick_model("Élke avond een nieuw verhaal.") == "eleven_multilingual_v2")
    ok("text with [whispers] → eleven_v3",
       pick_model("[whispers] Voor jouw kindje.") == "eleven_v3")
    ok("text with [soft] → eleven_v3",
       pick_model("[soft] Hi there.") == "eleven_v3")

    # settings resolver
    s = resolve_settings("warm, bedtime-soft, slow pace")
    ok("warm → stability 0.4", s["stability"] == 0.4)
    ok("warm → style 0.4", s["style"] == 0.4)

    s = resolve_settings("intimate, confiding, hushed — whisper the brand mention")
    ok("hushed → stability 0.5", s["stability"] == 0.5)
    ok("hushed → style 0.5", s["style"] == 0.5)

    s = resolve_settings("calm, narrator, professional TV-spot read")
    ok("tv-spot → stability 0.7", s["stability"] == 0.7)
    ok("tv-spot → style 0.2", s["style"] == 0.2)

    s = resolve_settings("punchy energetic")
    ok("punchy → stability 0.3", s["stability"] == 0.3)
    ok("punchy → style 0.6", s["style"] == 0.6)

    # clamp
    s = resolve_settings("")  # no keywords — defaults
    ok("default settings stability 0.4", s["stability"] == 0.4)

    # build_request
    scene = {
        "Scene ID": "s02",
        "Narration Text": "[soft] Voor jouw kindje. Élke avond opnieuw.",
        "Delivery Notes": "warm, bedtime-soft, slow pace",
    }
    req = build_request(scene, voice_id="TEST_VOICE_ID")
    ok("emit picks eleven_v3 when tags present", req["model_id"] == "eleven_v3")
    ok("emit applies warm overrides", req["voice_settings"]["stability"] == 0.4)
    ok("audio_tags_detected = True", req["audio_tags_detected"] is True)
    ok("curl uses env var placeholder, not literal key",
       "${ELEVENLABS_API_KEY}" in req["curl"])
    ok("curl includes scene id", "s02" in req["curl"])
    ok("output_format set", req["output_format"] == DEFAULT_OUTPUT_FORMAT)
    ok("request file written",
       Path(req["request_path"]).exists())

    # empty text → error
    try:
        build_request({"Scene ID": "s99", "Narration Text": "", "Delivery Notes": ""}, "x")
        ok("empty text raises", False, "did not raise")
    except ValueError as e:
        ok("empty text raises", "empty Narration Text" in str(e))

    # cleanup the test cache file
    test_cache = SKILL_DIR / ".cache" / "s02_request.json"
    if test_cache.exists():
        test_cache.unlink()
    test_cache2 = SKILL_DIR / ".cache" / "scene_request.json"
    if test_cache2.exists():
        test_cache2.unlink()

    print("kidsnovel-narration self-tests PASS")


def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    p_e = sub.add_parser("emit")
    p_e.add_argument("--campaign-config")
    p_e.add_argument("--voice-id")
    sub.add_parser("selftest")
    args = ap.parse_args()
    {"emit": cmd_emit, "selftest": cmd_selftest}[args.cmd](args)


if __name__ == "__main__":
    main()
