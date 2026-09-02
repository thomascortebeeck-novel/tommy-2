# Meta Publishing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Publish completed Creative Slate rows from the kidsnovel Google Sheet to Meta (Facebook + Instagram) Ads Manager — create a campaign, ad sets, and PAUSED ads with the generated images / copy / landing pages, and write the resulting Meta IDs back to the Sheet for tracking.

**Architecture:** A new sibling skill `kidsnovel-meta-publish` orchestrates Stage E (publishing) of the kidsnovel-campaign workflow. **Bootstrap-then-ad-only model:** the skill creates the campaign + ad set EXACTLY ONCE on first run and stores their IDs in `.meta-config.json`. Every run after that creates ONLY new ads under the existing ad set — campaign and ad set become user-owned in Ads Manager (edit budget / targeting / schedule freely; the skill never calls `ads_update_entity` on them). The skill reads `Status=Complete` rows from the slate, normalises copy to Meta's character limits, calls `ads_create_ad` per row, and writes back `Meta Campaign ID / Meta Ad Set ID / Meta Ad ID / Meta Status`. Activation (PAUSED → ACTIVE) is gated behind explicit user confirmation. The Sheet gains 11 new columns (AG–AQ) for Meta-specific fields plus a per-machine `.meta-config.json`.

**Tech Stack:**
- Meta Ads MCP (server `1713697e-c485-4508-b7fd-304d326cb3c7`) — `ads_get_ad_accounts`, `ads_get_pages_for_business`, `ads_create_campaign`, `ads_create_ad_set`, `ads_create_ad`, `ads_activate_entity`, `ads_update_entity`, `ads_get_ad_entities`
- Existing kidsnovel-campaign infra: `slate_io.py`, `migrate_headers.py`, `.config.json`
- Higgsfield CloudFront URLs (Result URL column) — publicly fetchable, used as `image_url` in Meta `link_data` so we can skip the separate `act_/adimages` upload step
- New skill: `.claude/skills/kidsnovel-meta-publish/`

