#!/usr/bin/env python3
"""Run the 7-check critic against a slate row's Result URL.

v1 = operator-driven: emits vision-prompt JSON files to `.cache/critic-<row>-<check>.json`
(one per check) and runs check #5 (Meta char-limits) inline. Operator pipes the
files into their vision API of choice and feeds responses back.

Phase 2 = wraps this in a server-side worker that calls Anthropic vision directly.

Usage:
  python run_checks.py emit --row N
  python run_checks.py aggregate --row N < responses.json
  python run_checks.py selftest
"""
from __future__ import annotations

import argparse
import json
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

# Reuse the copy normaliser from kidsnovel-meta-publish for check #5 auto-fix
META_PUBLISH_SCRIPTS = (
    SKILL_DIR.parent / "kidsnovel-meta-publish" / "scripts"
).resolve()
sys.path.insert(0, str(META_PUBLISH_SCRIPTS))
try:
    from copy_normaliser import primary_text, headline  # noqa: E402
except ImportError:
    primary_text = None
    headline = None


BRAND_PALETTE = {
    "Brand Blue":         "#b3d5f6",
    "Brand Yellow":       "#fbf2a6",
    "Brand Yellow Light": "#fdf8dc",
    "Brand Lavender":     "#e2ddf7",
    "Brand Orange":       "#da805a",
    "Brand Green":        "#64754c",
}

LOGO_PER_LETTER = {
    "K": "#da805a (orange)", "i": "#e2ddf7 (lavender)", "d": "#64754c (green)",
    "s": "#fbf2a6 (yellow)", "N": "#b3d5f6 (blue)",    "o": "#e2ddf7 (lavender)",
    "v": "#da805a (orange)", "e": "#64754c (green)",    "l": "#fbf2a6 (yellow)",
}


def build_check_prompt(check_name: str, row: dict) -> dict:
    """Return the vision-API prompt + metadata for a single check, given the slate row."""
    aspect = row.get("Aspect", "")
    result_url = row.get("Result URL", "")
    hook = row.get("Hook Line (first 1.5s)", "")
    ost = row.get("On-Screen Text", "")
    cta = row.get("CTA", "")
    copy_block = " ".join(filter(None, [hook, ost, cta]))

    if check_name == "logo_geometry":
        return {
            "name": check_name,
            "applies": True,
            "severity_on_fail": "flag",  # 'reject' if the model returns distorted/rotated
            "image_url": result_url,
            "prompt": (
                "Look at the kidsnovel wordmark in this image (if present). "
                f"Per-letter colors: {LOGO_PER_LETTER}. "
                "Reply in JSON: {visible: bool, colors_correct: bool, distorted: bool, rotated: bool, notes: string}."
            ),
        }
    if check_name == "brand_color_compliance":
        return {
            "name": check_name,
            "applies": True,
            "severity_on_fail": "flag",
            "image_url": result_url,
            "prompt": (
                "Look at the dominant colors. Brand palette: "
                f"{BRAND_PALETTE}. "
                "Reply in JSON: {dominant_colors: [hex...], on_brand_percentage: 0-100, "
                "neon_or_oversaturated_present: bool, notes: string}."
            ),
        }
    if check_name == "copy_image_alignment":
        if not copy_block:
            return {"name": check_name, "applies": False, "reason": "no copy on row"}
        return {
            "name": check_name,
            "applies": True,
            "severity_on_fail": "flag",
            "image_url": result_url,
            "prompt": (
                f"This image supports the ad copy: '{copy_block}'. "
                "Reply in JSON: {alignment_score: 1-5, mismatch_reasons: [string...], notes: string}."
            ),
        }
    if check_name == "real_child_likeness":
        return {
            "name": check_name,
            "applies": True,
            "severity_on_fail": "reject",
            "image_url": result_url,
            "prompt": (
                "Does this image show a real, identifiable child (photoreal face that could be a specific real person)? "
                "Stylized illustrations, back-of-head, silhouettes, and clearly AI-generated children are OK. "
                "Reply in JSON: {real_child_present: bool, confidence: 0-1, notes: string}."
            ),
        }
    if check_name == "meta_char_limits":
        return {
            "name": check_name,
            "applies": True,
            "severity_on_fail": "flag",
            "inline": True,  # no vision call needed
            "primary_text": row.get("Meta Primary Text", ""),
            "headline": row.get("Meta Headline", ""),
            "description": row.get("Meta Description", ""),
        }
    if check_name == "safe_zone_compliance":
        if aspect != "9:16":
            return {"name": check_name, "applies": False, "reason": f"aspect {aspect!r} != 9:16"}
        return {
            "name": check_name,
            "applies": True,
            "severity_on_fail": "flag",
            "image_url": result_url,
            "prompt": (
                "9:16 vertical image. Reels/Stories/TikTok safe zone: no critical text or product elements "
                "in the top 14% or bottom 20% — those regions get overlaid by UI/captions. "
                "Reply in JSON: {critical_in_top_14pct: bool, critical_in_bottom_20pct: bool, notes: string}."
            ),
        }
    if check_name == "negative_prompt_satisfaction":
        return {
            "name": check_name,
            "applies": True,
            "severity_on_fail": "flag",
            "image_url": result_url,
            "prompt": (
                "Inspect for forbidden patterns: neon colors, oversaturated palette, 3D plastic appearance, "
                "harsh shadows, hyperrealistic 3D illustrations on app screens, hallucinated wordmark (fake "
                "'kidsnovel' text), generic stock-photo feel. "
                "Reply in JSON: {forbidden_present: [name...], confidence: 0-1, notes: string}."
            ),
        }
    return {"name": check_name, "applies": False, "reason": "unknown check"}


