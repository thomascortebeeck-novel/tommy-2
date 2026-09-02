#!/usr/bin/env bash
# qc_frames_wl.sh LANG  — EN|LANG side-by-side pairs for all WL CONNECT segments.
# EN refs: package _Export; renders: 02_renders/LANG/WL_CONNECT/. Pairs at a
# settled time (D-2s), mid (0.45D), and first-frame (0.04s, slide-in tails).
# Optional 2nd arg: only build pairs whose tool name matches (substring), e.g.
#   qc_frames_wl.sh ES TecDoc      -- avoids re-cutting frames already done.
set -u
L="${1:?usage: qc_frames_wl.sh LANG [TOOL_FILTER]}"
ONLY="${2:-}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
PKG="$ROOT/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package"
QC="$ROOT/01_work/qc/${L}_WL"
mkdir -p "$QC"

pair() { # tool n
  local tool="$1" n="$2"
  [ -n "$ONLY" ] && case "$tool" in *"$ONLY"*) ;; *) return ;; esac
  local en="$PKG/_Export/CONNECT_CAT+DATA_${tool}/WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_${tool}_${n}.mp4"
  local lf="$ROOT/02_renders/$L/WL_CONNECT/CONNECT_CAT+DATA_${tool}/${L}_WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_${tool}_${n}.mp4"
  local slug
  slug="$(echo "$tool" | tr ' ' '-')_${n}"
  [ -f "$en" ] || { echo "missing EN ref: $en"; return; }
  [ -f "$lf" ] || { echo "missing render: $slug"; return; }
  local D T TM
  D=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$en")
  T=$(awk "BEGIN{print $D-2.0}")
  TM=$(awk "BEGIN{print $D*0.45}")
  ffmpeg -v error -ss "$T" -i "$en" -ss "$T" -i "$lf" \
    -filter_complex "[0:v][1:v]hstack=inputs=2,scale=1600:-1" -frames:v 1 -y "$QC/pair_${slug}_late.png"
  ffmpeg -v error -ss "$TM" -i "$en" -ss "$TM" -i "$lf" \
    -filter_complex "[0:v][1:v]hstack=inputs=2,scale=1600:-1" -frames:v 1 -y "$QC/pair_${slug}_mid.png"
  ffmpeg -v error -ss 0.04 -i "$en" -ss 0.04 -i "$lf" \
    -filter_complex "[0:v][1:v]hstack=inputs=2,scale=1600:-1" -frames:v 1 -y "$QC/pair_${slug}_first.png"
  echo "pair_${slug} done"
}

for n in 1 2 3 4 5 6; do pair "API Feed" "$n"; done
for n in 1 2 3 4 5 6; do pair "Market Analyzer" "$n"; done
for n in 1 2 3 4 5 6 7; do pair "Range Analyzer" "$n"; done
for n in 1 2 3 4 5; do pair "Reco Tool" "$n"; done
for n in 1 2 3 4 5 6 7; do pair "TecDoc" "$n"; done
echo QC-PAIRS-FINISHED
