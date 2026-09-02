# Setting up a second machine

This repo holds the **pipeline**, not the media. Cloning it gets you every
script, rule, copy deck, inventory and job queue — roughly 30 MB. It does not
get you the 46 GB of client masters, AE projects, fonts and renders, because
those belong in Dropbox (or to a font vendor) rather than in git history.

Read `CLAUDE.md` for the current state of the project and `LOCALIZATION-RULES.md`
for the rules the pipeline enforces and *why* each one exists. Both are long on
purpose: nearly every rule in there was paid for by a defect that shipped.

## 1. What you must fetch separately

| Path | What it is | Where from |
|---|---|---|
| `packages/` | EN masters + AE source projects (~25 GB) | client Dropbox |
| `client/` | client-supplied decks | client Dropbox |
| `ae-templates/` | template `.aep` files | client Dropbox |
| `fonts/` | Geogrotesque, Noto Sans | font vendor / client licence |

`ae-work/`, `output/`, `renders/` and `delivery/` are all **generated**. Do not
copy them; the pipeline rebuilds them.

**Always fetch from the client's `_Export` folder, not the mother folder.** The
mother folder keeps superseded files, and reading them produces confident
questions about copy that no longer exists. This has cost us real credibility
with the client — see R9.7.

## 2. Prerequisites

- Windows with Adobe After Effects installed (the pipeline drives it via
  `aerender` / ExtendScript).
- Python 3.12 with Pillow and numpy.
- `ffmpeg` and `ffprobe` on PATH.

**Fonts must be installed per-user, not just dropped in `fonts/`.** A missing
font does not throw — After Effects silently substitutes Times New Roman and
every other check still passes. `apply_all.py` treats a non-zero
`font-substituted` count as a hard failure for exactly this reason. If you see
it, stop and fix the font before rendering anything.

## 3. frame.io credentials

Nothing secret lives in this repo. Tokens are read from the environment or from
files in your home directory:

```bash
export FRAMEIO_CLIENT_ID=...
export FRAMEIO_CLIENT_SECRET=...
python scripts/frameio_auth.py          # one-time browser dance
python scripts/frameio_auth.py --check  # is the stored token still good?
```

Tokens land in `~/.frameio_tokens.json`, outside the repo. Keep it that way.

## 4. The one rule about running two machines

**After Effects is single-occupancy.** Two AfterFX instances touching the same
projects corrupt each other. This is the single most important constraint when
adding a second device: the two machines must never run an apply or a render
against the same project at the same time.

Split the work by *project*, not by language — one machine owns
`CH_Product_Coolant_Gear`, another owns `CH_e_pulse` — and never let both touch
the same `ae-work/<project>_<LANG>.aep`.

## 5. Pipeline order

```
import_client_copy.py     client decks  -> workbooks-client/<LANG>.csv
make_apply.py             workbook      -> ae-work/apply/<project>_<LANG>.txt
apply_all.py              builds every ae-work/<project>_<LANG>.aep  (AE)
ae_rebuild_outline_headings.jsx         outlined headings, UI-mode AE only
gate_filter.py            drops jobs whose apply did not come out clean
run_batch.py              renders                                    (AE)
qc_batch.py / qc_generic.py             automated QC gates
make_delivery.py          assembles the delivery set
frameio_upload.py         uploads
```

`ae_rebuild_outline_headings.jsx` **crashes under `-noui`** — it needs a real AE
window. Everything else runs headless.

## 6. Before you trust a green run

The gates are all derived from the English master, so any property English never
exercises is invisible to them by construction — accented capitals above cap
height, a space before a unit symbol, a translation long enough to spend the
design's right margin. R9.6 and R9.8 are both instances of that one blind spot.

When something looks wrong on screen but the report says clean, believe the
screen.
