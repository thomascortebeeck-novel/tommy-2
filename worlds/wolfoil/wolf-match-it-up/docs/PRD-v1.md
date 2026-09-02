# Wolf Match It Up — v1 PRD (WRC PoC)

**Status:** revised after Thomas review, ready for Wolf sign-off
**Owner:** Thomas Cortebeeck
**Wolf contact:** Toni
**Target:** PoC live by **early June 2026** (3 weeks from May 12)
**Live URL:** https://wolf-match-it-up.web.app
**Repo:** https://github.com/thomascortebeeck-novel/wolf-oil (private)

---

## 1. Vision

Short mobile mini-game whose real goal is **to drive foot traffic to the Wolf
Power Space booth at WRC events**. Play takes under a minute, teaches the
correct Wolf product for a given car part, and finishes with a leaderboard
placement + a call to visit the booth to claim a prize.

**The app itself does not hand out prizes or codes.** Prizes are handed out at
the booth. The app tells you your medal + percentile; the booth staff verifies
the medal on the leaderboard and hands over the reward.

## 2. Scope for v1

### Decisions locked

| # | Decision |
| - | -------- |
| D1 | Web application only — no native iOS/Android |
| D2 | Single leaderboard across all WRC events, always-on |
| D3 | No user auth, no GDPR consent flow — only nickname + device stitching |
| D4 | Same device = one leaderboard entry (keep best score) |
| D5 | 1-question feedback survey after game, skippable |
| D6 | Home page features WRC calendar + About Wolf section (video hero deferred to v1.1) |
| D7 | Users can play unlimited times per session |
| D8 | EU-hosted (Firestore `eur3`, Functions `europe-west1`) — already in place |
| D9 | Every game reshuffles: 5 car parts picked from a pool of 9; 3 bottles per round (1 correct + 2 distractors) |
| D10 | English only |
| D11 | Terms & Conditions page including "one prize per device" |
| D12 | No in-app prize codes — booth staff verifies medal on leaderboard |

### Success criteria

- End-to-end game playable on mobile Safari + Android Chrome
- Leaderboard reflects real submissions (no seed noise)
- Device-based dedup: one entry per device, best score kept
- Post-game shows medal + percentile ("top X%") + prompt to visit the booth
- 1-question feedback captured server-side
- Wolf's homepage content (calendar, about, ambassador) live and correct
- Terms & Conditions accessible from landing footer and result screen
- **PoC signed off by Wolf by end of week 3 (early June 2026)**

---

## 3. Delta from current build

### ✅ Already delivered

- Vite + React + TypeScript + Tailwind + Firebase Hosting/Functions/Firestore
- Drag-and-drop bottle → part mechanic
- 3-round game, 20-second timer, cyan/navy Wolf brand
- HMAC-signed session tokens, rate limit, profanity filter (EN/NL/FR)
- CI/CD via GitHub Actions on push to `main`
- PWA installable (manifest + icons)
- Real-time leaderboard via Firestore `onSnapshot`
- Nickname persistence in `localStorage`

### 🔧 Change list

