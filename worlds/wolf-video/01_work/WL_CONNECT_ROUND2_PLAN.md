# WL CONNECT — feedback round 2 (2026-08-29)

Plan for the second review round on WL CONNECT. Ground rules are
`01_work/FEEDBACK_PASS_PLAYBOOK.md` (the rule book) and `CLAUDE.md`; this file is
the concrete instance, and supersedes `WL_CONNECT_SURGICAL_PLAN.md` (round 1) as
the live document. **Nothing here is executed without Thomas's GO at each gate.**

---

## 0. Mode, source and baseline — settled, not assumed

- **Feedback mode.** All six languages are delivered (08-27, 186/186 as version
  stacks, `457 comments preserved on superseded versions`). The delivered
  `{LANG}_WL_AMF_2026_360 Tree_Connect pillar.aep` **is** the source. No
  `build_jobs.py`, no `run_localize.py` — that is what produced round 1's
  regressions, and round 2 is largely the client reporting them (§2C).
- **The aeps to work on** (verified by mtime + `aep_save_manifest.json`):

  | lang | aep last saved | provenance |
  |---|---|---|
  | ES | 2026-08-26 20:08 | re-localize + 3 surgical passes |
  | FR | 2026-08-26 13:54 | re-localize + 6 surgical passes |
  | IT | 2026-08-27 00:06 | re-localize + 2 surgical passes |
  | DE | 2026-08-27 03:17 | re-localize + 3 surgical passes |
  | NL | 2026-08-27 03:18 | re-localize + 2 surgical passes |
  | **RU** | **2026-08-26 04:14** | **re-localize ONLY — never hand-edited** |

  RU is the odd one out: its aep is the regenerated file, with no surgical work
  on it at all. It is still the right base (it produced the delivered RU cut) but
  do not assume RU carries the hand fixes the other five do.
- **Baseline = V2 (what the client is looking at now)** and it is already local:
  all 186 mp4s in `02_renders/{LANG}/WL_CONNECT/` predate the 08-27 upload, so
  they ARE the delivered head. **Snapshot the in-scope ones before re-rendering**
  or the baseline is destroyed by the first render (§5, step 1).
- **V1 is also needed this round** — 17 comments say "the previous version was
  better, change it back" (§2C). Every stack has exactly 2 members, so V1 is the
  older member and is downloadable. ES (31) and FR (20) V1 files are already in
  `00_source/delivered_reference/CONNECT/`; NL/IT/DE/RU are not.

---

## 1. Scope — read from Frame.io, not inferred

Swept 2026-08-29 with `01_work/frameio/connect_round2.py` (head-version review
status + every comment across all stack members → `connect_round2.json`).

**Review status of the head cut:**

| lang | Approved | Needs Review |
|---|---|---|
| ES | 27 | **4** |
| FR | 23 | **8** |
| NL | 24 | **7** |
| IT | 21 | **10** |
| DE | 3 | **28** |
| RU | 22 | **9** |
| **TOT** | **120** | **66** |

**The work list is those 66 files. The 120 Approved are untouched** — no edit, no
re-render, no new version.

Comments: **106 on the current cut** (round 2), 457 on superseded versions
(round 1, already actioned — do not re-work them). Round-2 window is
2026-08-28 14:45 → 2026-08-29 08:55. Reviewers: **Julissa Silverio 80**
(DE 44, RU 17, IT 12, ES 7), **Toni Van Dessel 26** (FR 12, NL 10, DE 4).

---

## 2. What round 2 actually is — four findings that shape the work

### A. Every un-approved file has its own comment. There are no silent ones.

Checked directly: **0 of the 66 in-scope files lack a round-2 comment.** So the
expected pattern — "a language is Needs Review with no comment because the fix
was explained on ES" — **does not occur this round**, and no scope has to be
inferred from a sibling language. (It remains a real pattern; it just did not
happen here. Julissa now writes on each language directly rather than only on ES.)

### B. Round 2 has NO drawings at all.

**0 of 106** round-2 comments carry an annotation, against **264 of 457** in
round 1 — verified in the same sweep, so this is the data, not a collection bug.
The standing rule ("most feedback is drawn; text-only triage is guessing") is
suspended for this round *by evidence*: these comments name their element and
frequently dictate the exact line breaks. `show_annotation.py` is still the tool
for the round-1 backlog carried in §3E.

### C. A large share of round 2 is the 08-26 re-localize coming home.

**17 comments** say some form of *"the previous version was better / change it
back / you incorrectly changed this / this wasn't implemented"* — ES 3, IT 6,
RU 3, FR 2, DE 2. This is the predicted cost of having re-localized six
delivered languages from the EN master. It sets the fix direction: for these,
**the target is V1's layout, not a fresh design decision.**

### D. The client independently found defects we already had on the backlog.

`POST_RENDER_FIX_QUEUE.md` items A and E were found internally on 08-27 and never
reported. Round 2 reports them: DE/NL `API Feed_3` compound word breaking
mid-word (item A), and `API Feed_2`'s headline overlapping the subhead in IT and
RU (item E). **The standing backlog is therefore in scope, not separate work.**

