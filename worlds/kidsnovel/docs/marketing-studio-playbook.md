# Marketing Studio Playbook

> **What this doc is for:** the canonical reference when generating any marketing asset for kidsnovel — paid or organic, image / carousel / video — across Meta, TikTok, YouTube, Google Performance Max, and Google Demand Gen. Read this *before* prompting Higgsfield (or any other generator) so the output ships at the right ratio, with the right hook, and slots into a structured creative test.
>
> **When to load it:** any task tagged "marketing", "ad", "creative", "post", "campaign", "creative test", or that involves generating brand visuals/video. Otherwise leave it on disk.
>
> Brand reference: [style-guide.md](style-guide.md) · `BRAND_GUIDELINES.md`. Higgsfield install: see project memory `project_higgsfield.md`.

---

## 1. Quick reference — ratios × placements

One asset rarely covers everything. Build to the **3 hero ratios** first, then derive the rest by reframing.

| Ratio | Native canvas | Where it ships | Status |
|-------|---------------|----------------|--------|
| **9:16** | 1080 × 1920 | IG/FB Reels & Stories · TikTok feed/Spark/TopView · YouTube Shorts · PMax + DGen vertical · Snapchat | **Hero — produce first** |
| **4:5** | 1080 × 1350 | Meta Feed (best mobile real-estate) · DGen portrait | **Hero — produce first** |
| **1:1** | 1080 × 1080 | Meta Carousel cards · TikTok square · DGen square · PMax square | **Hero — produce first** |
| 16:9 | 1920 × 1080 | YouTube in-stream/bumper · PMax landscape · DGen landscape · DV360 | Derive (letterbox or extend canvas) |
| 1.91:1 | 1200 × 628 | FB Feed link · DGen landscape · Google Display | Derive |
| 4:1 (logo) | 1200 × 300 | PMax landscape logo · DGen logo | Derive once per brand kit |

**Rule of thumb:** if the campaign runs on Meta + TikTok + YouTube simultaneously, ship at minimum **9:16, 4:5, 1:1** plus a **16:9** for YouTube in-stream / PMax landscape. Auto-generated reframes from a single 9:16 master usually fail composition checks — the kidsnovel book cover and child-character face must remain centered after crop.

---

## 2. Platform specs (paid + organic)

### Meta — Facebook & Instagram

| Placement | Ratio | Resolution | Length | File / Notes |
|-----------|-------|------------|--------|--------------|
| Feed image | 4:5 | 1080×1350 | — | JPG/PNG ≤30 MB. 4:5 wins more mobile real-estate vs 1:1; it's the highest-yield static format. |
| Feed video | 4:5 | 1080×1350 | 1 s – 240 min (paid); ≤90 s recommended | MP4/MOV H.264 ≤4 GB (keep <1 GB for upload reliability). |
| Reels / Stories (paid + organic) | 9:16 | 1080×1920 | ≤90 s Reels, ≤60 s Stories; **15–30 s sweet spot** | Full-screen. Honor the unified safe zone (see below). |
| Carousel | 1:1 | 1080×1080 | 2–10 cards | All cards same ratio. Each card ≤30 MB. Order matters — first card is the hook. |
| Link/feed (legacy 1.91:1) | 1.91:1 | 1200×628 | — | Avoid as the primary creative; produce as a fallback only. |

**Reels/Stories safe zone (March 2026, unified):** on a 1440×2560 canvas, keep critical text/product within: top 14% (~358 px), bottom 20–35% (~512–896 px), sides 6% (~87 px). For Stories-only, bottom shrinks to 14%. **No text or product face inside those margins.**

**Coverage minimum to fill Meta delivery:** 1:1 + 9:16 covers ~90% of impressions; add 4:5 for the highest-CTR feed slot.

### TikTok

| Format | Ratio | Resolution | Length | Notes |
|--------|-------|------------|--------|-------|
| In-Feed (paid + organic) | 9:16 | 1080×1920 (min 540×960) | 5–600 s; **9–15 s sweet spot for engagement** | ≤500 MB. Square/horizontal allowed but penalised in delivery. |
| Spark Ads | 9:16 | 1080×1920 | up to 10 min | **Boosts an existing organic post** — keeps comments, likes, follows. ~30% higher VTR, ~142% higher engagement vs standard In-Feed. Default to Spark when a post already has organic traction. |
| TopView | 9:16 | 1080×1920 | 5–60 s; 9–15 s recommended | Reservation-only premium placement. **Vertical non-negotiable.** |
| Image (Carousel) | 9:16 or 1:1 | — | 2–35 images; **2–10 ideal** | Carousel posts. |

**Organic vs paid:** the same vertical asset works for both, but the *feel* must be native-first — stiff studio polish underperforms a phone-shot UGC look on TikTok across both feeds. Spark Ads make this explicit: produce the asset *as* an organic post, then promote.

### YouTube

