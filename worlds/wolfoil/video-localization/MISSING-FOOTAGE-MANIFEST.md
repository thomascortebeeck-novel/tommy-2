# Missing footage manifest — all 5 .aep projects (probed 2026-08-03)

Headless AE probe of every project file in Downloads. **Every external footage
reference is missing (818 items total) and every path points inside the
"Wolf Oil Corporation Dropbox" team space** — nothing exists outside the
client's own Dropbox. Full path list: `MISSING-FOOTAGE-FULL-LIST.txt` (attach
to the request email).

| Project (.aep in Downloads) | Missing | Owner folder |
|---|---|---|
| WL_AMF_2026_360 Tree_Connect pillar **auto-save 4** | 289/289 | Aline De Feyter |
| CH_AMF_2026_360 Tree_Connect pillar | 240/240 | Aline De Feyter |
| CH_AMF_2026_Product Display_Motion graphics_Pro Racing | 74/74 | Anna Tyo |
| CH_AMF_2026_Product Display_Motion graphics_Coolant_Gear oil_IDLE | 104/104 | Anna Tyo |
| CH_AMF_2026_Product Display_Motion graphics **auto-save 30** (E-Pulse lives here) | 111/111 | Anna Tyo |

## Dropbox folders that cover everything (the one-time share ask)

Under `Aline De Feyter\STUDIO FOLDER 2022\` (service totems, WL + CH):
1. `FAIRS & EVENTS\AMF 2026\WL_CH_AMF 2026_Service totem_4408237455\`
2. `FAIRS & EVENTS\AMF 2024\WL-CH_Interactive screen content_1372801503\`

Under `Anna Tyo\STUDIO FOLDER 2022\` (product displays):
3. `FAIRS & EVENTS\AMF 2026\WL-CH_AMF 2026_Product display\CH_AMF 2026_Product display_4442406789\`
4. `FAIRS & EVENTS\AMF 2024\WL-CH_Interactive screen content_1372801503\CH_AMF_Interactive Product Display_1463305303\`
5. `BRANDING ELEMENTS\IMAGES\CH\`
6. `FAIRS & EVENTS\AMF 2026\_Input Alligence\controllers toled en totem transparant\`
7. `GLOBAL\VIDEO\CH_Video_Why choosing for Champion?_962404624\Footage\`
8. `PARTNERSHIPS\CH\2026\CTY-AMR_2026\CH_CTY-AMR_Digital\CH-CTY_VIDEO_Unboxing Miniature Car_4434991482\01_Input\`

Read-only share is enough. Their machines mount the same space under different
roots (`C:\Users\user243\...`, `C:\Users\anna\...`, macOS `Library/CloudStorage/
Dropbox-WolfOilCorporation/...`), so relinking is by **filename search under the
shared root via ExtendScript** (`item.replace(file)`) — path prefixes are
irrelevant. Fallback ask if sharing is not possible: Collect Files per project.

## What the probe confirmed about scale (root comps per project)

- Product displays: per-product section comps named `EN_CH_<PRODUCT>_<n>-<SECTION>`
  (PURPOSE / KEYBENEFITS / APPLICATION / TECHNICALITIES / SPECS / QR...), ~10–25
  sections per product, 1920x1707 @25fps, plus `CH_MAIN_LANGUAGE` selector comp.
  The `EN_` prefix means the designers already planned language variants.
- Service totems: `WL_AMF26_360Tree_...` section comps (API Feed 1–6, Market
  Analyzer 1–6, Range Analyzer 1–8, Reco Tool, TecDoc 1–7...), 2160x3840 @25fps.
- Long `...-REVIEWCOMP` comps (400–500 s) in auto-save 30 are full-video review
  strings — incl. `CH_E-PULSE MULTI E-ATF FLUID-REVIEWCOMP` (the pilot master).
- Two projects exist only as auto-saves (WL auto-save 4, product display
  auto-save 30) → canonical-version confirmation stays part of the email ask.
