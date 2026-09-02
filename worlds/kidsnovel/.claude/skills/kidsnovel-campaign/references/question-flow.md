# Briefing question flow

Ask in **batches**, not all at once. Confirm answers back. **Skip any question the user already answered in their initial message.** If the user gives a terse "you decide" or "use defaults", apply the defaults below and proceed — don't keep asking.

If the `Learnings` tab has data, run `python scripts/learnings.py top-patterns --limit 3` *before* batch 1, and surface the top 3 winning hook archetypes / angles / formats as "based on prior campaigns, top performers were X, Y, Z — keep these as defaults?" in the relevant batch.

## Batch 1 — The four essentials (always ask these)

These are the load-bearing inputs. Don't proceed without them.

1. **What's the campaign for?** (the *comm* — the one thing the audience should walk away thinking)
   - One sentence. Examples: *"Personalised storybooks make magical, easy gifts for parents who hate generic presents."* / *"Bedtime just got better — your child becomes the hero of their own story."* / *"The Christmas gift they'll actually keep."*
   - This becomes the through-line of every prompt. Pin it.

2. **Which platforms?** (pick any combo — multi-select)
   - `Meta Feed` (4:5 static + carousel)
   - `Meta Reels / Stories` (9:16 video)
   - `TikTok` (9:16 video — paid + organic + Spark)
   - `YouTube Shorts` (9:16 video)
   - `YouTube in-stream` (16:9 video)
   - `Google Performance Max` (full bundle: 1:1 + 1.91:1 + 4:5 + 4:1 + 9:16/16:9 video)
   - `Google Demand Gen` (carousel + multi-ratio video)
   - Default if unsure: `Meta Reels + TikTok` (highest-yield combo for kidsnovel cold acquisition).

3. **Which formats?** (pick any combo)
   - `UGC video` (talking head, parent narration, native phone-shot feel) — Marketing Studio mode `ugc`
   - `UGC unboxing` — gift-moment hero, mode `ugc_unboxing`
   - `UGC how-to` — "in 5 minutes", mode `ugc_how_to`
   - `Cinematic short / TV spot` — mode `tv_spot` or `cinematic_studio_video_v2`
   - `Hyper Motion / CGI hero` — `cinematic_studio_3_0` (image) or `cinematic_studio_video_v2` (video)
   - `Product showcase` — clean macro shots, mode `product_showcase`
   - `Carousel` (Meta + DGen) — multi-card story
   - `Static hero` (book + lifestyle stills, PMax fillers)
   - `Motion graphic typography` — `seedance_2_0` text-led
   - `Wild card` — AI-directed exploration, mode `wild_card`
   - Default if unsure: derive from platforms — `UGC video` + `Static hero` + `Carousel` covers Meta + TikTok + PMax/DGen well.

4. **How many assets** in this batch?
   - User can give a number directly, OR pick a tier:
     - `S` — 8–12 rows (light, ~3 hooks/concept). Solo creator / <€2k/mo spend.
     - `M` — 20–25 rows (standard, 4 hooks/concept). €2–10k/mo spend. **Default if unsure.**
     - `L` — 30–40 rows (high volume, 5 hooks/concept). >€10k/mo spend or scaling.
   - The skill caps at the user's number even if the slate template would suggest more.

## Batch 2 — Strongly recommended

Ask these unless the user said "use defaults" in batch 1.

5. **Which products / SKUs?**
   - List the kidsnovel book(s) in scope (URLs on kidsnovel.com if available — those get auto-fetched as Higgsfield web-products).
   - Default: top-selling SKU from prior campaigns (read from Learnings tab if populated).

6. **Which angle(s) to test?** (pick 1–3 — the campaign-level positioning)
   - `Gift moment` — wrapping / unwrapping / "perfect gift"
   - `Name-magic reveal` — child sees their name in the story
   - `Parent time-saver` — "5 minutes to make a personalised gift"
   - `Child reaction` — kid's face on first read
   - `Cast lineup / personalisation` — character variants
   - `Educational / bonding` — reading-together moment
   - `Save on stress` — "no more last-minute gift panic"
   - Custom (user describes)
   - Default: top 2 from Learnings tab, falling back to `Gift moment` + `Name-magic reveal`.

7. **CTA** — what should the viewer do?
   - `Make theirs` (default for cold)
   - `Start their story`
   - `Tap to see how`
   - `Personalise yours`
   - `Comment NAME for the link` (organic TikTok-style)
   - Custom

8. **Cost ceiling for this batch** (€)
   - Default: €50. Skill pauses for confirmation if the live cost estimate exceeds.

## Batch 3 — Optional

Only ask if relevant; otherwise apply defaults silently.

9. **Audience + locale**
   - Default: parents 28–45, gift-buyer skew female, Belgium NL/FR.
   - Override if: targeting elsewhere (NL / DE / UK / US), specific buyer (dads / grandparents), or a niche occasion.

10. **Tone**
    - Default: warm · whimsical · safe · premium-but-attainable (per [BRAND_GUIDELINES.md](../../../BRAND_GUIDELINES.md)).
    - Override only if this campaign has a different feel (e.g., bold/contrarian for a CTR-test angle).

11. **Test priority** — what's the test focus this round?
    - `Hook test` — same body, vary first 3 s. Default for cold acquisition.
    - `Format test` — UGC vs polished vs static vs carousel.
    - `Angle test` — different positioning per concept.
    - `Full slate` — broad coverage, no specific test bias.
    - Default: `Hook test`.

12. **Go-live date** — affects model picks (faster Nano Banana / Seedance vs higher-quality Cinematic Studio / Veo 3.1).

13. **Existing assets / Soul refs available?**
    - Photos of the actual book?
    - Brand footage clips?
    - Trained Soul IDs from prior campaigns? (`higgsfield soul-id list` to check)
    - Approved parent/child likenesses for UGC modes?
    - If none: skill defaults to `marketing_studio_image` + Soul-ID training prompted before generation.

## After all relevant batches — confirmation

Echo back the brief as a single block:

```
Comm:        <one-sentence message>
Goal:        <derived from comm — awareness / acquisition / retention / launch / seasonal>
Products:    <skus>
Platforms:   <list>
Formats:     <list>
Volume:      <N rows>  (tier <S|M|L>)
Angles:      <1-3>
CTA:         <cta>
Audience:    <audience + locale>
Tone:        <tone>
Test focus:  <test priority>
Go-live:     <date>
Cost cap:    €<n>
```

Then: **"Ready to draft the slate? (yes / edit X / cancel)"**

If yes → proceed to Stage B (draft slate as a markdown table in chat for review *before* writing to the Sheet).

## Defaults summary (so the skill can run with minimal input)

If the user says *"plan a Christmas campaign for the bedtime book, you decide the rest"*:

| Field | Default applied |
|-------|----------------|
| Comm | "The Christmas gift they'll actually keep — bedtime stories with their name in them." |
| Platforms | Meta Reels + TikTok + Meta Feed |
| Formats | UGC video + Static hero + Carousel |
| Volume | 20 rows (tier M) |
| Angles | Gift moment + Name-magic reveal |
| CTA | Make theirs |
| Audience | Parents 28–45, Belgium NL/FR |
| Tone | Warm + whimsical |
| Test focus | Hook test |
| Cost cap | €50 |
| Go-live | 14 days from today |

The skill should still surface this defaults block before drafting, so the user can override anything in one message.
