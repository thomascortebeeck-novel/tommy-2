---
name: kidsnovel-meta-publish
description: Use when publishing kidsnovel ad assets from the Creative Slate to Meta (Facebook + Instagram) Ads Manager. Use when bootstrapping the kidsnovel Meta campaign for the first time, when adding new ads under the existing kidsnovel campaign + ad set, when filling Meta-specific slate fields (Landing Page URL, Meta Primary Text, Meta Headline, Meta CTA Type, UTM Tag), when configuring the Meta ad account / Page / pixel for kidsnovel, or when activating PAUSED kidsnovel ads. Auto-invoked from kidsnovel-campaign Stage E.
---

# kidsnovel-meta-publish

Stage E orchestrator: takes `Status=Complete` Creative Slate rows and turns them into PAUSED Meta ads via the Meta Ads MCP. Sibling to `kidsnovel-asset` (visual gen) and `kidsnovel-copy` (text voice). Owns: Meta-specific copy normalisation, MCP call sequencing, writing Meta IDs back to the Sheet. Doesn't own: visual gen (defer to `kidsnovel-asset`) or copy voice (defer to `kidsnovel-copy`).

## When to invoke

- "Publish to Meta" / "publish row N" / "create the Facebook campaign" / "ship to Ads Manager"
- "Add this ad to our existing Meta campaign"
- "Set up the Meta config" / "connect the Meta ad account"
- "Fill the Meta fields on row N"
- "Activate the kidsnovel ad" (PAUSED → ACTIVE)
- Auto-invoked at the end of `kidsnovel-campaign` Stage D when the user says "publish"

Do NOT use for: launching campaigns on TikTok / Google / non-Meta platforms (no skill yet — flag as out-of-scope), training Soul characters, generating visuals (`kidsnovel-asset`), writing ad copy from scratch (`kidsnovel-copy`).

## Hard rules

1. **Always create in PAUSED.** `ads_create_*` already returns paused; never auto-call `ads_activate_entity` without explicit user confirmation.
2. **Bootstrap is one-time.** Once `.meta-config.json` has `campaign_id` + `ad_set_id`, switch to `--mode add-ads`. **Never call `ads_create_campaign` or `ads_create_ad_set` again unless the user explicitly clears those fields and re-bootstraps.**
3. **Never call `ads_update_entity` on the campaign or ad set.** Those are user-owned in Ads Manager. The skill's only writes are `ads_create_ad` (and optionally `ads_activate_entity` after confirmation).
4. **Eligibility gate.** Only rows with `Status == "Complete"` AND non-empty `Result URL` are publishable. Skip any row that fails the gate; don't try to "fix" it.
5. **Char limits enforced via `copy_normaliser.py`.** Never write `Meta Primary Text > 125 chars` or `Meta Headline > 40 chars` to the Sheet, even if the source slate field is longer.
6. **CBO only** — `campaign_daily_budget_cents` lives on the campaign; never set `daily_budget` on the ad set during bootstrap.
7. **OUTCOME_SALES requires `pixel_id` + `promoted_object`.** If the user's `default_objective` is `OUTCOME_SALES`, validate `pixel_id` is set in config before bootstrap. For `OUTCOME_TRAFFIC` (kidsnovel default), pixel is optional.
8. **No Special Ad Categories** unless the user explicitly says so. kidsnovel is consumer goods, not housing/credit/employment/politics.
9. **Image upload via `image_url`** — pass the Higgsfield CloudFront URL directly in `link_data.image_url`. Meta auto-fetches. If a future generation lives somewhere private, fall back to `act_/adimages` upload (not implemented yet).

## Workflow

### Setup (one-time, before first bootstrap)

```
1. ads_get_ad_accounts()                    # MCP call — let user pick
2. ads_get_pages_for_business({biz_id})     # MCP call — let user pick FB Page
3. Ask user for instagram_user_id (linked IG account) + pixel_id (optional)
4. Ask user for budget + targeting overrides (defaults: €50/day BE NL, age 28-45)
5. python meta_config.py write < config.json   # save .meta-config.json
6. python meta_config.py validate              # confirm required fields present
```

### Bootstrap (one-time, creates the real campaign)

```
1. python slate_io.py read-slate --status Complete --limit N → rows
2. python meta_publish.py derive --campaign-slug "<slug>" --mode bootstrap --config .meta-config.json < rows.json
3. Eyeball the plan JSON — verify char counts, links, image_url, CTA
4. ads_create_campaign(...plan.campaign...)    → capture campaign_id
5. ads_create_ad_set(campaign_id=..., ...plan.ad_set...)    → capture ad_set_id
6. python meta_config.py patch < {"campaign_id": ..., "ad_set_id": ..., "bootstrapped_at": "<iso>"}
7. For each ad in plan.ads:
     ads_create_ad(ad_set_id=<from step 5>, ad_name=..., creative=ad.creative_json) → capture ad_id
8. python slate_io.py update-rows < {row, updates: {Meta Campaign ID, Meta Ad Set ID, Meta Ad ID, Meta Status: "Paused"}}
9. Open Ads Manager — verify campaign + ad set + ads are visible, all PAUSED, image renders, copy + CTA correct
```

### Add-ads (every run after bootstrap)

```
1. python slate_io.py read-slate --status Complete → rows (filter to those without Meta Ad ID)
2. python meta_publish.py derive --campaign-slug "<slug>" --mode add-ads --config .meta-config.json < rows.json
3. Eyeball plan.ads — verify char counts + links
4. For each ad: ads_create_ad(ad_set_id=<from .meta-config.json>, ...) → capture ad_id
5. python slate_io.py update-rows < ids.json   # writes Meta Campaign ID + Meta Ad Set ID + Meta Ad ID per row
6. Optionally: ads_activate_entity(...) for ads after user confirmation
```

