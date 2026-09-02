# Email draft: what is fixed, and the questions left

DRAFT ONLY. Never sent by the AI; Thomas sends it.
To: Peter Van den Neucker (Wolf Oil Corporation)
Subject: Localization: title fix applied, and seven open questions

Supersedes `EMAIL-MISSING-FRAMES.md`, `EMAIL-FREEZE-AND-TRANSLATIONS.md` and
`EMAIL-REPLY-TOOLS-AND-ASKS.md`. Send this one instead.

Review link, live and verified: https://f.io/cXm4KDkO
(share id `54038776-b68b-4409-a816-3be6cb34b961`, six language FOLDERS, so
re-rendered files replace themselves at the same URL). Access is **public**,
commenting on, downloading on and not switchable off on this plan.

---

Hi Peter,

Thanks for the note on the Dutch titles. You were right, and it was our bug
rather than a copy problem, so here is what changed.

## The title rule is now what you described

`BELANGRIJKSTE` was being cut in two. The cause was a single test in our fitter
that decides whether a layer is a title. Your key benefits title missed it by
three units out of 317, because its English is set in two sizes, and a layer
that fails that test is allowed neither extra width nor a smaller size. After
Effects then had one option left, and it broke the word.

The order you set is now the order the engine follows:

1. Widen the area first, so the title stays on one row.
2. Only then reduce the size, by the smallest amount that works, never the
   first amount that fits.
3. Never break a word, in any language.

Step three is now measured rather than assumed. We measure the widest word in
every title, and because type width scales with type size, the largest size that
keeps that word whole is an exact number rather than a guess.

On your example the title now widens and renders at **full size on one row**,
the same height as the English. Nothing was reduced at all. The corrected files
are rendering into the link above now.

## Seven open questions

Three cost us the most, so they are first.

**1. Artwork for the five product display projects.** The two 360 Tree packages
you sent are exactly right, and they took us from 21 renderable videos to 77.
The same action for the five product display projects settles the rest: in After
Effects, **File > Dependencies > Collect Files**, Collect Source Files set to
All, then send the folder. It gathers every linked file automatically, so it
cannot be got wrong.

We went back through everything you have already sent before asking, and the
Motion folder covers only a dozen of the files involved. **113 videos, 678
deliverables at six languages, wait on artwork that is not in any share we
hold.** If a full Collect Files run is awkward this week, three files alone
would release **72 of those 113**:

```
champion toled right.png
champion toled left.png
champion toled controllers.png
```

after which `CH_icon-ev.ai` is worth 21 more and `ICON_sustainable oil.ai` 20.

**2. Champion 360 Tree copy is missing.** Now that we hold your own dated build
we can be exact. **Twenty six Champion videos are ready to render and have no
translation in any of the six decks**, which is **156 deliverables** at six
languages. They are Service totem RAS frames 1 to 10, plus the Market Analyzer,
Range Analyzer, TecDoc and API Feed frames of the Connect pillar. The Wolf
Connect deck covers the Wolf versions of those same screens and we already use
it where a frame is shared. Please send a Champion deck in the same shape, or
confirm those frames ship in English.

**3. Which compositions are deliverables.** Your projects hold many
compositions that are building blocks rather than videos: section templates
(`_KEY BENEFITS`), standalone product names (`ANTIFREEZE G12+ LL`), navigation
buttons (`Button_Language_DE`), and per frame sub compositions such as
`..._4_title` sitting beside the real `..._4`. We read a deliverable as one
named for its frame number, which is your own convention in the published share.
On that reading we count **236 videos and 101 compositions that are not
videos**. Please confirm or correct. It is worth about a third of the schedule
and costs you one reading.

**4. Product names your masters already split.** Several sit on two lines in the
English by design: E-PULSE / MULTI E-ATF FLUID, PRO RACING / ESTER 0W-40 MS,
COOLANT / EVO LL -36°C. We read your rule as never introduce a split the master
does not have, so we keep your designer's break. Please confirm.

**5. Eleven frames have copy but no composition.** Each row below has a
translation, but the frame is not in the project file we hold. Almost all are
the new WANT MORE / Scan the QR code end card, so the masters look to have
gained a closing frame after our copy was taken.

