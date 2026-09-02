#!/usr/bin/env bash
# Chain v3 (12 Aug): rule set v3 — EN master structure/case/punctuation
# mirrored (import), cohort-consistent shrink (JSX).  Full CH pass, then
# delivery + frame.io --replace, then the WL CONNECT chain.  Manifests are
# reset so every job re-renders under v3 (v2 output is superseded).
set -e
cd "C:/Users/ThomasCortebeeck/wolfoil/video-localization"
export AE_MIN_FIT=0.62
LOG=run-logs/chain_v3_2026-08-12.log
echo "chain v4: round-4 rules (row punct mirror, bold survival, non-empty designer_lines, layered .ai proxies) + conformance gate (row-mismatch, emphasis-lost, render-block on missing art)  $(date)" >> "$LOG"
rm -f jobs_ch_manifest.json
python scripts/apply_all.py --workbooks workbooks-client --langs NL,FR,ES,IT,DE,RU --force >> "$LOG" 2>&1
python scripts/run_batch.py --jobs jobs_ch.json --workbooks workbooks-client --skip-apply >> "$LOG" 2>&1
python scripts/make_delivery.py --layout nested >> "$LOG" 2>&1
python scripts/frameio_upload.py --replace >> "$LOG" 2>&1
python scripts/frameio_upload.py --verify >> "$LOG" 2>&1
echo "chain v3 CH done $(date)" >> "$LOG"
bash scripts/run_wl_chain.sh
echo "chain v3 WL done $(date)" >> "$LOG"
