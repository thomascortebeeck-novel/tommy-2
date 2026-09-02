#!/usr/bin/env bash
# rerender_enable.sh LANG [PAR] -- re-render only the comps listed in
# 01_work/rerender_{LANG}_ENABLE.txt (one "tool|n" per line, # comments ok),
# then brightness-sample each result and print BLACK for any dark clip.
#
# Error 6662 / black tails are INTERMITTENT on this machine: the fix is simply
# to re-queue until every line reports DONE, which converges. A black tail does
# NOT shrink the file, so size is never a valid check.
set -u
LANG="${1:?usage: rerender_enable.sh LANG [PAR]}"
PAR="${2:-2}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
. "$(dirname "$0")/wl_enable_tools.sh"
AEP="$(enable_aep "$ROOT" "$LANG")"
AER="/c/Program Files/Adobe/Adobe After Effects 2026/Support Files/aerender.exe"
LIST="$ROOT/01_work/rerender_${LANG}_ENABLE.txt"
[ -f "$AEP" ] || { echo "ABORT - no localized aep at $AEP"; exit 1; }
[ -f "$LIST" ] || { echo "ABORT - no list at $LIST"; exit 1; }

# a killed aerender leaves partial .m4v behind; they confuse the next pass
find "$ROOT/02_renders/$LANG" -name '*.m4v' -delete 2>/dev/null

# resolve "tool|n" to the full job spec using the shared table
jobs=()
while IFS= read -r line; do
  case "$line" in ''|\#*) continue;; esac
  tool="${line%%|*}"; n="${line##*|}"
  for spec in "${ENABLE_TOOLS[@]}"; do
    IFS='|' read -r mid t cnt exp <<< "$spec"
    [ "$t" = "$tool" ] && jobs+=("$mid|$tool|$n|$exp")
  done
done < "$LIST"
[ ${#jobs[@]} -eq 0 ] && { echo "nothing queued"; exit 0; }
echo "re-rendering ${#jobs[@]} comp(s), PAR=$PAR"

printf '%s\n' "${jobs[@]}" | xargs -P "$PAR" -I{} bash -c '
  IFS="|" read -r mid tool n exp <<< "{}"
  comp="'"$LANG"'_WL_AMF26_360Tree_${mid}_${tool}_${n}"
  dir="'"$ROOT"'/02_renders/'"$LANG"'/WL_ENABLE/${exp}"
  mkdir -p "$dir"
  out="$dir/${comp}.mp4"
  rm -f "$out"
  "'"$AER"'" -project "'"$AEP"'" -comp "$comp" \
    -continueOnMissingFootage \
    -RStemplate "Best Settings" \
    -OMtemplate "H.264 - Match Render Settings - 15 Mbps" \
    -output "$out" > /dev/null 2>&1
  if [ ! -f "$out" ]; then echo "FAIL $comp"; exit 0; fi
  D=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$out" 2>/dev/null)
  dark=""
  for fr in 0.15 0.5 0.85; do
    t=$(awk "BEGIN{print $D*$fr}")
    m=$(ffmpeg -v error -ss "$t" -i "$out" -frames:v 1 -vf "scale=64:-1,format=gray" -f rawvideo - 2>/dev/null \
        | od -An -tu1 -v | awk "{for(i=1;i<=NF;i++){s+=\$i;c++}} END{print (c?int(s/c):0)}")
    [ -z "$m" ] && m=0
    [ "$m" -lt 8 ] && dark="$dark $fr"
  done
  if [ -n "$dark" ]; then echo "BLACK $comp (dark at:$dark)"; else echo "DONE $comp"; fi
'
echo "RERENDER-FINISHED"
