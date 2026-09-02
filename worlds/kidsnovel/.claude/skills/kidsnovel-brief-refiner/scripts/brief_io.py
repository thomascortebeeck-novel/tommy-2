#!/usr/bin/env python3
"""Operator-side client for the admin social-brief API.

The operator (Claude Code) uses this to pull queued briefs, push the refined
plan + cost, push per-asset results, and set brief status. Auth = a static
operator token (matches SOCIAL_OPERATOR_TOKEN on the backend).

Config (first found wins):
  - env KN_SOCIAL_API_BASE / KN_SOCIAL_OPERATOR_TOKEN
  - .config.json next to this script: {"api_base": "...", "operator_token": "..."}

Usage:
  python brief_io.py get-queued
  python brief_io.py push-refined --brief <id> < refined.json
  python brief_io.py push-result  --asset <id> < result.json
  python brief_io.py set-status   --brief <id> --status generating
  python brief_io.py selftest
"""
from __future__ import annotations
import argparse, json, os, sys, urllib.request, urllib.error
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
CONFIG_PATH = SCRIPT_DIR / ".config.json"


def load_config() -> dict:
    cfg = {}
    if CONFIG_PATH.exists():
        try: cfg = json.loads(CONFIG_PATH.read_text())
        except json.JSONDecodeError: cfg = {}
    return {
        "api_base": os.environ.get("KN_SOCIAL_API_BASE") or cfg.get("api_base") or "http://localhost:8080",
        "operator_token": os.environ.get("KN_SOCIAL_OPERATOR_TOKEN") or cfg.get("operator_token") or "",
    }


def build_request(method: str, path: str, token: str, body=None) -> urllib.request.Request:
    """Pure: construct the HTTP request. Unit-tested by selftest."""
    base = load_config()["api_base"].rstrip("/")
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(base + path, data=data, method=method)
    req.add_header("Authorization", f"Bearer {token}")
    req.add_header("Content-Type", "application/json")
    return req


def call(method: str, path: str, body=None):
    cfg = load_config()
    if not cfg["operator_token"]:
        sys.stderr.write("No operator token (set KN_SOCIAL_OPERATOR_TOKEN or .config.json).\n")
        sys.exit(2)
    req = build_request(method, path, cfg["operator_token"], body)
    try:
        with urllib.request.urlopen(req) as resp:
            raw = resp.read().decode()
            return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as e:
        sys.stderr.write(f"HTTP {e.code}: {e.read().decode()[:300]}\n")
        sys.exit(1)


def read_stdin_json():
    raw = sys.stdin.read().strip()
    return json.loads(raw) if raw else {}


def main() -> int:
    ap = argparse.ArgumentParser(prog="brief_io")
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("get-queued")
    p = sub.add_parser("push-refined"); p.add_argument("--brief", required=True)
    p = sub.add_parser("push-result"); p.add_argument("--asset", required=True)
    p = sub.add_parser("set-status"); p.add_argument("--brief", required=True); p.add_argument("--status", required=True)
    sub.add_parser("selftest")
    args = ap.parse_args()

    if args.cmd == "get-queued":
        print(json.dumps(call("GET", "/api/admin/social/operator/briefs"), indent=2))
    elif args.cmd == "push-refined":
        print(json.dumps(call("POST", f"/api/admin/social/briefs/{args.brief}/refined", read_stdin_json())))
    elif args.cmd == "push-result":
        print(json.dumps(call("POST", f"/api/admin/social/brief-assets/{args.asset}/result", read_stdin_json())))
    elif args.cmd == "set-status":
        print(json.dumps(call("POST", f"/api/admin/social/briefs/{args.brief}/status", {"status": args.status})))
    elif args.cmd == "selftest":
        run_selftest()
    return 0


def run_selftest():
    # build_request shapes the call correctly.
    r = build_request("POST", "/api/admin/social/briefs/abc/refined", "tok", {"estimated_cost_credits": 4})
    assert r.method == "POST"
    assert r.get_header("Authorization") == "Bearer tok"
    assert r.full_url.endswith("/api/admin/social/briefs/abc/refined")
    assert json.loads(r.data.decode())["estimated_cost_credits"] == 4
    g = build_request("GET", "/api/admin/social/operator/briefs", "tok")
    assert g.method == "GET" and g.data is None
    print("OK: brief_io selftest passed (4 assertions)")


if __name__ == "__main__":
    sys.exit(main())