| ID | Area | Change |
| -- | ---- | ------ |
| C1 | Landing | Replace "MATCH IT UP" wordmark with Wolf-provided animated logo |
| C2 | Landing | Add subheadline "MATCH THE PARTS, MASTER THE CARE" |
| C3 | Landing | Add copy "Every car part needs the right product. Match them all before the clock runs out." |
| C4 | Landing | CTA "START GAME" → "LET'S GO" |
| C5 | Landing | Add WRC calendar block (past rallies muted grey, Wolf Power Space rallies starred, Finland rally shows Marcus Grönholm badge) |
| C6 | Landing | Add "About Wolf" section with link to `wolflubes.com` |
| C7 | Landing | Landing footer: link to Terms & Conditions |
| C8 | Nickname | "What's your name?" → "Who's playing?" |
| C9 | Nickname | Copy → "Enter your name to claim your spot on the leaderboard." |
| C10 | How-to-play | Convert 3 static cards → swipeable slider (one step per frame) |
| C11 | How-to-play | Updated copy per Wolf script (§5.3) |
| C12 | Game | Expand part pool from 3 → 9, pick 5 per play |
| C13 | Game | Per round: 3 bottles shown = 1 correct + 2 distractors, reshuffled every round |
| C14 | Game | Same device restarting game = fresh reshuffle of 5 parts |
| C15 | Leaderboard | Seed with pro drivers (WRC1 + Junior WRC) once Wolf provides data |
| C16 | Leaderboard | Device-based dedup: 1 entry per device, keep best score |
| C17 | Result | Replace "SUBMIT TO LEADERBOARD" ceremony with automatic submit on game end |
| C18 | Result | Show medal (Bronze/Silver/Gold) based on correct count |
| C19 | Result | Show percentile: "You're in the top X%" (computed server-side across all plays) |
| C20 | Result | Prompt: "Come to the Wolf Power Space to claim your prize" + link to rally list |
| C21 | Feedback | New screen: 1 skippable question (5-star fun rating) |
| C22 | Terms | New `/terms` route with legal copy including "one prize per device" |
| C23 | Marcus | Ambassador section on landing highlighted during Finland rally window |

### 🚫 Removed / deferred

