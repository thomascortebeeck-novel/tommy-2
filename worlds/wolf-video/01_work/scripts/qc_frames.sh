#!/bin/bash
# qc_frames.sh LANG FAMILY_DIR_EN FAMILY_PREFIX_EN LANG_PREFIX comps...
# Builds side-by-side EN|LANG frame pairs at a settled timestamp per segment.
# Example:
#   qc_frames.sh ES "EN_CH_COOLANT" "EN_CH_COOLANT" "ES_CH_COOLANT" 0 1-PURPOSE 9
set -u
LANG_CODE="$1"; EN_DIR="$2"; EN_PRE="$3"; L_PRE="$4"; shift 4
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
EN_ROOT="$ROOT/00_source/en_reference/$EN_DIR"
L_ROOT="$ROOT/02_renders/$LANG_CODE/CH_COOLANT"
QC="$ROOT/01_work/qc/$LANG_CODE"
mkdir -p "$QC"
FF="$(command -v ffmpeg || echo /opt/homebrew/bin/ffmpeg)"
FP="$(command -v ffprobe || echo /opt/homebrew/bin/ffprobe)"

for c in "$@"; do
  EN_F="$EN_ROOT/${EN_PRE}_${c}.mp4"
  L_F="$L_ROOT/${L_PRE}_${c}.mp4"
  if [ ! -f "$L_F" ]; then echo "missing render: $L_F"; continue; fi
  D=$($FP -v error -show_entries format=duration -of csv=p=0 "$EN_F")
  T=$(echo "$D - 2.0" | bc)
  $FF -v error -ss "$T" -i "$EN_F" -ss "$T" -i "$L_F" \
    -filter_complex "[0:v][1:v]hstack=inputs=2,scale=1600:-1" -frames:v 1 -y "$QC/pair_${c}_late.png"
  # mid frame too (animation state)
  TM=$(echo "$D * 0.45" | bc)
  $FF -v error -ss "$TM" -i "$EN_F" -ss "$TM" -i "$L_F" \
    -filter_complex "[0:v][1:v]hstack=inputs=2,scale=1600:-1" -frames:v 1 -y "$QC/pair_${c}_mid.png"
  echo "pair_${c} done (t=$T / $TM)"
done
