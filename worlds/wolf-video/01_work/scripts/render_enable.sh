#!/usr/bin/env bash
# render_enable.sh LANG [PAR] -- render all 31 ENABLE comps for one language.
# PAR defaults to 2: a 3rd concurrent aerender reliably produces failures on
# this machine (see CLAUDE.md). Always run the Adobe-temp purge watchdog too.
set -u
LANG="${1:?usage: render_enable.sh LANG [PAR]}"
PAR="${2:-2}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
. "$(dirname "$0")/wl_enable_tools.sh"
AEP="$(enable_aep "$ROOT" "$LANG")"
AER="/c/Program Files/Adobe/Adobe After Effects 2026/Support Files/aerender.exe"
[ -f "$AEP" ] || { echo "ABORT - no localized aep at $AEP"; exit 1; }

jobs=()
for spec in "${ENABLE_TOOLS[@]}"; do
  IFS='|' read -r mid tool cnt exp <<< "$spec"
  for i in $(seq 1 "$cnt"); do jobs+=("$mid|$tool|$i|$exp"); done
done

printf '%s\n' "${jobs[@]}" | xargs -P "$PAR" -I{} bash -c '
  IFS="|" read -r mid tool n exp <<< "{}"
  comp="'"$LANG"'_WL_AMF26_360Tree_${mid}_${tool}_${n}"
  dir="'"$ROOT"'/02_renders/'"$LANG"'/WL_ENABLE/${exp}"
  mkdir -p "$dir"
  out="$dir/${comp}.mp4"
  # Skip only a render that is NEWER than the project it came from. This used
  # to be a bare "-f $out" existence test, and on 2026-08-21 that silently kept
  # 5 DE Co-Visits comps from an aborted PRE-RE-FIT run: they existed, so they
  # were skipped, and the verifier had no staleness check either - so DE
  # reported "31 of 31, failed 0" while shipping 5 videos with the exact defect
  # the re-fit was built to remove. Existence is not currency.
  if [ -f "$out" ] && [ "$out" -nt "'"$AEP"'" ]; then echo "SKIP $comp (current)"; exit 0; fi
  [ -f "$out" ] && echo "RESTALE $comp (older than the aep - re-rendering)"
  # -continueOnMissingFootage: the project still carries unresolved footage that
  # belongs to the totem NAVIGATION comps we never render. Proven safe by
  # ae_probe_deliverable_footage.jsx - within the 31 deliverables only three
  # items are missing and all sit on DISABLED layers. The brightness sweep and
  # the EN|LANG QC pairs remain what actually prove a frame is right.
  "'"$AER"'" -project "'"$AEP"'" -comp "$comp" \
    -continueOnMissingFootage \
    -RStemplate "Best Settings" \
    -OMtemplate "H.264 - Match Render Settings - 15 Mbps" \
    -output "$out" > /dev/null 2>&1
  if [ -f "$out" ]; then echo "DONE $comp"; else echo "FAIL $comp"; fi
'
echo "ALL-RENDERS-FINISHED"
