#!/usr/bin/env python3
"""One-time setup: attach to an existing Google Sheet, write tab headers, save the Sheet ID.

Auth: uses a service-account JSON key at .claude/skills/kidsnovel-campaign/.sa-key.json
if present, falls back to gcloud Application Default Credentials otherwise.
The service-account path is recommended — Google has blocked the default gcloud
OAuth client from accessing Sheets scopes, so user-OAuth ADC will fail.

Setup before running this script:
  1. gcloud services enable sheets.googleapis.com --project=kidsnovel-6080e
  2. gcloud iam service-accounts create kidsnovel-marketing \
       --display-name="kidsnovel marketing studio" --project=kidsnovel-6080e
  3. gcloud iam service-accounts keys create \
       .claude/skills/kidsnovel-campaign/.sa-key.json \
       --iam-account=kidsnovel-marketing@kidsnovel-6080e.iam.gserviceaccount.com \
       --project=kidsnovel-6080e
  4. Create a blank Google Sheet at sheets.google.com (any title)
  5. Share it as Editor with kidsnovel-marketing@kidsnovel-6080e.iam.gserviceaccount.com
  6. pip install --user google-api-python-client google-auth
  7. python .claude/skills/kidsnovel-campaign/scripts/setup_sheet.py
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

try:
    import os
    from google.auth import default as adc_default
    from google.auth import impersonated_credentials
    from google.oauth2 import service_account
    from googleapiclient.discovery import build
    from googleapiclient.errors import HttpError
except ImportError:
    sys.stderr.write(
        "Missing deps. Run: pip install --user "
        "google-api-python-client google-auth\n"
    )
    sys.exit(2)

SCRIPT_DIR = Path(__file__).resolve().parent
SKILL_DIR = SCRIPT_DIR.parent
CONFIG_PATH = SKILL_DIR / ".config.json"
SA_KEY_PATH = SKILL_DIR / ".sa-key.json"

SHEETS_SCOPES = ["https://www.googleapis.com/auth/spreadsheets"]
ADC_SCOPES = ["https://www.googleapis.com/auth/cloud-platform"]


def _config_impersonate_sa() -> str | None:
    if not CONFIG_PATH.exists():
        return None
    try:
        return json.loads(CONFIG_PATH.read_text()).get("impersonate_sa")
    except Exception:
        return None


def _gcloud_impersonation_token(sa_email: str, scopes: list[str]) -> str:
    """Use gcloud CLI to mint an impersonation token. Bypasses ADC.

    Works as long as the user has run `gcloud auth login` (CLI auth) and has
    roles/iam.serviceAccountTokenCreator on the target SA. Useful when ADC
    consent fails (Workspace OAuth restrictions, browser-callback issues).
    """
    import shutil
    import subprocess
    gcloud = shutil.which("gcloud") or "gcloud"
    cmd = [
        gcloud, "auth", "print-access-token",
        f"--impersonate-service-account={sa_email}",
        f"--scopes={','.join(scopes)}",
    ]
    result = subprocess.run(cmd, check=True, capture_output=True, text=True)
    return result.stdout.strip()


def _impersonated_via_gcloud(sa_email: str, scopes: list[str]):
    from google.oauth2.credentials import Credentials as UserCredentials
    return UserCredentials(token=_gcloud_impersonation_token(sa_email, scopes))


def _try_sa_key():
    """Return SA creds from .sa-key.json, or None if file is missing / empty / invalid."""
    if not SA_KEY_PATH.exists():
        return None
    try:
        if SA_KEY_PATH.stat().st_size == 0:
            return None
        return service_account.Credentials.from_service_account_file(
            str(SA_KEY_PATH), scopes=SHEETS_SCOPES
        )
    except (ValueError, json.JSONDecodeError, KeyError):
        sys.stderr.write(
            f"Warning: {SA_KEY_PATH} exists but is empty or invalid — ignoring.\n"
        )
        return None


def get_credentials(impersonate_override: str | None = None):
    """Auth resolution order:
       1) .sa-key.json file (if org allows JSON keys)
       2) Impersonate via ADC (recommended; no key file)
          - source: param > env KIDSNOVEL_IMPERSONATE_SA > config.json
       3) Impersonate via gcloud CLI subprocess (fallback when ADC unavailable)
       4) Plain ADC
    """
    sa_creds = _try_sa_key()
    if sa_creds is not None:
        return sa_creds

    impersonate_sa = (
        impersonate_override
        or os.environ.get("KIDSNOVEL_IMPERSONATE_SA")
        or _config_impersonate_sa()
    )
    if impersonate_sa:
        # Prefer ADC; fall through to gcloud subprocess if ADC can't be loaded.
        try:
            source, _ = adc_default(scopes=ADC_SCOPES)
            return impersonated_credentials.Credentials(
                source_credentials=source,
                target_principal=impersonate_sa,
                target_scopes=SHEETS_SCOPES,
                lifetime=3600,
            )
        except Exception as adc_err:
            try:
                return _impersonated_via_gcloud(impersonate_sa, SHEETS_SCOPES)
            except Exception as gc_err:
                raise RuntimeError(
                    f"Both ADC and gcloud-subprocess auth failed.\n"
                    f"  ADC:    {adc_err}\n"
                    f"  gcloud: {gc_err}\n"
                    f"Run `gcloud auth login` first, or `gcloud auth application-default login --no-browser`."
                ) from None

    creds, _ = adc_default(scopes=SHEETS_SCOPES)
    return creds


def sa_email() -> str | None:
    """Return the active SA address (key file > config > None)."""
    if SA_KEY_PATH.exists() and SA_KEY_PATH.stat().st_size > 0:
        try:
            return json.loads(SA_KEY_PATH.read_text()).get("client_email")
        except Exception:
            return None
    return _config_impersonate_sa()

# (tab name, header row)
TABS: list[tuple[str, list[str]]] = [
    (
        "Creative Slate",
        [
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
        ],
    ),
    (
        "Generations",
        [
            "timestamp", "slate_row", "job_id", "model", "mode",
            "aspect_ratio", "resolution", "duration", "prompt",
            "cost_credits", "status", "result_url", "error",
        ],
    ),
    ("By Product", ["(filter view of Creative Slate by Product)"]),
    ("By Style", ["(filter view of Creative Slate by Angle × Format × Hook)"]),
    ("Planning", ["Date", "Campaign", "Brief", "Slate Rows", "Total Cost (€)", "Sheet Section"]),
    ("Learnings", ["Date", "Pattern", "Why it won", "CPA Δ", "Tested in", "Apply to"]),
    (
        "Scene Storyboard",
        [
            "Parent Slate Row", "Scene ID", "Scene Order", "Duration (sec)",
            "Subject", "Action", "Environment", "Camera Motion", "Lighting",
            "Style Notes", "Keyframe Image Prompt", "Keyframe Image URL",
            "Keyframe Image Job ID", "Video Model", "Video Prompt JSON",
            "Video URL", "Video Job ID", "Narration Text",
            "ElevenLabs Voice ID", "ElevenLabs Model ID", "Voice Settings JSON",
            "Delivery Notes", "Audio MP3 URL", "Status", "Cost (credits)", "Notes",
        ],
    ),
]


def get_sheets(impersonate_override: str | None = None):
    return build(
        "sheets", "v4",
        credentials=get_credentials(impersonate_override),
        cache_discovery=False,
    )


def existing_config() -> dict:
    if CONFIG_PATH.exists():
        return json.loads(CONFIG_PATH.read_text())
    return {}


def save_config(cfg: dict) -> None:
    CONFIG_PATH.write_text(json.dumps(cfg, indent=2))


def ensure_tabs(sheets, sheet_id: str) -> None:
    """Add any missing tabs to an existing spreadsheet."""
    meta = sheets.spreadsheets().get(spreadsheetId=sheet_id).execute()
    have = {s["properties"]["title"] for s in meta["sheets"]}
    requests = []
    for tab_name, _ in TABS:
        if tab_name not in have:
            requests.append({"addSheet": {"properties": {"title": tab_name}}})
    if requests:
        sheets.spreadsheets().batchUpdate(
            spreadsheetId=sheet_id, body={"requests": requests}
        ).execute()


def write_headers(sheets, sheet_id: str) -> None:
    data = []
    for tab_name, headers in TABS:
        data.append({
            "range": f"'{tab_name}'!A1",
            "majorDimension": "ROWS",
            "values": [headers],
        })
    sheets.spreadsheets().values().batchUpdate(
        spreadsheetId=sheet_id,
        body={"valueInputOption": "RAW", "data": data},
    ).execute()


def freeze_first_row(sheets, sheet_id: str) -> None:
    meta = sheets.spreadsheets().get(spreadsheetId=sheet_id).execute()
    requests = []
    for s in meta["sheets"]:
        requests.append({
            "updateSheetProperties": {
                "properties": {
                    "sheetId": s["properties"]["sheetId"],
                    "gridProperties": {"frozenRowCount": 1},
                },
                "fields": "gridProperties.frozenRowCount",
            }
        })
    sheets.spreadsheets().batchUpdate(
        spreadsheetId=sheet_id, body={"requests": requests}
    ).execute()


DEFAULT_IMPERSONATE_SA = "kidsnovel-marketing@kidsnovel-6080e.iam.gserviceaccount.com"


def main() -> int:
    cfg = existing_config()
    if cfg.get("sheet_id"):
        print(f"Existing config found: sheet_id={cfg['sheet_id']}")
        ans = input("Reuse it? [Y/n] ").strip().lower()
        if ans in ("", "y", "yes"):
            print("OK — keeping existing config.")
            return 0

    # Pick auth mode — only use SA key if it's a valid file
    impersonate_sa: str | None = None
    valid_key = SA_KEY_PATH.exists() and SA_KEY_PATH.stat().st_size > 0
    if valid_key:
        auth_label = f"service-account JSON key ({sa_email() or '?'})"
    else:
        existing_imp = cfg.get("impersonate_sa") or os.environ.get("KIDSNOVEL_IMPERSONATE_SA")
        prompt_default = existing_imp or DEFAULT_IMPERSONATE_SA
        print("\nNo valid .sa-key.json found — using service-account impersonation.")
        print("(Tries ADC first; falls back to gcloud CLI subprocess if ADC isn't set up.)")
        ans = input(f"Impersonate which SA? [{prompt_default}]: ").strip()
        impersonate_sa = ans or prompt_default
        auth_label = f"impersonating {impersonate_sa}"

    print(f"\nAuth: {auth_label}")

    try:
        sheets = get_sheets(impersonate_sa)
    except Exception as e:
        sys.stderr.write(f"\nAuth failed: {e}\n")
        if impersonate_sa:
            sys.stderr.write(
                "\nFor impersonation to work you need:\n"
                "  1. gcloud auth application-default login   (default cloud-platform scope)\n"
                f"  2. roles/iam.serviceAccountTokenCreator on the SA, granted to your user account:\n"
                f"     gcloud iam service-accounts add-iam-policy-binding {impersonate_sa} "
                f"--member=\"user:$(gcloud config get-value account)\" "
                f"--role=\"roles/iam.serviceAccountTokenCreator\" --project=kidsnovel-6080e\n"
            )
        return 1

    active_sa = sa_email() or impersonate_sa
    print(
        "\nThis script attaches to an EXISTING Google Sheet (create it manually first):"
        "\n  1. Go to https://sheets.google.com → New blank Sheet"
        "\n  2. Title it (e.g. 'kidsnovel — Marketing Studio')"
        f"\n  3. Share → add EDITOR access to:"
        f"\n        {active_sa}"
        "\n     (uncheck 'Notify people' — service accounts have no inbox)"
        "\n  4. Copy the Sheet ID from the URL (between /d/ and /edit)"
    )
    sheet_id = input("\nPaste Sheet ID: ").strip()
    if not sheet_id:
        sys.stderr.write("No ID provided. Aborting.\n")
        return 1

    try:
        ensure_tabs(sheets, sheet_id)
        write_headers(sheets, sheet_id)
        freeze_first_row(sheets, sheet_id)
    except HttpError as e:
        sys.stderr.write(f"\nSheets API error: {e}\n")
        sys.stderr.write(
            f"Common cause: the Sheet isn't shared with the SA.\n"
            f"Share it with: {active_sa} (Editor)\n"
        )
        return 1

    cfg.update({
        "sheet_id": sheet_id,
        "default_budget_tier": cfg.get("default_budget_tier", "M"),
        "impersonate_sa": impersonate_sa,
        "sa_email": active_sa,
    })
    save_config(cfg)

    print(f"\n✓ Done.")
    print(f"  Sheet:   https://docs.google.com/spreadsheets/d/{sheet_id}/edit")
    print(f"  Config:  {CONFIG_PATH}")
    print(f"  Tabs:    {', '.join(t[0] for t in TABS)}")
    print(f"  Auth:    {auth_label}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
