#!/usr/bin/env python3
"""Self-contained tests for meta_publish.derive_plan.

Run: python test_meta_publish.py
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(SCRIPT_DIR))
from meta_publish import derive_plan  # noqa: E402

FIXTURES = SCRIPT_DIR / "fixtures"
FRESH = json.loads((FIXTURES / "test-config-fresh.json").read_text())
BOOT = json.loads((FIXTURES / "test-config-bootstrapped.json").read_text())


SAMPLE_ROWS = [
    {
        "_row": 2, "Status": "Complete", "Angle": "Daily ritual",
        "Hook Archetype": "Stat flash",
        "Hook Line (first 1.5s)": "1 passie. 1 held. Eén nieuw verhaal per dag.",
        "On-Screen Text": "Het kinderboek dat élke dag mee groeit met jouw kindje.",
        "Result URL": "https://cdn.example.com/a.png",
        "Landing Page URL": "https://kidsnovel.com/",
    },
    {
        "_row": 7, "Status": "Complete", "Angle": "Vlaamse start up trust",
        "Hook Archetype": "Stat flash / Trust",
        "Hook Line (first 1.5s)": "Een Vlaams team. Voor Vlaamse gezinnen.",
        "On-Screen Text": "Persoonlijke verhalen, gemaakt door ouders zoals jij.",
        "Result URL": "https://cdn.example.com/b.png",
        "Landing Page URL": "https://kidsnovel.com/",
        "Meta CTA Type": "LEARN_MORE",
    },
    {
        # ineligible — Status is Pending
        "_row": 99, "Status": "Pending", "Angle": "Other",
        "Hook Line (first 1.5s)": "x", "Result URL": "https://cdn.example.com/c.png",
    },
]


def _check(name: str, cond: bool, detail: str = ""):
    if cond:
        print(f"  PASS  {name}")
    else:
        print(f"  FAIL  {name} :: {detail}")
        raise SystemExit(1)


def test_bootstrap_mode():
    plan = derive_plan(SAMPLE_ROWS, "launch-be-nl", "bootstrap", FRESH)
    _check("no error", "error" not in plan, plan.get("error"))
    _check("mode bootstrap", plan["mode"] == "bootstrap")
    _check("campaign present", "campaign" in plan)
    _check("ad_set present (single)", "ad_set" in plan)
    _check("CBO budget set", plan["campaign"]["campaign_daily_budget"] == 5000)
    _check("ad_set has no daily_budget (CBO)",
           "daily_budget" not in plan["ad_set"], plan["ad_set"])
    _check("2 ads (filtered ineligible)", len(plan["ads"]) == 2,
           f"got {len(plan['ads'])} ads")
    creative = json.loads(plan["ads"][0]["creative_json"])
    link_data = creative["object_story_spec"]["link_data"]
    _check("message present", bool(link_data["message"]))
    _check("name present", bool(link_data["name"]))
    _check("image_url is Result URL",
           link_data["image_url"] == "https://cdn.example.com/a.png")
    _check("CTA defaults to LEARN_MORE",
           link_data["call_to_action"]["type"] == "LEARN_MORE")
    _check("link contains UTM", "utm_source=meta" in link_data["link"])
    _check("link contains row tag", "utm_content=row2" in link_data["link"])
    _check("message ≤125 chars", plan["ads"][0]["_message_chars"] <= 125,
           f"chars={plan['ads'][0]['_message_chars']}")
    _check("name ≤40 chars", plan["ads"][0]["_headline_chars"] <= 40,
           f"chars={plan['ads'][0]['_headline_chars']}")


def test_add_ads_mode():
    plan = derive_plan(SAMPLE_ROWS, "launch-be-nl", "add-ads", BOOT)
    _check("no error", "error" not in plan, plan.get("error"))
    _check("mode add-ads", plan["mode"] == "add-ads")
    _check("no campaign in plan", "campaign" not in plan)
    _check("no ad_set in plan", "ad_set" not in plan)
    _check("2 ads", len(plan["ads"]) == 2)
    _check("ad_set_id from config",
           plan["ads"][0]["ad_set_id_from_config"] == "ADSET_TEST_456")


def test_add_ads_without_bootstrap_errors():
    plan = derive_plan(SAMPLE_ROWS, "launch-be-nl", "add-ads", FRESH)
    _check("error returned", "error" in plan)
    _check("error mentions bootstrap", "bootstrap" in plan["error"].lower(),
           plan["error"])


def test_bootstrap_after_bootstrap_errors():
    plan = derive_plan(SAMPLE_ROWS, "launch-be-nl", "bootstrap", BOOT)
    _check("error returned", "error" in plan)
    _check("error mentions already bootstrapped",
           "already bootstrapped" in plan["error"].lower(), plan["error"])


def test_no_eligible_rows():
    only_pending = [{"_row": 1, "Status": "Pending", "Result URL": "https://x"}]
    plan = derive_plan(only_pending, "launch-be-nl", "bootstrap", FRESH)
    _check("error on no eligible", "error" in plan and "eligible" in plan["error"])


def test_invalid_mode():
    plan = derive_plan(SAMPLE_ROWS, "launch-be-nl", "WRONG", FRESH)
    _check("error on bad mode", "error" in plan and "invalid mode" in plan["error"])


if __name__ == "__main__":
    print("test_meta_publish:")
    print(" test_bootstrap_mode"); test_bootstrap_mode()
    print(" test_add_ads_mode"); test_add_ads_mode()
    print(" test_add_ads_without_bootstrap_errors"); test_add_ads_without_bootstrap_errors()
    print(" test_bootstrap_after_bootstrap_errors"); test_bootstrap_after_bootstrap_errors()
    print(" test_no_eligible_rows"); test_no_eligible_rows()
    print(" test_invalid_mode"); test_invalid_mode()
    print("ALL PASS")
