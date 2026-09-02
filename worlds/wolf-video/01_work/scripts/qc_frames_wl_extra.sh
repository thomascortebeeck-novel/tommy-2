#!/usr/bin/env bash
# qc_frames_wl_extra.sh LANG TOOL N [FRACTIONS...]
# Extra EN|LANG pairs at arbitrary fractions of the segment duration, for comps
# whose fit report shows STILL-OVERFLOWS layers (the default late/mid/first
# sweep can land between the moments the offending text is fully on screen).
# Default fractions: 0.25 0.65 0.85
set -u
L="${1:?usage: qc_frames_wl_extra.sh LANG TOOL N [frac...]}"
TOOL="${2:?tool name, e.g. 'Market Analyzer'}"
N="${3:?segment number}"
shift 3
FRACS=("$@")
[ ${#FRACS[@]} -eq 0 ] && FRACS=(0.25 0.65 0.85)

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
PKG="$ROOT/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package"
QC="$ROOT/01_work/qc/${L}_WL"
mkdir -p "$QC"

en="$PKG/_Export/CONNECT_CAT+DATA_${TOOL}/WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_${TOOL}_${N}.mp4"
lf="$ROOT/02_renders/$L/WL_CONNECT/CONNECT_CAT+DATA_${TOOL}/${L}_WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_${TOOL}_${N}.mp4"
slug="$(echo "$TOOL" | tr ' ' '-')_${N}"
[ -f "$en" ] || { echo "missing EN ref: $en"; exit 1; }
[ -f "$lf" ] || { echo "missing render: $slug"; exit 1; }

D=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$en")
for f in "${FRACS[@]}"; do
  T=$(awk "BEGIN{print $D*$f}")
  tag=$(awk "BEGIN{printf \"%02d\", $f*100}")
  ffmpeg -v error -ss "$T" -i "$en" -ss "$T" -i "$lf" \
    -filter_complex "[0:v][1:v]hstack=inputs=2,scale=1600:-1" -frames:v 1 -y \
    "$QC/pair_${slug}_p${tag}.png"
  echo "pair_${slug}_p${tag} done"
done
