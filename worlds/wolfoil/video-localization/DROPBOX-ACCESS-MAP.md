# Dropbox access map — client shares (verified 2026-08-03, via Thomas's session)

Shares from Peter Van den Neucker (Wolf Oil Corporation). Account with access:
thomas.cortebeeck93@gmail.com (personal Dropbox, browser session). Links are
account-restricted — anonymous/incognito gets "You don't have access".
**The design packages we planned to request ALREADY EXIST in shares 2 & 4.**

Subfolder URL pattern: every subfolder has its OWN token —
`dropbox.com/scl/fo/<share-id>/<folder-token>/<path>?rlkey=<share-rlkey>&dl=0`.
Never hand-build subfolder paths on the root token (gives No Access); extract
tokens from the page's anchor hrefs.

## 1. CH EN videos (published masters, 10 products)
https://www.dropbox.com/scl/fo/yw0r2yk53y3qf9xzifu2q/AABbJi95GV_QQGF3VEzfNvA?rlkey=cnnh45tb8wc6tr7mfonbq0awi&st=efst6zuf&dl=0
`EN_CH_AMF 2026_Product display/` → COOLANT · E-PULSE LC COOLANT · E-PULSE
MULTI E-ATF FLUID · OEM SPECIFIC 0W-30 · OEM SPECIFIC 5W-30 HYDRO HD ·
OEM SPECIFIC 5W-30 UHPD EXTRA · OEM SPECIFIC 5W30 C2:C3 · PRO MTF 80W-90 LS
GL 5 ZF-N · PRO RACING 0W-40 MS · PRO RACING 10W-60 FS (MP4s per section +
Archive/). Earlier link from Thomas (pxzgqa89192kavkcc4mri/...) shows the same
content tree.

