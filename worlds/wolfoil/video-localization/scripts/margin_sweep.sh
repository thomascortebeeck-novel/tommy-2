#!/bin/sh
# How many NEEDS-REVIEW videos would pass if the zones were grown by N pixels?
#
# The trade-off Thomas has to weigh is "how much margin buys how many videos",
# and that is not answerable from the frame geometry alone -- a dilated zone
# over-covers where a properly measured one would not.  So measure it: sweep a
# few margins over the same sample and report the curve.
cd /c/Users/ThomasCortebeeck/wolfoil/video-localization || exit 1
export PYTHONIOENCODING=utf-8
OUT=run-logs/margin_sweep.txt
: > "$OUT"
for M in 60 120 240 400; do
  echo "=== margin ${M}px ===" >> "$OUT"
  python scripts/predict_zone_fix.py "$M" 8 >> "$OUT" 2>&1
  echo "" >> "$OUT"
done
echo "SWEEP COMPLETE" >> "$OUT"
