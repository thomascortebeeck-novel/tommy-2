#!/usr/bin/env python3
"""Read / write / validate / patch .meta-config.json for kidsnovel-meta-publish.

The Claude session populates the config (via Meta MCP discovery + user prompts)
and pipes JSON into this script. Subsequent runs just read it.

Usage:
  python meta_config.py read                         # print current config (or {"exists": false})
  python meta_config.py write < new-config.json      # replace whole file
  python meta_config.py patch < partial.json         # shallow-merge into existing
  python meta_config.py validate                     # check required identity fields
  python meta_config.py validate --bootstrapped      # additionally require campaign_id+ad_set_id
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
SKILL_DIR = SCRIPT_DIR.parent
CONFIG_PATH = SKILL_DIR / ".meta-config.json"

REQUIRED_IDENTITY = [
    "ad_account_id", "page_id",
    "default_objective", "default_optimization_goal",
    "default_billing_event", "campaign_daily_budget_cents",
    "default_targeting",
]
REQUIRED_BOOTSTRAPPED = ["campaign_id", "ad_set_id"]


def _load() -> dict:
    if not CONFIG_PATH.exists():
        return {}
    return json.loads(CONFIG_PATH.read_text())


def _save(cfg: dict) -> None:
    CONFIG_PATH.write_text(json.dumps(cfg, indent=2, sort_keys=True))


def cmd_read(args):
    if not CONFIG_PATH.exists():
        print(json.dumps({"exists": False}))
        return
    print(CONFIG_PATH.read_text())


def cmd_write(args):
    raw = sys.stdin.read().strip()
    cfg = json.loads(raw) if raw else {}
    _save(cfg)
    print(json.dumps({"ok": True, "path": str(CONFIG_PATH)}))


def cmd_patch(args):
    raw = sys.stdin.read().strip()
    if not raw:
        print(json.dumps({"ok": False, "error": "empty stdin"}))
        sys.exit(1)
    patch = json.loads(raw)
    if not isinstance(patch, dict):
        print(json.dumps({"ok": False, "error": "patch must be a JSON object"}))
        sys.exit(1)
    cfg = _load()
    cfg.update(patch)
    _save(cfg)
    print(json.dumps({"ok": True, "merged_keys": list(patch.keys())}))


def cmd_validate(args):
    if not CONFIG_PATH.exists():
        print(json.dumps({"valid": False, "missing": ["<config file does not exist>"]}))
        sys.exit(1)
    cfg = _load()
    required = list(REQUIRED_IDENTITY)
    if args.bootstrapped:
        required += REQUIRED_BOOTSTRAPPED
    missing = [k for k in required if k not in cfg or cfg[k] in (None, "", [])]
    if missing:
        print(json.dumps({"valid": False, "missing": missing}))
        sys.exit(1)
    print(json.dumps({"valid": True}))


def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("read")
    sub.add_parser("write")
    sub.add_parser("patch")
    p_v = sub.add_parser("validate")
    p_v.add_argument("--bootstrapped", action="store_true",
                     help="also require campaign_id + ad_set_id (post-bootstrap)")
    args = ap.parse_args()
    {"read": cmd_read, "write": cmd_write, "patch": cmd_patch, "validate": cmd_validate}[args.cmd](args)


if __name__ == "__main__":
    main()
