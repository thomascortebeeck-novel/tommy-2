#!/usr/bin/env bash
# finish_enable_boundfix.sh [LANG...] -- re-localize the remaining ENABLE
# languages with the container-edge fix in ae_localize.jsx, gate each one on the
# containment audit, then render only the languages that pass.
#
# Why a re-localize at all: fitting is baked into the .aep at localize time, so
# a fitter fix reaches a language only by localizing it again. IT/DE/RU were
# localized before the fix and their old aeps are parked as
# {LANG}_prebound.aep.bak.
#
# The audit between the two phases is the point of this script. Rendering is
# ~2.5-4.5 h per language; check_containment.py costs a second and catches both
# failure directions - text still escaping its container, and a container that
# collapsed onto the EN ink (which would over-shrink every box instead).
# It is a pre-flight gate, NOT proof: only a rendered frame shows the card art.
#
# Needs AE already up with a real window (see ae_start.sh) and the purge
# watchdog running standalone.
set -u
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
S="$ROOT/01_work/scripts"
LANGS=("$@"); [ ${#LANGS[@]} -eq 0 ] && LANGS=(IT DE RU)

say() { echo "[$(date +%H:%M:%S)] $*"; }

say "phase 1: localize ${LANGS[*]} with the container-edge fix"
bash "$S/localize_all_enable.sh" "${LANGS[@]}"

good=()
for L in "${LANGS[@]}"; do
  AEP="$ROOT/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Enable pillar folder/${L}_WL_AMF_2026_360 Tree_Enable pillar.aep"
  if [ ! -f "$AEP" ]; then say "$L: no aep - skipping"; continue; fi
  say "$L: containment audit"
  if PYTHONIOENCODING=utf-8 python "$S/check_containment.py" "$L" WLENABLE; then
    good+=("$L")
  else
    say "$L: FAILS containment audit - NOT rendering (inspect the fit report)"
  fi
done

if [ ${#good[@]} -eq 0 ]; then
  say "nothing passed the audit - stopping before any render time is spent"
  echo "BOUNDFIX-FINISHED"
  exit 1
fi

say "phase 2: render + verify ${good[*]}"
bash "$S/render_all_enable.sh" "${good[@]}"
echo "BOUNDFIX-FINISHED"
