#!/usr/bin/env bash
# verify_renders_enable.sh LANG -- brightness-sweep every EXPECTED ENABLE MP4.
#
# Same contract as verify_renders.sh (CONNECT): a render that died partway keeps
# a normal file size but has a BLACK tail, so size proves nothing; and a batch
# that died between comps leaves files simply ABSENT. So this iterates the
# EXPECTED 31 comps rather than globbing what happens to be on disk, and counts
# MISSING as a failure.
#
# Exits 1 if any comp is missing, dark or unreadable.
set -u
LANG="${1:?usage: verify_renders_enable.sh LANG}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
. "$(dirname "$0")/wl_enable_tools.sh"

AEP="$(enable_aep "$ROOT" "$LANG" 2>/dev/null)"
bad=0; n=0; missing=0; stale=0
for spec in "${ENABLE_TOOLS[@]}"; do
  IFS='|' read -r mid tool cnt exp <<< "$spec"
  for i in $(seq 1 "$cnt"); do
    comp="$(enable_comp "$LANG" "$mid" "$tool" "$i")"
    f="$ROOT/02_renders/$LANG/WL_ENABLE/$exp/${comp}.mp4"
    name="${tool}_${i}"
    n=$((n+1))

    if [ ! -f "$f" ]; then
      echo "MISSING $name"; bad=$((bad+1)); missing=$((missing+1)); continue
    fi
    # A render older than the project it came from is WRONG, not merely old:
    # it was produced by superseded fitting. This check did not exist until
    # 2026-08-21, and without it DE passed "31 of 31, failed 0" while 5 comps
    # were still the pre-re-fit renders that render_enable.sh had skipped
    # because they happened to exist. Brightness cannot see that; only mtime can.
    if [ -n "${AEP:-}" ] && [ -f "$AEP" ] && [ ! "$f" -nt "$AEP" ]; then
      echo "STALE $name (older than $(basename "$AEP"))"; bad=$((bad+1)); stale=$((stale+1)); continue
    fi
    D=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$f" 2>/dev/null)
    if [ -z "$D" ]; then echo "UNREADABLE $name"; bad=$((bad+1)); continue; fi

    dark=""
    for fr in 0.10 0.35 0.60 0.80 0.95; do
      t=$(awk "BEGIN{print $D*$fr}")
      m=$(ffmpeg -v error -ss "$t" -i "$f" -frames:v 1 -vf "scale=64:-1,format=gray" -f rawvideo - 2>/dev/null \
          | od -An -tu1 -v | awk '{for(i=1;i<=NF;i++){s+=$i;c++}} END{print (c?int(s/c):0)}')
      [ -z "$m" ] && m=0
      [ "$m" -lt 8 ] && dark="$dark $fr"
    done
    if [ -n "$dark" ]; then echo "BLACK   $name (dark at:$dark)"; bad=$((bad+1))
    else printf 'ok      %-26s %sMB\n' "$name" "$(( $(stat -c%s "$f") / 1000000 ))"; fi
  done
done

echo "---"
echo "checked $n of $ENABLE_EXPECTED expected, failed $bad ($missing missing, $stale stale)"
[ "$n" -eq "$ENABLE_EXPECTED" ] || { echo "COUNT MISMATCH - expected $ENABLE_EXPECTED"; exit 1; }
[ "$bad" -eq 0 ]