---

## 3. The work, grouped by fix — five clusters, not 106 tickets

### A. DE top-left header block — 25 comments, 24 comps, ONE fix per tool

The single biggest cluster and the cheapest win. Julissa asks for the same thing
on every DE comp of four tools:

| tool | comps | ask |
|---|---|---|
| API Feed | 6 | `API-INTEGRATION` bold, bigger |
| Range Analyzer | 7 | `Sortiments-` / `analysator` on 2 lines, bold, aligned to icon middle |
| Reco Tool | 5 | `Empfehlungs-` / `tool` on 2 lines, bold, bigger |
| Market Analyzer | 6 | `Markt-` / `analyse` on 2 lines, bold, aligned to icon middle |

**This is a FORMATTING request, not a naming dispute** — the totem wording is
unchanged, so it does not touch the totem-authority policy and
`check_totem_headers.py --connect DE` must still pass 10/10 afterwards.

Headers live in shared `HEADER_{tool}_{Light|Dark}_EN` precomps, so this is ~8
edits covering 24 comps. **Checked for the ENABLE trap: DE's only approved files
are `TecDoc_2/5/6`, and no header change is requested for TecDoc — so this
cluster touches zero approved files.** Confirm the precomp is not shared with
TecDoc before applying.

### B. DE outro "TIPPEN SIE HIER…" line spacing — 5 comps, one fix

`API Feed_6`, `Market Analyzer_6`, `Range Analyzer_7`, `Reco Tool_5`, `TecDoc_7`
— remove the line spacing in the return-to-menu line. Same layer in all five
outros; fix once, apply five times.

### C. Restore-to-V1 — 17 comments (§2C)

Needs V1 frames as the target. Per comment: extract the V1 frame at the
comment's timestamp, extract V2, and restore the specific layer's V1 line breaks
/ size / weight — **only that layer**. Do not restore the comp wholesale; V2
contains wanted fixes too.

Examples: ES `TecDoc_5` white-box text (×2), ES `API Feed_3` headline, IT
`API Feed_2`/`API Feed_4`/`Reco Tool_3`/`TecDoc_3` headlines, IT
`Market Analyzer_4` white box, IT `Range Analyzer_2` legend, RU
`Market Analyzer_2` headline sizes, FR `Market Analyzer_3` blue block (×2).

### D. Cross-language layout defects — 19 comps commented in ≥2 languages

Reported in some languages, present in more. Fix the **class**, but scope each
fix to the comps that actually show it *and* are un-approved.

| defect | reported in | comp |
|---|---|---|
| headline must be ALL CAPS / one line, not overlapping | **all 6** | `Range Analyzer_4` |
| bullets aligned to the icon's middle, text left-aligned | FR, DE, RU | `Reco Tool_4` |
| copy inside the cyan/blue block centred + bold, inside the shape | FR, NL, DE, RU | `Market Analyzer_2/3` |
| 2nd bullet overflows its box / overlaps the check icon | FR, NL, DE | `API Feed_4` |
| compound word must stay whole (no mid-word break) | DE, NL | `API Feed_3` |
| headline wraps and prints through the subhead | IT, RU | `API Feed_2` |
| headline line-breaks + font size | ES, IT, RU, DE | `TecDoc_3/4/5` |

`Range Analyzer_4` in all six languages is the clearest single cross-language
item in the round and should be settled once, on ES, then applied to the other
five.

### E. Per-language wording — small, deterministic

NL `Market Analyzer_1` (replace headline phrase), NL `Range Analyzer_2`
(re-break `Dekkings-/graad:`), IT `Range Analyzer_1` (bullet never applied in
round 1), FR `Market Analyzer_3` (remove phrase — **this is the MA_3 item held
for Wolf in round 1; they have now answered it**), FR `Range Analyzer_4` (ALL
CAPS), ES `Range Analyzer_4` (capitalise), RU `Range Analyzer_3` (replace
heading + translate 15 country names).

### F. Carried backlog, now in scope (§2D)

`POST_RENDER_FIX_QUEUE.md` A–E and `RESIDUAL_TRIAGE_0827.md`. Two HOLD items in
A need Thomas (§7). **Read `RESIDUAL_TRIAGE_0827.md` before applying any wording
edit** — most round-1 quoted replacements were already satisfied by the 08-26
deck refresh, and re-applying them is a regression.

---

## 4. Order

1. **ES pilot (4 comps, 7 comments)** — smallest language, and it carries
   `Range Analyzer_4`, so the pilot settles the biggest cross-language item.
   Full loop end to end, shown to Thomas before anything else is touched.
2. **Cross-language decisions** (§3D) fixed once, applied per language.
3. **DE (28 comps)** — clusters A and B make the largest language mostly
   mechanical.
4. **IT (10) → RU (9) → FR (8) → NL (7).**

RU carries the most uncertainty (un-hand-edited aep + the country-name question),
so it is deliberately not last-minute work.

---

## 5. Per-language loop

