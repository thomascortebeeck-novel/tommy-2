# RU CONNECT — layout triage (2026-08-27)

> **READ THIS FIRST — most of what follows is provisional.**
> `localize_all6_0826.log` shows all six languages were FULLY re-localized between
> 00:19 and 03:32 on 2026-08-26. Only renders made *after* each language's own
> localize time show what the project produces today:
>
> | judged on | verdict below is |
> |---|---|
> | RU renders 08-26 07:02–07:59 (`API Feed_3`, `Market Analyzer_2`, `Range Analyzer_2/3`, `Reco Tool_2`, `TecDoc_4`) | **current — valid** |
> | RU renders 08-25 (everything else) | **pre-re-localize — must be re-checked after the re-render** |
>
> So `Range Analyzer_4`, `TecDoc_1` and `TecDoc_2` below may already have been
> fixed by the re-localize. They are NOT being edited on this evidence; they get
> re-verified on the new render first. Fixing a defect that no longer exists is
> how the ES regression happened.


RU is the one language whose feedback is almost entirely layout: 60 comments, **0
carrying a drawing**, so there is no geometry to resolve them with. Every item
below was judged on the delivered-current render (02_renders/RU, 08-25/26), at
the comment's own timestamp.

**The single most useful finding: most RU layout complaints are already fixed.**
They were written against the *delivered* 08-19 files; the 08-24/25 re-localize
addressed them, exactly as it did the wording. Each one still had to be checked
individually — "probably fixed" is not a finding.

## Confirmed still broken — worth a fix and a re-render

| comp | frame | what the render shows |
|---|---|---|
| `API Feed_3` | 152 | `РЕКОМЕНДУЕМЫЙ` is **wider than its cyan box** and clipped on the left. `АЛЬТЕРНАТИВА` beside it fits. |
| `TecDoc_1` | 242 | Title renders on **3 lines** (`ОСНОВА / КАТАЛОГИЗАЦИИ / ПРОДУКТОВ`); the reviewer asked for 2 and gave the split. |
| `TecDoc_2` | 168 | Bottom paragraph sits hard against the grey card's lower edge — clearly more padding above than below. |
| `Range Analyzer_4` | 37 | Two header texts printed over each other (`Меньше артикулов` over `БОЛЬШЕЕ ПОКРЫТИЕ`). **Verify on a settled frame first** — f37 is early and may be a crossfade, not a defect. |

## Checked and already correct — do NOT touch

Re-fixing these would be a regression against a render the client has not yet
seen, for a complaint that no longer applies.

- `Market Analyzer_2` f401/f482/f579 "white text fully inside the cyan box" — all
  three cycling labels fit their pill, **including the longest**,
  `ТРАНСМИССИОННЫЕ ЖИДКОСТИ`. This is the same pill class that IS broken in IT,
  so it had to be looked at rather than assumed either way.
- `Market Analyzer_3` f67 — the cyan pill sits clear of the header.
- `TecDoc_4` f204 — the "?" is inside its search box.
- `TecDoc_4` f235 — the header's last line is complete, not cropped.
- `Range Analyzer_5` f400 — the grey card's text fits.
- `Reco Tool_4` f375 — all four benefit rows share a left edge.

## Not fixable here — Wolf's side (baked art)

- `Range Analyzer_2` f187, f496 — country names and pie-chart tier labels.
- `Range Analyzer_3` f216 — the 15 country names down the left of the chart.
- `Market Analyzer_6` f198 — pillar/service on art rather than a text layer.

## Ambiguous — needs Thomas or a drawing, NOT guessed

- `TecDoc_3` f76 "last sentence distribution across 2 lines looks odd. Needs to be
  in one line" — two paragraphs on that frame end in a short line; nothing in the
  comment says which, and RU carries no drawing to disambiguate.
- `Range Analyzer_3` f88 "text & animation at the bottom of grey text box ... to
  avoid overlaying" — the counter is mid-animation on that frame; a single still
  cannot separate a transition from a defect.
- `TecDoc_5` f451 — asks for `ДАННЫЕ` to move to line 2 and take the blue style.
  Real, but it is a run/style edit inside a headline and needs the frame framed
  properly first.

## Method note, learned the hard way tonight

Stacking four crops into one contact sheet made a header look like it collided
with the card below it. It did not — the **vstack boundary** was the "collision".
That is the same failure CLAUDE.md already records for QC crops ("a crop that
clips the container cannot judge containment"), reappearing one level up in the
tooling. Judge containment on a frame that includes the whole container, at
native resolution, one image at a time.
