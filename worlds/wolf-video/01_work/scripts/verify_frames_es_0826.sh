#!/usr/bin/env bash
# ES audit snippets. Renders a fresh ~11-frame clip from the CURRENT aep at every
# comment frame belonging to a comp whose local render PREDATES the 0826 localize
# (23 of ES's 31). Without these the "current" side of a diff shows pre-fix
# pixels - exactly the trap that hid the FR RA_1 miss for a whole audit round.
#
# Work list comes from 01_work/es_verify_snips.txt (TOOL|FRAME per line) so the
# list can be regenerated without touching this harness - and so nothing here is
# a hand-maintained list a checker never regenerates.
set -u
REPO="C:/Users/ThomasCortebeeck/wolf-video"
AER="/c/Program Files/Adobe/Adobe After Effects 2026/Support Files/aerender.exe"
AEP="$REPO/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package/ES_WL_AMF_2026_360 Tree_Connect pillar.aep"
OUT="C:/Users/THOMAS~1/AppData/Local/Temp/claude/C--Users-ThomasCortebeeck-wolf-video/36c828a1-0b47-491f-93d5-8cfef4d2b483/scratchpad/verify_es"
LIST="$REPO/01_work/es_verify_snips.txt"
LOG="$REPO/01_work/verify_es_snips.log"
mkdir -p "$OUT"; : > "$LOG"

# Third field is an optional TAG frame: a reviewer timestamp equal to the clip
# LENGTH means the last frame (index length-1), but the AE comp runs past the
# delivered clip's end, so rendering the timestamp literally lands in the
# fade-out and every pixel differs. Render the real last frame, label it with
# the comment's number so the composite lines up.
while IFS='|' read -r TOOL FRAME TAGFRAME; do
  [ -z "${TOOL:-}" ] && continue
  case "$TOOL" in \#*) continue;; esac
  COMP="ES_WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_${TOOL}"
  TAG="$(echo "${TOOL}_f${TAGFRAME:-$FRAME}" | tr -d ' ' | tr -d '+')"
  S=$(( FRAME - 5 )); [ "$S" -lt 0 ] && S=0
  E=$(( S + 10 ))
  PICK=$(( FRAME - S ))
  rm -f "$OUT/${TAG}.m4v" "$OUT/${TAG}.mp4" "$OUT/${TAG}.png"
  "$AER" -project "$(cygpath -w "$AEP")" -comp "$COMP" -s "$S" -e "$E" \
    -RStemplate "Best Settings" -OMtemplate "H.264 - Match Render Settings - 15 Mbps" \
    -output "$(cygpath -w "$OUT/${TAG}.m4v")" >> "$LOG" 2>&1
  SRC=""
  for c in "$OUT/${TAG}.m4v" "$OUT/${TAG}.mp4"; do [ -f "$c" ] && SRC="$c"; done
  if [ -n "$SRC" ]; then
    ffmpeg -nostdin -y -v error -i "$SRC" -vf "select=eq(n\,${PICK})" -vframes 1 "$OUT/${TAG}.png" 2>>"$LOG"
    if [ -f "$OUT/${TAG}.png" ]; then echo "[$(date +%H:%M:%S)] $TAG ok" >> "$LOG"
    else echo "[$(date +%H:%M:%S)] $TAG FRAME-FAIL" >> "$LOG"; fi
  else
    echo "[$(date +%H:%M:%S)] $TAG RENDER-FAIL" >> "$LOG"
  fi
done < "$LIST"
echo "ES-VERIFY-SNIPS-DONE" >> "$LOG"
