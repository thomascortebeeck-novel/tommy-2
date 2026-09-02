#!/usr/bin/env python3
"""Plan Meta publishing for a batch of slate rows.

Subcommands:
  derive --campaign-slug <slug> --mode bootstrap|add-ads --config <path>
        # stdin: JSON array of slate rows  →  stdout: JSON plan
        # mode=bootstrap → plan includes campaign + ad_set + ads (one-time)
        # mode=add-ads (default) → plan includes only ads (uses existing IDs from config)

  echo-creative --row <int> --config <path>
        # stdin: single slate row JSON → stdout: the creative JSON string for ads_create_ad

The Claude session is responsible for actually calling Meta MCP tools
(`ads_create_campaign`, `ads_create_ad_set`, `ads_create_ad`) using the plan
this script emits, then writing the returned IDs back via slate_io.py update-rows
and meta_config.py patch (for campaign_id / ad_set_id on bootstrap).
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(SCRIPT_DIR))
from copy_normaliser import primary_text, headline, build_utm_url  # noqa: E402


VALID_MODES = ("bootstrap", "add-ads")
ELIGIBLE_STATUS = "Complete"


def _build_creative(row: dict, cfg: dict, link: str) -> dict:
    """Build the object_story_spec JSON that goes into ads_create_ad's creative param."""
    msg = row.get("Meta Primary Text") or primary_text(
        row.get("Hook Line (first 1.5s)", ""),
        row.get("On-Screen Text", ""),
    )
    name = row.get("Meta Headline") or headline(row.get("Hook Line (first 1.5s)", ""))
    desc = row.get("Meta Description") or ""
    cta = row.get("Meta CTA Type") or "LEARN_MORE"

    link_data = {
        "link": link,
        "message": msg,
        "name": name,
        "image_url": row["Result URL"],
        "call_to_action": {
            "type": cta,
            "value": {"link": link},
        },
    }
    # description only included when non-empty (Meta API rejects empty strings on some endpoints)
    if desc:
        link_data["description"] = desc

    object_story_spec = {
        "page_id": cfg["page_id"],
        "link_data": link_data,
    }
    if cfg.get("instagram_user_id"):
        object_story_spec["instagram_user_id"] = cfg["instagram_user_id"]

    return {"object_story_spec": object_story_spec}


def derive_plan(rows: list[dict], campaign_slug: str, mode: str, cfg: dict) -> dict:
    if mode not in VALID_MODES:
        return {"error": f"invalid mode {mode!r} (must be one of {VALID_MODES})"}

    eligible = [r for r in rows if r.get("Status") == ELIGIBLE_STATUS and r.get("Result URL")]
    if not eligible:
        return {"error": "no eligible rows (need Status=Complete + Result URL set)"}

    bootstrapped = bool(cfg.get("campaign_id") and cfg.get("ad_set_id"))

    if mode == "add-ads" and not bootstrapped:
        return {"error": "config not bootstrapped — run with --mode bootstrap first"}
    if mode == "bootstrap" and bootstrapped:
        return {
            "error": (
                f"already bootstrapped (campaign_id={cfg['campaign_id']}). "
                "Clear campaign_id, ad_set_id, bootstrapped_at from .meta-config.json "
                "to re-bootstrap (the existing campaign in Ads Manager is unaffected)."
            )
        }

    out: dict = {"mode": mode, "campaign_slug": campaign_slug, "ads": []}

    if mode == "bootstrap":
        out["campaign"] = {
            "ad_account_id": cfg["ad_account_id"],
            "campaign_name": f"kidsnovel — {campaign_slug}",
            "objective": cfg["default_objective"],
            "buying_type": "AUCTION",
            # CBO: campaign-level daily budget. Meta API expects cents as integer.
            "campaign_daily_budget": cfg["campaign_daily_budget_cents"],
            "special_ad_categories": json.dumps(cfg.get("default_special_ad_categories", [])),
        }
        out["ad_set"] = {
            "ad_account_id": cfg["ad_account_id"],
            # campaign_id filled in by the session after ads_create_campaign returns
            "ad_set_name": f"kidsnovel — {campaign_slug} — main",
            "billing_event": cfg["default_billing_event"],
            "optimization_goal": cfg["default_optimization_goal"],
            # NO daily_budget here — CBO inherits from the campaign
            "targeting": json.dumps(cfg["default_targeting"]),
        }

    for r in eligible:
        landing = (r.get("Landing Page URL") or "https://kidsnovel.com/").strip()
        link = build_utm_url(landing, campaign_slug, int(r["_row"]), r.get("Angle", ""))
        creative = _build_creative(r, cfg, link)
        out["ads"].append({
            "_row": r["_row"],
            "ad_name": f"row{r['_row']} — {r.get('Hook Archetype', 'hook')}",
            "ad_account_id": cfg["ad_account_id"],
            # ad_set_id either from config (add-ads) or filled in by session after ad_set creation (bootstrap)
            "ad_set_id_from_config": cfg.get("ad_set_id"),
            "creative_json": json.dumps(creative, ensure_ascii=False),
            "_link": link,
            "_message_chars": len(creative["object_story_spec"]["link_data"]["message"]),
            "_headline_chars": len(creative["object_story_spec"]["link_data"]["name"]),
        })

    return out


def cmd_derive(args):
    raw = sys.stdin.read().strip()
    rows = json.loads(raw) if raw else []
    cfg = json.loads(Path(args.config).read_text())
    plan = derive_plan(rows, args.campaign_slug, args.mode, cfg)
    print(json.dumps(plan, indent=2, ensure_ascii=False))


def cmd_echo_creative(args):
    raw = sys.stdin.read().strip()
    row = json.loads(raw) if raw else {}
    cfg = json.loads(Path(args.config).read_text())
    landing = (row.get("Landing Page URL") or "https://kidsnovel.com/").strip()
    link = build_utm_url(landing, "manual", int(row.get("_row", 0)), row.get("Angle", ""))
    creative = _build_creative(row, cfg, link)
    print(json.dumps(creative, ensure_ascii=False))


def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    p_d = sub.add_parser("derive")
    p_d.add_argument("--campaign-slug", required=True)
    p_d.add_argument("--mode", choices=VALID_MODES, default="add-ads")
    p_d.add_argument("--config", required=True)

    p_e = sub.add_parser("echo-creative")
    p_e.add_argument("--config", required=True)

    args = ap.parse_args()
    {"derive": cmd_derive, "echo-creative": cmd_echo_creative}[args.cmd](args)


if __name__ == "__main__":
    main()