| deck sheet | product | frame | Excel row |
|---|---|---|---|
| Coolants | COOLANT EVO LL -36°C | 23 | 26 |
| Coolants | COOLANT EVO LL -36°C | 24 | 27 |
| E-Pulse | E-PULSE LC COOLANT | 21 | 24 |
| E-Pulse | E-PULSE MULTI E-ATF FLUID | 20 | 23 |
| Engine Oil HD | OEM SPECIFIC 5W-30 HYDRO HD | 8 | 11 |
| Engine Oil HD | OEM SPECIFIC 5W-30 HYDRO HD | 9 | 12 |
| Gear Oil HD | OEM SPECIFIC 80W-90 LS GL 5 ZF-N | 10 | 13 |
| OEM Specific | OEM SPECIFIC 0W-30 MS-S-DH1 | 10 | 13 |
| OEM Specific | OEM SPECIFIC 5W-30 C2/C3 EXTRA | 11 | 14 |
| Pro Racing | PRO RACING ESTER 0W-40 MS | 17 | 20 |
| Pro Racing | PRO RACING ESTER 10W-60 FS | 17 | 20 |

Rows refer to `<LANG>_Products (AMF)_Copy 2026_CH_rev.xlsx` and are the same in
all six decks. Either send the current project file for those products, or tell
me the frames are not part of the videos and I will drop the rows. One needs a
different answer: **Gear Oil HD frame 10 is empty in the deck** in every
language, so if that frame is a real video it still needs copy.

**6. Spanish placed nothing in the Coolants and Gear oil deck**, where the other
five languages placed 19 to 27 lines. That looks like a deck problem rather than
a matching problem, so it is worth a look at your end. A further 115 lines per
language did not match, mostly infographic data labels, and where a line does
not match we keep the English rather than guess. Happy to send the detail as a
spreadsheet.

**7. Are the project files final?** We are working from your Motion folder
copies, which are properly named rather than auto saves, and we have checked
they are still byte for byte what your share holds today: Coolant_Gear oil_IDLE
19.89 MB, e pulse 16.4 MB, Engine oil HD 11.87 MB, OEM Specific 17.43 MB, Pro
Racing 15.13 MB, plus the two dated 360 Tree builds. So this is only a
confirmation, not a request: please tell us if any of those seven will still be
revised, because a change after we start costs a re-run of every language.

Best,
Thomas

---

## Notes for us (not part of the email)

* **The frame.io set is pre-fix.** Everything uploaded before 10 Aug midday was
  rendered from apply files that predate both the run mapping fix and the R4a
  title fix. The email says the corrected files are on their way; make sure the
  re-render has actually replaced them before Peter looks again.
* **Question 1 answered itself once.** The two packages arrived with the artwork
  and 63 files still reported missing, which looked exactly like more missing
  artwork. It was Windows' 260 character path limit: Collect Files nests an
  imported project's package inside the parent's and the deepest asset sits 224
  characters below the root. Moving the packages to `C:\wolfpkg\` fixed 61 of
  them. Never ask a client to re-send before running
  `scripts/ae_missing_paths.jsx`.
* **Not an ask**: `Assets/Video footage` is 46 of the 50 GB in the 10 Aug share
  and we left it out deliberately. About 22 further frames need those clips and
  we can fetch them ourselves from the same link.
* **Deliberately omitted**: the run mapping defect found and fixed on 9 Aug. It
  never reached the client and the English round trip proves the masters are
  untouched. The title defect IS mentioned, because Peter saw it himself.
* Sources for every number: `delivery/_reports/overflow.csv` (322),
  `delivery/_reports/not_delivered.csv` (101),
  `delivery/_reports/missing_frames_<LANG>.csv`, `MISSING-ASSETS-PRIORITY.md`,
  and today's package scans in `inventory/`.
* **Do not ask about the other 44 "no composition" rows.** They were our gap:
  `Engine oil HD.aep` and `OEM Specific.aep` were never inventoried. Run
  `python scripts/report_missing_frames.py` before asking the client anything;
  the first count was 51 and 44 were ours.
* Peter's Revamp product template quote is still outstanding from our side.