## 2. CH package = designer's `Motion` folder (PRODUCT-DISPLAY DESIGN PACKAGE)
https://www.dropbox.com/scl/fo/4xy9mn4v622eds4iypqri/AEGfKhoWlyksOTXf2IL8HOQ?rlkey=n18kijl1qvmgew91ppu63j8ps&st=lxxkp7ru&dl=0
= manifest path `CH_AMF 2026_Product display_4442406789\02_Design\Motion\`.
- .aep (CANONICAL, newer than our Downloads copies): Coolant_Gear oil_IDLE
  (19.89 MB) · **e pulse (16.4 MB, saved 10 h ago)** · Engine oil HD (11.87 MB)
  · OEM Specific (17.43 MB) · Pro Racing (15.13 MB)
- `Assets/` = Icons · Images · Textures · **Video footage/** (Coolant, E-Pulse,
  Hydro HD, OEM Specific, Pro Racing, shutterstock + loose files; CH_Button
  L/R .mov = 77 MB each) — covers manifest group B1.
- Adobe After Effects Auto-Save/ · Archive/ · *_AME render folders.
- Assets folder token: `ALQ0MV6STY1uZ-VabrRSpXg`; Video footage:
  `AJ9JOVHda7B22twuNhhoSkg`.

## 3. WL videos (published/WIP masters, service totem, 16 services)
https://www.dropbox.com/scl/fo/l5x9n405sxv0hxwh42mbu/ACmpbsP1t3dWeHeyTBDEN_A?rlkey=hs3y30zy6otqtyq2zg4zkk92g&st=hxe3s42z&dl=0
`Wolf/` → 3 pillars × services: CONNECT_CAT+DATA_{API Feed, Market Analyzer,
Range Analyzer, Reco Tool, TecDoc} · ENABLE_{TECH SUP+CONS_{Co-Visits,
Lubriscan Oil Analysis, Technical Services Inbox}, TRAINING_{Physical+Online
Training, Product Training Academy}} · GROW_{CAMPAIGN_{Content Kits, Marketing
Portal, Promo & Incentive Calendar, Promo Templates}, EVENTS+PARTNER_
{Partnership Activation Programme, Trade Fairs & Events}}.

## 4. WL/CH packages = designer's `_Motion` folder (SERVICE-TOTEM DESIGN PACKAGE)
https://www.dropbox.com/scl/fo/euj97mjg7p0hri7vd3r9x/ADZIMFKZuDYG_Keqqs89Ndo?rlkey=7dpudkx9cipu9a6dn9haomcj0&st=4ss9szkx&dl=0
= manifest path `WL_CH_AMF 2026_Service totem_4408237455\02_Design\_Motion\`.
- .aep (CANONICAL): CH Enable pillar (114.57 MB, 4 h ago) · CH Navigation
  (97.65 MB, 6 h) · **WL Connect pillar (52.61 MB, 5 d — supersedes our
  "auto-save 4")** · WL Navigation (54.85 MB, 8 h).
- `Assets/` = BG · Icons · images · infographics · Navigation · PRECOMP_Basic
  CH setup · PRECOMP_Benefits list template(+_CH) · PRECOMP_Closing frame_CH ·
  PRECOMP_Title+Checklist_CH · Screen reco · Video footage — covers the
  289-ref manifest tree. Token: `AET3ZRzl-JK-UWOwNs1KPN4`.
- `CH_AMF_2026_360 Tree_Connect pillar/` = a Collect Files package:
  `(Footage)/` + CH Connect pillar.aep (38.83 MB, 4 h ago) + collect
  Report.txt. Token: `ADB13ChtnCD9Uaf8SbkHbEs`.
- Also: WL Enable pillar/ · WL Grow pillar/ folders, Auto-Save/, *_AME.

## 5. Translation decks (from Julissa's 7 Aug call summary) — both VERIFIED CURRENT 10 Aug
- CH product display: `kdntkhz93j2xhactroyac/AC8Vo_CzREle3NP9O2QLBXE`
  rlkey `er8c9t3fk0f9aplhhoiz27ui9` — 6 files, 4.71 MB each, sizes match
  `client/CH_product_display/translations/` exactly. The DE deck Julissa said
  was still coming did arrive.
- WL service totem: `bcstkt6injucixdantxln/ALDcVbU0z2xAD56cVkBj5LQ`
  rlkey `zuscpxe6tr1pdt19hnxq3bqiw` — 6 files, match
  `client/WL_connect_pillar/translations/`.

## 6. WL service totem SOURCE files (7 Aug email) — DEAD LINK
`jnqnjr8asubvys2k3n82f/AJ-n0AXJN7NP0KPoIr2kFRI` returns "File Deleted". This is
the link Julissa's own FIX note replaced with the 10 Aug `04_TRANSLATIONS`
share, which carries the two 360 Tree Collect Files packages. Nothing lost;
recorded so nobody chases it again.

## Version check, 2026-08-10
The five product display `.aep` in share 2 are **byte-size identical to our
local copies** (Coolant_Gear oil_IDLE 19.89 · e pulse 16.4 · Engine oil HD 11.87
· OEM Specific 17.43 · Pro Racing 15.13 MB) and are properly named, not auto
saves. **We are current and always were.** `CH_AMF_..._Motion graphics
auto-save 30.aep` in Downloads is ours alone — it is not in the share, it
duplicates the five named projects, and `ae_inventory_config.txt` should stop
using it. An email asking Wolf Oil to "confirm the auto-save is the right
version" would have been wrong.

## Still NOT seen anywhere
- **Fonts** (Geogrotesque etc.) — Collect Files does not gather fonts; keep the
  font ask in the email.
- Legacy AMF-2024 `_links` items (41 refs) + `BRANDING ELEMENTS\IMAGES\CH` —
  may be inside Archive/ or already relinked in the fresh saves; determine the
  exact delta AFTER local relink, then ask only for what's truly absent.

## How to find the source files by hand (2026-08-09)

The shares are **flat links, not a browsable tree** — there is no "Wolf Oil"
root you can navigate down from, because Peter shared individual folders. So
open the link for the thing you want; you cannot search your way to it.

**Champion product display** — open share 2 above. You land in `Motion`, which
is the designer's folder `CH_AMF 2026_Product display_4442406789\02_Design\
Motion\`. Inside:

| what | where | note |
|---|---|---|
| the 5 master projects | `Motion/*.aep` | one per product family |
| artwork | `Motion/Assets/` | Icons · Images · Textures · Video footage |
| older versions | `Motion/Archive/` | look here if a frame vanished |
| crash recovery | `Motion/Adobe After Effects Auto-Save/` | **not** canonical |

To check whether a frame exists: open the product's `.aep` and look in the
Project panel for a composition named `EN_CH_<PRODUCT>_<FRAME NUMBER>` — e.g.
`EN_CH_E-PULSE MULTI E-ATF FLUID_12`. The number is exactly the deck's
`Frame #` column, which is how the importer matches them. If the highest number
is lower than the deck's, that master predates the copy.

**Wolf service totem** — the link Peter sent on 2026-08-07 is **deleted**
(`jnqnjr8asubvys2k3n82f/AJ-n0AXJN7NP0KPoIr2kFRI`). Use share 4 above instead,
the `_Motion` folder = `WL_CH_AMF 2026_Service totem_4408237455\02_Design\
_Motion\`. Its `Assets/` (BG · Icons · images · infographics · Navigation ·
PRECOMP_* · Screen reco · Video footage) is where the Wolf brand furniture
lives — that is where 34 of our missing files came from.

Two gotchas: every subfolder has its **own token**, so you cannot hand-build a
path from the root token (you get "No Access") — click through, or take the
token from the page's links. And the whole-folder `?dl=1` zip works fine for
small folders but the designer nests entire Collect Files packages inside
innocuous names (`Assets/Icons` is **2.6 GB** and contains .mov files), so check
before downloading.

## Next actions
1. Download shares 2 & 4 locally (multi-GB zips; per-download user approval).
2. Relink probe on the fresh .aeps → exact residual-missing list.
3. Build language-template + aerender batch system on the canonical saves.
