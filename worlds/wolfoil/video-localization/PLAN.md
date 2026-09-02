# Wolf Oil / Champion — Video Ad-Copy Localization Plan

Goal: replace the English on-screen text in Wolf/Champion motion-graphic videos with
translated text (pilot: Dutch), while keeping every animation, timing, background and
audio identical. Pipeline must scale to FR / ES / IT / DE / NL / RU once Wolf Oil
delivers official translations.

Source videos: `wolf-match-it-up/assets-video/`

> **Status update 2026-07-30 — After Effects sources received (Champion only).**
> Three .aep files were added to `assets-video/`. Binary analysis (AE not installed —
> parsed the RIFX containers directly) shows:
> - `...auto-save 30.aep` (56 MB) contains the full **CH_E-PULSE MULTI E-ATF FLUID**
>   slide deck (comps `_16-APPLICATION` … `_23-QR` + review comp) with **live, editable
>   text layers** — e.g. "Broad Applicability: the range includes products for
>   transmissions, cooling, braking and hubs" (typed sentence-case, styled All-Caps).
>   It derives from master `CH_AMF_Interactive Product Display_Motion graphics_v05.aep`.
> - `..._Pro Racing.aep` and `..._Coolant_Gear oil_IDLE.aep` cover other Champion
>   product decks (Pro Racing Ester, Coolants, Gear Oil).
> - **Consequence: for Champion videos, Phases 3–4 (inpainting/re-animation) are dead —
>   replaced by native AE text swap** via ExtendScript + per-language JSON, rendered
>   with aerender. Pixel pipeline remains the route for the Wolf video (no AEP yet).
>
> Open gaps before rendering is possible:
> 1. **After Effects/aerender is not installed on this machine** — need an AE install
>    (Creative Cloud licence) here, or Wolf Oil's designer runs our swap script.
> 2. **Linked footage is missing** — .aep stores references (e.g. `CH_C&F_5-COOLANT.mov`),
>    not media; 16–56 MB files can't contain the renders. Ask Wolf Oil for a
>    **File → Dependencies → Collect Files** package (footage + fonts included).
> 3. **Copy/version drift**: the AEP body copy differs from the rendered MP4
>    ("Broad Applicability: …" vs "WIDE SPECTRUM OF APPLICATIONS …"), and slide numbers
>    differ (MP4 `_12` vs comps `_16…_23`) — the 2026 AEPs are a different revision than
>    the sample render. Confirm with Wolf Oil which copy deck is canonical.
> 4. **Fonts**: not embedded in the .aep; AE lists missing fonts on open — request them.
> 5. `auto-save 30` is an autosave snapshot — request the latest master save (`v05`+).
> 6. **No Wolf (WL_) source project** — the vertical API-Feed video still needs either
>    its own AEP from Wolf Oil or the pixel pipeline below.

---

## 1. What the analysis showed

### Video A — `EN_CH_E-PULSE MULTI E-ATF FLUID_12.mp4` (Champion)
- 1920×1706, 25 fps, 18.32 s, H.264 + AAC audio.
- One continuous scene over a slowly moving dark 3D drivetrain render.
- Text elements (all baked into the pixels — no editable layers):
  | ID | Text | Style | Animation |
  |----|------|-------|-----------|
  | A1 | `E-PULSE` | purple bold italic, top-left | visible from frame 1 |
  | A2 | `MULTI E-ATF FLUID` | white italic | visible from frame 1 |
  | A3 | `KEY BENEFITS` | large thin purple italic | visible from frame 1 |
  | A4 | `WIDE SPECTRUM OF APPLICATIONS` | bold white | fades/slides in ≈ t=1–2 s |
  | A5 | `THE RANGE COVERS TRANSMISSIONS, BATTERY COOLING, BRAKES, AND WHEEL HUBS` | regular white, 3 lines | same build-in as A4 |
  | — | rotating impeller icon | white graphic | rotates + drifts right the whole video (NOT text — untouched) |
- Outro ≈ t=17 s → end: body text exits with a directional motion-blur (the file is `_12`
  of a series, so this is a "slide" transition).

