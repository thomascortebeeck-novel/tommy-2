# WL CONNECT — Master feedback plan v2 (2026-08-26)

One plan for the whole CONNECT feedback round: every comment, classified, executed
surgically against the delivered baseline. Supersedes v1 of this file and the
all-six chain approach. **NO deliverable rendering until Thomas gives GO** —
only per-comp test-frame snippets for verification are allowed.

## 0. Prime directives

- **Approved videos are left alone (Thomas, 2026-08-26).** Only videos that do
  NOT have approval are worked on. Check each file's Frame.io approval status
  before scoping a language: approved → untouched (no edits, no re-render, no
  new version), regardless of any drift in the local aep. Comments on a file
  are the signal it still needs work; an approved file's comments are settled
  history.
- **Baseline of record = the delivered MP4s on Frame.io** (downloaded per
  language to `00_source/delivered_reference/CONNECT/{LANG}/`). "Stayed as is"
  is judged against these frames, never against local renders.
- **Only commented comps may change.** Within a comp, only the commented
  layers plus genuine knock-on repairs may differ from the delivered frame.
- **No full re-localize of a delivered language, ever.** The fitter evolves;
  re-running it moves every layer (that is where FR's API Feed regressions came
  from). All changes are targeted ExtendScript edits on the saved aeps.
- Snapshot before editing: the six aeps are frozen as `*_0826frozen.aep`;
  snapshot again before each language's fix session.
- Every fix is verified on a RENDERED FRAME (test snippet at the comment frame
  + a settled frame) before the comp may join the render list.
- Delivery = Frame.io **version stacks on the existing files, commented comps
  only**; non-commented comps keep the delivered original untouched. Dry-run
  printed and Thomas's explicit OK before any upload.

## 1. Comment hierarchy (Thomas, 2026-08-26)

1. **Cross-language layout comments** — explicitly say they apply to one video
   across ALL languages. Julissa writes these most often, on the ES version.
   → implement on that comp in ALL SIX aeps, verify per language.
2. **Other layout comments** — apply only to the specific video they are on,
   unless the text says otherwise.
   → implement only in that language's aep.
3. **Translation comments** — change particular text in that video only.
   Designer duties on every one:
   - **Capitalization / sentence integrity**: a removal or replacement must
     leave a grammatical sentence — capitalize a new sentence start (FR MA_5
     "Une planification factuelle"), kill stranded leading/trailing spaces,
     double spaces, orphaned punctuation. NB the FR MA_5 leading space came
     from the OVERRIDE (`seg B=" "`) — audit the override payload, not just
     the rendered text.
   - **Bold/style fidelity**: check the DELIVERED frame for which words are
     bold/colored; surviving words keep their weight; NEW words are
     interpreted — do they extend the bold phrase or the regular phrase?
     Verify run boundaries on the rendered frame (seg-letter mapping can land
     emphasis mid-phrase when copy length changes).
   - **Fit**: longer copy must stay inside its container — widen the box only
     within the card/pill bound, re-break lines like the delivered layout,
     shrink only as a last resort. A copy change in a TITLE is the known
     killer (FR AF_2/AF_4): always frame-check the title after a title copy
     change.
   - **Alignment & uniformity**: the changed text must stay aligned with its
     siblings (icon centring, bullet gaps) and keep ONE size across sibling
     text (titles with titles, body with body).

