#!/usr/bin/env bash
# pair_new_vs_delivered.sh LANG comp:frame [comp:frame ...]
#
# The QC artifact for a feedback pass: left = the DELIVERED cut the reviewer
# actually commented on, right = the freshly rendered fix. Every round-2 note is
# judged on this pair, because "did the comment get implemented" is a question
# about the change, not about the new frame in isolation.
#
# Frames come from each comment's OWN timestamp. These are animated reveals, so
# a layer can be off-comp at one time and on screen at another - a fix checked
# at the wrong frame proves nothing.
set -u
L="${1:?usage: pair_new_vs_delivered.sh LANG comp:frame ...}"; shift
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
OLD="$ROOT/00_source/delivered_reference/CONNECT_v2/$L"
NEWROOT="$ROOT/02_renders/$L/WL_CONNECT"
AEP="$ROOT/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package/${L}_WL_AMF_2026_360 Tree_Connect pillar.aep"
OUT="$ROOT/01_work/qc/${L}_R2_verify"
P="${L}_WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_"
W=560
mkdir -p "$OUT"

for spec in "$@"; do
  comp="${spec%:*}"; f="${spec##*:}"
  a="$OLD/$P$comp.mp4"
  # the render tree nests per tool folder, so find it rather than guess
  b=$(find "$NEWROOT" -name "$P$comp.mp4" -print -quit 2>/dev/null)
  [ -f "$a" ] || { echo "MISSING delivered $comp"; continue; }
  [ -n "$b" ] && [ -f "$b" ] || { echo "MISSING new $comp"; continue; }
  # A render that merely EXISTS is not a render of the current project. Pairing
  # a leftover MP4 from an earlier pass against the delivered cut shows "no
  # change" and reads as a failed fix - or worse, shows a change that is not the
  # one just made. Compare mtimes against the aep, always.
  if [ ! "$b" -nt "$AEP" ]; then
    echo "STALE $comp - render is older than the aep, refusing to pair"
    continue
  fi
  ffmpeg -y -loglevel error -i "$a" -vf "select=eq(n\,$f),scale=$W:-2" -vframes 1 "$OUT/.a.png"
  ffmpeg -y -loglevel error -i "$b" -vf "select=eq(n\,$f),scale=$W:-2" -vframes 1 "$OUT/.b.png"
  if [ -f "$OUT/.a.png" ] && [ -f "$OUT/.b.png" ]; then
    ffmpeg -y -loglevel error -i "$OUT/.a.png" -i "$OUT/.b.png" \
      -filter_complex "[0]pad=iw+10:ih:0:0:red[l];[l][1]hstack" "$OUT/fix_${comp}_f${f}.png"
    echo "ok fix_${comp}_f${f}.png   (left = delivered/commented, right = new)"
  else
    echo "FAIL $comp @f$f"
  fi
done
rm -f "$OUT/.a.png" "$OUT/.b.png"
