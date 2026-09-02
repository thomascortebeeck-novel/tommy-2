#!/usr/bin/env python3
"""One-time: upload kidsnovel logo PNGs to Higgsfield, cache the UUIDs.

Shells out to the `higgsfield` CLI (`upload create <file>`), which performs the
presigned PUT + confirm in one step and returns the media UUID. The CLI is
authenticated to the paid Higgsfield account — we deliberately do NOT use the
Higgsfield MCP tools, which are bound to a separate free account. Cached UUIDs
live in .brand-cache.json next to this script's parent (SKILL_DIR).

This script is meant to be re-runnable. If a logo's UUID is already cached and
its source file hasn't changed (size + mtime match), it's skipped.

Usage:
  python upload_brand_assets.py [--force] [--include color,white,black]
"""
from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
SKILL_DIR = SCRIPT_DIR.parent
CACHE_PATH = SKILL_DIR / ".brand-cache.json"
PROJECT_ROOT = SKILL_DIR.parent.parent.parent  # .claude/skills/<x> → project root

LOGO_SOURCES = {
    "logo_color": PROJECT_ROOT / "src/assets/logos/Logopackage/RGB/color/Kidsnovel_C_RGB.png",
    "logo_white": PROJECT_ROOT / "src/assets/logos/Logopackage/RGB/white/Kidsnovel_W_RGB.png",
    "logo_black": PROJECT_ROOT / "src/assets/logos/Logopackage/RGB/black/Kidsnovel_B_RGB.png",
}


def load_cache() -> dict:
    if CACHE_PATH.exists():
        try:
            return json.loads(CACHE_PATH.read_text())
        except json.JSONDecodeError:
            pass
    return {}


def save_cache(cache: dict) -> None:
    CACHE_PATH.write_text(json.dumps(cache, indent=2, sort_keys=True))


def file_signature(path: Path) -> str:
    st = path.stat()
    return f"{st.st_size}:{int(st.st_mtime)}"


def need_upload(cache: dict, key: str, src: Path) -> bool:
    entry = cache.get(key)
    if not entry:
        return True
    if entry.get("source_signature") != file_signature(src):
        return True
    return False


def gcloud_token_for_higgsfield() -> str | None:
    """We don't actually need this — Higgsfield CLI manages its own token.
    Kept as a no-op placeholder for future hybrid auth."""
    return None


def run_hf(args: list[str]) -> dict:
    """Run higgsfield CLI with --json and parse stdout."""
    hf = shutil.which("higgsfield") or shutil.which("hf") or "higgsfield"
    full = [hf, *args, "--json"]
    result = subprocess.run(full, check=True, capture_output=True, text=True)
    raw = result.stdout.strip()
    if not raw:
        return {}
    # The CLI pretty-prints a single JSON object/array spanning multiple lines —
    # parse the whole payload first.
    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        pass
    # Fallback: JSONL / progress stream — take the last parsable line.
    last_obj = {}
    for line in raw.splitlines():
        line = line.strip()
        if not line:
            continue
        try:
            last_obj = json.loads(line)
        except json.JSONDecodeError:
            continue
    return last_obj


def upload_one(src: Path) -> str:
    """Returns the confirmed media UUID."""
    if not src.exists():
        raise FileNotFoundError(f"Source missing: {src}")
    sys.stderr.write(f"  uploading {src.name} ({src.stat().st_size} bytes)...\n")
    result = run_hf(["upload", "create", str(src)])
    # The Higgsfield CLI's `upload create` performs presigned PUT + confirm in
    # one step and returns the upload ID.
    media_id = result.get("id") or result.get("upload_id") or result.get("uuid")
    if not media_id:
        raise RuntimeError(f"Upload returned no id: {result}")
    return media_id


def main() -> int:
    ap = argparse.ArgumentParser(prog="upload_brand_assets")
    ap.add_argument("--force", action="store_true",
                    help="Re-upload even if cached")
    ap.add_argument("--include", default="color,white,black",
                    help="Comma list of variants to upload (color,white,black)")
    args = ap.parse_args()

    wanted = {f"logo_{v.strip()}" for v in args.include.split(",") if v.strip()}
    cache = load_cache()

    for key, src in LOGO_SOURCES.items():
        if key not in wanted:
            continue
        if not args.force and not need_upload(cache, key, src):
            sys.stderr.write(f"  {key}: cache hit ({cache[key].get('media_id')})\n")
            continue
        try:
            media_id = upload_one(src)
        except FileNotFoundError as e:
            sys.stderr.write(f"  {key}: SKIP — {e}\n")
            continue
        except subprocess.CalledProcessError as e:
            sys.stderr.write(
                f"  {key}: upload failed.\n"
                f"  cmd: {e.cmd}\n"
                f"  stderr: {e.stderr[:500]}\n"
                f"NOTE: if this is run from inside a sandboxed shell that blocks "
                f"node spawn, run it from a regular PowerShell where `higgsfield` "
                f"is on PATH. Verify auth first with `higgsfield account status` "
                f"(must be the paid account). Do NOT fall back to the Higgsfield "
                f"MCP — it is bound to a separate free account.\n"
            )
            continue
        cache[key] = {
            "media_id": media_id,
            "source": str(src.relative_to(PROJECT_ROOT)).replace("\\", "/"),
            "source_signature": file_signature(src),
            "uploaded_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        }
        save_cache(cache)
        sys.stderr.write(f"  {key}: uploaded → {media_id}\n")

    print(json.dumps({"ok": True, "cache": cache}, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
