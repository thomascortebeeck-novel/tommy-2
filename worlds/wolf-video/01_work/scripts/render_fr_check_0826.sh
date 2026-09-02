#!/usr/bin/env bash
# 1) Verification snippets for the polish-pass fixes, then
# 2) FULL renders of the comps Thomas asked to check locally:
#    MA_1, RA_1, RA_4, RA_5, RA_6 -> 02_renders/FR/... (serial, per his request)
set -u
REPO="C:/Users/ThomasCortebeeck/wolf-video"
AER="/c/Program Files/Adobe/Adobe After Effects 2026/Support Files/aerender.exe"
PKG="$REPO/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package"
OUT="C:/Users/THOMAS~1/AppData/Local/Temp/claude/C--Users-ThomasCortebeeck-wolf-video/36c828a1-0b47-491f-93d5-8cfef4d2b483/scratchpad/verify_fr"
LOG="$REPO/01_work/render_fr_check_0826.log"
AEP="$PKG/FR_WL_AMF_2026_360 Tree_Connect pillar.aep"
mkdir -p "$OUT"; : > "$LOG"

snip() { TOOL="$1"; S="$2"; E="$3"; TAG="$4"; PICK="$5"
  COMP="FR_WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_${TOOL}"
  M4V="$OUT/${TAG}.m4v"
  rm -f "$M4V" "$OUT/${TAG}.mp4" "$OUT/${TAG}.png"
  echo "[$(date +%H:%M:%S)] render $TAG" >> "$LOG"
  "$AER" -project "$(cygpath -w "$AEP")" -comp "$COMP" -s "$S" -e "$E" \
    -RStemplate "Best Settings" -OMtemplate "H.264 - Match Render Settings - 15 Mbps" \
    -output "$(cygpath -w "$M4V")" >> "$LOG" 2>&1
  SRC=""; for c in "$M4V" "$OUT/${TAG}.mp4"; do [ -f "$c" ] && SRC="$c"; done
  if [ -n "$SRC" ]; then
    ffmpeg -nostdin -y -v error -i "$SRC" -vf "select=eq(n\,${PICK})" -vframes 1 "$OUT/${TAG}.png"
    echo "[$(date +%H:%M:%S)] $TAG OK" >> "$LOG"
  else echo "[$(date +%H:%M:%S)] $TAG RENDER-FAIL" >> "$LOG"; fi
}
snip "TecDoc_4"          288 298 P_TD4_f293 5
snip "TecDoc_4"          111 121 P_TD4_f116 5
snip "TecDoc_5"          447 457 P_TD5_f452 5
snip "Market Analyzer_4" 195 205 P_MA4_f200 5
snip "API Feed_2"        99  109 P_AF2_f104 5
snip "API Feed_3"        215 225 P_AF3_f220 5
snip "Range Analyzer_6"  90  100 P_RA6_f95  5

full() { TOOL="$1"; TDIR="$2"
  COMP="FR_WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_${TOOL}"
  DIR="$REPO/02_renders/FR/WL_CONNECT/CONNECT_CAT+DATA_${TDIR}"
  MP4="$DIR/${COMP}.mp4"
  rm -f "$DIR/${COMP}.m4v"
  echo "[$(date +%H:%M:%S)] FULL $COMP" >> "$LOG"
  "$AER" -project "$(cygpath -w "$AEP")" -comp "$COMP" \
    -RStemplate "Best Settings" -OMtemplate "H.264 - Match Render Settings - 15 Mbps" \
    -output "$(cygpath -w "$MP4")" >> "$LOG" 2>&1
  [ -f "$MP4" ] && echo "[$(date +%H:%M:%S)] FULL $TOOL DONE" >> "$LOG" || echo "[$(date +%H:%M:%S)] FULL $TOOL FAIL" >> "$LOG"
}
full "Market Analyzer_1" "Market Analyzer"
full "Range Analyzer_1"  "Range Analyzer"
full "Range Analyzer_4"  "Range Analyzer"
full "Range Analyzer_5"  "Range Analyzer"
full "Range Analyzer_6"  "Range Analyzer"
echo "RENDER-FR-CHECK-DONE" >> "$LOG"
