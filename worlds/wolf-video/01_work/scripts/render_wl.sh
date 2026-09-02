#!/usr/bin/env bash
# Render all WL CONNECT deliverable comps for one language.
# Usage: render_wl.sh LANG   (comps must be renamed {LANG}_WL_... in the aep)
set -u
LANG="${1:?usage: render_wl.sh LANG}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
AEP="$ROOT/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package/${LANG}_WL_AMF_2026_360 Tree_Connect pillar.aep"
AER="/c/Program Files/Adobe/Adobe After Effects 2026/Support Files/aerender.exe"
OUT="$ROOT/02_renders/$LANG/WL_CONNECT"

jobs=()
add() { local tool="$1" n="$2"
  jobs+=("$tool|$n")
}
for n in 1 2 3 4 5 6; do add "API Feed" "$n"; done
for n in 1 2 3 4 5 6; do add "Market Analyzer" "$n"; done
for n in 1 2 3 4 5 6 7; do add "Range Analyzer" "$n"; done
for n in 1 2 3 4 5; do add "Reco Tool" "$n"; done
for n in 1 2 3 4 5 6 7; do add "TecDoc" "$n"; done

PAR="${2:-3}"
printf '%s\n' "${jobs[@]}" | xargs -P "$PAR" -I{} bash -c '
  IFS="|" read -r tool n <<< "{}"
  comp="'"$LANG"'_WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_${tool}_${n}"
  dir="'"$OUT"'/CONNECT_CAT+DATA_${tool}"
  mkdir -p "$dir"
  out="$dir/${comp}.mp4"
  # Skip only what is CURRENT, never what merely EXISTS. On 2026-08-21 the
  # ENABLE renderer skipped on existence alone and shipped 5 DE comps left over
  # from a pre-re-fit run, while the verifier reported 31 of 31 clean. Compare
  # against the aep that produced it.
  if [ -f "$out" ] && [ "$out" -nt "'"$AEP"'" ]; then echo "SKIP $comp (current)"; exit 0; fi
  [ -f "$out" ] && echo "RESTALE $comp (older than the aep - re-rendering)"
  "'"$AER"'" -project "'"$AEP"'" -comp "$comp" \
    -RStemplate "Best Settings" \
    -OMtemplate "H.264 - Match Render Settings - 15 Mbps" \
    -output "$out" > /dev/null 2>&1
  if [ -f "$out" ]; then echo "DONE $comp"; else echo "FAIL $comp"; fi
'
echo "ALL-RENDERS-FINISHED"
