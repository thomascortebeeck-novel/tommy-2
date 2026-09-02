#!/usr/bin/env python3
"""Read the Learnings tab + completed Slate rows, return top winning patterns.

The skill calls this at the start of Stage A (briefing) and surfaces top
patterns as suggested defaults for the new campaign.

Usage:
  python learnings.py top-patterns [--limit N]   → JSON to stdout

Output shape:
  {
    "by_hook":    [{"value": "Pattern interrupt", "winners": 4, "avg_cpa_delta": -0.31}, ...],
    "by_angle":   [...],
    "by_format":  [...],
    "by_platform":[...],
    "explicit":   [{"date": "...", "pattern": "...", "why": "...", "cpa_delta": "..."}, ...]
  }

A "winner" is a Creative Slate row with Verdict="Winner". `avg_cpa_delta`
averages the `CPA / ROAS` column across winners for that pattern (negative =
better CPA, more positive ROAS = better — the column is interpreted as-is;
the skill should explain whichever direction the user is optimising).
"""
from __future__ import annotations

import argparse
import json
import sys
from collections import defaultdict
from pathlib import Path

try:
    import os
    from google.auth import default as adc_default
    from google.auth import impersonated_credentials
    from google.oauth2 import service_account
    from googleapiclient.discovery import build
except ImportError:
    sys.stderr.write("Missing deps. See setup_sheet.py docstring.\n")
    sys.exit(2)

SCRIPT_DIR = Path(__file__).resolve().parent
SKILL_DIR = SCRIPT_DIR.parent
CONFIG_PATH = SKILL_DIR / ".config.json"
SA_KEY_PATH = SKILL_DIR / ".sa-key.json"

SHEETS_SCOPES = ["https://www.googleapis.com/auth/spreadsheets.readonly"]
ADC_SCOPES = ["https://www.googleapis.com/auth/cloud-platform"]
SLATE_TAB = "Creative Slate"
LEARN_TAB = "Learnings"


def load_config() -> dict:
    if not CONFIG_PATH.exists():
        sys.stderr.write(f"No config at {CONFIG_PATH}. Run setup_sheet.py first.\n")
        sys.exit(1)
    return json.loads(CONFIG_PATH.read_text())


def _impersonate_via_gcloud(sa_email: str, scopes: list[str]):
    import shutil
    import subprocess
    from google.oauth2.credentials import Credentials as UserCredentials
    gcloud = shutil.which("gcloud") or "gcloud"
    out = subprocess.run(
        [gcloud, "auth", "print-access-token",
         f"--impersonate-service-account={sa_email}",
         f"--scopes={','.join(scopes)}"],
        check=True, capture_output=True, text=True,
    )
    return UserCredentials(token=out.stdout.strip())


def get_sheets():
    """SA key > impersonation (ADC, gcloud subprocess fallback) > plain ADC."""
    if SA_KEY_PATH.exists() and SA_KEY_PATH.stat().st_size > 0:
        try:
            creds = service_account.Credentials.from_service_account_file(
                str(SA_KEY_PATH), scopes=SHEETS_SCOPES
            )
            return build("sheets", "v4", credentials=creds, cache_discovery=False)
        except (ValueError, json.JSONDecodeError, KeyError):
            sys.stderr.write(f"Warning: ignoring invalid {SA_KEY_PATH}\n")

    impersonate_sa = os.environ.get("KIDSNOVEL_IMPERSONATE_SA")
    if not impersonate_sa and CONFIG_PATH.exists():
        try:
            impersonate_sa = json.loads(CONFIG_PATH.read_text()).get("impersonate_sa")
        except Exception:
            pass
    if impersonate_sa:
        try:
            source, _ = adc_default(scopes=ADC_SCOPES)
            creds = impersonated_credentials.Credentials(
                source_credentials=source,
                target_principal=impersonate_sa,
                target_scopes=SHEETS_SCOPES,
                lifetime=3600,
            )
        except Exception:
            creds = _impersonate_via_gcloud(impersonate_sa, SHEETS_SCOPES)
        return build("sheets", "v4", credentials=creds, cache_discovery=False)

    creds, _ = adc_default(scopes=SHEETS_SCOPES)
    return build("sheets", "v4", credentials=creds, cache_discovery=False)


def to_float(s: str) -> float | None:
    if not s:
        return None
    try:
        return float(str(s).replace("€", "").replace(",", ".").strip())
    except (ValueError, AttributeError):
        return None


def cmd_top_patterns(args):
    cfg = load_config()
    sheets = get_sheets()

    # Read full slate
    slate = sheets.spreadsheets().values().get(
        spreadsheetId=cfg["sheet_id"],
        range=f"'{SLATE_TAB}'!A1:AD",
    ).execute().get("values", [])

    if not slate or len(slate) < 2:
        print(json.dumps({
            "by_hook": [], "by_angle": [], "by_format": [],
            "by_platform": [], "explicit": [],
            "note": "Slate is empty — no learnings yet.",
        }))
        return

    headers = slate[0]
    idx = {h: i for i, h in enumerate(headers)}
    winners = []
    for r in slate[1:]:
        padded = r + [""] * (len(headers) - len(r))
        if padded[idx.get("Verdict", -1)] == "Winner":
            winners.append(padded)

    def aggregate(col_header: str):
        buckets: dict[str, list[float]] = defaultdict(list)
        for r in winners:
            val = r[idx.get(col_header, -1)] or ""
            cpa = to_float(r[idx.get("CPA / ROAS", -1)])
            if val and cpa is not None:
                buckets[val].append(cpa)
            elif val:
                buckets[val].append(0.0)  # winner without CPA still counts
        out = []
        for k, v in buckets.items():
            avg = sum(v) / len(v) if v else None
            out.append({"value": k, "winners": len(v), "avg_cpa_or_roas": avg})
        out.sort(key=lambda d: -d["winners"])
        return out[: args.limit]

    by_hook = aggregate("Hook Archetype")
    by_angle = aggregate("Angle")
    by_format = aggregate("Format")
    by_platform = aggregate("Platform Fit")

    # Explicit learnings tab
    learn = sheets.spreadsheets().values().get(
        spreadsheetId=cfg["sheet_id"],
        range=f"'{LEARN_TAB}'!A2:F",
    ).execute().get("values", [])
    explicit = []
    for r in learn[: args.limit]:
        padded = r + [""] * (6 - len(r))
        explicit.append({
            "date": padded[0],
            "pattern": padded[1],
            "why": padded[2],
            "cpa_delta": padded[3],
            "tested_in": padded[4],
            "apply_to": padded[5],
        })

    print(json.dumps({
        "by_hook": by_hook,
        "by_angle": by_angle,
        "by_format": by_format,
        "by_platform": by_platform,
        "explicit": explicit,
        "winners_count": len(winners),
    }))


def main():
    ap = argparse.ArgumentParser(prog="learnings")
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("top-patterns")
    p.add_argument("--limit", type=int, default=5)
    args = ap.parse_args()
    if args.cmd == "top-patterns":
        cmd_top_patterns(args)


if __name__ == "__main__":
    main()
