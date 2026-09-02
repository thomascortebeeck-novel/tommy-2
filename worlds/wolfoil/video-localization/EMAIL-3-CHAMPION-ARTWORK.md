# Email draft 3: the Champion artwork ask, in plain language

DRAFT ONLY. Never sent by the AI; Thomas sends it.
To: Julissa (Wolf Oil Corporation), cc Peter Van den Neucker
Subject: Champion product videos: 21 image files we need from you

Supersedes the artwork section of `EMAIL-2-PLAIN-WHAT-WE-NEED.md`, which said
"59 files". That number covered five projects and counted files that turned out
to be on our own machine. This one is Champion products only, deduplicated, and
checked twice: once against the project files as sent, once against the copies
our renderer actually opens. Both passes return the same 21.

House style: no hyphens as punctuation. Keep it an ask, not a status report.
Numbers verified 11 Aug 2026.

---

Hi Julissa,

We are building the Champion product videos now. To finish the rest we need 21
image files that are not in any folder shared with us so far.

Some background in one line: every logo, icon and background in a video is a
separate file, and when one is missing After Effects will not build that video
at all. So a single small icon can hold up a finished, translated screen.

**The three most important, worth 288 language versions between them:**

```
Champion toled left.png
Champion toled right.png
champion toled controllers.png
```

These are the Champion display unit graphics. They appear in 48 videos, across
COOLANT, OEM SPECIFIC 80W90, OEM SPECIFIC 5W30 C2/C3, E-PULSE LC COOLANT,
E-PULSE MULTI E-ATF FLUID, PRO RACING ESTER 0W-40 MS, PRO RACING ESTER
10W-60 FS and OEM SPECIFIC 0W-30.

**Eleven Champion icons** (Illustrator files):

```
CH_icon-ev.ai                     ICON_sustainable oil.ai
gears icon.ai                     time gears icon.ai
CH_icon-EU 2024 LEgislation.ai    CH_icon-anti-wear protection.ai
ICON_race car.ai                  car protection icon.ai
ICON_labo.ai                      ICON_temp.ai
CH_icon-cold.ai
```

**Five car brand logos**, used on the OEM Specific screens. We need the exact
files your designer used, because those are the ones Wolf Oil is licensed to
show:

```
Citroen-logo-2009.png   fiat_logo.png   Opel-logo-1-700x394.png
Peugeot-logo-1.png      toyota_logo.png
```

**Two more:**

```
Champion_Background Colour_04.tif
check-box-svgrepo-com.svg
```

We looked in `02_Design` > `Motion` > `Assets`, in all four sub folders, and in
everything else shared with us. They are not there.

**The quickest way to send them.** Your designer opens each of the five Champion
project files in After Effects and chooses **File > Dependencies > Collect
Files**, with **Collect Source Files** set to **All**. After Effects copies the
project and every file it uses into one folder. Five folders back to us and this
is closed, including anything we have not spotted yet. It is the same step you
already did for the two service totem projects.

Two things we also need confirmed:

1. **Are the five Champion project files final?** A change after we start means
   redoing all six languages.
2. **Eleven rows in the Champion translation file have no matching screen**,
   nearly all the new "WANT MORE / Scan the QR code" end screen. Shall I send
   you that short list?

Thanks,
Thomas

---

## Notes for us (not part of the email)

* **Cut on purpose, 11 Aug**: the "what you do not need to send" section on the
  42 Shutterstock clips, the "if that is awkward" fallback, the where-Champion-
  stands table, and most of the what-we-can-do-meanwhile text. Thomas's call:
  the mail is an ask, and every sentence about our own side gives her something
  to read instead of something to do. Status goes in a separate update.
* **Do not ask for the film clips.** 42 Shutterstock files, all present in
  `Assets/Video footage` in the 10 Aug share. Fetch per file with
  `scripts/fetch_dropbox.py`; the folder is 46 GB whole. Not mentioned in the
  mail at all now, which is fine because it was never an ask.
* **The 21 is double sourced.** `ae_missing_by_comp.jsx` run over
  `scripts/ae_ch_only_config.txt` (client files as sent, four of them in
  `Downloads` with no `Assets/` beside them) and over
  `scripts/ae_ch_aework_config.txt` (the `ae-work/<project>_NL.aep` copies the
  renderer opens, which do have `Assets/` as a sibling). The second resolves 26
  more files and 22 more comps, so **only the render time scan may drive a
  client ask**. The artwork list is identical in both.
* Per-file impact, if she asks what each one is worth (x6 languages):
  toled left/right/controllers 288 each · `CH_icon-ev.ai` 42 ·
  `gears icon.ai` 30 · `ICON_sustainable oil.ai` 24 · `time gears icon.ai` 24 ·
  `Champion_Background Colour_04.tif` 24 · `CH_icon-EU 2024 LEgislation.ai` 18 ·
  `check-box-svgrepo-com.svg` 18 · the rest 12 or 6.
  Full map: `inventory/_ch_split_aework.json`.
* **Never substitute lookalikes for the five car brand logos.** Third party
  trademarks, Wolf Oil's licensing call, not ours.
* If she asks why the earlier number was 59: five projects instead of ten,
  counted before we checked our own disk, and film clips counted as an ask.
  Say it plainly rather than defend it.