CHECK_ORDER = [
    "logo_geometry",
    "brand_color_compliance",
    "copy_image_alignment",
    "real_child_likeness",
    "meta_char_limits",
    "safe_zone_compliance",
    "negative_prompt_satisfaction",
]


def run_inline_meta_check(row: dict) -> dict:
    """Check #5 — Meta char limits. Auto-fix if over."""
    primary = row.get("Meta Primary Text", "") or ""
    head = row.get("Meta Headline", "") or ""
    desc = row.get("Meta Description", "") or ""

    fixes: list[str] = []
    issues: list[str] = []

    over_primary = len(primary) > 125
    over_headline = len(head) > 40
    over_desc = len(desc) > 25

    fixed_primary = primary
    fixed_headline = head
    if over_primary and primary_text:
        fixed_primary = primary_text(primary, "")
        fixes.append(f"meta_primary_trimmed_from_{len(primary)}_to_{len(fixed_primary)}_chars")
    elif over_primary:
        issues.append(f"primary text {len(primary)} > 125 chars (normaliser unavailable)")

    if over_headline and headline:
        fixed_headline = headline(head)
        fixes.append(f"meta_headline_trimmed_from_{len(head)}_to_{len(fixed_headline)}_chars")
    elif over_headline:
        issues.append(f"headline {len(head)} > 40 chars (normaliser unavailable)")

    if over_desc:
        issues.append(f"description {len(desc)} > 25 chars (manual fix only — kidsnovel descriptions are usually blank)")

    if not (fixes or issues):
        return {"name": "meta_char_limits", "status": "pass", "notes": "all Meta fields within limits"}

    status = "flag"
    note_parts = []
    if fixes:
        note_parts.append("auto-fixed: " + ", ".join(fixes))
    if issues:
        note_parts.append("manual: " + "; ".join(issues))
    return {
        "name": "meta_char_limits",
        "status": status,
        "notes": " | ".join(note_parts),
        "auto_fixes_applied": fixes,
        "proposed_updates": {
            **({"Meta Primary Text": fixed_primary} if over_primary else {}),
            **({"Meta Headline": fixed_headline} if over_headline else {}),
        },
    }


def cmd_emit(args):
    raw = sys.stdin.read().strip()
    if not raw:
        sys.stderr.write("emit expects slate row JSON on stdin.\n")
        sys.exit(1)
    row = json.loads(raw)
    row_num = row.get("_row") or args.row
    if not row_num:
        sys.stderr.write("slate row JSON must include _row, or pass --row N.\n")
        sys.exit(1)

    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    prompts = []
    inline_results = []
    for check in CHECK_ORDER:
        spec = build_check_prompt(check, row)
        if spec.get("inline"):
            inline_results.append(run_inline_meta_check(row))
            continue
        if not spec.get("applies"):
            inline_results.append({
                "name": check, "status": "n/a", "notes": spec.get("reason", "")
            })
            continue
        # Write the vision prompt for the operator to run
        path = CACHE_DIR / f"critic-{row_num}-{check}.json"
        path.write_text(json.dumps(spec, indent=2, ensure_ascii=False))
        prompts.append({"check": check, "path": str(path).replace("\\", "/")})

    summary = {
        "ok": True,
        "row": row_num,
        "image_url": row.get("Result URL"),
        "inline_results": inline_results,
        "vision_prompts_emitted": prompts,
        "next_step": (
            "Run each prompt against your vision model of choice (Claude / GPT-4V). "
            "Pipe the responses into `aggregate` to get the final verdict."
        ),
    }
    print(json.dumps(summary, indent=2, ensure_ascii=False))


