#!/usr/bin/env bash
# verify_renders.sh LANG -- brightness-sweep every EXPECTED MP4 for a language.
#
# A render that died partway keeps a normal file size but has a BLACK tail, so
# size is not a valid check. And a batch that died between comps leaves files
# simply ABSENT - so this iterates the expected set rather than globbing what
# happens to be on disk. (Globbing let an interrupted IT batch report
# "checked 17, failed 0" while 14 comps had never been rendered.)
#
# Prints one line per comp; exits 1 if any comp is missing, dark or unreadable.
set -u
L="${1:?usage: verify_renders.sh LANG}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"

TOOLS="API_Feed:6 Market_Analyzer:6 Range_Analyzer:7 Reco_Tool:5 TecDoc:7"
EXPECTED=0
for spec in $TOOLS; do EXPECTED=$((EXPECTED + ${spec##*:})); done

# ...and it must assert they are CURRENT, not merely present. Brightness cannot
# see superseded fitting: on 2026-08-21 five DE ENABLE comps left over from a
# pre-re-fit run passed every check while shipping the exact defect the re-fit
# removed. Compare each mp4 against the aep that produced it.
AEP="$ROOT/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package/${L}_WL_AMF_2026_360 Tree_Connect pillar.aep"
[ -f "$AEP" ] || echo "NOTE: no ${L} aep found - staleness cannot be checked"

bad=0; n=0; missing=0; stale=0
for spec in $TOOLS; do
  tool="${spec%:*}"
  tool="${tool//_/ }"          # API_Feed -> "API Feed" (the list is space-split)
  cnt="${spec##*:}"
  for i in $(seq 1 "$cnt"); do
    comp="${L}_WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_${tool}_${i}"
    f="$ROOT/02_renders/$L/WL_CONNECT/CONNECT_CAT+DATA_${tool}/${comp}.mp4"
    name="${tool}_${i}"
    n=$((n+1))

    if [ ! -f "$f" ]; then
      echo "MISSING $name"; bad=$((bad+1)); missing=$((missing+1)); continue
    fi

    if [ -f "$AEP" ] && [ ! "$f" -nt "$AEP" ]; then
      echo "STALE   $name (older than $(basename "$AEP"))"
      bad=$((bad+1)); stale=$((stale+1)); continue
    fi

    D=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$f" 2>/dev/null)
    if [ -z "$D" ]; then
      echo "UNREADABLE $name"; bad=$((bad+1)); continue
    fi

    dark=""
    for fr in 0.10 0.35 0.60 0.80 0.95; do
      t=$(awk "BEGIN{print $D*$fr}")
      m=$(ffmpeg -v error -ss "$t" -i "$f" -frames:v 1 -vf "scale=64:-1,format=gray" -f rawvideo - 2>/dev/null \
          | od -An -tu1 -v | awk '{for(i=1;i<=NF;i++){s+=$i;c++}} END{print (c?int(s/c):0)}')
      [ -z "$m" ] && m=0
      [ "$m" -lt 8 ] && dark="$dark $fr"
    done

    if [ -n "$dark" ]; then
      echo "BLACK   $name (dark at:$dark)"; bad=$((bad+1))
    else
      printf 'ok      %-22s %sMB\n' "$name" "$(( $(stat -c%s "$f") / 1000000 ))"
    fi
  done
done

echo "---"
echo "checked $n of $EXPECTED expected, failed $bad ($missing missing, $stale stale)"
[ "$n" -eq "$EXPECTED" ] || { echo "COUNT MISMATCH - expected $EXPECTED"; exit 1; }
[ "$bad" -eq 0 ]
