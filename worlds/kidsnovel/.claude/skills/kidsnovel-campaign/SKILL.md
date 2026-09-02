---
name: kidsnovel-campaign
description: Use when planning, briefing, or launching a new kidsnovel marketing campaign. Use when drafting a Creative Slate, when batch-generating multiple ad assets for kidsnovel, when appending or updating rows on the kidsnovel campaign Google Sheet, or when reviewing prior-campaign Learnings before a new round. Use on phrases like "new kidsnovel campaign", "creative slate", "ad batch", "creative plan", "log to campaign sheet". Do not use for one-off single-asset generation (route to kidsnovel-asset directly) or for one-off copy writes (route to kidsnovel-copy).
---

# kidsnovel-campaign

End-to-end marketing-asset orchestrator for kidsnovel. Wraps the playbook ([docs/marketing-studio-playbook.md](../../../docs/marketing-studio-playbook.md)), the four installed Higgsfield skills, and a Google Sheet ledger into one interactive flow.

## When to invoke

- User says they want to launch / plan / brief a campaign
- User wants to generate batch creatives, ad assets, or "a slate"
- User asks for a creative plan, hook variations, format mix
- User asks to log/append generated assets to the campaign sheet
- User mentions "Higgsfield" + producing more than ~3 assets at once

If the request is for a single one-off image/video, **don't** invoke this skill — call the relevant Higgsfield skill directly (`higgsfield-product-photoshoot`, `higgsfield-soul-id`, `higgsfield-generate`).

## How it works — four stages

### Stage A — Interactive briefing

Before generating anything, ask the user the questions in [references/question-flow.md](references/question-flow.md). **Ask in batches of 2–3, not all at once.** Confirm each answer back. If the user already provided some answers in their initial message, skip those questions.

Read [docs/marketing-studio-playbook.md](../../../docs/marketing-studio-playbook.md) §3 (creative principles) and §5 (testing playbook) for defaults if the user is unsure. If a campaign Sheet ID is configured (see Setup), also read the **Learnings** tab and use the top-3 winning hook archetypes / angles / formats as suggested defaults.

### Stage B — Draft the Creative Slate

Based on briefing answers, draft N rows (volume target table below) in **chat first** as a markdown table with the [Creative Slate column schema](references/slate-schema.md). Show the user the draft and ask for edits before writing anything to the Sheet.

Volume targets by budget tier (from the playbook §5):

| Tier | Monthly spend | Concepts/week | Total slate rows | Hooks per concept |
|------|--------------|---------------|------------------|-------------------|
| S | <€2k | 2–3 | 8–12 | 3 |
| M | €2–10k | 5–6 | 20–25 | 4 |
| L | >€10k | 7–8 | 30–40 | 5 |

Each concept = 1 angle × 1 format. Each row = 1 hook variant of a concept.

When drafting:
- Anchor every row to a **Hook Archetype** from the playbook §3 (Curiosity gap / Contrarian / Pattern interrupt / Question w/ stakes / Stat flash / Problem agitation / Sensory ASMR)
- For every concept, include **at minimum** the chosen platform's hero ratio (9:16 for TikTok/Reels/Shorts, 4:5 for Meta Feed, 1:1 for Carousel/PMax/DGen, 16:9 for YouTube in-stream/PMax landscape)
- Pre-fill `Higgs Model` and `Higgs Mode` per the [model map](references/higgs-mode-map.md) — do NOT make the user pick
- **Copy for columns I (Hook Line) / J (On-Screen Text) / K (CTA): defer to the `kidsnovel-copy` skill.** That skill enforces brand voice (warm, magical, parent-first), Vlaams idiom defaults, no-hyphen rule, the CTA bank, and the headline-formula picker. Do not write ad copy freehand here.

Once approved: append rows to the **Creative Slate** tab via [scripts/slate_io.py](scripts/slate_io.py) `append`. All rows start with `Status=Pending`.

### Stage B.2 — Video storyboard (Path B only)

For slate rows where `Notes` contains `video_path=B`, before Stage C runs:

1. **Defer to `kidsnovel-video-storyboard`** (sibling skill). Pipe the slate row JSON into `storyboard.py decompose` → it emits 2–6 scene-row JSONs.
2. **Append the scenes to the `Scene Storyboard` tab** via `slate_io.py append-scenes`.
3. **The parent slate row's `Status` becomes `Storyboarded`** and `Type` is augmented in Notes (e.g. `video_path=B; scenes=4`).
4. **Stage C then operates per-scene** (not per parent row) for storyboarded rows.

Path A rows skip B.2 and run Stage C directly on the parent row.

### Stage C — Generation