1. **Snapshot** — copy the language's aep to `*_0829frozen.aep`, and copy the
   in-scope comps' current mp4s to `00_source/delivered_reference/CONNECT_v2/{LANG}/`.
   The V2 renders are the baseline and the first re-render destroys them.
2. **Fetch V1** for the language's in-scope comps (older stack member).
   `download_baseline.py` currently assumes head == delivered; it needs a
   `--version 1` / member-id argument. Small change, needed before §3C.
3. **Build the inventory** — `build_comment_inventory.py {LANG} --pillar CONNECT`
   off the flattened sweep (`round2_to_sweep.py` writes the row format the
   existing tools read). Every comment an unchecked box with lane + verdict.
4. **Frame pairs** — V1 | V2 at each comment's own timestamp (frames ÷ 25; a
   timestamp equal to clip length is the LAST frame). Judge on frames only.
5. **Edit surgically** — one targeted `.jsx` per comp; log every change; record
   in `overrides.json` where a mechanism exists. Never `run_localize.py`.
6. **Frame-verify each fix** on a rendered snippet before the comp joins the
   render list — not on the fit report, which cannot see a chip clipping a pill.
7. **Close the loop mechanically** — `check_fr_comments_coverage.py {LANG}` for
   every replace/remove comment, and **read the `COVERAGE: examined N of M` line,
   not just `0 fail`**. Teach it Julissa's and Toni's phrasings first; a low
   examined-count is itself the red flag. Also re-run
   `check_totem_headers.py --connect {LANG}` after cluster A.
8. Report to Thomas → Gate A.

## 6. Gates

- **Gate A — render.** Only on Thomas's GO. `finish_connect.py {LANG}` (asserts
  the expected comps, treats an mp4 older than its aep as STALE, loops until the
  verifier passes). **PAR=1, always** — 2 parallel 4K renders on this machine
  expand the pagefile until free disk hits 0. `purge_watchdog.ps1` detached, and
  restart it if its heartbeat is older than ~7 min. Disk is 44.5 GB free now,
  which is the healthy band (~6 min/comp vs 16 at 5 GB). Budget ~8–11 h for 66
  comps.
  **AE is currently open on the NL ENABLE project — close it cleanly first.** A
  force-kill raises the Crash Repair modal, which has cost hours here; answer it
  with `Continue`, never `Reset Preferences`.
- **Gate B — verify.** Numeric sweep (`verify_connect_final.py`) *and* a human
  looking at frames, at each comment's timestamp, against V2 and against the
  comment text. A passing sweep is not a passing render.
- **Gate C — deliver.** `upload_versions.py {LANG} --go` after a printed dry run
  and Thomas's explicit OK. New version on the existing stack; never
  `--replace`. Then `verify_versions.py`.
  **Take a `status.py --pillar CONNECT --json` sweep immediately BEFORE the
  push** — without a pre-push baseline the "no approved video was touched" claim
  cannot be proven afterwards (`audit_push_vs_status.py` needs it).
  Watch for the orphaned-`created`-stub trap: a failed part upload leaves a
  same-named stub that makes the retry say "already current".

## 7. Open decisions for Thomas — needed before the work they block

1. **Two APPROVED files carry actionable round-2 comments**: NL
   `Market Analyzer_4` ("increase the font size of the first/second bullet
   point") and FR `Market Analyzer_5` (Toni asking Julissa about icon spacing).
   Rule 1 says approved = untouched. Fix them anyway, or leave them?
2. **RU `Range Analyzer_3` country names.** Julissa gives all 15 in Russian with
   an explicit order. The round-1 note recorded these as **baked artwork on
   Wolf's side**. Verify whether they are text layers; if they are art, this goes
   back to Wolf rather than being silently skipped.
3. **The two `POST_RENDER_FIX_QUEUE` HOLDs** — DE `API Feed_3` L14 (−14 % on one
   list item) and RU `Reco Tool_3` L18 (−6.1 %). Both would make one bullet
   visibly smaller than its siblings, against the one-size rule. Widen the box,
   shrink the whole group, or accept the mismatch?
4. **DE `Reco Tool_1`** — Julissa reports `DAS RICHTIGE FAHRZEUG` is duplicated
   and wants the second instance removed and the survivor recoloured cyan. This
   is the split-headline sibling-duplication class from round 1; confirm on the
   frame before deleting anything.
5. **NL header `MARKT-/ANALYSE`** — still open from round 1, and DE now has the
   opposite instruction (split `Markt-`/`analyse` deliberately). Worth settling
   both together.

## 8. Risks

- **The fitter is not a constant.** Any global fitter change during this pass
  re-fits comps nobody commented on. Scope every fix to `_fit` keys for the
  specific comp; change no defaults.
- **Cluster A touches a shared precomp.** Verify the DE header precomps are not
  used by TecDoc before applying, or three approved DE files get re-opened.
- **`Range Analyzer_4` in six languages** is one instruction applied six times,
  and each language's text length differs. Verify per language on a frame; do not
  copy a geometric delta across languages.
- **17 restore-to-V1 items are the highest-risk edits**, because "restore" is
  ambiguous about how much. Restore the named layer only, and diff the rest of
  the frame against V2 to prove nothing else moved.
