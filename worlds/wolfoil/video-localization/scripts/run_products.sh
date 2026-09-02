#!/usr/bin/env bash
# Folder by folder, in order, none skipped (Thomas, 14 Aug).
#
# One project at a time on purpose: After Effects is SINGLE OCCUPANCY, and
# two AfterFX instances corrupt each other's projects.  Every stage here --
# apply and render alike -- drives AE, so the whole run is serial and the
# preamble waits for any AE already open (the COOLANT apply) to finish
# before touching anything.
#
#   bash scripts/run_products.sh CH_Product_Coolant_Gear CH_e_pulse ...
#
# Per project: apply -> jobs -> drop the comps whose text cannot paint ->
# render.  Paint-fails are dropped rather than rendered because such a layer
# silently renders the ENGLISH, which is the one defect the client has
# already reported twice.
set -u
cd "$(dirname "$0")/.." || exit 1

LANGS="NL,FR,ES,IT,DE,RU"
STAMP="run-logs/products_$(date +%Y%m%d_%H%M%S)"
mkdir -p "$STAMP"
SUMMARY="$STAMP/SUMMARY.txt"

say() { echo "[$(date +%H:%M:%S)] $*" | tee -a "$SUMMARY"; }

# Never start while another AE is live -- see single-occupancy above.
while tasklist 2>/dev/null | grep -qi afterfx; do
    say "waiting: an After Effects instance is still open"
    sleep 60
done

say "start: $* (langs $LANGS)"
for P in "$@"; do
    say "=== $P : apply ==="
    python scripts/apply_all.py --projects "$P" --langs "$LANGS" --force \
        > "$STAMP/${P}_apply.log" 2>&1
    say "$P apply rc=$? $(grep -c '^OVERFLOW|' ae-work/apply/${P}_*_report.txt 2>/dev/null | paste -sd+ - | bc 2>/dev/null || echo '') overflow rows"
    grep -h 'PROBLEM' "$STAMP/${P}_apply.log" 2>/dev/null | head -4 | tee -a "$SUMMARY"

    JOBS="$STAMP/jobs_${P}.json"
    python scripts/make_jobs.py --projects "$P" --langs "$LANGS" \
        --renderable --out "$JOBS" > "$STAMP/${P}_jobs.log" 2>&1
    say "$P jobs rc=$?"
    python scripts/drop_paintfail_jobs.py "$JOBS" \
        >> "$STAMP/${P}_jobs.log" 2>&1 || true

    say "=== $P : render ==="
    # -u so the log is line-buffered: a redirected python otherwise block
    # buffers and an empty log reads as a stall on a perfectly healthy run.
    python -u scripts/run_batch.py --jobs "$JOBS" --skip-apply --resume \
        > "$STAMP/${P}_render.log" 2>&1
    say "$P render rc=$?  mp4s now $(ls output/batch/*/*.mp4 2>/dev/null | wc -l)"
done
say "ALL DONE: $*"
