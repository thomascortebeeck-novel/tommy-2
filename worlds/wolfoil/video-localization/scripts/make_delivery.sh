#!/bin/bash
# Build delivery/ — client naming convention, mirroring their Dropbox tree.
#
# Champion product displays use a LANGUAGE PREFIX in the client's own share
# ("EN_CH_E-PULSE MULTI E-ATF FLUID_12.mp4" inside "EN_CH_AMF 2026_Product
# display/EN_CH_E-PULSE MULTI E-ATF FLUID/"), so localized files follow with
# NL_/ES_/RU_. Wolf service-totem videos keep the master's comp name and take
# the same language prefix.
#
# SUPERSEDED by scripts/make_delivery.py, which builds the same tree from the
# batch manifest for any language and comp.  This one is the four hand-made
# pilots, hardcoded -- and its first act is `rm -rf delivery`, which would take
# the production tree with it.  Kept for reproducing the approved pilots only.
set -eu
V=/c/Users/ThomasCortebeeck/wolfoil/video-localization
OUT="$V/output"
DEL="$V/delivery"

if [ "${PILOT_OK:-}" != "1" ]; then
  echo "refusing: this wipes $DEL. Use scripts/make_delivery.py, or set PILOT_OK=1." >&2
  exit 1
fi

rm -rf "$DEL"
for L in NL ES RU; do
  d="$DEL/${L}_CH_AMF 2026_Product display/${L}_CH_E-PULSE MULTI E-ATF FLUID"
  mkdir -p "$d"
  cp "$OUT/CH_AMF_2026_Product Display_Motion graphics_E-PULSE MULTI E-ATF FLUID_${L}.mp4" \
     "$d/${L}_CH_E-PULSE MULTI E-ATF FLUID_12.mp4"
  cp "$V/ae-work/CH_e_pulse_${L}.aep" \
     "$d/${L}_CH_AMF_2026_Product Display_Motion graphics_e pulse.aep"
done

d="$DEL/NL_Wolf/CONNECT_CAT+DATA_API Feed"
mkdir -p "$d"
cp "$OUT/WL_AMF_2026_360 Tree_Connect pillar_NL.mp4" \
   "$d/NL_WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_API Feed_1.mp4"
cp "$V/ae-work/WL_Connect_pillar_NL.aep" \
   "$d/NL_WL_AMF_2026_360 Tree_Connect pillar.aep"

find "$DEL" -type f | sed "s|$DEL/||" | sort
echo "---"
du -sh "$DEL"