- ❌ In-app prize codes / redemption pool (Toni's original spec) — booth verifies medal
- ❌ Prize catalog images / prize tier names (stickers, cap, bottle, backpack) — no longer shown in app
- ❌ 4 extra feedback questions (difficulty / play again / learned / improvement) — kept just the 5-star fun rating
- ⏳ Video hero on landing — v1.1
- ⏳ MP4 videos for how-to-play slides — v1.1 if Wolf provides
- ⏳ Native iOS/Android — v2

---

## 4. Screen specs

### 4.1 Home (Landing)

```
┌────────────────────────────────┐
│  [Wolf Lubricants logo]  [WRC] │
│                                │
│  [Wolf Match It Up animation]  │
│                                │
│  MATCH THE PARTS,              │
│  MASTER THE CARE               │
│                                │
│  Every car part needs the      │
│  right product. Match them all │
│  before the clock runs out.    │
│                                │
│  [ LET'S GO ]                  │
│  [ View leaderboard ]          │
│                                │
│  ─── WRC 2026 calendar ───     │
│  ● Monte Carlo    ✓ done       │
│  ● Sweden         ✓ done       │
│  ● Gran Canaria   ✓ done       │
│  ● Greece         → next       │
│  ● Finland   ★ Marcus Grönholm │
│  ● Paraguay                    │
│  ● Sardinia                    │
│                                │
│  ─── About Wolf ───            │
│  [150-word blurb + wolflubes]  │
│                                │
│  Terms & Conditions            │
└────────────────────────────────┘
```

- Past rallies: muted grey
- Upcoming: normal cyan
- Current: highlighted
- Star icon = Wolf Power Space present
- Star + trophy = Marcus Grönholm rally (Finland)

### 4.2 Nickname (Who's playing?)

- Header: **Who's playing?**
- Copy: *Enter your name to claim your spot on the leaderboard.*
- 2–20 char alphanumeric input
- CTA: **LET'S GO**

### 4.3 How to play (slider)

Horizontal swipeable slider, 3 slides, dot indicator, "Skip" link top-right,
"Start" button on last slide.

| Slide | Copy |
| ----- | ---- |
| 1 | **Spot the car part.** A car part flashes up on screen. Eyes on it. |
| 2 | **Match the right Wolf product.** Every part has a matching Wolf product — drag it into place. |
| 3 | **Beat the clock.** Speed gets you far. Precision gets you first. |

- Static illustration per slide for v1
- Slot reserved for MP4 in v1.1 (Wolf provides if desired)

### 4.4 Game

- **5 rounds** picked at random from a pool of **9 car parts**
- Every game reshuffles — same device replaying gets a fresh order
- Each round shows **3 bottles = 1 correct + 2 distractors** (distractors change per round)
- 20-second global timer (not per-round)
- Drag bottle onto part; miss = spring-back
- On the 5th successful drop → auto-advance to Result

### 4.5 Result

Automatic submit — the "SUBMIT TO LEADERBOARD" button is gone.

```
┌────────────────────────────────┐
│      🥇  GOLD                   │
│                                │
│      5 / 5                     │
│      in 8.4s                   │
│                                │
│   You're in the top 3%!        │
│                                │
│  Come to the Wolf Power Space  │
│  at Greece or Finland to claim │
│  your prize. See you there!    │
│                                │
│  [ Play again ]                │
│  [ View leaderboard ]          │
│  [ Rate this game ]            │
└────────────────────────────────┘
```

- Medal: 3/5 = Bronze, 4/5 = Silver, 5/5 = Gold
- Percentile computed server-side in the `submitScore` response
- "Rate this game" → skippable feedback screen

### 4.6 Feedback (single question)

- **How much fun was the game?** ⭐ 1–5 stars
- CTA "Submit" or "Skip"
- Submits `feedback` document, then routes to `/leaderboard`

### 4.7 Terms & Conditions (`/terms`)

Full page, back arrow to previous screen. Legal-ish English copy including:

- Only nickname + a device ID are stored — no PII
- One entry per device on the leaderboard (best score kept)
- **One prize per device**, redeemed in person at the Wolf Power Space
- No commercial rights to the leaderboard data
- Contact address for takedown / data deletion requests
- Wolf reserves right to end the promotion

Draft copy in §11 of this PRD.

---

## 5. Game logic

### 5.1 Content pool

- 9 car parts × their matching Wolf products
- Each round picks 3 bottles: 1 correct + 2 random distractors from the wider
  Wolf product pool. Distractors reshuffle per round.
- Wolf marketing to confirm the 9 mappings and the distractor product pool

### 5.2 Medal system

| Correct | Medal |
| ------- | ----- |
| 0–2 | None (Result shows "Try again!" copy, no medal) |
| 3 | Bronze |
| 4 | Silver |
| 5 | Gold |

- Time modifies percentile within the medal band
- No prize copy in the app — only "come to the booth"

### 5.3 Percentile ("top X%")

Computed server-side inside `submitScore` after the entry is written:

```
totalPlays = count(leaderboard)
better = count(where correctMatches > mine)
      + count(where correctMatches = mine AND timeMs < mine)
percentile = (better + 1) / totalPlays * 100
```

- Round up to nearest integer, floor at 1%
- Display: "You're in the top X%"
- Firestore aggregation queries (`.count()`) — 3 reads per submit, acceptable
- If total plays < 20, hide the percentile line and show "Be the first" copy

### 5.4 Randomisation guarantee

Every `start()` reshuffles the 9-part pool. Same device replaying gets a
different 5-part subset almost every time. In-round bottle set is also
reshuffled per round so the same distractor never appears twice in the same
game.

---

## 6. Data model

### 6.1 Firestore collections

```
leaderboard/{deviceId}           # doc-ID = deviceId → automatic dedup
  nickname:        string
  deviceId:        string
  correctMatches:  number        # best across plays
  timeMs:          number        # time of the best play
  bannerSet:       string[]      # parts of the best play
  ipHash:          string
  updatedAt:       Timestamp

feedback/{docId}
  deviceId:        string
  leaderboardId:   string        # = deviceId
  fun:             number        # 1–5
  createdAt:       Timestamp
```

### 6.2 Device ID strategy

- `crypto.randomUUID()` on first visit → `localStorage['wolf-device-id']`
- Sent with every `submitScore` call
- Firestore doc ID = deviceId → dedup happens at write time, no query needed
- On write, function reads the existing doc; keeps the new score only if it
  beats the stored one (correct DESC, time ASC as tiebreaker); nickname is
  always overwritten with the latest

**Trade-off:** localStorage clears if user wipes browser data / uses
incognito. Fingerprinting rejected as too grey-area even without a GDPR
flow. Acceptable for a PoC — real prize dispensing at the booth is the
verification of last resort anyway.

### 6.3 Removed

- ❌ `rewards` collection — no more codes
- ❌ Prize catalog copy in Firestore or config

---

## 7. Delivery plan — **3 weeks**

Aggressive. Every week ends with a live URL update via GHA and a Wolf review.

### Week 1 — Content, Landing, How-to-play

- C1, C2, C3, C4, C7 (landing copy + logo + Terms link + LET'S GO CTA)
- C5 (WRC calendar block, past/current/upcoming states, star for Power Space rallies)
- C6 (About Wolf section + wolflubes.com link)
- C8, C9 (nickname copy)
- C10, C11 (how-to-play slider + updated copy)
- C22 (Terms & Conditions page, first draft copy)

**Wolf inputs needed:** Wolf logo package + animation, WRC calendar image
+ logo, About Wolf blurb, rally schedule confirming Power Space stops,
review of Terms draft.

### Week 2 — Game engine + backend

- C12 (9-part pool)
- C13 (3 bottles per round with distractor rotation)
- C14 (reshuffle guaranteed on same device)
- C16 (device dedup — doc ID = deviceId + best-score merge in `submitScore`)
- C17 (automatic submit on game end)
- C18 (medal system in Result)
- C19 (percentile computation server-side)
- C20 (booth prompt copy on Result)
- C15 (pro-driver leaderboard seed if Wolf sends data in time)

**Wolf inputs needed:** 9 car parts as individual PNG/WebP, 9 matching
products (add 6 to the existing 3), confirmed matching matrix, pro-driver
seed data.

### Week 3 — Feedback, Ambassador, QA

- C21 (single-question feedback screen, skip button)
- C23 (Marcus Grönholm section — static v1)
- Cross-browser testing (iOS Safari, Android Chrome, desktop)
- Wolf QA round + fixes
- Sign-off

**Wolf inputs needed:** Marcus Grönholm still + copy, final content review.

### Risk on the 3-week window

If Wolf assets slip more than 2 days, we ship placeholder art and swap it
during QA. If matching matrix isn't confirmed by end of week 1, we ship the
tentative defaults (as we already do for the current build) and hot-swap on
confirmation.

---

## 8. What Wolf needs to provide (deadlines to hit the 3-week plan)

Track this in shared Dropbox / Notion.

### Already delivered
- ✅ Wolf logo package — [Dropbox](https://www.dropbox.com/scl/fo/t7dc2l07ms3hzrxav5gnl/AOnBa0rQehJFijLTWR3kCr0)
- ✅ Wolf logo animation — [Dropbox](https://www.dropbox.com/scl/fo/7surxo2qh5ena8x3bfomk/ANWtnqMLqrk_Cwq4NRyO6n4)
- ✅ 9 car parts PDF — [Dropbox](https://www.dropbox.com/scl/fi/x3eq4amyh32hlrh447190/WL_WRC_WPS_Challenge-cards_V3.pdf)
- ✅ WRC 2026 calendar image — [Reddit preview](https://preview.redd.it/wrc-calendar-2026-v0-c2i9xo5y65gf1.png)

### Needed by end of week 1
- ⬜ WRC logo (transparent PNG or SVG)
- ⬜ 9 car parts as individual PNG/WebP with transparent BG
- ⬜ About Wolf blurb (150–250 words)
- ⬜ Confirmed list of Wolf Power Space rallies with dates
- ⬜ Approval of the Terms & Conditions draft (§11)

### Needed by end of week 2
- ⬜ 9 matching Wolf product images (6 additional; 3 already in `public/bottles/`)
- ⬜ **Confirmed matching matrix** (which Wolf product goes with each of the 9 parts)
- ⬜ Pro driver seed data (nickname + correct + timeMs per driver)

### Needed by end of week 3
- ⬜ Marcus Grönholm still + short copy
- ⬜ Final content review + sign-off

---

## 9. Resolved questions (from previous PRD version)

| Q | Resolution |
| - | ---------- |
| Game length | **5 parts per play from pool of 9, 3 bottles per round (1 correct + 2 distractors)** |
| Reward tiers | **Removed. Medals only (Bronze/Silver/Gold) + percentile.** |
| Device dedup rule | **Keep best score** (correct DESC, time ASC) |
| Nickname change on same device | **Update the entry, always show latest nickname** |
| How-to-play format | **Slider only for v1** |
| Feedback questions | **Just 1 (fun rating), skippable** |
| Redemption codes | **Removed — booth staff verifies medal on leaderboard** |
| Landing video hero | **v1.1 — WRC calendar in v1** |
| Data store | **Firestore confirmed** |

---

## 10. Risks & mitigations

| Risk | Impact | Mitigation |
| ---- | ------ | ---------- |
| Wolf assets slip past week 1 | Blocks Landing rebuild | Ship with placeholder art; swap during QA |
| Matching matrix uncertain | Wrong-answer complaints from real players | Ship with tentative defaults marked TODO(wolf-matrix); hot-swap on confirmation (no redeploy blocker) |
| Cold-start latency during busy rally | 500ms+ on first submit of the hour | Enable min-instances=1 on getSession + submitScore (~€3/mo) — only for rally weekends |
| Firestore count() cost during launch spike | Extra reads per submit | 3 count queries per submit; at 5k plays × 3 = 15k reads = well within paid tier |
| Device ID cleared by user | User creates second entry | Accept it — booth verification handles double-dipping via "one prize per device" T&C |

---

## 11. Draft Terms & Conditions copy

> **Wolf Match It Up — Terms & Conditions**
>
> By playing Wolf Match It Up ("the Game") you agree to these terms.
>
> **1. What we store.** We store the nickname you enter and a random ID
> generated by your device on first visit. We do **not** collect email,
> phone number, or location. Your IP address is one-way hashed with a
> server-side salt for spam prevention and cannot be reversed.
>
> **2. One entry per device.** Only one leaderboard entry exists per
> device. Playing again from the same device updates that entry only if
> you beat your own previous score.
>
> **3. One prize per device.** Prizes advertised through the Game are
> available at the Wolf Power Space at selected WRC events. Prizes are
> handed out in person by Wolf staff and are limited to **one prize per
> device** for the duration of the WRC 2026 season.
>
> **4. No purchase necessary.** The Game is free to play. Prizes are
> subject to availability at the Wolf Power Space and Wolf reserves the
> right to substitute or withdraw prizes at any time.
>
> **5. Fair use.** Automated play, script-driven submissions, and any
> attempt to circumvent the rate limit will result in the affected device
> ID being blocked from the leaderboard.
>
> **6. Data deletion.** To request removal of your nickname from the
> leaderboard, email [contact address TBD] with the device ID visible on
> the Terms page.
>
> **7. Governing law.** These terms are governed by Belgian law. Wolf Oil
> Corporation NV is the promoter.
>
> Last updated: [date of first deploy]

---

## 12. Meeting cadence

- **Weekly Friday sync** — Wolf ↔ Thomas
- **Meeting 10 July 14:00 online** — proposed by Toni; Thomas to confirm
- Every push to `main` → live at https://wolf-match-it-up.web.app within ~2 min

---

## 13. Sign-off

Any scope change discussed later needs to be reflected here first.

Reviewers:
- [ ] Toni (Wolf)
- [x] Thomas (novel experience)
