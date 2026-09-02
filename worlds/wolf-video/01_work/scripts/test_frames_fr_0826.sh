#!/usr/bin/env bash
# Verify the FR surgical fixes on rendered frames (WL_CONNECT_SURGICAL_PLAN.md
# phase 3g). Frame extracted = n+5 of an 11-frame snippet, i.e. the reviewer's
# comment frame.
set -u
REPO="C:/Users/ThomasCortebeeck/wolf-video"
AER="/c/Program Files/Adobe/Adobe After Effects 2026/Support Files/aerender.exe"
PKG="$REPO/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package"
OUT="C:/Users/THOMAS~1/AppData/Local/Temp/claude/C--Users-ThomasCortebeeck-wolf-video/36c828a1-0b47-491f-93d5-8cfef4d2b483/scratchpad/testframes"
LOG="$REPO/01_work/test_frames_fr_0826.log"
mkdir -p "$OUT"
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
render_one FR "API Feed_2"        99  109 FR_AF2_f104_fix
render_one FR "API Feed_3"        107 117 FR_AF3_f112_fix
render_one FR "API Feed_3"        315 325 FR_AF3_f320_fix
render_one FR "API Feed_4"        62  72  FR_AF4_f67_fix
render_one FR "API Feed_4"        436 446 FR_AF4_f441_fix
render_one FR "Market Analyzer_5" 73  83  FR_MA5_f78_fix
echo "TESTFRAMES-FR-DONE" >> "$LOG"
