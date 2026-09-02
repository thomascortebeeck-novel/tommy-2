#!/usr/bin/env bash
# resume_when_ae_ok.sh [LANG...] -- park until After Effects can actually start,
# then run the remaining ENABLE languages end to end.
#
# Context: after ES completed, AE began wedging on EVERY launch (no window,
# ~2 s CPU) and stopped even reaching plugin initialisation. The suspected cause
# is an orphaned elevated consent.exe (a UAC prompt that cannot be dismissed or
# killed from a non-elevated process). Dismissing that prompt - or a reboot -
# clears it.
#
# Rather than leave the batch dead until someone notices, poll: retry AE every
# 10 minutes and, the moment it comes up with a real window, carry on
# automatically. Costs nothing while it waits.
set -u
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
S="$ROOT/01_work/scripts"
LANGS=("$@"); [ ${#LANGS[@]} -eq 0 ] && LANGS=(FR NL IT DE)

for attempt in $(seq 1 144); do          # up to ~24 h
  if bash "$S/ae_start.sh" 1 >/dev/null 2>&1; then
    echo "[$(date +%H:%M:%S)] After Effects is up (attempt $attempt) - resuming ${LANGS[*]}"
    powershell -NoProfile -Command "Get-Process AfterFX -EA SilentlyContinue | Stop-Process -Force -EA SilentlyContinue" >/dev/null 2>&1
    sleep 5
    bash "$S/run_all_enable.sh" "${LANGS[@]}"
    echo "RESUME-CHAIN-FINISHED"
    exit 0
  fi
  echo "[$(date +%H:%M:%S)] AE still wedged (attempt $attempt) - retrying in 10 min"
  sleep 600
done

echo "AE never recovered after ~24 h - needs a human (dismiss the UAC prompt, or reboot)"
exit 1
