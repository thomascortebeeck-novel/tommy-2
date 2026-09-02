#!/usr/bin/env bash
# Verification snippets for the audit-pass fixes (2026-08-26, pass 2).
set -u
REPO="C:/Users/ThomasCortebeeck/wolf-video"
AER="/c/Program Files/Adobe/Adobe After Effects 2026/Support Files/aerender.exe"
PKG="$REPO/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package"
OUT="C:/Users/THOMAS~1/AppData/Local/Temp/claude/C--Users-ThomasCortebeeck-wolf-video/36c828a1-0b47-491f-93d5-8cfef4d2b483/scratchpad/verify_fr"
LOG="$REPO/01_work/verify_frames_fr_0826b.log"
mkdir -p "$OUT"; : > "$LOG"
AEP="$PKG/FR_WL_AMF_2026_360 Tree_Connect pillar.aep"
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
    [ -f "$OUT/${TAG}.png" ] && echo "[$(date +%H:%M:%S)] $TAG OK" >> "$LOG" || echo "[$(date +%H:%M:%S)] $TAG PNG-FAIL" >> "$LOG"
  else echo "[$(date +%H:%M:%S)] $TAG RENDER-FAIL" >> "$LOG"; fi
}
snip "Market Analyzer_1" 101 111 V_MA1_f106 5
snip "Market Analyzer_1" 269 279 V_MA1_f274 5
snip "Market Analyzer_4" 92  102 V_MA4_f97  5
snip "Market Analyzer_4" 195 205 V_MA4_f200 5
snip "Market Analyzer_5" 192 202 V_MA5_f197 5
snip "Range Analyzer_4"  70  80  V_RA4_f75  5
snip "Range Analyzer_6"  176 186 V_RA6_f181 5
snip "Reco Tool_1"       93  103 V_RT1_f98  5
snip "Reco Tool_2"       615 624 V_RT2_f620 9
snip "Reco Tool_4"       157 167 V_RT4_f162 5
snip "TecDoc_1"          99  109 V_TD1_f104 5
snip "TecDoc_4"          111 121 V_TD4_f116 5
snip "TecDoc_4"          288 298 V_TD4_f293 5
snip "TecDoc_5"          250 260 V_TD5_f255 5
snip "API Feed_5"        59  69  V_AF5_f64  5
echo "VERIFY-FRAMES-DONE" >> "$LOG"
