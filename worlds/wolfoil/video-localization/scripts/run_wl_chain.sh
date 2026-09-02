#!/bin/bash
# WL CONNECT chain, staged 11 Aug pm.  Launch only when AE is free (after the
# CH chain): apply with shrinking enabled -> render the deduped jobs -> fan
# the render-once RAS totems out to all languages -> deliver -> replace on
# frame.io.
#
# AE_MIN_FIT=0.62 is the client's 11 Aug decision FOR WL ("match the EN
# layout"; the 4-line tap prompt shrinks to EN's 3 lines).  Champion stays at
# 1.00 until Wolf Oil rules for it -- do not reuse this script for CH.
set -e
V="C:/Users/ThomasCortebeeck/wolfoil/video-localization"
cd "$V"
export AE_MIN_FIT=0.62
LOG="$V/run-logs/chain_wl_2026-08-11.log"
{
    echo "WL chain started $(date)"
    # --skip-apply: chain v3's apply_all already applied every WL
    # project-language with the v3 workbooks; re-applying here would redo
    # ~20 min of fit work for nothing.
    python scripts/run_batch.py --jobs jobs_wl_connect_dedup.json \
        --workbooks workbooks-client --skip-apply
    python scripts/fanout_render_once.py jobs_wl_connect_dedup.json
    python scripts/make_delivery.py --manifest jobs_wl_connect_dedup_manifest.json \
        --layout nested
    python scripts/frameio_upload.py --replace --verify
    echo "WL chain done $(date)"
} >> "$LOG" 2>&1
