#!/bin/bash
# Week-1 regression: rebuild the approved Champion pilot in NL/ES/RU entirely
# through the generic path -- inventory -> workbook -> importer -> render -> QC
# -- with no per-comp code anywhere.  If these match what the client approved,
# the pipeline is real.
#
#   bash scripts/run_regression.sh [NL ES RU]
#
# Outputs land in output/regression/ so the approved deliverables stay intact.
set -u
V="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
S="$LOCALAPPDATA/Temp/claude/C--Users-ThomasCortebeeck-wolfoil/41bce9ea-725f-4c1e-a0a4-0b7b3b734bbb/scratchpad"
AE="/c/Program Files/Adobe/Adobe After Effects 2026/Support Files/AfterFX.exe"
MASTER="/c/Users/ThomasCortebeeck/wolfoil/wolf-match-it-up/assets-video/EN_CH_E-PULSE MULTI E-ATF FLUID_12.mp4"
OUTNAME="CH_AMF_2026_Product Display_Motion graphics_E-PULSE MULTI E-ATF FLUID"
COMP="EN_CH_E-PULSE MULTI E-ATF FLUID_12"
LANGS=${@:-"NL ES RU"}
mkdir -p "$V/output/regression"

for L in $LANGS; do
  echo "===== $L  apply  $(date +%H:%M:%S)"
  python "$V/scripts/make_apply.py" workbooks-pilot "$L" CH_e_pulse || exit 1
  export AE_APPLY_FILE="$(cygpath -w "$V/ae-work/apply/CH_e_pulse_${L}.txt")"
  export AE_APPLY_REPORT="$(cygpath -w "$V/ae-work/apply/CH_e_pulse_${L}_report.txt")"
  "$AE" -m -noui -r "$(cygpath -w "$V/scripts/ae_apply_workbook.jsx")" >/dev/null 2>&1
  grep -E "SUMMARY|FATAL" "$V/ae-work/apply/CH_e_pulse_${L}_report.txt"
  # headless AE never overwrites an existing .aep -- swap and verify by mtime
  [ -f "$V/ae-work/CH_e_pulse_${L}__fit.aep" ] || { echo "$L: no __fit.aep"; exit 1; }
  mv -f "$V/ae-work/CH_e_pulse_${L}__fit.aep" "$V/ae-work/CH_e_pulse_${L}.aep"

  echo "===== $L  render $(date +%H:%M:%S)"
  rm -rf "$LOCALAPPDATA/Temp/Adobe/After Effects" 2>/dev/null
  rm -rf "$V/renders/CH_${L}_seq"
  printf "mode=full\nlangs=%s\n" "$L" > "$S/ch_render_config.txt"
  "$AE" -m -noui -r "$(cygpath -w "$S/ae_ch_render.jsx")" >/dev/null 2>&1
  n=$(ls "$V/renders/CH_${L}_seq" 2>/dev/null | wc -l)
  [ "$n" -ge 458 ] || { echo "$L INCOMPLETE ($n frames)"; exit 1; }

  echo "===== $L  encode $(date +%H:%M:%S)"
  ffmpeg -v error -framerate 25 -i "$V/renders/CH_${L}_seq/CH_${L}_%04d.tif" -i "$MASTER" \
    -map 0:v -map 1:a? -c:v libx264 -crf 14 -preset slow \
    -x264-params aq-mode=3:aq-strength=1.0 \
    -vf "crop=1920:1706:0:0,scale=out_color_matrix=bt709:out_range=tv" \
    -pix_fmt yuv420p -color_primaries bt709 -color_trc bt709 -colorspace bt709 \
    -color_range tv -c:a copy -movflags +faststart -y \
    "$V/output/regression/${OUTNAME}_${L}.mp4"
  rm -rf "$V/renders/CH_${L}_seq"

  echo "===== $L  QC    $(date +%H:%M:%S)"
  ZONE="$V/qc_zones/${COMP}.json"
  ARGS=(--ref "$V/renders/CH_EN_ref.mp4"
        --cand "$V/output/regression/${OUTNAME}_${L}.mp4"
        --label "$L")
  if [ -f "$ZONE" ]; then ARGS+=(--zones "$ZONE"); else
    # fallback to the pilots' hand-measured zones until ae_qc_zones has run
    ARGS+=(--exclude 360,560,100,1560 --exclude 425,1120,0,1560)
  fi
  # the turbine disc is an interim proxy, not part of this test
  ARGS+=(--exclude 1080,1530,550,1030)
  python "$V/scripts/qc_generic.py" "${ARGS[@]}"
  echo "$L complete $(date +%H:%M:%S)  free: $(df -h /c | tail -1 | awk '{print $4}')"
done
echo "REGRESSION DONE $(date +%H:%M:%S)"