**Defer the actual visual generation to the `kidsnovel-asset` skill.** This skill picks the right Higgsfield model (gpt_image_2 with logo-as-media for shots that contain the wordmark; marketing_studio_image for non-logo lifestyle stills; marketing_studio_video for UGC clips), applies the brand-overlay prompt template, and ensures the real logo PNG is passed as a media reference instead of being hallucinated. This skill (kidsnovel-campaign) owns Sheet I/O and orchestration. `kidsnovel-asset` owns visual correctness.

For each `Pending` row, in this order:

1. **Resolve dependencies** (do these once per campaign, cache IDs in `.claude/skills/kidsnovel-campaign/.cache/<campaign-slug>.json`):
   - For each unique `Product` → `higgsfield marketing-studio webproducts fetch --url https://kidsnovel.com/book/<sku> --wait --json` → store `web_product_id`
   - For each unique `Soul Refs` entry → check `higgsfield soul-id list`; if missing, prompt user for training images
   - For UGC modes that need a recurring face → check `higgsfield marketing-studio avatars list`

2. **Submit job** (Status → `Submitted`):
   ```
   higgsfield generate create <model> \
     --prompt "<from Concept/Visual + Hook Line + brand pins>" \
     --aspect_ratio <Aspect> \
     [--mode <Higgs Mode>] \
     [--web_product_ids <id>] \
     [--avatars <id>] \
     [--duration <secs>] \
     [--resolution 1080p] \
     [--generate_audio true]   # for marketing_studio_video
     --json
   ```
   Capture the returned `job_id` immediately; write to `Job ID` column. Status → `Generating`.

3. **Poll** with `higgsfield generate get <job_id> --json` (or `--wait` upfront on jobs estimated <2 min). On completion: write `Result URL` + `Cost (credits)` + `Created`. Status → `Complete`.

4. **Audit log**: append a row to the **Generations** tab with `(timestamp, slate_row_id, job_id, model, mode, prompt_hash, cost, status)`.

5. **Failure handling**: on `failed`, retry once with the same prompt. If it fails again: Status → `Failed`, error message in `Notes`. Don't blow up the whole batch — keep moving.

**Cost gate:** before submitting, run `higgsfield generate cost <model> --prompt "..." [params]` for the *first* row of each model+mode combo, and surface the per-row cost × row count to the user. If total estimate > €X (default €50, configurable), pause for confirmation.

**Parallelism:** submit up to 5 jobs at a time; don't fire all 30 at once. Use background bash + polling.

### Stage C.5 — Path-B post-generation (scenes → master)

For Path-B rows only, after all child scenes hit `Status=Complete` in the Scene Storyboard tab:

1. **Per-scene narration via `kidsnovel-narration`** — emits ElevenLabs request JSON + curl per scene; operator runs to produce MP3 per scene; writes `Audio MP3 URL` back to each scene row.
2. **Stitch via `kidsnovel-video-stitcher`** — emits `.cache/stitch-<parent_row>.sh`; operator runs to produce `master_<parent_row>_<date>.mp4`.
3. **Upload master** to Firebase Storage at `marketing/videos/<parent_row>/master.mp4` (v1: manual; Phase 2: server-side worker).
4. **Write the master URL back to the PARENT slate row** (`Result URL` column) — that's what downstream Critic + Meta-publish consume.

### Stage C.6 — Critic (auto-review before human review)

For EVERY row whose `Status` flips to `Complete` (image or Path-A video or Path-B master), invoke `kidsnovel-asset-critic`:

1. **Run the 7 checks** via `run_checks.py emit --row N`. v1 = operator-driven (script writes vision-prompt JSON files; operator runs each against Claude vision and feeds responses back). Phase 2 = server-side worker.
2. **Aggregate verdict** via `run_checks.py aggregate < responses.json` → `{verdict: pass|flag|reject, checks: [...], auto_fixes_applied: [...]}`.
3. **Apply auto-fixes** (only Meta char-limit trims via `copy_normaliser`) and write any column updates to the slate row.
4. **Write verdict block to slate row's `Notes`** — preserve existing notes, append a `[critic]` block.
5. **If verdict=`reject`** (real-child likeness OR distorted/rotated logo): flip parent slate Status to `Failed`. Admin can override after manual review.
6. **If verdict=`flag` or `pass`**: leave Status=`Complete`. Admin reviews via the panel.

### Stage D — Logging & learnings

Live during Stage C, the Sheet updates per-row. After the batch:

- Write a short summary to chat: N submitted / completed / failed, total cost, top URLs.
- Update the **Planning** tab with a campaign-level entry (date, brief summary, slate row count, total cost, link to Sheet).
- Don't touch the **Learnings** tab automatically — it's filled after ads run with real performance data. The skill reads it on the *next* campaign.