### Video B — `WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_API Feed_1.mp4` (Wolf)
- 2160×3840 vertical (9:16), 25 fps, 11.08 s, H.264 + AAC audio.
- Live-action background with data-graphics overlays; semi-transparent "glass" card in
  the centre carrying all copy.
  | ID | Text | Style | Animation |
  |----|------|-------|-----------|
  | B1 | `CONNECT` / `API FEED INTEGRATION` | top-left badge | static all video |
  | B2 | `API FEED INTEGRATION` | large white title, centred | letter-reveal ≈ t=0–2 s, then card title shifts up ≈ t=4 s |
  | B3 | `Product and/ or vehicle-fit data flowing straight into your ERP and/ or webshop.` | mixed bold/regular | **typewriter** reveal ≈ t=4.5–6 s + checkmark draw-on |
  | B4 | `Keeps customers on your site.` | mixed bold/regular | typewriter + checkmark ≈ t=6–7 s |
  | B5 | `No e-commerce conversion loss to outdated content.` | mixed bold/regular | typewriter + checkmark ≈ t=7–8.5 s |
  | B6 | `Main menu` | bottom pill button | static |
  | — | Wolf logo, API diagram icons, progress bar, checkmark circles | graphics | untouched |

Key implication: **the text is rasterized into the video**. There are no subtitle/text
streams. Localization = (1) clean the English pixels out, (2) re-set the translated text
in the same font/position, (3) re-animate it with the same timing, (4) composite back.

---

## 2. Dutch copy (proposed — to be validated by Wolf Oil)

Brand/product names stay in English: `E-PULSE`, `MULTI E-ATF FLUID`, `CONNECT`, `API`.

### Champion video
| ID | EN | NL |
|----|----|----|
| A3 | KEY BENEFITS | BELANGRIJKSTE VOORDELEN |
| A4 | WIDE SPECTRUM OF APPLICATIONS | BREED SPECTRUM AAN TOEPASSINGEN |
| A5 | THE RANGE COVERS TRANSMISSIONS, BATTERY COOLING, BRAKES, AND WHEEL HUBS | HET GAMMA DEKT TRANSMISSIES, BATTERIJKOELING, REMMEN EN WIELNAVEN |

### Wolf video
| ID | EN | NL |
|----|----|----|
| B1 | API FEED INTEGRATION (badge) | API FEED INTEGRATIE |
| B2 | API FEED INTEGRATION (title) | API FEED INTEGRATIE |
| B3 | **Product and/ or vehicle-fit data** flowing straight into **your ERP and/ or webshop**. | **Product- en/of voertuigdata** stroomt rechtstreeks naar **uw ERP en/of webshop**. |
| B4 | Keeps **customers** on your **site**. | Houdt **klanten** op uw **site**. |
| B5 | **No e-commerce conversion loss** to outdated content. | **Geen e-commerce conversieverlies** door verouderde content. |
| B6 | Main menu | Hoofdmenu |

(Bold spans mirror the original mixed-weight typesetting.)

---

## 3. Pipeline (phases)

### Phase 0 — Ask Wolf Oil for two things (parallel track, high leverage)
1. **After Effects / Premiere source projects.** If they exist, text swap is native,
   pixel-perfect and takes minutes per language — Phases 3–4 collapse entirely.
2. **Brand fonts** (Champion + Wolf corporate typefaces, incl. Cyrillic cuts for RU).
   Even without AE sources, the official fonts are what makes the result
   indistinguishable. Fallback: closest-match fonts identified from frames.

The rest of the plan assumes we work from the MP4s only (worst case).

### Phase 1 — Per-video manifest (spec extraction)
Frame-scan each video (already done at 1 fps; refine at 25 fps around transitions) and
write `manifest.json` per video: every text block with bounding box, font size/weight/
color, line breaks, and animation spec (type: static / fade-slide / typewriter /
blur-out; start frame, end frame, per-character reveal rate).

### Phase 2 — Translation files
`translations/<lang>.json` keyed by block ID (A3, B5 …), with bold-span markup.
Dutch now (table above); future languages are drop-in files from Wolf Oil.
Rules encoded once: keep brand names, per-block max-width → auto shrink/re-wrap for
longer languages (DE/RU run 20–30 % longer), Cyrillic font mapping for RU.