| Format | Ratio | Length | Notes |
|--------|-------|--------|-------|
| Shorts (paid + organic) | 9:16 | ≤60 s on the Shorts feed (uploads can be ≤3 min, only first 60 s plays in the feed) | Min 1080×1920. MP4/MOV. |
| In-stream skippable | 16:9 (or 9:16 / 1:1 — Google delivers per-surface) | 7–15 s for non-skippable; up to 3 min skippable | Hook in **first 5 s** before the skip becomes available. |
| In-feed (Discovery) | 16:9 default; 1:1 / 9:16 also serve | — | Plays on the watch page, mobile home, search. |
| Bumper | 16:9 | **6 s exactly** | Brand recall play; assume sound-off + caption-required on mobile. |

**Coverage minimum:** ship 9:16 (Shorts), 16:9 (in-stream + bumper), and 1:1 (in-feed mobile) of the same concept.

### Google Performance Max

PMax is asset-fed — Google assembles ads across YouTube, Search, Display, Discover, Gmail, Maps. Goal: **fill every slot** so the algorithm has room to optimise.

| Asset | Ratio | Recommended size | Min / Max |
|-------|-------|------------------|-----------|
| Square image | 1:1 | 1200×1200 | 1–20 |
| Landscape image | 1.91:1 | 1200×628 | 1–20 |
| Portrait image | 4:5 | 960×1200 | 0–20 (optional but **critical** for Discover + Shorts) |
| Logo (square) | 1:1 | 1200×1200 | 1–5 |
| Logo (landscape) | 4:1 | 1200×300 | 0–5 |
| Video | 16:9 + 9:16 + 1:1 | HD, MP4/MOV/AVI ≤1 GB | 3–15 per asset group, **≥10 s, 15–60 s sweet spot** |
| Headlines | text | ≤30 char (≥1 must be ≤15 char) | 3–15 |
| Long headline | text | ≤90 char | 1–5 |
| Descriptions | text | ≤90 char (≥1 must be ≤60 char) | 2–5 |

**Best practice:** asset groups rated **Excellent ad strength** convert 18–25% better than **Good**. Always upload a 9:16 video alongside 16:9 — without a custom video, Google auto-generates a slideshow that underperforms by 25–40%. Rotate the lowest-rated assets monthly.

### Google Demand Gen

| Asset | Ratio | Size / Length | Limits |
|-------|-------|---------------|--------|
| Single image | 1.91:1 + 1:1 + 4:5 | 1200×628 / 1200×1200 / 960×1200 | ≤150 KB per image. JPG/PNG/non-animated GIF. |
| Carousel | 1.91:1 OR 1:1 (entire carousel one ratio) | 2–10 cards | Tell a sequential story; first card = hook. |
| Video | 16:9 + 9:16 + 1:1 | 6–30 s ideal; >15 s for max reach | All three ratios for full surface coverage (YT, Discover, Gmail). |

**Best practice — "rule of three":** ≥3 assets per ad group **in each aspect ratio** (vertical, square, landscape). Test one carousel with horizontal cards vs another with square cards — the winning ratio often differs by audience.

---

## 3. Creative principles for kidsnovel

### Audience + emotional pillars

- **Primary buyer:** parents (skew female, 28–45), often gifting (birthday, Christmas, new sibling, milestone). Decision is emotional, not analytical — the "child holds the book with their name on it" moment is the conversion.
- **Anti-pattern:** feature lists, AI-generation jargon, technical claims about Gemini/Claude. The product is *the magical book*, not the AI.
- **Brand voice:** warm · whimsical · safe · premium-but-attainable. See `BRAND_GUIDELINES.md`.
- **Brand colors / type:** Brand Blue `#b3d5f6`, Yellow `#fbf2a6`, Lavender `#e2ddf7`, Orange `#da805a`, Green `#64754c`. Headings *Schoolbell*, body *Urbanist*. Pin these in any prompt to Higgsfield-Soul or Higgsfield-Generate.

### The 3-second hook (universal)

The first 3 seconds decide everything on Reels / Shorts / TikTok. Pick **one** opening trigger:

| Trigger | Example for kidsnovel |
|---------|-----------------------|
| **Curiosity / pattern interrupt** | Close-up on a printed page that says the child's name; pull back to reveal the book |
| **Emotional reveal** | Child's face the moment they see their name on the cover (real reaction beats acted) |
| **Problem framing** | "Tired of generic gifts that end up in the toy box?" |
| **Contrarian / claim** | "This book has your kid's name in it — and it took me 5 minutes to make" |
| **Sensory / ASMR** | Sound-on page-turning, parent reading aloud, child giggling |

For every concept, produce **3–5 hook variants** against the **same body + CTA**. This is the baseline unit of testing (see §5).

### Sound, captions, on-screen text

- **Assume sound-off** on Meta Feed; **assume sound-on** on TikTok / Shorts. Caption everything regardless — captions help low-attention viewers and unlock localisation later.
- **On-screen text rules:** sans display font (Urbanist Bold or Schoolbell for personality moments), high-contrast, **inside the safe zone**, never longer than 6 words per beat.
- **CTA placement:** verbalised *and* superimposed in last 1–2 s. CTA verbs that work: "Make theirs", "Start their story", "Personalise yours", "See the magic".

