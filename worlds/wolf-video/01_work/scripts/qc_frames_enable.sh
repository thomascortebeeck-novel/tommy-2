#!/usr/bin/env bash
# qc_frames_enable.sh LANG [TOOL] -- EN|LANG side-by-side frames for QC.
# Writes 01_work/qc/{LANG}_ENABLE/. Samples several timestamps per comp because
# these are animated reveals: a missing line can show at "mid" while "late"
# looks perfect.
set -u
LANG="${1:?usage: qc_frames_enable.sh LANG [TOOL]}"
ONLY="${2:-}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
. "$(dirname "$0")/wl_enable_tools.sh"
ENDIR="$ROOT/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Enable pillar folder/_Export"
OUT="$ROOT/01_work/qc/${LANG}_ENABLE"; mkdir -p "$OUT"

for spec in "${ENABLE_TOOLS[@]}"; do
  IFS='|' read -r mid tool cnt exp <<< "$spec"
  [ -n "$ONLY" ] && [ "$tool" != "$ONLY" ] && continue
  for i in $(seq 1 "$cnt"); do
    en="$ENDIR/$exp/WL_AMF26_360Tree_${mid}_${tool}_${i}.mp4"
    la="$ROOT/02_renders/$LANG/WL_ENABLE/$exp/${LANG}_WL_AMF26_360Tree_${mid}_${tool}_${i}.mp4"
    [ -f "$en" ] && [ -f "$la" ] || { echo "skip ${tool}_${i} (missing EN or ${LANG})"; continue; }
    D=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$en")
    for frac in 0.04 0.45 0.85; do
      t=$(awk "BEGIN{print $D*$frac}")
      png="$OUT/${tool// /}_${i}_$(awk "BEGIN{printf \"%02d\", $frac*100}").png"
      ffmpeg -v error -y -ss "$t" -i "$en" -ss "$t" -i "$la" -frames:v 1 \
        -filter_complex "[0:v]scale=520:-1[a];[1:v]scale=520:-1[b];[a][b]hstack" "$png" 2>/dev/null
    done
    echo "qc ${tool}_${i}"
  done
done
echo "QC frames -> $OUT"
