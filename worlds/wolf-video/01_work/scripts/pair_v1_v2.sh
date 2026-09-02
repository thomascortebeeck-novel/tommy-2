#!/usr/bin/env bash
# pair_v1_v2.sh LANG comp:frame [comp:frame ...]
#
# Seven of IT's twelve round-2 notes are "the previous version was better,
# change it back". That is not actionable from either cut alone, so put V1 and
# V2 side by side at the frame the comment carries: left = V1 (what she wants),
# right = V2 (what shipped).
#
# Both inputs are scaled to a fixed width first - hstack refuses mismatched
# widths, and these two cuts are the same nominal size but ffmpeg still rounds
# differently once a crop is involved.
set -u
L="${1:?usage: pair_v1_v2.sh LANG comp:frame ...}"; shift
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
V1="$ROOT/00_source/delivered_reference/CONNECT_v1/$L"
V2="$ROOT/00_source/delivered_reference/CONNECT_v2/$L"
OUT="$ROOT/01_work/qc/${L}_R2"
P="${L}_WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_"
W=540
mkdir -p "$OUT"

for spec in "$@"; do
  comp="${spec%:*}"; f="${spec##*:}"
  a="$V1/$P$comp.mp4"; b="$V2/$P$comp.mp4"
  [ -f "$a" ] || { echo "MISSING V1 $comp"; continue; }
  [ -f "$b" ] || { echo "MISSING V2 $comp"; continue; }
  ffmpeg -y -loglevel error -i "$a" -vf "select=eq(n\,$f),scale=$W:-2" -vframes 1 "$OUT/.a.png"
  ffmpeg -y -loglevel error -i "$b" -vf "select=eq(n\,$f),scale=$W:-2" -vframes 1 "$OUT/.b.png"
  if [ -f "$OUT/.a.png" ] && [ -f "$OUT/.b.png" ]; then
    ffmpeg -y -loglevel error -i "$OUT/.a.png" -i "$OUT/.b.png" \
      -filter_complex "[0]pad=iw+8:ih:0:0:white[l];[l][1]hstack" "$OUT/pair_${comp}_f${f}.png"
    echo "ok pair_${comp}_f${f}.png   (left V1 = wanted, right V2 = shipped)"
  else
    echo "FAIL $comp @f$f"
  fi
done
rm -f "$OUT/.a.png" "$OUT/.b.png"