### Phase 3 — Clean plates (remove English text)
Mask only the text bounding boxes, only on frames where text is visible; inpaint
per-frame (OpenCV) so the moving background stays live:
- Champion: text sits on near-black blurred background → inpainting is low-risk.
- Wolf: text sits on the smooth translucent card → low-risk; icons/checkmarks/logo are
  outside the masks and stay byte-identical.
Everything outside the masks is never touched.

### Phase 4 — Re-set + re-animate translated text
Render each text block as a transparent PNG sequence (Python + Pillow/Cairo) that
reproduces the measured animation:
- Champion: instant-on header/title; fade-slide build-in for body; directional
  motion-blur exit at t≈17 s.
- Wolf: letter-reveal title incl. the upward shift; typewriter bullets at the measured
  chars/frame rate; bold spans mid-line.
Composite over the clean plate with ffmpeg `overlay`, re-encode H.264 at matching
quality, `-c:a copy` (audio untouched — verify it is music-only, no English VO).

### Phase 5 — QC
- Automated: per-frame diff outside text masks must be ≈ 0 (proves nothing else changed);
  text on/off frame numbers must match the original manifest.
- Visual: side-by-side contact sheet + both videos played in the browser.
- Human: native Dutch review + Wolf Oil brand approval of the copy.
- Naming: `NL_CH_E-PULSE MULTI E-ATF FLUID_12.mp4`, `NL_WL_AMF26_...mp4`.

### Phase 6 — Scale-out to FR/ES/IT/DE/RU
`python localize.py --video <manifest> --lang fr` — one command per video×language once
Wolf Oil delivers translations. 2 videos × 6 languages = 12 renders from the same
manifests; only Phase 2 files change.

---

## 4. Risks & honest caveats
- **Font fidelity** is the #1 quality risk without brand fonts — get them (Phase 0).
- Wolf's typewriter + letter-reveal needs frame-accurate measurement; doable at 25 fps
  but it is the most labour-intensive block.
- Inpainting on the translucent card is per-frame; smooth region → artifacts unlikely,
  but QC step explicitly checks it.
- If Wolf Oil can supply AE sources, **do not** build Phases 3–4 — swap text natively.
- Re-encode means one H.264 generation loss; render at high bitrate (≥ source) to keep
  it invisible.

## 5. Suggested next step
Proof of concept on the Champion video (simpler animations): produce
`NL_CH_E-PULSE MULTI E-ATF FLUID_12.mp4` end-to-end and review it before industrializing
the pipeline for the Wolf video and the other languages.

---

## 6. PoC build log (2026-07-30)

Pixel pipeline implemented in `scripts/render_champion_nl.py` (manifest:
`manifests/champion-epulse-12.json`, copy: `translations/nl.json`). Measured-from-video
animation model:

- **Entrance** (f14–f28): whole body block slides down from −82 px (ease-out, shared
  path, template-correlation tracked), lines fade in staggered (per-line alpha curves
  from ink-mask mean-luminance), lines 3–4 additionally reveal with a fast soft
  left-to-right wipe (~120 px edge).
- **Steady** (f28–f435): static text; stroke-mask inpaint per frame (thr 150 + dilate).
- **Exit** (f436–f447): ease-out slide-left (measured dx table, −784 px by f447) with
  velocity-proportional horizontal motion blur and a fade from f438.
- **Clean plates**: normalized-convolution fill (scipy), masks = stroke threshold
  in steady state; in transition windows masks come from **temporal delta vs the
  previous cleaned frame** (catches text down to ~4 % opacity without touching bg).
- Header (E-PULSE / MULTI E-ATF FLUID product names), impeller icon, background video
  and AAC audio are bit-untouched (audio stream-copied).
- Fonts: brand font identified from the AEP binaries = **Geogrotesque** (9 cuts used).
  PoC uses Bahnschrift (weight-matched, synthetically sheared for italics); final
  renders should use real Geogrotesque via the AE route or a purchased licence.
- QC: `scripts/qc_champion_nl.py` — frame diffs outside edited regions vs original,
  plus stream property checks.
