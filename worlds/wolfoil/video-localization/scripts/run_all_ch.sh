#!/usr/bin/env bash
# Chain the whole CH set behind the COOLANT apply that is already in flight.
#
# COOLANT is mid-apply right now, so it is rendered WITHOUT re-applying --
# re-running that apply would spend another ~30 min of After Effects on work
# already done.  Everything after it gets the full apply -> render treatment
# from run_products.sh.
#
# OEM_Specific and Pro_Racing are deliberately NOT here.  Julissa's 14 Aug
# corrections change their ARTWORK (the top-left name, and a new AND MORE
# line), and the corrected .aep has to be swapped in first -- rendering them
# from the 12 Aug source would reproduce exactly the defect she reported,
# including UHPD_0 carrying another product's name entirely.  They are run
# immediately after the source swap, so nothing is left out.
set -u
cd "$(dirname "$0")/.." || exit 1
LANGS="NL,FR,ES,IT,DE,RU"
STAMP="run-logs/allch_$(date +%Y%m%d_%H%M%S)"
mkdir -p "$STAMP"
say() { echo "[$(date +%H:%M:%S)] $*" | tee -a "$STAMP/SUMMARY.txt"; }

while tasklist 2>/dev/null | grep -qi afterfx; do
    sleep 60
done
say "COOLANT apply finished -- rendering it"

JOBS="$STAMP/jobs_coolant.json"
python scripts/make_jobs.py --projects CH_Product_Coolant_Gear --langs "$LANGS" \
    --renderable --out "$JOBS" > "$STAMP/coolant_jobs.log" 2>&1
say "coolant jobs rc=$?"
python scripts/drop_paintfail_jobs.py "$JOBS" >> "$STAMP/coolant_jobs.log" 2>&1 || true
python -u scripts/run_batch.py --jobs "$JOBS" --skip-apply --resume \
    > "$STAMP/coolant_render.log" 2>&1
say "COOLANT render rc=$?  COOLANT mp4s: $(ls output/batch/*/*.mp4 2>/dev/null | grep -c 'EN_CH_COOLANT_')"

bash scripts/run_products.sh \
    CH_e_pulse \
    CH_Product_Engine_oil_HD \
    CH_360Tree_Connect_pillar \
    CH_Product_Motion_graphics
say "CHAIN COMPLETE (OEM_Specific + Pro_Racing pending the source swap)"
