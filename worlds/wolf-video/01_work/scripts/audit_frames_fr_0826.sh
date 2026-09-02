#!/usr/bin/env bash
# Fresh audit snippets from the CURRENT FR aep for every comment frame whose
# local render predates the 0826 localize (plus AF_2 f55 / AF_3 f63,f220 /
# MA_5 f142,f197,f317 which were never frame-verified individually).
# Serial on purpose; snippets only, NOT deliverable renders.
set -u
REPO="C:/Users/ThomasCortebeeck/wolf-video"
AER="/c/Program Files/Adobe/Adobe After Effects 2026/Support Files/aerender.exe"
PKG="$REPO/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package"
OUT="C:/Users/THOMAS~1/AppData/Local/Temp/claude/C--Users-ThomasCortebeeck-wolf-video/36c828a1-0b47-491f-93d5-8cfef4d2b483/scratchpad/audit_fr"
LOG="$REPO/01_work/audit_frames_fr_0826.log"
mkdir -p "$OUT"; : > "$LOG"
AEP="$PKG/FR_WL_AMF_2026_360 Tree_Connect pillar.aep"

snip() { # TOOL S E TAG PICK(frame index inside snippet)
  TOOL="$1"; S="$2"; E="$3"; TAG="$4"; PICK="$5"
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

snip "API Feed_5"       59 69  FR_AF5_f64   5
snip "Market Analyzer_1" 101 111 FR_MA1_f106 5
snip "Market Analyzer_1" 269 279 FR_MA1_f274 5
snip "Market Analyzer_3" 281 291 FR_MA3_f286 5
snip "Market Analyzer_5" 137 147 FR_MA5_f142 5
snip "Market Analyzer_5" 192 202 FR_MA5_f197 5
snip "Market Analyzer_5" 312 322 FR_MA5_f317 5
snip "Range Analyzer_1" 490 499 FR_RA1_f499 9
snip "Range Analyzer_5" 70  80  FR_RA5_f75  5
snip "Range Analyzer_5" 390 399 FR_RA5_f399 9
snip "Range Analyzer_6" 90  100 FR_RA6_f95  5
snip "Range Analyzer_6" 109 119 FR_RA6_f114 5
snip "Range Analyzer_6" 176 186 FR_RA6_f181 5
snip "Reco Tool_4"      49  59  FR_RT4_f54  5
snip "Reco Tool_4"      157 167 FR_RT4_f162 5
snip "Reco Tool_4"      218 228 FR_RT4_f223 5
snip "Reco Tool_4"      246 256 FR_RT4_f251 5
snip "TecDoc_2"         69  79  FR_TD2_f74  5
snip "TecDoc_2"         313 322 FR_TD2_f322 9
snip "TecDoc_5"         250 260 FR_TD5_f255 5
snip "TecDoc_5"         447 457 FR_TD5_f452 5
snip "API Feed_2"       50  60  FR_AF2_f55  5
snip "API Feed_3"       58  68  FR_AF3_f63  5
snip "API Feed_3"       215 225 FR_AF3_f220 5
echo "AUDIT-FRAMES-FR-DONE" >> "$LOG"
