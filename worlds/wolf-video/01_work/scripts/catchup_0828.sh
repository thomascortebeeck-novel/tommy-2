#!/usr/bin/env bash
set -u
ROOT="/c/Users/ThomasCortebeeck/wolf-video"
cd "$ROOT"
echo "===== ES P&O Training_2 ====="
bash 01_work/scripts/rerender_enable.sh ES 1
echo "===== FR Lubriscan_2, Lubriscan_3, PTA_3 ====="
bash 01_work/scripts/rerender_enable.sh FR 1
echo "CATCHUP-FINISHED"