## Setup (one-time per machine)

Auth flow: **service-account impersonation via your gcloud ADC**. No JSON keys (most orgs block their creation), no user-OAuth Sheets access (Google deprecated it on the default `gcloud` client). You stay logged in as yourself and the scripts mint short-lived impersonation tokens for the SA, which has Editor access to the Sheet.

```powershell
# 1. Enable Sheets API (idempotent)
gcloud services enable sheets.googleapis.com --project=kidsnovel-6080e

# 2. Create the service account (skip if already created)
gcloud iam service-accounts create kidsnovel-marketing `
  --display-name="kidsnovel marketing studio" `
  --project=kidsnovel-6080e

# 3. Grant YOUR user account Token Creator on that SA
gcloud iam service-accounts add-iam-policy-binding `
  kidsnovel-marketing@kidsnovel-6080e.iam.gserviceaccount.com `
  --member="user:$(gcloud config get-value account)" `
  --role="roles/iam.serviceAccountTokenCreator" `
  --project=kidsnovel-6080e

# 4. Get ADC with default cloud-platform scope
#    (NO --scopes flag — Google blocks Sheets scope on the default client)
gcloud auth application-default login

# 5. Python deps
python -m pip install --user google-api-python-client google-auth

# 6. In a browser:
#    - https://sheets.google.com → blank Sheet → title "kidsnovel — Marketing Studio"
#    - Share → add kidsnovel-marketing@kidsnovel-6080e.iam.gserviceaccount.com (Editor)
#      (uncheck "Notify people" — service accounts have no inbox)
#    - copy Sheet ID from URL (between /d/ and /edit)

# 7. Run setup — paste the Sheet ID when prompted, accept the default SA email
python .claude\skills\kidsnovel-campaign\scripts\setup_sheet.py
```

**Where things land:**
- Sheet ID + impersonation target → `.claude/skills/kidsnovel-campaign/.config.json` (gitignored)
- SA key file `.sa-key.json` (only if your org allows key creation) → also gitignored

**Auth resolution order in scripts** (`scripts/setup_sheet.py:get_credentials`, mirrored in `slate_io.py` and `learnings.py`):
1. `.sa-key.json` if present (org-key flow)
2. SA impersonation via env var `KIDSNOVEL_IMPERSONATE_SA` or `.config.json:impersonate_sa`
3. Plain ADC (will likely fail for Sheets — leave as last-ditch fallback)

**Note for the skill:** if the user hits "Key creation is not allowed" (org policy `iam.disableServiceAccountKeyCreation`), don't fight it — go straight to the impersonation flow above. If user-OAuth ADC is rejected with "This app is blocked", same answer.

## Files in this skill

| Path | Purpose |
|------|---------|
| `SKILL.md` | This file |
| `references/question-flow.md` | The interactive briefing question list |
| `references/slate-schema.md` | Exact Creative Slate column schema (mirrors playbook §9) |
| `references/higgs-mode-map.md` | Slate-row → Higgsfield model + mode picker rules |
| `scripts/setup_sheet.py` | First-time: creates Sheet + tabs + headers, saves ID |
| `scripts/slate_io.py` | Read/append/update Creative Slate + Generations tabs |
| `scripts/learnings.py` | Read Learnings tab, return top-N winning patterns |
| `.config.json` | (created by setup) `{ "sheet_id": "...", "default_budget_tier": "M" }` |
| `.cache/` | Per-campaign cache of resolved web_product_ids / avatar IDs / soul IDs |

## Important behaviors

- **Always confirm before mutating the Sheet.** Show the diff, then write.
- **Never invent slate rows the user didn't approve.** Stage B is gated.
- **Always read the playbook before drafting** — if you're not sure why you picked a model/mode/ratio, the answer is in §1, §3, §5, or §10.
- **Don't bypass cost gates** even if the user is iterating fast.
- **Soul ID & web_product caching is load-bearing** — fetching kidsnovel.com per row would be wasteful and slow.
- **Don't write to the Learnings tab automatically.** That tab is the human's reflection space; the skill reads from it but doesn't write.
- **Budget tier persists** in `.config.json`. Re-prompt only if the user explicitly changes it.

## Out of scope (do not attempt from this skill)

- Running ads (Meta Ads Manager, TikTok Ads Manager, Google Ads) — the skill produces *assets*; ad-launch is a separate step the user owns.
- Scraping competitor creatives.
- Modifying landing pages or product pages.
- Writing to GCS / Firebase Storage — assets stay on Higgsfield's CDN until the user explicitly downloads.