def aggregate_verdict(check_results: list[dict]) -> dict:
    """Roll up per-check results into a final verdict."""
    reject = any(c.get("status") == "reject" for c in check_results)
    flag = any(c.get("status") == "flag" for c in check_results)
    if reject:
        verdict = "reject"
    elif flag:
        verdict = "flag"
    else:
        verdict = "pass"
    fixes = []
    for c in check_results:
        fixes.extend(c.get("auto_fixes_applied", []))
    return {
        "verdict": verdict,
        "checks": check_results,
        "auto_fixes_applied": fixes,
        "human_review_required": True,
    }


def cmd_aggregate(args):
    raw = sys.stdin.read().strip()
    if not raw:
        sys.stderr.write("aggregate expects JSON array of check results on stdin.\n")
        sys.exit(1)
    results = json.loads(raw)
    print(json.dumps(aggregate_verdict(results), indent=2, ensure_ascii=False))


# ---- self-tests ----

def cmd_selftest(args):
    def ok(name, cond, hint=""):
        if cond:
            print(f"  PASS  {name}")
        else:
            sys.stderr.write(f"FAIL {name} :: {hint}\n")
            sys.exit(1)

    # build_check_prompt — applies / n/a
    row = {"Aspect": "1:1", "Result URL": "https://x/y.png"}
    p = build_check_prompt("safe_zone_compliance", row)
    ok("safe_zone n/a for 1:1", p["applies"] is False)

    row2 = {"Aspect": "9:16", "Result URL": "https://x/y.png"}
    p = build_check_prompt("safe_zone_compliance", row2)
    ok("safe_zone applies for 9:16", p["applies"] is True)
    ok("safe_zone has severity flag", p["severity_on_fail"] == "flag")

    p = build_check_prompt("real_child_likeness", row2)
    ok("real_child has severity reject", p["severity_on_fail"] == "reject")

    p = build_check_prompt("copy_image_alignment",
                           {"Aspect": "1:1", "Result URL": "u", "Hook Line (first 1.5s)": "x"})
    ok("copy_alignment applies when copy present", p["applies"] is True)
    p = build_check_prompt("copy_image_alignment",
                           {"Aspect": "1:1", "Result URL": "u"})
    ok("copy_alignment n/a when no copy", p["applies"] is False)

    # inline Meta char-limit check
    if primary_text and headline:
        long_primary = "a" * 200
        result = run_inline_meta_check({"Meta Primary Text": long_primary, "Meta Headline": "ok"})
        ok("over-limit primary text flagged", result["status"] == "flag")
        ok("over-limit primary text auto-fixed",
           any("meta_primary_trimmed" in f for f in result.get("auto_fixes_applied", [])))

        result = run_inline_meta_check({"Meta Primary Text": "ok", "Meta Headline": "x" * 80})
        ok("over-limit headline flagged", result["status"] == "flag")
        ok("over-limit headline auto-fixed",
           any("meta_headline_trimmed" in f for f in result.get("auto_fixes_applied", [])))

        result = run_inline_meta_check({"Meta Primary Text": "ok", "Meta Headline": "ok"})
        ok("under-limit Meta fields pass", result["status"] == "pass")
    else:
        ok("(copy_normaliser import skipped — sibling skill not present)", True)

    # aggregate verdict
    pass_checks = [{"name": "x", "status": "pass"}, {"name": "y", "status": "pass"}]
    v = aggregate_verdict(pass_checks)
    ok("all-pass → verdict pass", v["verdict"] == "pass")
    ok("human_review_required always true", v["human_review_required"] is True)

    mixed = [{"name": "x", "status": "pass"}, {"name": "y", "status": "flag"}]
    v = aggregate_verdict(mixed)
    ok("any flag → verdict flag", v["verdict"] == "flag")

    rejected = [
        {"name": "x", "status": "pass"},
        {"name": "y", "status": "reject"},
        {"name": "z", "status": "flag"},
    ]
    v = aggregate_verdict(rejected)
    ok("any reject → verdict reject (overrides flag)", v["verdict"] == "reject")

    # auto-fixes aggregation
    fixed_checks = [
        {"name": "x", "status": "pass"},
        {"name": "meta_char_limits", "status": "flag",
         "auto_fixes_applied": ["headline_trimmed_42_to_40"]},
    ]
    v = aggregate_verdict(fixed_checks)
    ok("auto_fixes propagated to verdict",
       v["auto_fixes_applied"] == ["headline_trimmed_42_to_40"])

    print("asset-critic self-tests PASS")


def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    p_e = sub.add_parser("emit")
    p_e.add_argument("--row", type=int)
    sub.add_parser("aggregate")
    sub.add_parser("selftest")
    args = ap.parse_args()
    {"emit": cmd_emit, "aggregate": cmd_aggregate, "selftest": cmd_selftest}[args.cmd](args)


if __name__ == "__main__":
    main()
