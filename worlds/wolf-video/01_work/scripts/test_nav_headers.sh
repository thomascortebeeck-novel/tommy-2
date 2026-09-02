#!/usr/bin/env bash
# test_nav_headers.sh [LANG ...] -- localize each language with the new totem
# nav-header translations, then render a SHORT segment of one header-heavy comp
# and pull a frame, so the header fit/wording can be checked before committing
# to a full 186-comp re-render.
#
# Renders to 01_work/navtest/ - the delivered MP4s in 02_renders are NOT touched.
set -u
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
LANGS=("$@"); [ ${#LANGS[@]} -eq 0 ] && LANGS=(ES FR NL IT DE RU)
OUT="$ROOT/01_work/navtest"; mkdir -p "$OUT"
AER="/c/Program Files/Adobe/Adobe After Effects 2026/Support Files/aerender.exe"

# Range Analyzer_1 carries the Light header AND the longest translations
# (ES "Analizador de gama de productos", DE "Sortimentsanalysator").
# Reco Tool_2 carries a Dark header with the other long string.
TESTS="Range_Analyzer:1:Light Reco_Tool:2:Dark"

(
  while true; do
    powershell -NoProfile -Command "\$p=\"\$env:LOCALAPPDATA\Temp\Adobe\"; if (Test-Path \$p) { \$s=(Get-ChildItem \$p -Recurse -File -ErrorAction SilentlyContinue | Measure-Object Length -Sum).Sum; if (\$s -gt 3GB) { Get-ChildItem \$p -Recurse -File -ErrorAction SilentlyContinue | Remove-Item -Force -ErrorAction SilentlyContinue } }" >/dev/null 2>&1
    sleep 20
  done
) & WD=$!
trap 'kill $WD 2>/dev/null' EXIT

for L in "${LANGS[@]}"; do
  echo "[$(date +%H:%M:%S)] $L: localize"
  PYTHONIOENCODING=utf-8 python "$ROOT/01_work/scripts/run_localize.py" "$L" WLCONNECT 2>&1 | tail -3
  AEP="$ROOT/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package/${L}_WL_AMF_2026_360 Tree_Connect pillar.aep"
  [ -f "$AEP" ] || { echo "$L: NO AEP - skipped"; continue; }

  for t in $TESTS; do
    tool="${t%%:*}"; rest="${t#*:}"; n="${rest%%:*}"; variant="${rest##*:}"
    tool="${tool//_/ }"
    comp="${L}_WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_${tool}_${n}"
    seg="$OUT/${L}_${tool// /}_${n}_${variant}.mp4"
    rm -f "$seg"
    # frames 120-130 = ~5s in, past the header's slide-in
    "$AER" -project "$AEP" -comp "$comp" -s 120 -e 130 \
      -RStemplate "Best Settings" \
      -OMtemplate "H.264 - Match Render Settings - 15 Mbps" \
      -output "$seg" > /dev/null 2>&1
    if [ -f "$seg" ]; then
      png="$OUT/${L}_${tool// /}_${n}_${variant}.png"
      ffmpeg -v error -y -i "$seg" -frames:v 1 -vf "crop=iw:ih/4:0:0,scale=540:-1" "$png" 2>/dev/null
      echo "  $L $tool.$n ($variant) -> $(basename "$png")"
    else
      echo "  $L $tool.$n ($variant) FAILED"
    fi
  done
done
kill $WD 2>/dev/null
echo "NAVTEST-FINISHED"