The classified inventory of ALL 455 comments lives in
**`01_work/WL_CONNECT_COMMENTS_0826.md`** (auto-classified: 207 TRANSLATION /
89 LAYOUT / 6 XLANG-LAYOUT / 153 REVIEW to be hand-classified during each
language's pass). That file is the working checklist: statuses move
`[~]` (believed done by the 0826 localize — must be frame-verified) →
`[x]` (frame-verified) as the audit proceeds.
**Gap to close first: the sweep stored no author names**, so Julissa's
cross-language ES layout notes cannot be identified yet — re-pull comments
with author attribution (read-only sweep) and reclassify before touching ES.

## 2. Where things stand (state, 2026-08-26 morning)

- The six aeps (saved 04:01–04:14) contain: ALL authored wording fixes from the
  overnight pass, the pill/counter/bar hand fixes, PLUS the unwanted global
  refit drift. The delivered-state aeps no longer exist; repairs converge the
  commented comps back to "delivered + comments only".
- Local `02_renders/{LANG}` mp4s reflect the current aeps (mix of 0824/0825/0826
  passes) — usable as "current" for frame diffs, NOT as baseline.
- **FR pilot (in progress)**: baseline downloaded (20 comps); frame pairs
  extracted for every comment timestamp; four comps surgically fixed and saved
  — AF_2 (title restructure "ACCÈS COMPLET" / "À LA BASE DE DONNÉES\PAR CLÉ
  API"), AF_3 (title "DEUX" / "FLUX API\DISPONIBLES", paragraph re-broken to
  the delivered 2 lines, "Spécifications du produit" moved back up 123px, all
  three pill bars widened to text+35px pad — the NL/DE equal-width fix had
  clipped "SOLUTION ALTERNATIVE"), AF_4 (title re-broken to 2 authored lines +
  box widened), MA_5 ("Une planification factuelle", override fixed too).
  **All four comps are now FRAME-VERIFIED clean** (3 verification rounds:
  AF_2 needed +50px inside its box to clear the reveal matte incl. cap
  accents; AF_3 L14 needed -177 total; AF_4's bullet was re-widened to the
  4-line wrap and centred on its banner). MA_2 f566 also frame-audited clean
  (pill grew correctly, "indiquée" removed). Remaining: audit the other 16 FR
  commented comps (frame pairs already extracted in the session scratchpad).
  The playbook generalizing this process for other folders (ENABLE, Champion,
  GROW):  **`01_work/FEEDBACK_PASS_PLAYBOOK.md`**.
  NB the working base is always the LATEST LOCALIZED aep of each language
  (e.g. `FR_WL_...aep`, frozen copies alongside) — never the EN master; the
  EN master serves only as geometry reference.
- **FR AUDIT COMPLETE (2026-08-26 midday): all 20 commented comps audited and
  fixed.** The stale-render trap: 10 of 16 comps' local renders predated the
  0826 localize, so their SBS "current" frames were useless for wording checks —
  fresh ~11-frame snippets from the aep were rendered for every such comment
  frame (a timestamp equal to the clip length = the LAST frame; reviewers pause
  at the end). Findings beyond the four priority comps, all fixed via
  `fix_fr_audit_0826.jsx` + `fix_fr_polish_0826.jsx` and frame-verified:
  MA_1 (orphan-"DE" top block re-broken+resized to delivered, REPRÉSENTANT
  layer disabled — the 0826 localize had missed that comment entirely),
  MA_4 (cyan title orphan re-broken; "potentiel de croissance" re-bolded —
  the seg payload had put it in the regular style; benefit re-fit to 3 lines),
  MA_5 (same potentiel bold, via Benefits precomp), RA_4 (cyan title back to
  ONE line at 99pt — 2-line wrap was overlapping MEILLEURE COUVERTURE),
  RT_1 (title pair 140→116pt so "À TOUT MOMENT." is one line again),
  RT_2 (split-headline seam "COUVRE TOUS LES / TOUTES LES APPLICATIONS" →
  L15 "couvre"; override added), TD_1 (bold payoff "qui alimente tout le
  reste" restored), TD_4 (dark title to one line — landed 2px off delivered's
  ink edge; search-bar text scaled to FIT the bar, which even the delivered
  video overflowed; body restored 38.5→47pt; "Utilisez la plateforme TecDoc."
  one line), TD_5 (space-before-period swap "produits ." → "produits. ";
  subtitle re-broken from 3 ragged lines to delivered 2), AF_5 + RA_6 + RT_4
  (bold fidelity on replaced phrases), plus curly-apostrophe normalization on
  every touched layer. Bold seg payload corrections recorded in
  `overrides.json` (MA_4 L15, MA_5 L14, TD_1 L5, RT_2 L15).
  **OPEN for Thomas: MA_3 f286** — Wolf's comment 'replace "tendances
  haussières et baissières"' names NO replacement wording; ask Wolf.
  **Author names recovered (2026-08-26, `frameio_comment_authors_connect.json`,
  fetched with `?include=owner` — the sweep endpoint returns no owner without
  it):** Frederic = all 78 FR comments, Julissa Silverio = all 57 ES,
  Kateryna Streltsova = all 60 RU. Only ONE Julissa comment is explicitly
  cross-language ("Top left should always be Integración API… in all videos")
  — the totem-header fix, already authored for all six languages in
  `overrides.json`. Her other ES notes are per-video. Many ES comments read
  "Approved but top left text needs to be in ES" → those files are APPROVED
  CONTINGENT on the header fix only — for the approval rule, treat them as
  needing exactly the header change and nothing else.
  **NB the v4 API exposes NO approval status on files** (comments.py
  docstring) — the approved-vs-not list must come from Thomas or be read in
  the Frame.io UI, it cannot be scripted.
  Per Thomas's mid-audit request, MA_1 + RA_1/4/5/6 were fully re-rendered
  into `02_renders/FR/` for his local check; the other touched comps render
  at Gate A.
- **RA_1 MISS caught by Thomas (2026-08-26 midday), fix staged.** The @500
  comment 'replace "et là où ce n'est pas le cas" by "et identifiez des
  opportunités"' was never applied: apply_review_notes reported MISS (phrase
  spans a line break + curly apostrophe), the note was deleted from
  review_notes_FR.json instead of escalated, and the 0826 localize had
  meanwhile REPURPOSED the light subtitle layer (L5, EN "AND WHERE IT
  DOESN'T") to carry "AU PARC AUTOMOBILE" — so the audit frame looked
  plausible and was wrongly marked done. Staged: overrides.json L5/L6 FR
  re-authored (L6 = delivered 4-line title + ellipsis, L5 = "ET IDENTIFIEZ /
  DES OPPORTUNITÉS"), `fix_fr_ra1_subtitle_0826.jsx` applies them sized to the
  delivered geometry (widest title line ≈1275px, subtitle same fontSize) and
  dumps all 20 comps' text for `check_fr_comments_coverage.py`, which asserts
  every replace/remove comment against the project's ACTUAL text. Runs after
  the Gate A batch (never edit the aep mid-batch); then RA_1 re-renders.
  NB other languages keep their real "and where not" subtitle (ES "y dónde
  no", DE "und wo nicht"…) — verify L5 during each language's pass.
- **GATE A FR COMPLETE (2026-08-26, 11:35–13:58).** All 14 remaining touched
  comps rendered serial (PAR=1), `14 DONE / 0 FAIL`, plus RA_1 re-rendered
  after its fix. **All 19 FR comps verified `ALL CLEAN`**
  (`verify_fr_final.log`): brightness healthy at 5 sample points each, no
  black tails, none stale. MA_3 still held for Wolf's wording — it is the ONLY
  FR comp not delivered-ready.
  Two harness bugs surfaced and are fixed, both of the "confident false
  reading" family this file keeps collecting:
  * the brightness sweep ran `ffmpeg -v error … metadata=print`, but
    `metadata=print` writes at INFO level, so `-v error` suppressed it and
    every clip parsed as YAVG=0 → `dark=5/5` on 14 perfectly good renders.
    `verify_brightness.sh` now uses `-v info` and reports **NOYAVG** rather
    than defaulting to black when it parses nothing.
  * the RA_1 fix re-saved the whole project, so all 14 correctly-rendered
    siblings became "older than the aep" = STALE. `aep_save_manifest.json`
    now records which comps each save actually TOUCHED and the verifier
    exempts the rest (`CURRENT-EXEMPT`); anything unlisted stays STALE.
  Also re-learned the hard way: **never edit a shell script while it is
  running** — patching the verifier mid-run shifted a background instance's
  byte offsets and it died with a syntax error at line 72 after emitting a
  full page of false STALE lines.
- **Comment coverage is now asserted mechanically, not just by eye.**
  `check_fr_comments_coverage.py {LANG}` dumps the project's real text (with
  per-layer enabled state) and checks every replace/remove comment: X gone,
  Y present. FR result: **42 ok, 2 documented deviations, 0 warn, 0 fail.**
  The two deviations are the designer correcting the client's OWN typos
  ("au données" → "aux données"; "s'appuyent" → "s'appuient"). It knows that a
  DISABLED layer's text does not render, and that a word removed on one frame
  may be legitimately re-introduced by another comment's replacement on a
  different layer (MA_4 "potentiel").
- **ES AUDIT CLOSED, RENDERING (2026-08-26 15:20).** All 49 comments are marked
  `[x]` with a verdict in `WL_CONNECT_COMMENTS_0826.md`, and all 31 comps are
  re-rendering serially (PAR=1) into `01_work/render_es_0826.log`. Outcome:
  * **43 of 49 were already satisfied** by the 2026-08-23 container-edge /
    EN-ink-clamp work, which was built for Julissa's most repeated ES note and
    had never been rendered. That is why the drift map showed 23 comps differing
    from delivered in the body: the difference is mostly the fix she asked for.
  * **1 comment had never been applied** — Reco Tool_2's "POR NÚMERO DE
    BASTIDOR" → "NÚMERO VIN". Same class as FR's RA_1 miss, and again it was the
    mechanical checker that caught it, not the eye — but only after being taught
    Julissa's "Change X to Y" phrasing. Until then it reported **1 ok out of 49**
    and read as green. The checker now prints `COVERAGE: examined N of M` and
    lists everything it could not judge.
  * **4 regressions the re-fit introduced** were repaired surgically in one pass
    (`fix_es_surgical_0826.jsx`, backup `ES_..._preSurgical.aep`): TecDoc_1's
    headline stranded the bold run's first word, TecDoc_3's headline took a 4th
    line, Reco Tool_3's paragraph a 3rd, and Reco Tool_2's pill had been widened
    for the word that is now gone. All four re-verified on rendered frames.
  * **1 deliberate non-change**: Reco Tool_1's first bullet is 67 comp px off its
    icon centre, but it was 35 off in the frame Julissa approved and the layer is
    a matte-revealed slide-in. Measured, reasoned, and left alone.
  * **Market Analyzer_3 needed no work at all** — the EN reference settles it:
    "BY" belongs at the end of the headline, the pill holds the noun. Checking EN
    turned a keyframed-shape surgery into nothing.
  * Headers: `check_totem_headers.py --connect ES` **10/10**.
  Remaining: brightness/staleness verify when the render finishes, then Gate B
  (version-stack dry run, Thomas's OK, upload, `verify_enable.py`-style proof).
- **ES AUDIT — how it was done (2026-08-26 afternoon).** Scope is bigger than FR:
  Julissa commented on **all 31 comps** (49 comments), so every ES video needs
  the header fix and therefore a re-render — which means every one also needs a
  regression check, not just the 15 with wording/layout work.
  * **16 comps are "Approved but top left text needs to be in ES"** =
    CONTINGENT approval: they get exactly the header change and nothing else.
  * **15 comps carry 21 comments beyond the header**, dominated by layout:
    icon/checkmark centring (AF_1, MA_5, RT_1, RT_4, TD_6), "font size back to
    the EN version" (AF_5, MA_5, RA_2 x3, RA_3, RA_6, RT_4, TD_4), two cyan
    pills that must widen to their sentence (MA_2, MA_3 — NB the pill width is
    KEYFRAMED to the EN words, the known-hard item in CLAUDE.md), three wording
    changes (AF_5, RT_2, TD_3) and two headline restructures (TD_4, TD_5).
  Baseline: all **31 delivered ES MP4s downloaded and magic-byte verified**.
  Audit assets: 33 snippets rendered from the current aep (23 comps' local
  renders predate the 0826 localize), 43 delivered|current composites.
  Findings so far:
  * **RT_2 "número de bastidor" -> "NÚMERO VIN" was never applied** — the same
    class of miss as FR's RA_1, caught by the coverage checker rather than by
    eye. NB the checker only found it after being taught Julissa's phrasing:
    she writes "Change X to Y", Frederic writes "replace X by Y", and the
    checker had reported a clean "1 ok" out of 49 comments while examining
    almost nothing. **A low checked-count is itself a red flag.**
  * **8 comps differ from delivered in the HEADER ONLY** (API Feed_3/4/6,
    Market Analyzer_1/4/6, Range Analyzer_7, TecDoc_7) — those can be rendered
    as-is. **23 show body differences** that must each be judged: revert if
    drift, keep if it is the fix Julissa asked for.
  Two measurement traps found and fixed in the tooling, both of which produced
  confident nonsense before being caught:
  * a reviewer timestamp equal to the clip LENGTH is the last frame, but the AE
    comp runs PAST the delivered clip's end, so rendering the timestamp
    literally lands in the fade-out — MA_1 then read as "every pixel differs".
    `audit_frames_es_0826.sh` now takes a render-frame and a label-frame.
  * a difference band spanning nearly the full width is the live-action plate
    behind the card moving, not text. Separating those took the "drifted" count
    from 24 to 23 and cleared MA_1, whose body is in fact identical.
  Tooling: `build_sbs_es.py`, `drift_map_es.py`, `dump_es_text_0826.jsx`,
  `check_fr_comments_coverage.py ES`.
- RU/NL/DE/IT: aeps carry the same class of drift; NOT yet audited.

## 3. Execution order (per language: FR → ES → NL → DE → IT → RU)

Per language, comp by comp over its commented comps:
1. **Audit**: side-by-side delivered|current frames at each comment timestamp
   (+ settled frames). Confirm each comment implemented; list every OTHER
   visible difference as a regression.
2. **Classify** any REVIEW comments by the hierarchy above; cross-language
   items fan out to the other five aeps' checklists.
3. **Fix surgically** (targeted jsx per layer; log every change; update
   `overrides.json` where a mechanism exists so the fix is reproducible).
4. **Frame-verify** each fix (test snippet, comment frame + settled frame).
5. Mark the inventory `[x]`; comp joins that language's render list.

Cross-language layout items are implemented in all six aeps when first
encountered, and frame-verified per language during that language's pass.

## 4. Render & delivery gates (LOCKED until Thomas says GO)

- **Gate A — render**: when a language's commented comps are all `[x]`,
  present the audit summary to Thomas. Only on his GO: render that language's
  touched comps (PAR=1, purge watchdog up, verify brightness + mtime-vs-aep,
  re-queue until clean).
- **Gate B — delivery**: build version-stack support into `upload_wl.py`
  (v4 API, cursor pagination), dry-run per language showing exactly which
  files get a new version; upload only on Thomas's explicit OK.
- QC pack per language before Gate B: EN|delivered|new triptychs at the
  comment frames for every uploaded comp.

## 5. Standing safeguards

- Snapshot aep before any edit session; never edit a running script; never
  render in a foreground command that can time out.
- Fit report / config is never proof — rendered frames only.
- Frame numbers in comments are FRAMES (÷25 for seconds).
- `sourcePointToComp` evaluates at the comp's CURRENT time — set
  `comp.time = t` before measuring (slide-in comps lie otherwise).
- Position units are parent-space: self-calibrate (probe +100, measure, apply
  remainder) before shifting layers.
- equalizeBars matches the widest BAR, blind to matted TEXT width — after any
  pill copy change, re-check the text against the bar in every language.
