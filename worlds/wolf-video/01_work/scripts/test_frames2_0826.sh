#!/usr/bin/env bash
set -u
REPO="C:/Users/ThomasCortebeeck/wolf-video"
AER="/c/Program Files/Adobe/Adobe After Effects 2026/Support Files/aerender.exe"
PKG="$REPO/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package"
OUT="C:/Users/THOMAS~1/AppData/Local/Temp/claude/C--Users-ThomasCortebeeck-wolf-video/36c828a1-0b47-491f-93d5-8cfef4d2b483/scratchpad/testframes"
LOG="$REPO/01_work/test_frames2_0826.log"
: > "$LOG"
render_one() {
  L="$1"; TOOL="$2"; S="$3"; E="$4"; TAG="$5"
  AEP="$PKG/${L}_WL_AMF_2026_360 Tree_Connect pillar.aep"
  COMP="${L}_WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_${TOOL}"
  M4V="$OUT/${TAG}.m4v"
  rm -f "$M4V" "$OUT/${TAG}.mp4" "$OUT/${TAG}.png"
  echo "[$(date +%H:%M:%S)] render $TAG" >> "$LOG"
  "$AER" -project "$(cygpath -w "$AEP")" -comp "$COMP" -s "$S" -e "$E" \
    -RStemplate "Best Settings" -OMtemplate "H.264 - Match Render Settings - 15 Mbps" \
    -output "$(cygpath -w "$M4V")" >> "$LOG" 2>&1
  SRC=""; for c in "$M4V" "$OUT/${TAG}.mp4"; do [ -f "$c" ] && SRC="$c"; done
  if [ -n "$SRC" ]; then
    ffmpeg -y -i "$SRC" -vf "select=eq(n\,5)" -vframes 1 "$OUT/${TAG}.png" >> "$LOG" 2>&1
    echo "[$(date +%H:%M:%S)] $TAG done" >> "$LOG"
  else echo "[$(date +%H:%M:%S)] $TAG FAILED" >> "$LOG"; fi
}
render_one DE "Reco Tool_2"      180 190 DE_RT2_pill_v2
render_one DE "Range Analyzer_2" 426 436 DE_RA2_counter_v2
render_one DE "Range Analyzer_3" 60  70  DE_RA3_counter_v2
echo "TESTFRAMES2-DONE" >> "$LOG"
