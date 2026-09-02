#!/usr/bin/env bash
# Pre-chain visual gate: render 5 short snippets (11 frames each) of the riskiest
# 0826 changes and extract the middle frame as PNG. Serial, PAR=1.
set -u
REPO="C:/Users/ThomasCortebeeck/wolf-video"
AER="/c/Program Files/Adobe/Adobe After Effects 2026/Support Files/aerender.exe"
PKG="$REPO/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package"
OUT="C:/Users/THOMAS~1/AppData/Local/Temp/claude/C--Users-ThomasCortebeeck-wolf-video/36c828a1-0b47-491f-93d5-8cfef4d2b483/scratchpad/testframes"
mkdir -p "$OUT"
LOG="$REPO/01_work/test_frames_0826.log"
: > "$LOG"

# ensure purge watchdog heartbeat is fresh
wd=$(tail -1 "$REPO/01_work/purge_watchdog.ps.log" 2>/dev/null | grep -oE '[0-9]{2}:[0-9]{2}:[0-9]{2}' || true)
now=$(date +%s)
wds=$(date -d "$wd" +%s 2>/dev/null || echo 0)
if [ $((now - wds)) -gt 420 ] || [ "$wds" = 0 ]; then
  powershell -Command "Start-Process powershell -WindowStyle Hidden -ArgumentList '-File','C:\\Users\\ThomasCortebeeck\\wolf-video\\01_work\\scripts\\purge_watchdog.ps1'" >> "$LOG" 2>&1
  echo "watchdog relaunched" >> "$LOG"
fi

render_one() {
  L="$1"; TOOL="$2"; S="$3"; E="$4"; TAG="$5"
  AEP="$PKG/${L}_WL_AMF_2026_360 Tree_Connect pillar.aep"
  COMP="${L}_WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_${TOOL}"
  M4V="$OUT/${TAG}.m4v"
  rm -f "$M4V" "$OUT/${TAG}.mp4" "$OUT/${TAG}.png"
  echo "[$(date +%H:%M:%S)] render $TAG ($COMP f$S-$E)" >> "$LOG"
  "$AER" -project "$(cygpath -w "$AEP")" -comp "$COMP" -s "$S" -e "$E" \
    -RStemplate "Best Settings" -OMtemplate "H.264 - Match Render Settings - 15 Mbps" \
    -output "$(cygpath -w "$M4V")" >> "$LOG" 2>&1
  SRC=""
  for c in "$M4V" "$OUT/${TAG}.mp4"; do [ -f "$c" ] && SRC="$c"; done
  if [ -n "$SRC" ]; then
    ffmpeg -y -i "$SRC" -vf "select=eq(n\,5)" -vframes 1 "$OUT/${TAG}.png" >> "$LOG" 2>&1
    echo "[$(date +%H:%M:%S)] $TAG done -> ${TAG}.png" >> "$LOG"
  else
    echo "[$(date +%H:%M:%S)] $TAG FAILED (no output)" >> "$LOG"
  fi
}

render_one DE "Reco Tool_2"      180 190 DE_RT2_pill
render_one ES "Reco Tool_2"      196 206 ES_RT2_pill
render_one RU "Reco Tool_2"      285 295 RU_RT2_pill
render_one NL "API Feed_3"       130 140 NL_AF3_bars
render_one DE "Range Analyzer_2" 426 436 DE_RA2_counter
echo "TESTFRAMES-DONE" >> "$LOG"