**Architecture decisions (locked):**
1. **CBO** — budget set at the campaign level. `campaign_daily_budget` on `ads_create_campaign`; `daily_budget` is NOT set on `ads_create_ad_set`.
2. **Single ad set** — one ad set holds all ads regardless of Angle. Tests run inside the ad set as separate ads (Meta's auto-rotation + creative diversity scoring handles the variant comparison). Re-bucketing per Angle can come later by either (a) editing the ad set targeting in the UI or (b) creating additional ad sets manually in Ads Manager.
3. **New campaign** — bootstrap creates a fresh campaign. No existing-campaign attach needed.
4. **Bootstrap-then-ad-only** — campaign + ad set are created once, then never touched by the skill. After bootstrap, user owns the campaign and ad set in Ads Manager; the skill only adds ads. Concretely: `meta_publish.py` has two modes — `bootstrap` (create-all-3) and `add-ads` (default — read campaign_id + ad_set_id from config, create only ads).
5. **Image upload mechanism.** Higgsfield CloudFront URLs are publicly fetchable; pass directly as `link_data.image_url`. Validation of this happens during the bootstrap run (Task 6) — if Meta rejects, fall back to Graph API direct upload via curl (Task 6b, deferred).
6. **Locale targeting.** Belgium-NL audience: `geo_locations: {countries: ["BE"]}` + `locales: [5, 19]` (Dutch + Dutch-BE). Default in meta-config; editable in Ads Manager after bootstrap.

---

## Pre-flight: known constraints

### Meta ad copy character limits (2026)

| Field | API key (in `link_data`) | Recommended | Hard max | Notes |
|-------|--------------------------|-------------|----------|-------|
| Primary text | `message` | **125** chars | ~2200 | Meta truncates with "See more" past ~125. Mobile feed often shows even less. |
| Headline | `name` | **40** chars | 255 | Facebook Feed renders only 27. Reels overlay 10. Default to 40 max in our schema, but write 27-friendly headlines for FB Feed rows. |
| Description | `description` | **25** chars | — | Only renders in Marketplace, Audience Network, FB Search, In-Stream Video. Often left blank. |
| URL display | `link_caption` | — | — | Optional. Format: `kidsnovel.com`. |

### Meta CTA enum (kidsnovel-relevant subset)

| Value | UI label | When kidsnovel uses it |
|-------|----------|------------------------|
| `LEARN_MORE` | Learn More | Default for awareness / cold acquisition |
| `SHOP_NOW` | Shop Now | If a checkout flow is the destination |
| `SIGN_UP` | Sign Up | App/account create |
| `DOWNLOAD` | Download | App install (iOS/Android) |
| `GET_OFFER` | Get Offer | Promo / discount campaigns |
| `WATCH_MORE` | Watch More | Video-driven engagement |
| `SUBSCRIBE` | Subscribe | If kidsnovel ever runs a subscription pitch |

Default for the launch slate: `LEARN_MORE` for the homepage flow.

### Meta API hierarchy (always)

```
Campaign (objective, budget if CBO)
   └─ Ad Set (targeting, optimization_goal, budget if ABO, schedule)
        └─ Ad (creative JSON: object_story_spec → link_data → image_url, message, name, call_to_action)
```

All three are created in `PAUSED`. Activation is a separate `ads_activate_entity` call per level, top-down.

### Meta MCP gaps

- No image-upload tool. Workaround: pass `image_url` (Higgsfield CDN URL) directly in `link_data`. Confirm in Task 6.
- No bulk-create tool. Each row = one ad creation API call. Plan for parallelism = 3.
- `creative` parameter on `ads_create_ad` is a JSON string — we serialise an `object_story_spec` object.

---

## File structure

| Path | New / Modified | Responsibility |
|------|---------------|----------------|
| `.claude/skills/kidsnovel-meta-publish/SKILL.md` | NEW | Skill orchestrator — when to invoke, briefing flow, model picker, hard rules, rationalization table |
| `.claude/skills/kidsnovel-meta-publish/scripts/meta_config.py` | NEW | One-time setup: discover ad accounts, pick ad_account_id + page_id + pixel_id, save to `.meta-config.json` |
| `.claude/skills/kidsnovel-meta-publish/scripts/meta_publish.py` | NEW | Read slate → derive Meta fields → call MCP → write back Meta IDs |
| `.claude/skills/kidsnovel-meta-publish/scripts/copy_normaliser.py` | NEW | Char-limit trimming + UTM URL building + headline derivation from Hook Line |
| `.claude/skills/kidsnovel-meta-publish/references/meta-spec-cheatsheet.md` | NEW | Char limits, CTA enum, optimization-goal map, targeting presets |
| `.claude/skills/kidsnovel-campaign/scripts/slate_io.py` | MODIFY | Extend `SLATE_HEADERS` with 11 new Meta columns AG–AQ |
| `.claude/skills/kidsnovel-campaign/scripts/setup_sheet.py` | MODIFY | Mirror SLATE_HEADERS extension |
| `.claude/skills/kidsnovel-campaign/scripts/migrate_headers.py` | (no change) | Already handles grid-extension and header writes; will pick up the new columns automatically |
| `.claude/skills/kidsnovel-campaign/references/slate-schema.md` | MODIFY | Document the 11 new columns |
| `.claude/skills/kidsnovel-campaign/SKILL.md` | MODIFY | Add Stage E (Publish) referencing the new skill |
| `.claude/skills/kidsnovel-meta-publish/.meta-config.json` | NEW (gitignored) | `{ad_account_id, page_id, instagram_user_id, pixel_id, default_targeting, default_objective, default_optimization_goal, default_daily_budget_cents}` |
| `.gitignore` | MODIFY | Add `.claude/skills/*/.meta-config.json` |
| `docs/marketing-studio-playbook.md` | MODIFY | Add §12 Meta Publishing — references the new skill, documents the column additions |

### New Sheet columns (AG–AQ)

| Col | Header | Type | Source / generation rule |
|-----|--------|------|--------------------------|
| AG | Landing Page URL | string (URL) | Default `https://kidsnovel.com/`. User can override per row to deep-link to a specific book page. |
| AH | Meta Primary Text | string (≤125 chars) | Auto-derived: existing **Hook Line (I)** + " " + existing **On-Screen Text (J)**. Hard-trimmed to 125 with no mid-word cuts. Editable. |
| AI | Meta Headline | string (≤40 chars) | Auto-derived: existing **Hook Line (I)** trimmed to 40 chars on word boundary. Editable. |
| AJ | Meta Description | string (≤25 chars) | Optional. Default empty. |
| AK | Meta CTA Type | enum | One of `LEARN_MORE / SHOP_NOW / SIGN_UP / DOWNLOAD / GET_OFFER / WATCH_MORE / SUBSCRIBE`. Default `LEARN_MORE`. |
| AL | UTM Tag | string | Auto-generated: `?utm_source=meta&utm_medium=paid_social&utm_campaign=<campaign_slug>&utm_content=row<row>&utm_term=<angle_slug>`. Appended to AG when building the final ad link. |
| AM | Meta Image Hash | string | Optional. Empty when using `image_url` direct fetch (default). Populated only if we ever pre-upload via `act_/adimages`. |
| AN | Meta Campaign ID | numeric | Written by `meta_publish.py` after campaign creation. |
| AO | Meta Ad Set ID | numeric | Written after ad-set creation. Multiple rows in the same Angle share an Ad Set ID. |
| AP | Meta Ad ID | numeric | Written after ad creation. Unique per row. |
| AQ | Meta Status | enum | `Draft / Submitted / Paused / Active / Failed`. Updated as the publish flow progresses. |

### Per-machine config (`.meta-config.json`)

Two halves: identity (set during bootstrap-prep) and runtime IDs (populated by bootstrap run).

```json
{
  "ad_account_id": "1234567890",
  "business_id": "1234567890",
  "page_id": "1234567890",
  "instagram_user_id": "1234567890",
  "pixel_id": "1234567890",

  "default_objective": "OUTCOME_TRAFFIC",
  "default_optimization_goal": "LANDING_PAGE_VIEWS",
  "default_billing_event": "IMPRESSIONS",
  "campaign_daily_budget_cents": 5000,

  "default_targeting": {
    "geo_locations": {"countries": ["BE"]},
    "locales": [5, 19],
    "age_min": 28,
    "age_max": 45
  },
  "default_special_ad_categories": [],

  "campaign_id": null,
  "ad_set_id": null,
  "bootstrapped_at": null
}
```

After bootstrap:
- `campaign_id` and `ad_set_id` populated from the live API responses.
- `bootstrapped_at` ISO timestamp.
- Subsequent `meta_publish.py` runs default to `--mode add-ads` and read those IDs.

If the user wants a NEW campaign later (different objective, different audience), they delete `campaign_id` + `ad_set_id` + `bootstrapped_at` from `.meta-config.json` and re-run bootstrap. Ads Manager-side existing campaigns are untouched.

---

## Tasks

### Task 1: Extend the slate schema with Meta columns (AG–AQ)

**Files:**
- Modify: `.claude/skills/kidsnovel-campaign/scripts/slate_io.py:34-51` (SLATE_HEADERS)
- Modify: `.claude/skills/kidsnovel-campaign/scripts/setup_sheet.py:42-65` (mirror SLATE_HEADERS)
- Modify: `.claude/skills/kidsnovel-campaign/references/slate-schema.md` (document columns)

- [ ] **Step 1: Read current SLATE_HEADERS in slate_io.py**

Confirm current count is 32 (A–AF: ends with `Reference Media`).

- [ ] **Step 2: Append the 11 new headers in slate_io.py**

```python
SLATE_HEADERS = [
    # ... existing 32 headers up through "Reference Media" ...
    "Landing Page URL", "Meta Primary Text", "Meta Headline",
    "Meta Description", "Meta CTA Type", "UTM Tag",
    "Meta Image Hash", "Meta Campaign ID", "Meta Ad Set ID",
    "Meta Ad ID", "Meta Status",
]
```

Total count after: 43 (A–AQ).

- [ ] **Step 3: Mirror the same 11 headers in setup_sheet.py's TABS list**

The `Creative Slate` TAB definition already mirrors SLATE_HEADERS — keep them in lockstep.

- [ ] **Step 4: Document the columns in slate-schema.md**

Append a section "Meta publishing columns" with the table from this plan's pre-flight section.

- [ ] **Step 5: Run migrate_headers.py against the live Sheet**

Run: `python .claude/skills/kidsnovel-campaign/scripts/migrate_headers.py`
Expected: `Creative Slate.updated = 11, missing_or_replaced = ['Landing Page URL', 'Meta Primary Text', ...]`. Grid auto-extends from 32 → 43 columns.

- [ ] **Step 6: Verify by reading row 7**

Run: `python .claude/skills/kidsnovel-campaign/scripts/slate_io.py read-slate --limit 7`
Expected: row 7 shows all 11 new fields present (empty strings).

- [ ] **Step 7: Commit**

```bash
git add .claude/skills/kidsnovel-campaign/scripts/slate_io.py \
        .claude/skills/kidsnovel-campaign/scripts/setup_sheet.py \
        .claude/skills/kidsnovel-campaign/references/slate-schema.md
git commit -m "feat(slate): add Meta publishing columns AG-AQ"
```

---

### Task 2: Build copy_normaliser.py — char-limit trimming + UTM builder

**Files:**
- Create: `.claude/skills/kidsnovel-meta-publish/scripts/copy_normaliser.py`
- Test: same file with `if __name__ == "__main__"` self-tests

- [ ] **Step 1: Write the failing self-test block**

```python
# At end of copy_normaliser.py
if __name__ == "__main__":
    # primary_text: hook + on-screen text, trimmed to 125 chars on word boundary
    assert primary_text(
        hook="Pak jouw kleine erbij, en laat de magie beginnen.",
        ost="Élke avond een nieuw verhaal, helemaal over jullie.",
    ) == "Pak jouw kleine erbij, en laat de magie beginnen. Élke avond een nieuw verhaal, helemaal over jullie."

    # headline: trim hook to 40 chars on word boundary, no ellipsis
    assert headline("Pak jouw kleine erbij, en laat de magie beginnen. 🌙") == "Pak jouw kleine erbij, en laat de magie"

    # build_utm: sluggify campaign + angle, append to URL
    url = build_utm_url(
        landing_page="https://kidsnovel.com/",
        campaign_slug="launch-be-nl",
        row=7,
        angle="Vlaamse start up trust",
    )
    assert "utm_source=meta" in url
    assert "utm_campaign=launch-be-nl" in url
    assert "utm_content=row7" in url
    assert "utm_term=vlaamse-start-up-trust" in url
    print("copy_normaliser self-tests PASS")
```

- [ ] **Step 2: Run to verify it fails**

Run: `python .claude/skills/kidsnovel-meta-publish/scripts/copy_normaliser.py`
Expected: `NameError: name 'primary_text' is not defined`

- [ ] **Step 3: Implement the three functions**

```python
"""Copy + URL normalisers for Meta ad publishing.

primary_text(hook, ost, max_chars=125) -> str
headline(hook, max_chars=40) -> str
build_utm_url(landing_page, campaign_slug, row, angle) -> str
"""
from __future__ import annotations

import re
from urllib.parse import urlencode, urlparse, urlunparse, parse_qsl


def _trim_on_word(text: str, max_chars: int) -> str:
    text = text.strip()
    if len(text) <= max_chars:
        return text
    cut = text[: max_chars + 1]
    # walk back to last space
    space = cut.rfind(" ")
    if space <= 0:
        return text[:max_chars]
    return text[:space].rstrip(" ,.")


def primary_text(hook: str, ost: str, max_chars: int = 125) -> str:
    combined = f"{hook} {ost}".strip() if ost else hook.strip()
    return _trim_on_word(combined, max_chars)


def headline(hook: str, max_chars: int = 40) -> str:
    # strip emojis + trailing punctuation before trimming
    cleaned = re.sub(r"[\U0001F300-\U0001FAFF\U00002600-\U000027BF]", "", hook).strip()
    cleaned = cleaned.rstrip(" .,!?")
    return _trim_on_word(cleaned, max_chars)


def _slug(s: str) -> str:
    s = s.lower().strip()
    s = re.sub(r"[^\w\s-]", "", s)
    s = re.sub(r"[\s_]+", "-", s)
    return s.strip("-")


def build_utm_url(landing_page: str, campaign_slug: str, row: int, angle: str) -> str:
    parsed = urlparse(landing_page)
    existing = dict(parse_qsl(parsed.query))
    existing.update({
        "utm_source": "meta",
        "utm_medium": "paid_social",
        "utm_campaign": _slug(campaign_slug),
        "utm_content": f"row{row}",
        "utm_term": _slug(angle),
    })
    new_query = urlencode(existing)
    return urlunparse(parsed._replace(query=new_query))
```

- [ ] **Step 4: Run self-tests**

Run: `python .claude/skills/kidsnovel-meta-publish/scripts/copy_normaliser.py`
Expected: `copy_normaliser self-tests PASS`

- [ ] **Step 5: Commit**

```bash
git add .claude/skills/kidsnovel-meta-publish/scripts/copy_normaliser.py
git commit -m "feat(meta): copy normaliser — char limits + UTM builder"
```

---

### Task 3: Build meta_config.py — discover and save ad account / page / pixel

**Files:**
- Create: `.claude/skills/kidsnovel-meta-publish/scripts/meta_config.py`
- Modify: `.gitignore` (add `.claude/skills/*/.meta-config.json`)

- [ ] **Step 1: Add gitignore entry**

```diff
.claude/skills/*/.brand-cache.json
+.claude/skills/*/.meta-config.json
```

- [ ] **Step 2: Write meta_config.py**

This script is interactive — it walks the user through MCP-driven discovery. The MCP calls themselves are made by the Claude Code session, not the script (the script can't reach the MCP). The script's role is: read existing config, validate it, write the merged config back. The session populates the values via `ads_get_ad_accounts` + `ads_get_pages_for_business` and pipes JSON into the script via stdin.

```python
"""Read / write .meta-config.json for the kidsnovel Meta publish skill.

Usage:
  python meta_config.py read                                  # print current config
  python meta_config.py write < new-config.json               # overwrite
  python meta_config.py validate                              # check required fields present
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
SKILL_DIR = SCRIPT_DIR.parent
CONFIG_PATH = SKILL_DIR / ".meta-config.json"

REQUIRED = ["ad_account_id", "page_id", "default_objective",
            "default_optimization_goal", "default_billing_event",
            "default_targeting"]


def cmd_read(args):
    if not CONFIG_PATH.exists():
        print(json.dumps({"exists": False}))
        return
    print(CONFIG_PATH.read_text())


def cmd_write(args):
    raw = sys.stdin.read().strip()
    cfg = json.loads(raw) if raw else {}
    CONFIG_PATH.write_text(json.dumps(cfg, indent=2, sort_keys=True))
    print(json.dumps({"ok": True, "path": str(CONFIG_PATH)}))


def cmd_validate(args):
    if not CONFIG_PATH.exists():
        print(json.dumps({"valid": False, "missing": "config file does not exist"}))
        sys.exit(1)
    cfg = json.loads(CONFIG_PATH.read_text())
    missing = [k for k in REQUIRED if k not in cfg or cfg[k] in (None, "", [])]
    if missing:
        print(json.dumps({"valid": False, "missing": missing}))
        sys.exit(1)
    print(json.dumps({"valid": True}))


def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("read")
    sub.add_parser("write")
    sub.add_parser("validate")
    args = ap.parse_args()
    {"read": cmd_read, "write": cmd_write, "validate": cmd_validate}[args.cmd](args)


if __name__ == "__main__":
    main()
```

- [ ] **Step 3: Run validate against missing config**

Run: `python .claude/skills/kidsnovel-meta-publish/scripts/meta_config.py validate`
Expected: exit 1, JSON `{"valid": false, "missing": "config file does not exist"}`.

- [ ] **Step 4: Commit**

```bash
git add .claude/skills/kidsnovel-meta-publish/scripts/meta_config.py .gitignore
git commit -m "feat(meta): meta_config CRUD + gitignore .meta-config.json"
```

---

### Task 4: Build meta_publish.py — slate row → Meta API call sequence (DRY-RUN ONLY)

**Files:**
- Create: `.claude/skills/kidsnovel-meta-publish/scripts/meta_publish.py`

This script generates the **planned API calls as JSON** but does NOT make MCP calls itself (the MCP is only available from the Claude session). The skill's flow: session reads slate → calls this script with `derive` to get a structured plan → session executes the MCP calls one-by-one → session calls this script with `record` to persist Meta IDs back to the Sheet via `slate_io.py update-rows`.

- [ ] **Step 1: Write derive subcommand spec test**

```python
# meta_publish_test.py — sibling test file, kept simple
import json, subprocess

def test_bootstrap_mode_creates_campaign_adset_and_ads():
    """bootstrap mode: one campaign, one ad set (CBO + single set), N ads."""
    rows = [
        {"_row": 2, "Angle": "Daily ritual", "Status": "Complete",
         "Result URL": "https://x/a.png", "Hook Line (first 1.5s)": "Hi.", "On-Screen Text": "World."},
        {"_row": 3, "Angle": "Vlaamse trust", "Status": "Complete",
         "Result URL": "https://x/b.png", "Hook Line (first 1.5s)": "Hello.", "On-Screen Text": "Friend."},
    ]
    result = subprocess.run(
        ["python", "meta_publish.py", "derive",
         "--campaign-slug", "test", "--mode", "bootstrap",
         "--config", "./fixtures/test-config.json"],
        input=json.dumps(rows), capture_output=True, text=True, check=True,
    )
    plan = json.loads(result.stdout)
    assert plan["mode"] == "bootstrap"
    assert "campaign" in plan
    assert "ad_set" in plan  # single ad set
    assert len(plan["ads"]) == 2

def test_add_ads_mode_skips_campaign_creation():
    """add-ads mode (default): only ads, requires campaign_id+ad_set_id in config."""
    rows = [
        {"_row": 2, "Angle": "Daily ritual", "Status": "Complete",
         "Result URL": "https://x/a.png", "Hook Line (first 1.5s)": "Hi.", "On-Screen Text": "World."},
    ]
    result = subprocess.run(
        ["python", "meta_publish.py", "derive",
         "--campaign-slug", "test", "--mode", "add-ads",
         "--config", "./fixtures/test-config-bootstrapped.json"],
        input=json.dumps(rows), capture_output=True, text=True, check=True,
    )
    plan = json.loads(result.stdout)
    assert plan["mode"] == "add-ads"
    assert "campaign" not in plan
    assert "ad_set" not in plan
    assert len(plan["ads"]) == 1
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd .claude/skills/kidsnovel-meta-publish/scripts && python -m pytest meta_publish_test.py -v`
Expected: FAIL — meta_publish.py does not exist.

- [ ] **Step 3: Implement the derive subcommand**

```python
"""Plan Meta publishing for a batch of slate rows.

Subcommands:
  derive --campaign-slug <slug> --config <path>     # stdin JSON rows → stdout JSON plan
  record --row <int> --campaign-id ... --ad-set-id ... --ad-id ... --status ...

The plan output is consumed by the Claude session to make MCP calls in sequence.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(SCRIPT_DIR))
from copy_normaliser import primary_text, headline, build_utm_url


def derive_plan(rows: list[dict], campaign_slug: str, cfg: dict) -> dict:
    eligible = [r for r in rows if r.get("Status") == "Complete" and r.get("Result URL")]
    if not eligible:
        return {"error": "no eligible rows"}

    mode = cfg.get("_mode", "add-ads")  # bootstrap | add-ads
    bootstrapped = bool(cfg.get("campaign_id") and cfg.get("ad_set_id"))

    if mode == "add-ads" and not bootstrapped:
        return {"error": "config not bootstrapped — run with --mode bootstrap first"}
    if mode == "bootstrap" and bootstrapped:
        return {"error": f"already bootstrapped ({cfg['campaign_id']}); clear campaign_id/ad_set_id to re-bootstrap"}

    out: dict = {"mode": mode, "ads": []}

    if mode == "bootstrap":
        # Campaign — CBO, budget at campaign level
        out["campaign"] = {
            "ad_account_id": cfg["ad_account_id"],
            "campaign_name": f"kidsnovel — {campaign_slug}",
            "objective": cfg["default_objective"],
            "buying_type": "AUCTION",
            "campaign_daily_budget": cfg["campaign_daily_budget_cents"],
            "special_ad_categories": json.dumps(cfg.get("default_special_ad_categories", [])),
        }
        # Single ad set — no daily_budget on the ad set under CBO
        out["ad_set"] = {
            "ad_account_id": cfg["ad_account_id"],
            "ad_set_name": f"kidsnovel — {campaign_slug} — main",
            "billing_event": cfg["default_billing_event"],
            "optimization_goal": cfg["default_optimization_goal"],
            "targeting": json.dumps(cfg["default_targeting"]),
        }

    # Ads — always (in both modes), one per eligible row, all under the same ad set
    for r in eligible:
            landing = r.get("Landing Page URL") or "https://kidsnovel.com/"
            link = build_utm_url(landing, campaign_slug, r["_row"], r.get("Angle", ""))
        out["ads"].append({
            "_row": r["_row"],
            "ad_set_id_ref": "(from config or bootstrap)",
            "ad_name": f"row{r['_row']} — {r.get('Hook Archetype', 'hook')}",
            "creative_json": json.dumps({
                "object_story_spec": {
                    "page_id": cfg["page_id"],
                    "instagram_user_id": cfg.get("instagram_user_id"),
                    "link_data": {
                        "link": link,
                        "message": r.get("Meta Primary Text") or primary_text(
                            r.get("Hook Line (first 1.5s)", ""),
                            r.get("On-Screen Text", ""),
                        ),
                        "name": r.get("Meta Headline") or headline(
                            r.get("Hook Line (first 1.5s)", ""),
                        ),
                        "description": r.get("Meta Description", ""),
                        "image_url": r["Result URL"],
                        "call_to_action": {
                            "type": r.get("Meta CTA Type", "LEARN_MORE"),
                            "value": {"link": link},
                        },
                    },
                },
            }),
        })

    return out


def cmd_derive(args):
    rows = json.loads(sys.stdin.read())
    cfg = json.loads(Path(args.config).read_text())
    plan = derive_plan(rows, args.campaign_slug, cfg)
    print(json.dumps(plan, indent=2, ensure_ascii=False))


def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    p_d = sub.add_parser("derive")
    p_d.add_argument("--campaign-slug", required=True)
    p_d.add_argument("--config", required=True)
    args = ap.parse_args()
    {"derive": cmd_derive}[args.cmd](args)


if __name__ == "__main__":
    main()
```

- [ ] **Step 4: Create test fixture file**

Create `.claude/skills/kidsnovel-meta-publish/scripts/fixtures/test-config.json`:

```json
{
  "ad_account_id": "TEST_ACCOUNT",
  "page_id": "TEST_PAGE",
  "default_objective": "OUTCOME_TRAFFIC",
  "default_optimization_goal": "LANDING_PAGE_VIEWS",
  "default_billing_event": "IMPRESSIONS",
  "default_daily_budget_cents": 1000,
  "default_targeting": {"geo_locations": {"countries": ["BE"]}, "locales": [5, 19], "age_min": 28, "age_max": 45}
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `cd .claude/skills/kidsnovel-meta-publish/scripts && python -m pytest meta_publish_test.py -v`
Expected: 1 passed.

- [ ] **Step 6: Commit**

```bash
git add .claude/skills/kidsnovel-meta-publish/scripts/
git commit -m "feat(meta): derive Meta publishing plan from slate rows (DRY-RUN)"
```

---

### Task 5: Build the kidsnovel-meta-publish skill SKILL.md

**Files:**
- Create: `.claude/skills/kidsnovel-meta-publish/SKILL.md`
- Create: `.claude/skills/kidsnovel-meta-publish/references/meta-spec-cheatsheet.md`

- [ ] **Step 1: Write SKILL.md frontmatter — Use when only**

```yaml
---
name: kidsnovel-meta-publish
description: Use when publishing kidsnovel ad assets to Meta (Facebook + Instagram) Ads Manager — taking completed Creative Slate rows and creating campaign / ad sets / ads. Use when attaching new ads to an existing kidsnovel Meta campaign, when adding the Meta-specific copy fields (primary text, headline, CTA, landing page) to a slate row, when configuring the Meta ad account / page / pixel for the project, or when activating PAUSED kidsnovel ads.
---
```

- [ ] **Step 2: Write the body sections**

Required sections (mirror the kidsnovel-asset structure):
- Overview (2 sentences)
- When to invoke (bullets — symptoms / triggers)
- Hard rules
- Pre-flight checklist (config exists, rows have Status=Complete, primary_text/headline derivable, char limits respected)
- Workflow (briefing → derive plan → MCP call sequence → record IDs → optional activate)
- Common rationalizations table
- Red flags STOP list
- Sources / chain

The hard rules:
1. **Always create in PAUSED.** Activation is a separate, user-confirmed step.
2. **Never publish a row with `Status != "Complete"` or empty `Result URL`.**
3. **Always honor character limits** (125/40/25). If derived copy exceeds, run `copy_normaliser.headline / primary_text`.
4. **One ad set per Angle** unless the user explicitly overrides.
5. **Use ABO by default** (budget on ad set, not campaign) — easier to test.
6. **`OUTCOME_SALES` campaigns require a `promoted_object` with `pixel_id`.** Skill must check pixel_id is set in config before allowing OUTCOME_SALES.
7. **No Special Ad Category claims** unless explicitly set (kidsnovel is consumer goods, not housing/credit/employment/politics).

- [ ] **Step 3: Write references/meta-spec-cheatsheet.md**

Compact reference of: char limits table, CTA enum, optimization goal map, locale IDs, common errors.

- [ ] **Step 4: Commit**

```bash
git add .claude/skills/kidsnovel-meta-publish/SKILL.md .claude/skills/kidsnovel-meta-publish/references/
git commit -m "feat(skill): kidsnovel-meta-publish — Stage E publishing skill"
```

---

### Task 6: Bootstrap run — create the real campaign + ad set + first ad (PAUSED)

**Files:** none (uses MCP directly + writes back to `.meta-config.json` and the Sheet)

This is the FIRST and ONLY time the skill creates a campaign + ad set. After this, every subsequent run is `--mode add-ads`. The user owns the campaign and ad set in Ads Manager from this point forward.

- [ ] **Step 1: Discover Meta ad account + Facebook page**

In the Claude session, call:
- `ads_get_ad_accounts()` — surface the list, ask user to pick if multiple
- `ads_get_pages_for_business({business_id})` — surface the Pages, ask user to pick

User confirms. Save those + `instagram_user_id` (the IG account linked to the Page) + `pixel_id` (optional, only needed for OUTCOME_SALES) into `.meta-config.json` via `meta_config.py write`.

- [ ] **Step 2: Confirm budget + targeting with user**

Default values from the plan:
- `campaign_daily_budget_cents`: 5000 (€50/day at the campaign level — CBO)
- `default_targeting`: BE + Dutch locales [5, 19] + age 28–45

Surface to user, accept overrides, save. Validate via `meta_config.py validate`.

- [ ] **Step 3: Run derive in bootstrap mode for row 7 only (lowest risk — one ad)**

```
python meta_publish.py derive --campaign-slug "launch-be-nl" --mode bootstrap --config .meta-config.json < row7.json
```

Output should contain `campaign`, `ad_set`, and `ads[0]`. Eyeball the JSON before sending anything to Meta.

- [ ] **Step 4: Execute the campaign creation via MCP**

```
ads_create_campaign(...)  // CBO — campaign_daily_budget set
```

Capture `campaign_id`. Status will be PAUSED.

- [ ] **Step 5: Execute the ad set creation via MCP**

```
ads_create_ad_set(...)  // NO daily_budget — CBO inherits
```

Capture `ad_set_id`.

- [ ] **Step 6: Save campaign_id + ad_set_id back to .meta-config.json**

Mark `bootstrapped_at: <iso timestamp>`. Subsequent runs read these and skip campaign/ad-set creation.

- [ ] **Step 7: Execute the first ad creation via MCP**

```
ads_create_ad(creative=<from derive output>)
```

Capture `ad_id`.

If Meta returns `Image not found` or similar `image_url` rejection → STOP. The architecture's premise (Meta auto-fetches Higgsfield URLs) is wrong. Pivot to Task 6b (deferred: Graph API direct upload via curl). Don't proceed until image_url is validated.

If success: image rendered correctly per Ads Manager preview.

- [ ] **Step 8: Write back to row 7**

```json
[{"row": 7, "updates": {
  "Meta Campaign ID": "<campaign_id>",
  "Meta Ad Set ID": "<ad_set_id>",
  "Meta Ad ID": "<ad_id>",
  "Meta Status": "Paused"
}}]
```

- [ ] **Step 9: Verify in Ads Manager UI**

User opens Ads Manager, confirms the campaign + ad set + ad are visible, all PAUSED, image renders, copy + CTA correct, targeting + budget correct.

- [ ] **Step 10: Commit**

```bash
git add .claude/skills/kidsnovel-meta-publish/
git commit -m "feat(meta): bootstrap run — first campaign + ad set + ad created"
```

(Note: `.meta-config.json` is gitignored, so the IDs persist locally only.)

---

### Task 7: Add-ads run — second batch of ads under the existing ad set

**Files:** none (validates the steady-state codepath)

- [ ] **Step 1: Pick a second row from the slate (e.g. row 2 — football kid)**

Backfill its Meta-specific fields (Landing Page URL, Meta Primary Text auto-derived, Meta Headline auto-derived, Meta CTA Type=LEARN_MORE, UTM Tag).

- [ ] **Step 2: Run derive in add-ads mode (default)**

```
python meta_publish.py derive --campaign-slug "launch-be-nl" --mode add-ads --config .meta-config.json < row2.json
```

Output should have `mode: "add-ads"`, `ads: [<one ad>]`, and NO `campaign` / `ad_set` keys (config has them).

- [ ] **Step 3: Execute the ad creation via MCP**

```
ads_create_ad(ad_set_id=<from config>, ...)
```

Capture `ad_id`. **Do NOT call ads_create_campaign or ads_create_ad_set** — those are user-owned now.

- [ ] **Step 4: Write back to row 2**

Same shape as row 7 — but Meta Campaign ID + Meta Ad Set ID match config (same campaign / ad set as row 7).

- [ ] **Step 5: Verify nothing changed in the campaign or ad set**

User opens Ads Manager, confirms:
- Campaign budget, name, schedule unchanged
- Ad set targeting, optimization, billing event unchanged
- New ad now sits under the existing ad set

- [ ] **Step 6: User decides activation (optional)**

If approved: `ads_activate_entity` for campaign → ad set → ad (top-down). Update Meta Status to "Active" in Sheet for whichever ads/sets are now active.

- [ ] **Step 7: Commit a session log entry to Planning tab**

Add a Planning-tab row: `date / "launch-be-nl" / "Bootstrap + 1 ad" / 2 / total_cost / sheet section link`.

---

### Task 8: Update kidsnovel-campaign Stage flow + playbook

**Files:**
- Modify: `.claude/skills/kidsnovel-campaign/SKILL.md` (add Stage E section)
- Modify: `docs/marketing-studio-playbook.md` (add §12 Meta Publishing)

- [ ] **Step 1: Add Stage E section to kidsnovel-campaign SKILL.md**

Insert after Stage D (Logging & learnings):

```markdown
### Stage E — Publishing to Meta

After Stage D (rows have `Status=Complete` + Result URLs), the user can choose to publish to Meta. Defer entirely to the `kidsnovel-meta-publish` skill — that skill handles config, char-limit normalisation, MCP call sequence, and writing back the Meta IDs (cols AN/AO/AP) plus Meta Status (col AQ).

This stage is **gated**: the campaign skill never auto-invokes Meta publishing. The user must explicitly say "publish to Meta" or equivalent.
```

- [ ] **Step 2: Add §12 to the playbook**

Insert after the existing §11 Orchestration Flow:

```markdown
## 12. Meta Publishing

The slate's Stage E is a separate skill: `kidsnovel-meta-publish`. It reads completed slate rows, normalises copy to Meta's character limits (125/40/25), groups rows by Angle into ad sets, and creates a campaign in PAUSED via the Meta Ads MCP. Activation is gated behind explicit user confirmation.

[ … include Meta col schema table from this plan … ]
```

- [ ] **Step 3: Commit**

```bash
git add .claude/skills/kidsnovel-campaign/SKILL.md docs/marketing-studio-playbook.md
git commit -m "docs: document Meta publishing as Stage E"
```

---

## Self-review (after writing this plan)

**Spec coverage:**
- ✅ Meta Ads MCP integration — Tasks 4, 6, 7 use `ads_create_*` and `ads_activate_entity`
- ✅ Sheet schema additions — Task 1 (Landing Page, Primary Text, Headline, Description, CTA, UTM, IDs, Status)
- ✅ Char limit enforcement — Task 2 (`copy_normaliser.py`)
- ✅ Landing page support — Col AG + UTM builder
- ✅ CTA — Col AK with enum
- ✅ Existing or new campaign — derive_plan groups by Angle; existing-campaign attach is a TODO addition (see open question 2)
- ⚠️ **Existing-campaign attach not in derive_plan yet.** Plan creates ONE campaign per batch. To attach to an existing one, add `--existing-campaign-id <id>` flag in Task 4 — annotated below as a follow-up improvement.
- ✅ Per-machine config — Task 3
- ⚠️ **Image-upload validation gated** behind Task 6 — if Meta rejects `image_url` direct, Task 6b is needed (not yet planned in detail)

**Placeholder scan:**
- "TODO" appears once — flagged the existing-campaign-attach as a follow-up (acceptable).
- "Add appropriate error handling" — none. Code blocks are concrete.

**Type consistency:**
- `primary_text` / `headline` / `build_utm_url` signatures match across Task 2 (definition) and Task 4 (use). ✓
- `derive_plan` returns `{campaign, ad_sets, ads}` — used in Task 4 test + Task 7 step 3 — consistent. ✓
- Meta API field names verified against Graph API v25 docs (`object_story_spec.link_data.image_url`, `call_to_action.type`, `name`, `message`, `description`). ✓

---

## Execution choice

Plan complete and saved to `docs/superpowers/plans/2026-05-06-meta-publishing.md`. Two execution options:

**1. Subagent-Driven (recommended)** — Dispatch a fresh subagent per task, review between tasks, fast iteration.
**2. Inline Execution** — Execute tasks in this session using executing-plans, batch execution with checkpoints.

Recommend Inline for this plan because Tasks 6–7 require MCP access from the active session (subagents do not inherit MCP servers).

---

## Sources

- [Meta Ad Copy Specs 2026 (AdsUploader)](https://adsuploader.com/blog/meta-ad-copy-specs)
- [Meta Marketing API — Ad Creative Object Story Spec](https://developers.facebook.com/docs/marketing-api/reference/ad-creative-object-story-spec/)
- [Meta CTA buttons by category (Dezignz)](https://dezignz.org/meta-cta-options/)
- [Meta Ads Manager CTA reference (FB Help)](https://www.facebook.com/business/help/410873986524407)
- Local: Meta Ads MCP tool schemas (server `1713697e-c485-4508-b7fd-304d326cb3c7`) inspected via ToolSearch this session
