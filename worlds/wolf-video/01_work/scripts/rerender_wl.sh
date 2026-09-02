#!/usr/bin/env bash
# rerender_wl.sh LANG [PAR] -- re-render only the comps listed in
# 01_work/rerender_{LANG}.txt (one "Tool|N" per line), deleting the old MP4
# first so render_wl.sh's skip-if-exists logic doesn't short-circuit it.
# Use after a fix round instead of re-rendering all 36 segments.
set -u
L="${1:?usage: rerender_wl.sh LANG [PAR]}"
PAR="${2:-2}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
LIST="$ROOT/01_work/rerender_${L}.txt"
AEP="$ROOT/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package/${L}_WL_AMF_2026_360 Tree_Connect pillar.aep"
AER="/c/Program Files/Adobe/Adobe After Effects 2026/Support Files/aerender.exe"
OUT="$ROOT/02_renders/$L/WL_CONNECT"
[ -f "$LIST" ] || { echo "no list: $LIST"; exit 1; }

grep -vE '^\s*(#|$)' "$LIST" | xargs -P "$PAR" -I{} bash -c '
  IFS="|" read -r tool n <<< "{}"
  comp="'"$L"'_WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_${tool}_${n}"
  dir="'"$OUT"'/CONNECT_CAT+DATA_${tool}"
  mkdir -p "$dir"
  out="$dir/${comp}.mp4"
  rm -f "$out"
  "'"$AER"'" -project "'"$AEP"'" -comp "$comp" \
    -RStemplate "Best Settings" \
    -OMtemplate "H.264 - Match Render Settings - 15 Mbps" \
    -output "$out" > /dev/null 2>&1
  if [ -f "$out" ]; then
    sz=$(stat -c%s "$out")
    if [ "$sz" -lt 4000000 ]; then
      echo "SUSPECT $comp ($((sz/1000))kB - too small, likely black/disk full)"
    else
      # A cache purge mid-render yields a NORMAL-SIZED file whose tail is black,
      # so size alone is not enough - sample brightness across the clip.
      dur=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$out")
      dark=""
      for frac in 0.15 0.45 0.75 0.92; do
        t=$(awk "BEGIN{print $dur*$frac}")
        mean=$(ffmpeg -v error -ss "$t" -i "$out" -frames:v 1 -vf "scale=64:-1,format=gray" -f rawvideo - 2>/dev/null \
               | od -An -tu1 -v | awk "{for(i=1;i<=NF;i++){s+=\$i;n++}} END{print (n?int(s/n):0)}")
        [ -z "$mean" ] && mean=0
        [ "$mean" -lt 8 ] && dark="$dark ${frac}"
      done
      if [ -n "$dark" ]; then echo "BLACK $comp (dark at:$dark) - RE-RENDER THIS ONE"
      else echo "DONE $comp ($((sz/1000000))MB)"; fi
    fi
  else echo "FAIL $comp"; fi
'
echo "RERENDER-FINISHED"
