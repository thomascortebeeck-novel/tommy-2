#!/usr/bin/env bash
# cmp_v2.sh LANG "Tool" N T [T2...] - delivered-v2 | new render (or new alone)
set -u
R="/c/Users/ThomasCortebeeck/wolf-video"
L="$1"; TOOL="$2"; N="$3"; shift 3
P="${L}_WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_"
OLD="$R/00_source/delivered_reference/CONNECT_v2/$L/${P}${TOOL}_${N}.mp4"
NEW="$R/02_renders/$L/WL_CONNECT/CONNECT_CAT+DATA_${TOOL}/${P}${TOOL}_${N}.mp4"
OUTD="$R/01_work/qc/r2_verify"; mkdir -p "$OUTD"
for t in "$@"; do
  o="$OUTD/${L}_${TOOL}_${N}_t${t}.png"
  if [ -f "$OLD" ]; then
    ffmpeg -loglevel error -y -ss "$t" -i "$OLD" -ss "$t" -i "$NEW" \
      -filter_complex "[0:v]scale=-2:1150[a];[1:v]scale=-2:1150[b];[a][b]hstack" -frames:v 1 "$o"
  else
    ffmpeg -loglevel error -y -ss "$t" -i "$NEW" -vf scale=-2:1400 -frames:v 1 "$o"
  fi
  echo "$o"
done