### Native-first per platform

| Platform | Production look |
|----------|-----------------|
| TikTok / Shorts (paid + organic) | Phone-shot, handheld, real bedroom/kitchen lighting. **Avoid** logo-laden chyrons. UGC-style narration (parent's voice) outperforms a polished VO. |
| Meta Reels | Slightly higher polish acceptable, but still feed-native. Branded chyrons OK in the first frame only. |
| Meta Feed (static) | Studio-clean book hero shot, child-and-book lifestyle, gift-moment scene. Brand colour palette in the background. |
| YouTube in-stream | Higher production value; can lean cinematic. The 5-s skip clock is your tyranny — compress the value prop into <5 s. |
| PMax / DGen | Algorithm picks, so feed it variety: studio + lifestyle + UGC frames + carousel + video. |

---

## 4. Asset taxonomy — what to ship for kidsnovel

A "campaign asset bundle" looks like this. Use it as the default order template when briefing Higgsfield.

### Static / image (PMax + DGen + Meta Feed)
1. **Hero book shot** — single book on neutral surface, brand-coloured backdrop. 1:1, 4:5, 1.91:1.
2. **Lifestyle hold** — child or parent hand holding book, name visible. 1:1, 4:5, 9:16.
3. **Inside spread** — open book showing illustrated page + child's name in the story. 1:1, 4:5.
4. **Gift moment** — wrapped book + ribbon, or unwrapping. 1:1, 4:5, 1.91:1.
5. **Cast lineup** — main character variants (boy/girl/skin tones) showing personalisation. 1.91:1, 1:1.

### Carousel (Meta + DGen)
1. **Card 1 — Hook:** "Books with their name in the story" (text-on-image)
2. **Card 2:** problem / pain (generic gifts)
3. **Card 3:** solution reveal (the book + name)
4. **Card 4:** how it works (3 steps: name → photo → book)
5. **Card 5:** social proof (parent quote / child reaction photo)
6. **Card 6:** CTA + offer

### Video (Reels / Shorts / TikTok / In-stream / PMax / DGen)
- **15-s hook–demo–CTA:** 0–3 s hook · 3–10 s product/result · 10–13 s benefit · 13–15 s CTA. Ship in 9:16 + 1:1 + 16:9.
- **30-s testimonial-UGC:** 0–3 s pattern interrupt · 3–15 s parent-narrated story · 15–25 s child reaction · 25–30 s CTA. 9:16 hero, 1:1 + 16:9 derived.
- **6-s bumper:** brand + book + name + URL. 16:9 only.

---

## 5. Testing playbook

### 5.1 The Modular Creative Framework (3-3-3 / hook-first)

Every video concept is **Hook · Body · CTA**. Treat them as swappable modules:

```
5 hook variants × 2–3 body variants × 2–3 CTA variants = 20–45 unique combos per concept
```

That's the production target *per concept* — not per campaign.

### 5.2 Test phasing

Run tests in this order. Don't jump ahead — winning a hook on a losing format wastes spend.

| Phase | What you isolate | What's frozen | Variants | Read after |
|-------|-----------------|---------------|----------|-----------|
| **0. Concept / angle** | Big creative idea (gift moment vs name-reveal vs UGC parent vs cast lineup) | Audience, offer, placement | 3–5 concepts | 7–14 days · ≥2× CPA in spend per concept |
| **1. Hook** | First 3 s only | Body, CTA, format, audience, offer | **3–5 hooks** per winning concept | 48–72 h · ≥1,000 impressions/variant for directional, ≥30 conversions/variant for conclusive |
| **2. Format** | UGC video vs polished video vs static vs carousel | Hook (winner from Phase 1), audience, offer | 3–4 formats | 7 days · ≥1,000 impressions/variant |
| **3. Body / story arc** | Middle of video, value-prop framing | Hook, format, CTA | 2–3 bodies | 7 days |
| **4. CTA / offer** | "Make theirs" vs "Start their story" / free-shipping vs %-off | Everything else | 2–3 CTAs / offers | 7 days |
| **5. Scale** | Promote winner to ASC / Advantage+ / PMax-final | — | — | Ongoing |

### 5.3 Variable isolation rule

> **One variable per test. Same audience, same offer, same placement, same budget split.**

Mixing variables (new hook + new offer + new audience) gives a directional answer to a question you can't ask again. Document each test in a Creative Learning Log:

| Date | Hypothesis | Variable | Variants | Winner | CPA/ROAS Δ | Why we think it won | Next test |

### 5.4 Budget split

- **Creative testing budget:** ≥10% of monthly spend, in a dedicated campaign (Meta CBO / TikTok ABO) with broad targeting. Winners get promoted into Advantage+/ASC.
- **Per-variant minimum:** at least **2× target CPA** in spend before calling a winner.

### 5.5 Statistical rigour

- **Directional read:** ≥1,000 impressions per variant.
- **Conclusive read:** ≥30 conversions per variant (or use Meta's built-in A/B test for split-testing on identical audiences).
- **Don't kill too early:** TikTok creatives often take 2–3 days to find their audience; Meta typically resolves in 24–48 h.

### 5.6 Creative refresh cadence

- **Minor refresh** (new hooks on winning body): every **2–3 weeks**.
- **Major refresh** (new concepts): every **4 weeks** or when CTR drops >25% from peak.
- **Fatigue signal:** declining CTR + rising CPM with stable targeting = swap, don't double down.

### 5.7 Volume targets (DTC benchmarks 2026)

Ship **5–8 new concepts per week**, each with 3–5 hooks. At kidsnovel's current scale, target **20–30 unique creatives published per month** — that's the floor for sustained Meta scale past €3k/day.

### 5.8 Test types — quick taxonomy

| Test type | What it answers | Method |
|-----------|----------------|--------|
| **Hook test** | Which opener stops the scroll? | 3–5 hooks · same body · same CTA · 48–72 h |
| **Angle test** | Which positioning resonates? (gift / name-magic / parent-time-saver / educational) | 3–4 concepts · same format · same audience |
| **Format test** | UGC vs polished vs static vs carousel — which converts best? | 3–4 formats · same hook · same offer |
| **Offer test** | Which incentive lifts CVR? (free shipping / 10% off / bundle) | 2–3 offers · same creative · 7 days |
| **Audience test** (when warranted) | Cold vs lookalike vs interest stack | Same creative across audiences — note: Advantage+ usually wins, so test sparingly |
| **Placement test** | Reels vs Stories vs Feed vs TikTok-only | Same creative, isolated placement campaigns |
| **Length test** | 15 s vs 30 s vs 60 s | Same hook, body extended/compressed |
| **Static-vs-motion** | Does animating the hero shot lift CTR? | Pair: identical static + 6-s motion version |
| **Lift / incrementality** | Is paid actually causing sales? | Meta Lift study or holdout group — quarterly only |

### 5.9 What to measure (in priority order)

1. **Thumbstop rate** (3-s VTR ÷ impressions) — proxy for hook quality
2. **Hold rate** (15-s or 75% VTR) — proxy for body quality
3. **CTR** (link clicks ÷ impressions) — proxy for CTA + offer
4. **CVR on landing page** — proxy for message-match
5. **CPA / ROAS** — final scoreboard

If thumbstop is low, fix the hook. If hold is low, fix the body. If CTR is low, fix the CTA/offer. If CVR is low, the issue is on the landing page, not the creative.

---

## 6. Production workflow with Higgsfield

Skills are installed at `~/.agents/skills/higgsfield-*` (symlinked into Claude Code) and the CLI is `higgsfield`. See `project_higgsfield.md` for setup state.

### Skill → use case

| Higgsfield skill | When to use |
|------------------|------------|
| `higgsfield-product-photoshoot` | Hero book shots, gift-moment stills, lifestyle product images. Brand-quality, mode-driven prompt enhancement. |
| `higgsfield-soul-id` | **Train once, reuse across every asset.** Train Soul refs for: (a) the kidsnovel book, (b) recurring child-character archetypes, (c) parent-narrator avatars. Pin these IDs in every subsequent prompt for cast consistency across an entire campaign. |
| `higgsfield-generate` | Free-form image/video generation when no template fits. |
| `higgsfield-marketplace-cards` | Marketplace product cards (Amazon, Etsy, etc.). Lower priority for kidsnovel today. |

### Pre-flight checklist (before you generate)

1. **Ratio first** — which platforms/placements is this for? Pick the hero ratios from §1.
2. **Concept + angle** — what's the one creative idea (gift / name-reveal / UGC parent / cast lineup)?
3. **Hook variant count** — produce 3–5 hooks of the same concept, not 1.
4. **Soul refs** — are the book + characters using a trained Soul ID? If not, train it once and pin the ID forever.
5. **Brand pins** — colour palette, logo placement, font, tagline — bake into the prompt.
6. **Safe zone** — for 9:16 outputs, design with the unified Reels/Stories safe zone in mind.
7. **Caption layer** — generate clean (text-free) and captioned variants. Captions added in post are easier to localise.

### Naming convention

Use this for every output file. Future you (and Claude) will thank you.

```
<platform>_<placement>_<ratio>_<concept>_<hookID>_<variant>_v<n>.<ext>
```

Examples:
- `meta_reels_9x16_gift-moment_h03_ugc-mom_v2.mp4`
- `tiktok_feed_9x16_name-reveal_h01_pattern-interrupt_v1.mp4`
- `pmax_landscape_191x1_hero-book_h00_studio_v1.png`
- `dgen_carousel_1x1_3step-how-it-works_card02_v1.png`

`hookID = h00` for the hero/baseline hook, `h01..h05` for variants.

### Storage suggestion

Drop outputs into a tracked location so the testing loop (§5) can reference them:
```
assets/marketing/<yyyy-mm>/<campaign>/<platform>/<file>
```
Pair every output with a `meta.json` containing: concept, hook ID, prompt, Soul refs used, target placement, target test phase. This is what makes the Creative Learning Log writable from disk later.

---

## 7. Compliance & policy notes (kid product)

- **Children in creatives:** prefer illustrated / Soul-generated stylised characters over real-child likenesses for paid distribution. Real children should appear only in opt-in UGC with explicit parental release. Higgsfield-generated likenesses must not resemble real, identifiable children.
- **Meta + TikTok policy:** kid-product ads are not "ads targeted at kids" (we sell to parents). Targeting must be 18+, and creative copy must address the parent ("…for your child"), never the child directly ("…for you").
- **Health/educational claims:** no "improves reading scores", "boosts confidence by X%", or other unverified claims. Stick to emotional truth ("magical", "personalised", "their own story").
- **AI disclosure:** the product is an AI-generated storybook; that fact is on-brand and acceptable in copy. The *ad creative itself* being AI-generated does not require disclosure on Meta/TikTok/Google as of May 2026, but synthetic-likeness rules apply (see first bullet).
- **GDPR / Belgian context:** kidsnovel operates from the EU; capture-form fields in DGen / Meta Lead ads must include a lawful-basis checkbox. This is a landing-page concern, not a creative concern — flag for backend review when launching lead-gen.

---

## 9. Creative Slate — the canonical campaign sheet

Every campaign produces a **Creative Slate**: a Google Sheet that is both the production manifest *and* the test-results ledger. One row = one creative variant. The same sheet is the input to Higgsfield (what to generate) and the output store (where the asset URL + job ID land), and later the source of truth for the Learning Log.

The skill `.claude/skills/kidsnovel-campaign/` orchestrates the full flow against this sheet — see §11.

### Tabs

| Tab | Purpose | Editable by |
|-----|---------|-------------|
| **Creative Slate** | Master row-per-variant production grid (the screenshot reference). One source of truth. | Human + skill |
| **Generations** | Append-only log of every Higgsfield job (job_id, model, prompt, cost, status, timestamp). For audit + cost analysis. | Skill only |
| **By Product** | Filtered view (or pivot) of Slate by SKU — which book/edition, how many creatives shipped. | View-only |
| **By Style** | Filtered view by Angle × Format × Hook Archetype — see which combos are saturated. | View-only |
| **Planning** | Free-form: campaign briefs, calendar, budget allocations, kickoff notes. | Human |
| **Learnings** | After-action: winning hooks/angles/formats, CPA/ROAS deltas, hypotheses for next round. | Human + skill (auto-suggests new rows) |

### Creative Slate columns (row = one variant)

This is the schema the skill reads/writes. Don't rename columns — the skill matches by header.

| Col | Header | Type | Notes |
|-----|--------|------|-------|
| A | Priority | enum: P0/P1/P2/P3 | P0 = ship first; P3 = backlog |
| B | Product | string | SKU / book edition. e.g. `Bedtime Story – Boy v1`, `Adventure – Unisex` |
| C | Angle | string | One of the campaign's chosen angles. e.g. `Gift moment`, `Name-magic reveal`, `Parent time-saver` |
| D | Hook Archetype | enum | `Curiosity gap` / `Contrarian` / `Pattern interrupt` / `Question w/ stakes` / `Stat flash` / `Problem agitation` / `Sensory ASMR` |
| E | Format | string | e.g. `UGC talking head + AI B-roll`, `Cinematic short`, `Carousel slides`, `Motion graphic typography`, `Editorial photo carousel`, `Macro product shot video` |
| F | Aspect | enum | `9:16` / `4:5` / `1:1` / `16:9` / `1.91:1` |
| G | Type | enum | `video` / `image` / `carousel` |
| H | Concept / Visual | string | Detailed visual description. This becomes the core of the Higgsfield prompt. |
| I | Hook Line (first 1.5s) | string | Spoken/on-screen hook line. Empty if visual-only. |
| J | On-Screen Text | string | Caption / chyron / typography copy |
| K | CTA | string | e.g. `Make theirs`, `Start their story`, `Tap to see how` |
| L | Platform Fit | string | e.g. `Meta + TikTok`, `Meta Reels + TikTok`, `PMax + DGen`, `YouTube Shorts` |
| M | Notes | string | Production notes — Soul ID required, B-roll cut-in cadence, sound design hints, model picks ("Seedance 2.0", "Hyper Motion", etc.) |
| N | Status | enum | `Pending` / `Submitted` / `Generating` / `Complete` / `Failed` / `Approved` / `Rejected` |
| O | Result URL | URL | Higgsfield CDN URL for the rendered asset |
| P | Job ID | UUID | Higgsfield job ID for traceability |
| Q | Higgs Model | string | The `job_set_type` used (e.g. `marketing_studio_video`, `seedance_2_0`, `cinematic_studio_3_0`) |
| R | Higgs Mode | string | If marketing_studio_video, the mode (`ugc`, `tv_spot`, `wild_card`, etc.) |
| S | Soul Refs | string | Comma-sep Soul-ID names used (e.g. `book-cover-v1, parent-narrator-mom`) |
| T | Cost (credits) | number | Higgsfield credits charged |
| U | Created | datetime | ISO timestamp |
| V | Spend | number | Ad spend after launch (filled post-go-live) |
| W | Impressions | number | post-launch metric |
| X | Thumbstop % | number | 3-s VTR ÷ impressions |
| Y | Hold % | number | 75% VTR ÷ impressions |
| Z | CTR % | number | clicks ÷ impressions |
| AA | CVR % | number | conversions ÷ clicks |
| AB | CPA / ROAS | number | scoreboard |
| AC | Verdict | enum | `Winner` / `Iterate` / `Kill` |
| AD | Why | string | One-line learning. Auto-suggested → Learnings tab. |

The first 13 columns (A–M) are the **Plan**; N–U are **Production**; V–AD are **Performance**. The skill writes A–U; humans (or analytics imports) fill V–AD.

---

## 10. Higgsfield Marketing Studio — modes & model picks

Higgsfield exposes two complementary surfaces: **`marketing_studio_image`** + **`marketing_studio_video`** (mode-driven, prompt-enhanced) and the broader **video-model roster** (`seedance_2_0`, `veo3_1`, `kling3_0`, `cinematic_studio_3_0`, `wan2_7`, `hailuo`, etc.) for raw control.

### `marketing_studio_video` modes

Pick the mode by what the *creative is supposed to feel like*, not by length.

| Mode | What it produces | When to pick for kidsnovel |
|------|-----------------|----------------------------|
| `ugc` | Phone-shot talking head, native-feed feel | Parent narrating their experience; kid's first reaction |
| `ugc_how_to` | UGC tutorial / step-by-step | "How to make your kid's book in 5 minutes" |
| `ugc_unboxing` | Package reveal, hands-on first impression | Birthday/holiday delivery moment |
| `ugc_virtual_try_on` | UGC-style with virtual product placement | Avoid for books — designed for apparel/cosmetics |
| `product_showcase` | Clean, polished product spotlight | Hero-shot Reels, PMax landscape video |
| `product_review` | Scripted review tone, mid-polish | Editorial/testimonial-flavoured ads |
| `tv_spot` | Full narrative ad, broadcast feel | Premium hero campaign, cinematic launches |
| `wild_card` | AI-directed, freestyle creative | Concept exploration / inspiration; not for performance |
| `virtual_try_on` | Virtual product placement (no UGC framing) | Skip for books |

Default for kidsnovel performance work: **`ugc`** for cold/scaling Meta + TikTok, **`product_showcase`** for PMax/DGen 16:9, **`tv_spot`** for hero brand pieces.

### "Hyper Motion" / cinematic CGI

Higgsfield's web-app **Hyper Motion** feature ≈ CGI-grade cinematic with physics-aware camera moves (Apple-reveal feel). On the CLI, that capability lives in:

| Model | Best for |
|-------|---------|
| `cinematic_studio_3_0` | Highest-quality cinematic image / poster moments |
| `cinematic_studio_video_v2` | Cinematic video sequences with controlled camera moves |
| `seedance_2_0` | Multimodal motion + audio + lip-sync in one pass (great for talking-head with native audio) |
| `veo3_1` | Best general-purpose video; strong text-prompt adherence |
| `kling3_0` | Long-duration vertical 9:16 with strong motion physics |
| `nano_banana_2` / `nano_banana` | Fast iteration on stills for Soul/Product training inputs |
| `soul_cinematic` / `soul_cast` | Image / video locked to a trained Soul ID — character consistency hero |

Default model picks per slate row:

| Slate row Type × Format | First-choice model | Mode |
|-------------------------|--------------------|------|
| `video` × UGC talking head | `marketing_studio_video` | `ugc` |
| `video` × Product showcase | `marketing_studio_video` | `product_showcase` |
| `video` × Cinematic short | `cinematic_studio_video_v2` or `marketing_studio_video` (mode `tv_spot`) | — |
| `video` × Hyper Motion / CGI reveal | `cinematic_studio_3_0` (then animate) or `seedance_2_0` | — |
| `video` × Motion graphic typography | `seedance_2_0` (with text-led prompt) | — |
| `image` × Hero book shot | `marketing_studio_image` or `nano_banana_2` | — |
| `image` × Carousel card | `marketing_studio_image` | — |
| `image` × Lifestyle (with character) | `soul_cinematic` (Soul-locked) | — |

### Marketing Studio products & avatars

`higgsfield marketing-studio products fetch --url https://kidsnovel.com/book/<sku> --wait` imports the product (auto-extracts hero image + copy) into Marketing Studio so you can pass `--product_ids <id>` to `marketing_studio_video`. Do this **once per SKU per campaign**; cache the product ID in the campaign manifest.

`higgsfield marketing-studio avatars list` shows trained avatars (parent narrators, etc.). Train avatars once per recurring face, reuse forever — same logic as Soul IDs.

---

## 11. Orchestration flow — the four-stage pipeline

The skill `.claude/skills/kidsnovel-campaign/` is the entry point. The end-to-end flow:

```
[a] Briefing (interactive)
    ↓ skill asks 6–8 questions to scope the campaign
    ↓ reads §1–§5 of this playbook for defaults
    ↓ reads Learnings tab from the Sheet to bias toward proven patterns

[b] Plan → Creative Slate draft
    ↓ skill drafts N rows (typically 12–30) covering the chosen angles × hooks × formats × ratios
    ↓ user reviews in chat, requests edits
    ↓ on approval: rows appended to Creative Slate tab (Status=Pending)

[c] Generation → Higgsfield jobs
    ↓ skill picks model + mode per row (per the table in §10)
    ↓ ensures Soul IDs / products / avatars exist (creates if missing)
    ↓ submits one job per row, captures job_id immediately (Status=Submitted)
    ↓ polls until done, writes Result URL + Job ID + Cost (Status=Complete)
    ↓ failures retry once, then Status=Failed with error in Notes

[d] Logging → Google Sheets
    ↓ Slate rows updated in real time during (c)
    ↓ Generations tab gets an audit row per job
    ↓ post-go-live: human fills V–AD performance columns
    ↓ next campaign: skill reads Learnings, biases new plan
```

### Why a skill (and not just prompts)

The skill captures the **interactive briefing template**, the **default question list**, the **slate-row generators per angle**, and the **Higgsfield model/mode mapping** — so every campaign gets the same rigour without re-explaining. The Learnings loop means the skill gets *better* per campaign: winning hook archetypes get higher P-priority next time, dead formats get demoted.

### Setup (one-time per machine — service-account impersonation via ADC)

Google deprecated user-OAuth Sheets access on the default `gcloud` client, and most orgs disable SA key creation. The supported path is **SA impersonation**: you stay logged in as yourself, and the scripts mint short-lived impersonation tokens for a project SA that has Editor access to the Sheet.

```powershell
# 1. Enable Sheets API
gcloud services enable sheets.googleapis.com --project=kidsnovel-6080e

# 2. Create the service account (idempotent — error if it exists is fine to ignore)
gcloud iam service-accounts create kidsnovel-marketing `
  --display-name="kidsnovel marketing studio" --project=kidsnovel-6080e

# 3. Let your gcloud account impersonate the SA
gcloud iam service-accounts add-iam-policy-binding `
  kidsnovel-marketing@kidsnovel-6080e.iam.gserviceaccount.com `
  --member="user:$(gcloud config get-value account)" `
  --role="roles/iam.serviceAccountTokenCreator" `
  --project=kidsnovel-6080e

# 4. ADC with default cloud-platform scope (NO --scopes — defaults are required)
gcloud auth application-default login

# 5. Python deps
python -m pip install --user google-api-python-client google-auth

# 6. In a browser: create the Sheet manually, share it (Editor) with
#    kidsnovel-marketing@kidsnovel-6080e.iam.gserviceaccount.com, copy the Sheet ID

# 7. Run setup — paste the Sheet ID when prompted
python .claude\skills\kidsnovel-campaign\scripts\setup_sheet.py
```

After setup, just say "**Let's plan a new campaign**" (or any phrase matching the skill) and the briefing flow starts.

---

## 12. Admin AI Briefs (operator-driven generation)

The Admin Social cockpit surfaces a **Briefs** tab where human admins queue AI-generated social-media concepts. The **operator** (a local Claude Code worker) drains the queue autonomously:

1. **Brief submit** → admin writes raw prompt + selects platforms, asset types, audience, A/B variant count.
2. **Refine** → operator refines into structured slate (personas, platforms, angles).
3. **Cost approve** → admin approves estimated Higgsfield credit spend.
4. **Generate** → operator calls paid Higgsfield CLI (marketing_studio_video / cinematic_studio_* per asset type) and pushes results back.
5. **Critic review** → auto-checks (logo, brand color, safe zone, real-child likeness, copy alignment) flagged before human eyes.
6. **Promote** → approved assets move into the existing `social_posts` publisher (Meta, TikTok, etc.).

**Generation uses:** paid Higgsfield CLI (models: `marketing_studio_video`, `cinematic_studio_video_v2`, `seedance_2_0`, etc.), not free in-app generation. **Token auth:** `SOCIAL_OPERATOR_TOKEN` env var on backend + local operator config.

---

## 13. Content pipeline — phases + skills (2026-06-01)

The end-to-end flow (Ideation → Content dev → Review → Publish) is decomposed across one skill per phase. Path A (single multi-scene render) and Path B (storyboarded keyframes + image-to-video + stitch) are first-class for video. Plan: [`docs/superpowers/plans/2026-06-01-content-pipeline.md`](superpowers/plans/2026-06-01-content-pipeline.md).

| Phase | Skill(s) |
|-------|----------|
| **A — Ideation** | `kidsnovel-brief-refiner` (planned, prior plan) — admin prompt → structured slate rows; stamps `video_path` (A or B) per row |
| **B — Content dev (image)** | `kidsnovel-asset` (existing) — gpt_image_2 with logo media for branded shots; marketing_studio_image otherwise |
| **B — Content dev (video Path A)** | `kidsnovel-asset` (existing, `marketing_studio_video`) — single render, ≤10s, UGC/talking-head |
| **B — Content dev (video Path B)** | `kidsnovel-video-storyboard` → `kidsnovel-asset` (per-scene keyframe + image-to-video) → `kidsnovel-narration` (ElevenLabs MP3 per scene) → `kidsnovel-video-stitcher` (ffmpeg manifest) |
| **C — Review** | `kidsnovel-asset-critic` — 7 auto-checks (logo geometry, brand color, copy/image alignment, real-child likeness, Meta char-limit, safe-zone, negative-prompt). Writes verdict to Notes before human review. |
| **D — Publish** | `kidsnovel-meta-publish` (existing) — Meta. TikTok / Snap publishers = Phase 2 (separate plans). |

The Sheet stays canonical: extended with a new `Scene Storyboard` tab (26 cols, one row per scene) joined to parent slate rows by `Parent Slate Row`.

## 14. Path A vs Path B (video) decision tree

Decided in Ideation; stamped on the slate row's `Notes` as `video_path=A` or `video_path=B`. Admin can override before content-dev runs.

| Signal | Path A (single render) | Path B (storyboard) |
|--------|-----------------------|---------------------|
| Target duration | ≤10 s | >10 s |
| Logo in-frame | optional | **strongly preferred** (more brand control via gpt_image_2 keyframes) |
| UGC / talking-head intent | ✅ default | rare |
| Cinematic / hero / launch | rare | ✅ default |
| Voiceover with intonation control | optional | **default** (ElevenLabs MP3 per scene) |
| Character continuity across scenes | optional | **default** (image-to-video seed from prior scene) |
| Cost per asset | lower (~3–8 credits) | higher (~20–60 credits = 4 scenes × 5–15 each) |
| Wall-clock | fast (one Higgsfield job, 30–120s) | slow (keyframe + video + narration + stitch per scene) |

**Default for kidsnovel launch ads:** Path B for hero/launch creative; Path A for batch UGC variants.

## 15. References (further reading)

Specs sourced from publicly indexed platform docs and 2026 ad-spec round-ups; verify any number against the official platform help centre before a high-spend launch.

- Meta: [Meta Ad Specs 2026 (Vizup)](https://www.tryvizup.com/blog/meta-ad-specs-2026-every-dimension-size-you-need) · [Meta Aspect Ratios (AdsUploader)](https://adsuploader.com/blog/meta-ads-aspect-ratios) · [Carousel Specs (AdManage)](https://admanage.ai/blog/meta-carousel-ad-specs)
- TikTok: [TikTok Ad Specs 2026 (AdManage)](https://admanage.ai/blog/tiktok-ad-specs) · [Spark Ads guide (Insense)](https://insense.pro/blog/tiktok-ads-specs) · [TopView spec (TikTok Help)](https://ads.tiktok.com/help/article/tiktok-reservation-topview)
- YouTube: [YouTube Shorts Asset Specs (Google)](https://support.google.com/google-ads/answer/16041697) · [YouTube Ad Specs (QuickFrame)](https://quickframe.mountain.com/blog/youtube-video-ad-specs/)
- Performance Max: [Image asset specs (Google)](https://support.google.com/google-ads/answer/14530211) · [Video asset specs (Google)](https://support.google.com/google-ads/answer/14528532) · [PMax creative strategy (Hawky)](https://hawky.ai/blog/performance-max-creative-specs-guide)
- Demand Gen: [Asset specifications (Google)](https://support.google.com/google-ads/answer/13704860) · [Creative Excellence (Google Business)](https://business.google.com/aunz/accelerate/resources/articles/creative-excellence-guide-for-demand-gen-campaigns/)
- Testing frameworks: [Pilothouse 3-3-3 framework](https://www.pilothouse.co/post/meta-creative-testing-framework-the-3-3-3-approach-to-finding-winners) · [Meta creative testing 2026 (AdStellar)](https://www.adstellar.ai/blog/facebook-ad-creative-testing-framework) · [TikTok creative best practices (Sovran)](https://sovran.ai/blog/tiktok-creative-best-practices) · [DTC creative hooks 2026 (Segwise)](https://segwise.ai/blog/dtc-ad-creative-hooks)

---

*Maintenance:* update this file whenever a platform spec materially changes (new placement, new ratio, hard-stop length change), or when an internal test gives us a kidsnovel-specific learning that should be defaulted into future prompts. The orchestrator skill at `.claude/skills/kidsnovel-campaign/` reads §1–§11 — keep section anchors stable when refactoring.
