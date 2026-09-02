#!/bin/bash
# English round-trip: the check that catches SYSTEMATIC styling bugs.
#
# Per-video QC compares one language against another, so a defect that appears
# identically in every language is invisible to it -- which is exactly what
# happened when replacing a layer's text silently reset its colour and a white
# product name came back purple in NL, ES and RU alike.
#
# This pushes the ENGLISH copy back through the whole pipeline (workbook ->
# importer -> render) and compares the result with an English reference render.
# Nothing has been translated, so any difference is the pipeline damaging the
# master's styling.  Run it once per project after changing the importer, not
# once per video.
#
#   bash scripts/check_roundtrip.sh CH_e_pulse "EN_CH_E-PULSE MULTI E-ATF FLUID_12" \
#        renders/CH_EN_ref.mp4
set -u
V="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PROJ=${1:-CH_e_pulse}
COMP=${2:-"EN_CH_E-PULSE MULTI E-ATF FLUID_12"}
REF=${3:-"$V/renders/CH_EN_ref.mp4"}
AE="/c/Program Files/Adobe/Adobe After Effects 2026/Support Files/AfterFX.exe"
LANG_TAG=XX          # a language nobody ships, so no real output is disturbed

echo "=== building an identity workbook (English in the translation column)"
python "$V/scripts/make_workbook.py" --projects "$PROJ" --out workbooks-roundtrip "$LANG_TAG" | tail -2
python "$V/scripts/make_stress_translations.py" workbooks-roundtrip "$LANG_TAG" 1.0

echo "=== applying it back into the project"
python "$V/scripts/make_apply.py" workbooks-roundtrip "$LANG_TAG" "$PROJ" || exit 1
export AE_APPLY_FILE="$(cygpath -w "$V/ae-work/apply/${PROJ}_${LANG_TAG}.txt")"
export AE_APPLY_REPORT="$(cygpath -w "$V/ae-work/apply/${PROJ}_${LANG_TAG}_report.txt")"
"$AE" -m -noui -r "$(cygpath -w "$V/scripts/ae_apply_workbook.jsx")" >/dev/null 2>&1
grep -E "SUMMARY|FATAL" "$V/ae-work/apply/${PROJ}_${LANG_TAG}_report.txt"
[ -f "$V/ae-work/${PROJ}_${LANG_TAG}__fit.aep" ] || { echo "no __fit.aep"; exit 1; }
mv -f "$V/ae-work/${PROJ}_${LANG_TAG}__fit.aep" "$V/ae-work/${PROJ}_${LANG_TAG}.aep"

echo "=== rendering"
rm -rf "$LOCALAPPDATA/Temp/Adobe/After Effects" 2>/dev/null
rm -rf "$V/renders/rt_seq"; mkdir -p "$V/renders/rt_seq"
{
  echo "project|$V/ae-work/${PROJ}_${LANG_TAG}.aep"
  echo "comp|$COMP"
  echo "seq|$V/renders/rt_seq/f"
  echo "mode|full"
  grep -vE '^\s*#|^\s*$' "$V/scripts/proxies.txt" 2>/dev/null | while IFS='=' read -r n p; do
    echo "proxy|$n=$V/$p"
  done
} > "$V/ae-work/apply/_rt_render.txt"
export AE_RENDER_CONFIG="$(cygpath -w "$V/ae-work/apply/_rt_render.txt")"
export AE_RENDER_REPORT="$(cygpath -w "$V/renders/_rt_report.txt")"
"$AE" -m -noui -r "$(cygpath -w "$V/scripts/ae_render_comp.jsx")" >/dev/null 2>&1
n=$(ls "$V/renders/rt_seq" 2>/dev/null | wc -l)
echo "   frames: $n"
[ "$n" -gt 0 ] || { grep -E "MISSING AND USED|status" "$V/renders/_rt_report.txt"; exit 1; }

OUT="$V/output/roundtrip_${PROJ}.mp4"
mkdir -p "$V/output"
ffmpeg -v error -framerate 25 -i "$V/renders/rt_seq/f_%04d.tif" \
  -c:v libx264 -crf 14 -preset slow -x264-params aq-mode=3:aq-strength=1.0 \
  -vf "crop=trunc(iw/2)*2:trunc(ih/2)*2,scale=out_color_matrix=bt709:out_range=tv" \
  -pix_fmt yuv420p -color_primaries bt709 -color_trc bt709 -colorspace bt709 \
  -color_range tv -movflags +faststart -y "$OUT"
rm -rf "$V/renders/rt_seq"

echo "=== comparing with the English reference"
echo "    (no zones: EVERY pixel should match, text included)"
python "$V/scripts/qc_generic.py" --ref "$REF" --cand "$OUT" \
  --samples 10 --label "EN round-trip" --expect-identical
