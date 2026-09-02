#!/usr/bin/env bash
# wait_for_ae_then_finish.sh [LANG...] -- park until SOMEONE opens After Effects,
# then finish WL ENABLE: localize every remaining language in that one session,
# then render and verify them all.
#
# This script never launches AE and never kills it while waiting. That is the
# whole point. AE wedges before creating a window on roughly every launch that
# originates from this process tree (Start-Process, `cmd /c start`, and the
# computer-use launcher all behave the same), while a launch Thomas makes from
# the Start menu comes up in ~10 seconds. Rather than keep guessing at that
# difference, wait for a healthy instance and use it.
#
# Not RAM, disk, network, prefs, cache, the Adobe service stack or a pending UAC
# prompt - all tested and ruled out. aerender is unaffected throughout, which is
# why rendering never had this problem.
#
# So: open After Effects, leave it open, and this takes over by itself.
set -u
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
S="$ROOT/01_work/scripts"
LANGS=("$@"); [ ${#LANGS[@]} -eq 0 ] && LANGS=(FR NL IT DE RU)

say() { echo "[$(date +%H:%M:%S)] $*"; }

ae_windowed() {
  powershell -NoProfile -Command \
    "if ((Get-Process AfterFX -EA SilentlyContinue | Where-Object {\$_.MainWindowTitle -ne ''}).Count -gt 0) { exit 0 } else { exit 1 }"
}

say "waiting for After Effects to be opened (checking every 20 s, up to 12 h)..."
for _i in $(seq 1 2160); do
  if ae_windowed; then
    say "After Effects is up - taking over"
    break
  fi
  sleep 20
done

if ! ae_windowed; then
  say "gave up waiting - After Effects was never opened"
  exit 1
fi

# Give AE a moment to finish settling before scripting it.
sleep 20

say "phase 1: localize ${LANGS[*]} (~35 min each)"
bash "$S/localize_all_enable.sh" "${LANGS[@]}"

say "phase 2: render + verify (~2.5 h each)"
bash "$S/render_all_enable.sh" "${LANGS[@]}"

say "finished"
echo "ENABLE-FINISH-DONE"
