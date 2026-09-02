#!/usr/bin/env python3
"""Read / append / update the Creative Slate + Generations tabs.

Usage:
  python slate_io.py append-slate < rows.json
  python slate_io.py update-status --row <1-based row> --status Complete \
       [--result-url URL] [--job-id ID] [--cost N] [--notes "..."]
  python slate_io.py audit-generation < event.json
  python slate_io.py read-slate [--status Pending] [--limit N]      → JSON to stdout
  python slate_io.py read-config                                     → JSON to stdout

`append-slate` accepts a JSON array of objects keyed by Creative Slate header
names. Missing keys are treated as empty cells. Skill: keep payloads small —
silent-success principle.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from datetime import datetime, timezone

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

SHEETS_SCOPES = ["https://www.googleapis.com/auth/spreadsheets"]
ADC_SCOPES = ["https://www.googleapis.com/auth/cloud-platform"]
SLATE_TAB = "Creative Slate"
GEN_TAB = "Generations"
SCENE_TAB = "Scene Storyboard"

SLATE_HEADERS = [
    "Priority", "Product", "Angle", "Hook Archetype", "Format",
    "Aspect", "Type", "Concept / Visual", "Hook Line (first 1.5s)",
    "On-Screen Text", "CTA", "Platform Fit", "Notes", "Status",
    "Result URL", "Job ID", "Higgs Model", "Higgs Mode",
    "Soul Refs", "Cost (credits)", "Created",
    "Spend (€)", "Impressions", "Thumbstop %", "Hold %",
    "CTR %", "CVR %", "CPA / ROAS", "Verdict", "Why",
    "Reference Sources", "Reference Media",
    "Landing Page URL", "Meta Primary Text", "Meta Headline",
    "Meta Description", "Meta CTA Type", "UTM Tag",
    "Meta Image Hash", "Meta Campaign ID", "Meta Ad Set ID",
    "Meta Ad ID", "Meta Status",
]
GEN_HEADERS = [
    "timestamp", "slate_row", "job_id", "model", "mode",
    "aspect_ratio", "resolution", "duration", "prompt",
    "cost_credits", "status", "result_url", "error",
]
SCENE_HEADERS = [
    "Parent Slate Row", "Scene ID", "Scene Order", "Duration (sec)",
    "Subject", "Action", "Environment", "Camera Motion", "Lighting",
    "Style Notes", "Keyframe Image Prompt", "Keyframe Image URL",
    "Keyframe Image Job ID", "Video Model", "Video Prompt JSON",
    "Video URL", "Video Job ID", "Narration Text",
    "ElevenLabs Voice ID", "ElevenLabs Model ID", "Voice Settings JSON",
    "Delivery Notes", "Audio MP3 URL", "Status", "Cost (credits)", "Notes",
]


def load_config() -> dict:
    if not CONFIG_PATH.exists():
        sys.stderr.write(f"No config at {CONFIG_PATH}. Run setup_sheet.py first.\n")
        sys.exit(1)
    return json.loads(CONFIG_PATH.read_text())


def _impersonate_via_gcloud(sa_email: str, scopes: list[str]):
    """gcloud CLI subprocess → access token → google-auth Credentials.
    Used when ADC isn't set up but `gcloud auth login` is.
    """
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


def col_letter(idx: int) -> str:
    """1-based column index → A1 letter (1→A, 27→AA)."""
    s = ""
    while idx > 0:
        idx, r = divmod(idx - 1, 26)
        s = chr(65 + r) + s
    return s


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def cmd_append_slate(args):
    cfg = load_config()
    sheets = get_sheets()
    raw = sys.stdin.read().strip()
    if not raw:
        sys.stderr.write("append-slate expects JSON array on stdin.\n")
        sys.exit(1)
    rows_in = json.loads(raw)
    if not isinstance(rows_in, list):
        sys.stderr.write("Expected JSON array.\n")
        sys.exit(1)

    rows_out = []
    for r in rows_in:
        # Default Status=Pending and Created=now if not set
        r.setdefault("Status", "Pending")
        r.setdefault("Created", now_iso())
        rows_out.append([str(r.get(h, "")) for h in SLATE_HEADERS])

    body = {"values": rows_out}
    resp = sheets.spreadsheets().values().append(
        spreadsheetId=cfg["sheet_id"],
        range=f"'{SLATE_TAB}'!A2",
        valueInputOption="USER_ENTERED",
        insertDataOption="INSERT_ROWS",
        body=body,
    ).execute()
    appended = resp.get("updates", {}).get("updatedRange", "")
    print(json.dumps({"ok": True, "appended": len(rows_out), "range": appended}))


def cmd_update_status(args):
    cfg = load_config()
    sheets = get_sheets()
    row = args.row
    updates: dict[str, str] = {}
    if args.status:
        updates["Status"] = args.status
    if args.result_url is not None:
        updates["Result URL"] = args.result_url
    if args.job_id is not None:
        updates["Job ID"] = args.job_id
    if args.cost is not None:
        updates["Cost (credits)"] = str(args.cost)
    if args.notes is not None:
        updates["Notes"] = args.notes
    if args.higgs_model is not None:
        updates["Higgs Model"] = args.higgs_model
    if args.higgs_mode is not None:
        updates["Higgs Mode"] = args.higgs_mode
    if not updates:
        sys.stderr.write("Nothing to update.\n")
        sys.exit(1)

    data = []
    for header, value in updates.items():
        col = col_letter(SLATE_HEADERS.index(header) + 1)
        data.append({
            "range": f"'{SLATE_TAB}'!{col}{row}",
            "values": [[value]],
        })
    sheets.spreadsheets().values().batchUpdate(
        spreadsheetId=cfg["sheet_id"],
        body={"valueInputOption": "USER_ENTERED", "data": data},
    ).execute()
    print(json.dumps({"ok": True, "row": row, "updated": list(updates.keys())}))


def cmd_audit_generation(args):
    cfg = load_config()
    sheets = get_sheets()
    raw = sys.stdin.read().strip()
    if not raw:
        sys.stderr.write("audit-generation expects JSON object on stdin.\n")
        sys.exit(1)
    ev = json.loads(raw)
    ev.setdefault("timestamp", now_iso())
    # Truncate prompt to 200 chars per schema
    if isinstance(ev.get("prompt"), str) and len(ev["prompt"]) > 200:
        ev["prompt"] = ev["prompt"][:200] + "…"
    row = [str(ev.get(h, "")) for h in GEN_HEADERS]
    sheets.spreadsheets().values().append(
        spreadsheetId=cfg["sheet_id"],
        range=f"'{GEN_TAB}'!A2",
        valueInputOption="USER_ENTERED",
        insertDataOption="INSERT_ROWS",
        body={"values": [row]},
    ).execute()
    print(json.dumps({"ok": True}))


def cmd_update_rows(args):
    """Batch-update arbitrary columns across multiple rows.

    Stdin JSON: [{"row": <sheet row int>, "updates": {"<header>": "<value>", ...}}, ...]
    Unknown headers are silently skipped to keep the payload forward-compatible.
    """
    cfg = load_config()
    sheets = get_sheets()
    raw = sys.stdin.read().strip()
    if not raw:
        sys.stderr.write("update-rows expects JSON array on stdin.\n")
        sys.exit(1)
    payload = json.loads(raw)
    if not isinstance(payload, list):
        sys.stderr.write("Expected JSON array.\n")
        sys.exit(1)

    data = []
    skipped = []
    for entry in payload:
        row = entry.get("row")
        updates = entry.get("updates", {})
        if not isinstance(row, int) or not isinstance(updates, dict):
            sys.stderr.write(f"Bad entry, skipping: {entry}\n")
            continue
        for header, value in updates.items():
            if header not in SLATE_HEADERS:
                skipped.append(header)
                continue
            col = col_letter(SLATE_HEADERS.index(header) + 1)
            data.append({
                "range": f"'{SLATE_TAB}'!{col}{row}",
                "values": [[str(value)]],
            })
    if not data:
        print(json.dumps({"ok": True, "updated": 0, "skipped_headers": skipped}))
        return
    sheets.spreadsheets().values().batchUpdate(
        spreadsheetId=cfg["sheet_id"],
        body={"valueInputOption": "USER_ENTERED", "data": data},
    ).execute()
    print(json.dumps({"ok": True, "updated": len(data), "skipped_headers": skipped}))


def cmd_read_slate(args):
    cfg = load_config()
    sheets = get_sheets()
    last_col = col_letter(len(SLATE_HEADERS))
    resp = sheets.spreadsheets().values().get(
        spreadsheetId=cfg["sheet_id"],
        range=f"'{SLATE_TAB}'!A2:{last_col}",
    ).execute()
    values = resp.get("values", [])
    rows = []
    for i, raw_row in enumerate(values, start=2):
        # pad to header length
        padded = raw_row + [""] * (len(SLATE_HEADERS) - len(raw_row))
        d = dict(zip(SLATE_HEADERS, padded))
        d["_row"] = i
        if args.status and d.get("Status") != args.status:
            continue
        rows.append(d)
        if args.limit and len(rows) >= args.limit:
            break
    print(json.dumps(rows))


def cmd_append_scenes(args):
    """Append scene rows to the Scene Storyboard tab.

    Stdin JSON: array of objects keyed by SCENE_HEADERS.
    Missing keys → empty cells. Status defaults to 'Pending'.
    """
    cfg = load_config()
    sheets = get_sheets()
    raw = sys.stdin.read().strip()
    if not raw:
        sys.stderr.write("append-scenes expects JSON array on stdin.\n")
        sys.exit(1)
    rows_in = json.loads(raw)
    if not isinstance(rows_in, list):
        sys.stderr.write("Expected JSON array.\n")
        sys.exit(1)
    rows_out = []
    for r in rows_in:
        r.setdefault("Status", "Pending")
        rows_out.append([str(r.get(h, "")) for h in SCENE_HEADERS])
    resp = sheets.spreadsheets().values().append(
        spreadsheetId=cfg["sheet_id"],
        range=f"'{SCENE_TAB}'!A2",
        valueInputOption="USER_ENTERED",
        insertDataOption="INSERT_ROWS",
        body={"values": rows_out},
    ).execute()
    appended = resp.get("updates", {}).get("updatedRange", "")
    print(json.dumps({"ok": True, "appended": len(rows_out), "range": appended}))


def cmd_read_scenes(args):
    """Read Scene Storyboard rows. Optional filter by Parent Slate Row."""
    cfg = load_config()
    sheets = get_sheets()
    last_col = col_letter(len(SCENE_HEADERS))
    resp = sheets.spreadsheets().values().get(
        spreadsheetId=cfg["sheet_id"],
        range=f"'{SCENE_TAB}'!A2:{last_col}",
    ).execute()
    values = resp.get("values", [])
    rows = []
    for i, raw_row in enumerate(values, start=2):
        padded = raw_row + [""] * (len(SCENE_HEADERS) - len(raw_row))
        d = dict(zip(SCENE_HEADERS, padded))
        d["_row"] = i
        if args.parent_row and str(d.get("Parent Slate Row")) != str(args.parent_row):
            continue
        if args.status and d.get("Status") != args.status:
            continue
        rows.append(d)
        if args.limit and len(rows) >= args.limit:
            break
    print(json.dumps(rows))


def cmd_update_scene_rows(args):
    """Batch-update arbitrary columns across multiple Scene Storyboard rows.

    Stdin JSON: [{"row": <sheet row>, "updates": {"<header>": "<value>", ...}}, ...]
    """
    cfg = load_config()
    sheets = get_sheets()
    raw = sys.stdin.read().strip()
    if not raw:
        sys.stderr.write("update-scene-rows expects JSON array on stdin.\n")
        sys.exit(1)
    payload = json.loads(raw)
    if not isinstance(payload, list):
        sys.stderr.write("Expected JSON array.\n")
        sys.exit(1)
    data = []
    skipped = []
    for entry in payload:
        row = entry.get("row")
        updates = entry.get("updates", {})
        if not isinstance(row, int) or not isinstance(updates, dict):
            sys.stderr.write(f"Bad entry, skipping: {entry}\n")
            continue
        for header, value in updates.items():
            if header not in SCENE_HEADERS:
                skipped.append(header)
                continue
            col = col_letter(SCENE_HEADERS.index(header) + 1)
            data.append({
                "range": f"'{SCENE_TAB}'!{col}{row}",
                "values": [[str(value)]],
            })
    if not data:
        print(json.dumps({"ok": True, "updated": 0, "skipped_headers": skipped}))
        return
    sheets.spreadsheets().values().batchUpdate(
        spreadsheetId=cfg["sheet_id"],
        body={"valueInputOption": "USER_ENTERED", "data": data},
    ).execute()
    print(json.dumps({"ok": True, "updated": len(data), "skipped_headers": skipped}))


def cmd_read_config(args):
    print(json.dumps(load_config()))


def main():
    ap = argparse.ArgumentParser(prog="slate_io")
    sub = ap.add_subparsers(dest="cmd", required=True)

    sub.add_parser("append-slate")

    p_upd = sub.add_parser("update-status")
    p_upd.add_argument("--row", type=int, required=True)
    p_upd.add_argument("--status")
    p_upd.add_argument("--result-url")
    p_upd.add_argument("--job-id")
    p_upd.add_argument("--cost")
    p_upd.add_argument("--notes")
    p_upd.add_argument("--higgs-model")
    p_upd.add_argument("--higgs-mode")

    sub.add_parser("audit-generation")
    sub.add_parser("update-rows")

    p_read = sub.add_parser("read-slate")
    p_read.add_argument("--status")
    p_read.add_argument("--limit", type=int)

    sub.add_parser("append-scenes")
    sub.add_parser("update-scene-rows")

    p_rs = sub.add_parser("read-scenes")
    p_rs.add_argument("--parent-row", type=int,
                      help="filter to scenes under a specific parent slate row")
    p_rs.add_argument("--status")
    p_rs.add_argument("--limit", type=int)

    sub.add_parser("read-config")

    args = ap.parse_args()
    handlers = {
        "append-slate": cmd_append_slate,
        "update-status": cmd_update_status,
        "audit-generation": cmd_audit_generation,
        "update-rows": cmd_update_rows,
        "read-slate": cmd_read_slate,
        "append-scenes": cmd_append_scenes,
        "read-scenes": cmd_read_scenes,
        "update-scene-rows": cmd_update_scene_rows,
        "read-config": cmd_read_config,
    }
    handlers[args.cmd](args)


if __name__ == "__main__":
    main()
