#!/usr/bin/env bash
# run_rest_enable.sh [LANG...] -- finish WL ENABLE unattended: get After Effects
# up, localize every remaining language in that ONE session, then render and
# verify them all.
#
# AE's launch is unreliable on this machine: it wedges before creating any
# window (~2 s CPU, no plugin log) on roughly half of all attempts, whatever the
# launch method - Start-Process, `cmd /c start`, and a genuine interactive
# desktop launch all fail the same way. It is not RAM, disk, network, prefs,
# cache, the Adobe service stack or a pending UAC prompt (all tested and ruled
# out). Since a successful launch is just a matter of persistence, grind on it -
# and, crucially, only pay that cost ONCE per batch by keeping the single AE
# session for every localize instead of restarting it per language.
set -u
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
S="$ROOT/01_work/scripts"
LANGS=("$@"); [ ${#LANGS[@]} -eq 0 ] && LANGS=(FR NL IT DE RU)

say() { echo "[$(date +%H:%M:%S)] $*"; }

say "phase 1: get After Effects up (up to 12 attempts)"
if ! bash "$S/ae_start.sh" 12; then
  say "ABORT - After Effects never started. Launch it by hand from the Start"
  say "menu, confirm a window appears, then run:"
  say "  bash 01_work/scripts/localize_all_enable.sh ${LANGS[*]}"
  say "  bash 01_work/scripts/render_all_enable.sh   ${LANGS[*]}"
  exit 1
fi

say "phase 2: localize ${LANGS[*]} in the one AE session"
bash "$S/localize_all_enable.sh" "${LANGS[@]}"

say "phase 3: render + verify"
bash "$S/render_all_enable.sh" "${LANGS[@]}"

say "done"
echo "REST-ENABLE-FINISHED"
