#!/usr/bin/env bash
# Chain v3.2 RESUME (12 Aug ~13:20): the apply gate halted on the uS/cm
# font fallback (str.upper() maps micro-sign to Greek Mu, which Geogrotesque
# lacks -- fixed with safe_upper in import_client_copy.py, CH_e_pulse
# re-applied).  All 30 project-language AEPs are applied -- this resumes at
# the render step.  No manifest reset: completed jobs are never re-rendered,
# so this same script also resumes safely after any later interruption.
set -e
cd "C:/Users/ThomasCortebeeck/wolfoil/video-localization"
export AE_MIN_FIT=0.62
LOG=run-logs/chain_v3_2026-08-12.log
echo "chain v3.2 RESUME after safe_upper fix  $(date)" >> "$LOG"
python scripts/run_batch.py --jobs jobs_ch.json --workbooks workbooks-client --skip-apply >> "$LOG" 2>&1
python scripts/make_delivery.py --layout nested >> "$LOG" 2>&1
python scripts/frameio_upload.py --replace >> "$LOG" 2>&1
python scripts/frameio_upload.py --verify >> "$LOG" 2>&1
echo "chain v3 CH done $(date)" >> "$LOG"
bash scripts/run_wl_chain.sh
echo "chain v3 WL done $(date)" >> "$LOG"
