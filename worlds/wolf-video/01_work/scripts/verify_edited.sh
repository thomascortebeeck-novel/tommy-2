#!/usr/bin/env bash
# verify_edited.sh LANG -- verify ONLY the comps this feedback round edited.
#
# verify_renders.sh is the right tool for a CREATION pass: it asserts all 31
# expected comps exist, are non-black, and are NEWER than the aep. That last
# rule is wrong in FEEDBACK mode. Saving the aep to fix 8 comps makes the other
# 23 older than it, so verify_renders.sh reports "failed 23 (23 stale)" and any
# loop that re-queues its failures will re-render 23 comps nobody asked to
# change - about three hours of work, producing new versions of untouched
# content that then cost the client a re-review.
#
# That is exactly what happened on 2026-08-30: the chain finished DE's 8 real
# fixes, verified, and immediately began re-rendering 23 innocent comps.
#
# So: scope by the edited manifest, and assert the three things that matter for
# those comps only - present, newer than the aep, and not black.
#
# Optional second argument: a LIST file to check instead of the manifest.
# A second apply pass re-saves the aep, which makes comps rendered after the
# FIRST pass look STALE even though nothing they contain was touched - the same
# false-stale trap one level in. Pass the scoped list so the round does not
# re-render work it has already verified. Only do that once you have checked
# the second pass shares no precomp with those comps; here it did not, the one
# precomp edit (Reco Tool_Benefits_EN) being used by a single comp.
set -u
L="${1:?usage: verify_edited.sh LANG [LISTFILE]}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
LIST="${2:-$ROOT/01_work/edited_${L}.txt}"
AEP="$ROOT/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package/${L}_WL_AMF_2026_360 Tree_Connect pillar.aep"
OUT="$ROOT/02_renders/$L/WL_CONNECT"
P="${L}_WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_"

[ -f "$LIST" ] || { echo "no edited manifest for $L"; exit 2; }
[ -f "$AEP" ]  || { echo "no aep for $L"; exit 2; }

want=0; ok=0; bad=0
while IFS= read -r line; do
  line="${line%$'\r'}"
  [ -n "$line" ] || continue
  case "$line" in *"|"*) : ;; *) continue ;; esac
  tool="${line%%|*}"; n="${line##*|}"
  comp="${P}${tool}_${n}"
  want=$((want+1))
  f="$OUT/CONNECT_CAT+DATA_${tool}/${comp}.mp4"
  if [ ! -f "$f" ]; then echo "MISSING ${tool}_${n}"; bad=$((bad+1)); continue; fi
  if [ ! "$f" -nt "$AEP" ]; then
    echo "STALE   ${tool}_${n} (older than the aep - the edit never reached a frame)"
    bad=$((bad+1)); continue
  fi
  dur=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$f" 2>/dev/null)
  [ -n "$dur" ] || { echo "UNREADABLE ${tool}_${n}"; bad=$((bad+1)); continue; }
  dark=""
  for frac in 0.15 0.45 0.75 0.92; do
    t=$(awk "BEGIN{print $dur*$frac}")
    mean=$(ffmpeg -v error -ss "$t" -i "$f" -frames:v 1 -vf "scale=64:-1,format=gray" -f rawvideo - 2>/dev/null \
           | od -An -tu1 -v | awk '{for(i=1;i<=NF;i++){s+=$i;n++}} END{print (n?int(s/n):0)}')
    [ -z "$mean" ] && mean=0
    [ "$mean" -lt 8 ] && dark="$dark $frac"
  done
  if [ -n "$dark" ]; then echo "BLACK   ${tool}_${n} (dark at:$dark)"; bad=$((bad+1))
  else echo "ok      ${tool}_${n}"; ok=$((ok+1)); fi
done < "$LIST"

# Count the ok lines against what was EXPECTED. A checker handed an empty list
# otherwise prints a clean summary and exits 0, which looks identical to a
# passing sweep of everything.
echo "checked $ok of $want edited comps, failed $bad"
[ "$want" -gt 0 ] || { echo "REFUSING to pass: the edited manifest was empty"; exit 3; }
[ "$bad" -eq 0 ]