### Activation (PAUSED → ACTIVE)

User-gated. Order: campaign → ad set → ad (top-down).

```
1. ads_activate_entity(entity_id=campaign_id, entity_type="campaign")
2. ads_activate_entity(entity_id=ad_set_id, entity_type="ad_set")
3. For each ad to activate: ads_activate_entity(entity_id=ad_id, entity_type="ad")
4. python slate_io.py update-rows < {row, updates: {Meta Status: "Active"}}
```

Children don't auto-activate when parents do — every entity is independent.

## Pre-flight checklist (run before any submit)

- [ ] `python meta_config.py validate` (or `validate --bootstrapped` for add-ads) returns `valid: true`
- [ ] All target rows have `Status == "Complete"` and non-empty `Result URL`
- [ ] If logo / brand asset is in the Result URL → already handled by `kidsnovel-asset`; nothing to add here
- [ ] `Landing Page URL` set (default kidsnovel.com if blank)
- [ ] `Meta CTA Type` set to a valid enum value (default LEARN_MORE)
- [ ] `derive` plan was eyeballed before any MCP write
- [ ] In bootstrap mode: `.meta-config.json:campaign_id` is null (else fail loud — refuse to clobber)
- [ ] In add-ads mode: `.meta-config.json:campaign_id` AND `ad_set_id` are non-null

## Common rationalizations (and the reality)

| Excuse | Reality |
|--------|---------|
| "I'll bootstrap again — the user changed their budget." | NEVER. Budget is editable in Ads Manager. The skill never re-creates campaigns. If they truly need a new campaign, they clear the IDs from `.meta-config.json` and explicitly re-bootstrap. |
| "Ad set targeting needs to change. I'll call `ads_update_entity` on it." | Forbidden. Targeting changes happen in Ads Manager. The skill only writes ads. |
| "The user's primary text is 137 chars, but it reads better intact." | Truncate via `copy_normaliser.primary_text` to 125. Meta will show "See more" past 125 anyway; longer text is just hidden. |
| "I'll skip `meta_config.py validate` — I just patched the file." | Always validate. The script is cheap and catches typos in keys / missing identity fields before they reach Meta. |
| "Activating campaign → ad set → ad in one batch is fine." | Not fine. Each `ads_activate_entity` is a separate confirmation. The user's spend gate is the activation, not the create. |
| "I'll run derive bootstrap even though config is bootstrapped — the script will figure it out." | The script returns an error and refuses. Respect it. Bootstrapping over an existing campaign creates a duplicate that the user must clean up. |
| "I'll attach Meta IDs only after activation." | Wrong moment. IDs come back from `ads_create_*` even in PAUSED state and must be written immediately so the Sheet reflects reality. |
| "Special ad categories: I'll set HOUSING because we mention 'home' once." | kidsnovel is consumer goods. Special Ad Categories are reserved for the four legal categories (HOUSING / CREDIT / EMPLOYMENT / ISSUES_ELECTIONS_POLITICS). Don't tag. |

## Red flags — STOP and fix

- About to call `ads_create_campaign` when `.meta-config.json:campaign_id` is non-null
- About to call `ads_update_entity` on a campaign or ad set ID from config
- A row's `Meta Primary Text` was hand-edited to >125 chars and we're submitting anyway
- `Result URL` field is empty or returns 404 when fetched (Meta will fail the create)
- The plan output has `error` and we're proceeding anyway
- About to call `ads_activate_entity` without an explicit "yes activate" from the user
- Multiple rows share an `_row` value (slate state corruption — fix before publish)

## Files in this skill

| Path | Purpose |
|------|---------|
| `SKILL.md` | This file |
| `references/meta-spec-cheatsheet.md` | Char limits + CTA enum + optimization-goal map + locale IDs |
| `scripts/copy_normaliser.py` | Char-limit trim + UTM URL builder. Self-tested. |
| `scripts/meta_config.py` | Read / write / patch / validate `.meta-config.json` |
| `scripts/meta_publish.py` | `derive` (bootstrap | add-ads) + `echo-creative` |
| `scripts/test_meta_publish.py` | 27 assertions across both modes + error paths |
| `scripts/fixtures/test-config-fresh.json` | Test fixture (no IDs) |
| `scripts/fixtures/test-config-bootstrapped.json` | Test fixture (with IDs) |
| `.meta-config.json` | Per-machine config (gitignored) |

## Sources / chain

1. Meta Ads MCP (server `1713697e-c485-4508-b7fd-304d326cb3c7`) — `ads_get_ad_accounts`, `ads_get_pages_for_business`, `ads_create_campaign`, `ads_create_ad_set`, `ads_create_ad`, `ads_activate_entity`, `ads_update_entity`
2. `references/meta-spec-cheatsheet.md` — char limits, CTA enum, optimization-goal map, locale IDs, common errors
3. `kidsnovel-campaign` skill — orchestrator that hands off to this skill in Stage E
4. `kidsnovel-asset` — visual gen lives upstream (Result URL is its output)
5. `kidsnovel-copy` — copy voice lives upstream (Hook Line / On-Screen Text / CTA voice)
6. `docs/superpowers/plans/2026-05-06-meta-publishing.md` — implementation plan + rationale

When sources conflict, **this skill's hard rules win** (especially the bootstrap-once and never-update-campaign-or-ad-set rules).
