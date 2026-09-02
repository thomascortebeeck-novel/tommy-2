#!/usr/bin/env bash
# Gate A FR (2026-08-26): full renders of the remaining touched/commented comps.
# Serial (PAR=1 — hard rule for CONNECT 4K on this machine). Watchdog must be up.
# NOT rendered here: MA_1, RA_1/4/5/6 (already fresh) and MA_3 (held for Wolf's wording).
set -u
REPO="C:/Users/ThomasCortebeeck/wolf-video"
AER="/c/Program Files/Adobe/Adobe After Effects 2026/Support Files/aerender.exe"
PKG="$REPO/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package"
AEP="$PKG/FR_WL_AMF_2026_360 Tree_Connect pillar.aep"
LOG="$REPO/01_work/render_fr_gateA_0826.log"
: > "$LOG"

# stray partials from any earlier interruption
find "$REPO/02_renders/FR" -name '*.m4v' -delete 2>/dev/null

full() {
  TOOL="$1"
  TDIR="${TOOL%_*}"   # strip trailing _N for the folder name
  COMP="FR_WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_${TOOL}"
  DIR="$REPO/02_renders/FR/WL_CONNECT/CONNECT_CAT+DATA_${TDIR}"
  MP4="$DIR/${COMP}.mp4"
  echo "[$(date +%H:%M:%S)] START $COMP" >> "$LOG"
  "$AER" -project "$(cygpath -w "$AEP")" -comp "$COMP" \
    -RStemplate "Best Settings" -OMtemplate "H.264 - Match Render Settings - 15 Mbps" \
    -output "$(cygpath -w "$MP4")" >> "$LOG" 2>&1
  if [ -f "$MP4" ]; then
    echo "[$(date +%H:%M:%S)] DONE $TOOL" >> "$LOG"
  else
    echo "[$(date +%H:%M:%S)] FAIL $TOOL" >> "$LOG"
  fi
}

full "API Feed_2"
full "API Feed_3"
full "API Feed_4"
full "API Feed_5"
full "Market Analyzer_2"
full "Market Analyzer_4"
full "Market Analyzer_5"
full "Reco Tool_1"
full "Reco Tool_2"
full "Reco Tool_4"
full "TecDoc_1"
full "TecDoc_2"
full "TecDoc_4"
full "TecDoc_5"
echo "GATEA-FR-RENDER-DONE" >> "$LOG"
