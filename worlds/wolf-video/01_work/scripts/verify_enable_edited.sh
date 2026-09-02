#!/usr/bin/env bash
# verify_enable_edited.sh LANG [SCOPEFILE] -- numeric gate for the ENABLE
# round-2 comps ONLY.
#
# verify_renders_enable.sh is the wrong tool in feedback mode: it asserts all 31
# comps and treats any mp4 older than the aep as STALE. Saving the aep to fix 7
# comps makes the other 24 older than it, so it reports ~24 false failures and
# any loop that re-queues them re-renders content nobody asked to change - which
# then costs the client a re-review. Scope by the round's own manifest instead.
#
# Asserts, per comp in scope: PRESENT, NEWER than the aep, and NOT BLACK.
# Brightness is sampled at 5 points because a black TAIL does not shrink the
# file - size is never a valid check here.
#
# Counts the ok lines and asserts the count: a checker handed an empty list
# reports success (verify_brightness.sh ES with no comps printed ALL CLEAN,
# exit 0). The summary line alone proves nothing.
set -u
L="${1:?usage: verify_enable_edited.sh LANG [SCOPEFILE]}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
SCOPE="${2:-$ROOT/01_work/r2_scope_${L}.txt}"
. "$(dirname "$0")/wl_enable_tools.sh"
AEP="$(enable_aep "$ROOT" "$L")"

[ -f "$SCOPE" ] || { echo "ABORT - no scope file at $SCOPE"; exit 2; }
[ -f "$AEP" ]   || { echo "ABORT - no aep at $AEP"; exit 2; }
aept=$(stat -c %Y "$AEP")

want=0; ok=0; bad=0
while IFS= read -r comp; do
  comp="${comp%$'\r'}"
  [ -n "$comp" ] || continue
  want=$((want+1))

  # resolve the _Export folder from the shared table (comp token != folder name)
  exp=""
  for spec in "${ENABLE_TOOLS[@]}"; do
    IFS='|' read -r mid t cnt e <<< "$spec"
    case "$comp" in *"_${t}_"*) exp="$e";; esac
  done
  [ -n "$exp" ] || { echo "NOFOLDER $comp"; bad=$((bad+1)); continue; }

  f="$ROOT/02_renders/$L/WL_ENABLE/$exp/${comp}.mp4"
  if [ ! -f "$f" ]; then echo "MISSING $comp"; bad=$((bad+1)); continue; fi

  ft=$(stat -c %Y "$f")
  if [ "$ft" -lt "$aept" ]; then
    echo "STALE $comp (mp4 older than aep)"; bad=$((bad+1)); continue
  fi

  D=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$f" 2>/dev/null)
  [ -n "${D:-}" ] || { echo "NODUR $comp"; bad=$((bad+1)); continue; }
  dark=""
  for fr in 0.05 0.3 0.5 0.7 0.95; do
    t=$(awk "BEGIN{print $D*$fr}")
    m=$(ffmpeg -v error -ss "$t" -i "$f" -frames:v 1 -vf "scale=64:-1,format=gray" -f rawvideo - 2>/dev/null \
        | od -An -tu1 -v | awk '{for(i=1;i<=NF;i++){s+=$i;c++}} END{print (c?int(s/c):0)}')
    [ -z "$m" ] && m=0
    [ "$m" -lt 8 ] && dark="$dark $fr"
  done
  if [ -n "$dark" ]; then
    echo "BLACK $comp (dark at:$dark)"; bad=$((bad+1))
  else
    echo "ok $comp"; ok=$((ok+1))
  fi
done < "$SCOPE"

echo "checked $ok of $want in scope, failed $bad"
[ "$bad" -eq 0 ] && [ "$want" -gt 0 ] && [ "$ok" -eq "$want" ]
