# Video Localization — System Architecture

*Wolf Oil / Champion display-video programme · updated 2026-08-04*

## What the system is

A **template-native localization pipeline**: every localized video is rendered
by After Effects from the client's own master project, with only the text
changed by script. Nothing is painted over pixels — the background, animation,
icons and audio are the designer's originals, re-rendered. This is why
localized videos cannot show the blur/ghosting that plagued the earlier
pixel-editing approach: the "background behind the text" is not reconstructed,
it simply renders.

```
Client Dropbox (canonical .aep + Assets + fonts + approved EN masters)
        │  fetch (per-file; folder zips abort)
        ▼
ae-work/<project>_LINKED.aep  ←  Assets/ mirrored as SIBLING of the .aep
        │  (AE resolves footage relative to the project file — the
        │   Collect-Files mechanism — so no path surgery is needed)
        ▼
ae_make_lang_templates.jsx  — per language:
        · set Source Text of mapped layers from translations
        · re-apply per-range styling (bold runs, per-line fonts)
        · auto-fit oversized titles (sourceRectAtTime loop)
        · font remaps where PostScript names differ
        ▼
ae-work/<project>_<LANG>.aep      ← deliverable editable source
        │  aerender (or in-session RenderQueue)
        ▼
TIFF sequence  →  ffmpeg (x264 crf14 slow, bt709, + master audio)  →  MP4
        │
        ▼
QC gate: frame-diff vs approved EN master OUTSIDE declared text zones
        (PASS = encode-noise identity; any real deviation fails loudly)
        ▼
output/<client-convention name>_<LANG>.mp4   + language .aep
```

## The key mechanisms (and why they exist)

**1. Comp ↔ video mapping is free.** The designers name section comps exactly
like the published MP4s (`EN_CH_E-PULSE MULTI E-ATF FLUID_12` ↔
`EN_CH_E-PULSE MULTI E-ATF FLUID_12.mp4`). The mapping for all 3,216 videos is
a name lookup, not analysis work.

**2. Footage relinking by relative resolution.** The .aep files reference the
designers' machines (`C:\Users\anna\…`, mac paths). Scripted `item.replace()`
silently fails to persist for AI-layer imports, so we don't fight it: AE
resolves missing footage **relative to the project file** at open. We mirror
the `Assets/` tree next to our working copies and everything links itself.

**3. Text replacement preserves the design system.**
- Layers are located by name inside the target comp (never by index).
- Most text lives in **paragraph boxes** → AE reflows each language inside the
  designer's own layout rules; no manual line-breaking.
- Mixed styling (bold spans inside bullets, per-line weights in headers) is
  re-applied through `TextDocument.characterRange()` using `**markers**` in the
  translation files; separators (`\x03` headline/body divider) are detected
  from the original text and preserved.
- Titles store lowercase text + an All-Caps flag — translations can be given
  in caps; the flag renders them identically.
- **Auto-fit**: when a translated title wraps where the EN didn't (Dutch
  "BELANGRIJKSTE VOORDELEN" at 224 px), the script shrinks `fontSize` until
  `sourceRectAtTime()` reports a single line — the same behaviour the client
  approved in the pilot videos.

**4. Fonts are a system-level concern.**
- AE ignores per-user Windows fonts and GDI-injected fonts — brand fonts must
  be installed **system-wide** (`C:\Windows\Fonts` + HKLM; done, one-time).
- PostScript-name traps are real: the projects reference the *original*
  Titillium (`Titillium-Semibold`); the freely licensed family is Titillium
  *Web* (`TitilliumWeb-SemiBold`). Swapped layers are remapped (visually
  identical); the client's own Titillium OTFs would remove the remap.
- **Geogrotesque has no Cyrillic** — Russian uses a Bahnschrift stand-in until
  Wolf Oil names their Cyrillic brand font. (Font gaps are detected by glyph
  probing before any render.)

**5. QC is against the approved master, not against hope.** Every render is
frame-diffed with the published EN MP4. Outside declared text zones the
tolerance is encode noise (p99.9 < 30/255); inside the zones the text is
different by design. Stream properties (duration, fps, frame count, audio) are
checked too. A failed gate blocks delivery.

**6. Renders are crash-tolerant.** TIFF sequences (resumable with `-s/-e`)
instead of single-file AVI (died twice mid-render); `-mem_usage 50 50`; AE's
disk cache (`%LOCALAPPDATA%\Temp\Adobe\After Effects`, grows 10 GB+) cleared
between batches; sequences deleted after encoding.

## Repository layout

| Path | Role |
|---|---|
| `ae-work/*_LINKED.aep` | canonical projects, footage-resolved |
| `ae-work/<proj>_<LANG>.aep` | generated language templates (deliverables) |
| `ae-work/Assets/` | footage mirror (sibling = relative resolution) |
| `packages/` | canonical store of fetched client assets |
| `translations/<lang>.json` | copy per block, `**bold**` markers |
| `scripts/compare_render.py` | render-vs-master frame diff |
| `scripts/qc_*.py` | per-video QC gates |
| `output/` | delivered MP4s (client naming convention) |
| `DROPBOX-ACCESS-MAP.md` | where every client asset lives (+ URL tokens) |
| scratchpad `ae_*.jsx` | probe / relink / template / render scripts |

## Interim constructions (to be retired)

- **`CH_icon-ev.ai` proxy**: the E-Pulse disc element's vector source lives in
  a 2024 folder not yet shared. Until it arrives, the disc is reconstructed
  from the approved EN master as layer-split PNGs (ring / motion-swoosh) and
  swapped in at render time; AE still animates it natively. Dropping the real
  .ai into `ae-work/Assets/…/_links/` retires this automatically.
- **Titillium Web remap** and **RU Bahnschrift** — see fonts above.

## Scaling to 3,216

Per video the marginal work is: one line in a job list (project, comp,
language) + approved translations. The pipeline then runs unattended:
template → render → encode → QC → named output. Practical throughput is
render-bound (~4–8 min/video on this machine); the full programme is batchable
overnight and parallelises across machines if the calendar demands it. New
video designs are onboarded once (layer mapping + QC zones), then every
language and every future copy revision is a re-run.
