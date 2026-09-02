#!/usr/bin/env python3
"""Generic header migration — appends any SLATE_HEADERS not yet present in row 1.

Reads SLATE_HEADERS from slate_io.py (single source of truth), reads the live
Sheet's row 1, computes the diff, and writes any missing headers. Idempotent.

Useful when the schema gets new columns (e.g. Reference Sources / Reference
Media) and the live Sheet was created before the schema change. Re-run safely.

Usage:
  python migrate_headers.py
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(SCRIPT_DIR))
from slate_io import (  # noqa: E402
    SLATE_HEADERS,
    SLATE_TAB,
    GEN_HEADERS,
    GEN_TAB,
    SCENE_HEADERS,
    SCENE_TAB,
    col_letter,
    get_sheets,
    load_config,
)


def ensure_tab_exists(sheets, sheet_id: str, tab: str) -> None:
    """Create the tab if it doesn't exist yet."""
    meta = sheets.spreadsheets().get(spreadsheetId=sheet_id).execute()
    existing = {s["properties"]["title"] for s in meta["sheets"]}
    if tab in existing:
        return
    sheets.spreadsheets().batchUpdate(
        spreadsheetId=sheet_id,
        body={
            "requests": [{
                "addSheet": {"properties": {"title": tab}}
            }]
        },
    ).execute()


def ensure_grid_width(sheets, sheet_id: str, tab: str, needed_cols: int) -> None:
    """Append columns to the tab if its grid is narrower than `needed_cols`."""
    meta = sheets.spreadsheets().get(spreadsheetId=sheet_id).execute()
    sheet_meta = next(s for s in meta["sheets"] if s["properties"]["title"] == tab)
    current = sheet_meta["properties"]["gridProperties"].get("columnCount", 0)
    if current >= needed_cols:
        return
    sheet_id_num = sheet_meta["properties"]["sheetId"]
    sheets.spreadsheets().batchUpdate(
        spreadsheetId=sheet_id,
        body={
            "requests": [{
                "appendDimension": {
                    "sheetId": sheet_id_num,
                    "dimension": "COLUMNS",
                    "length": needed_cols - current,
                }
            }]
        },
    ).execute()


def migrate_tab(sheets, sheet_id: str, tab: str, expected: list[str]) -> dict:
    ensure_tab_exists(sheets, sheet_id, tab)
    ensure_grid_width(sheets, sheet_id, tab, len(expected))
    last_col = col_letter(len(expected))
    resp = sheets.spreadsheets().values().get(
        spreadsheetId=sheet_id,
        range=f"'{tab}'!1:1",
    ).execute()
    current = (resp.get("values") or [[]])[0]
    # pad current to expected length, comparing in-place
    missing = []
    updates = []
    for i, header in enumerate(expected, start=1):
        existing = current[i - 1] if i - 1 < len(current) else ""
        if existing != header:
            col = col_letter(i)
            updates.append({
                "range": f"'{tab}'!{col}1",
                "values": [[header]],
            })
            if existing == "":
                missing.append(header)
            else:
                missing.append(f"{header} (replaced '{existing}')")
    if updates:
        sheets.spreadsheets().values().batchUpdate(
            spreadsheetId=sheet_id,
            body={"valueInputOption": "RAW", "data": updates},
        ).execute()
    return {"tab": tab, "updated": len(updates), "missing_or_replaced": missing}


def main() -> int:
    cfg = load_config()
    sheets = get_sheets()
    out = {
        "sheet_id": cfg["sheet_id"],
        "tabs": [
            migrate_tab(sheets, cfg["sheet_id"], SLATE_TAB, SLATE_HEADERS),
            migrate_tab(sheets, cfg["sheet_id"], GEN_TAB, GEN_HEADERS),
            migrate_tab(sheets, cfg["sheet_id"], SCENE_TAB, SCENE_HEADERS),
        ],
    }
    print(json.dumps(out, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
