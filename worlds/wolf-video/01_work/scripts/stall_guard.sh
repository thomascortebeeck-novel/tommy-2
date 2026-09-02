#!/usr/bin/env bash
# stall_guard.sh - kill a HUNG aerender so the overnight driver can move on.
#
# finish_connect.py calls aerender with no timeout, so one wedged render would
# block every remaining comp for the rest of the night. This project has seen
# exactly that: 2 AfterFX.com idle at ~0 CPU with AdobeCrashReport up, the m4v
# mtime frozen, and no DONE/FAIL line ever printed - a silent log is NOT progress.
#
# Liveness is judged the way CLAUDE.md says to judge it:
#   * NOT by aerender.exe CPU - that is only a launcher; AfterFX.com does the work
#   * NOT by a quiet log - a hang prints nothing at all
#   * by the in-flight .m4v GROWING, sampled twice, minutes apart
#
# Killing mid-render leaves a partial file, which is fine: the driver deletes the
# target before every render and its brightness sweep fails anything black, so a
# killed comp simply comes round again next round.
set -u
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
LOG="$ROOT/01_work/stall_guard.log"
DRIVER_LOG="$ROOT/01_work/finish_connect.log"
STALL_MIN=25          # no m4v growth for this long => hung

say() { echo "[$(date +%H:%M:%S)] $*" >> "$LOG"; }

m4v_bytes() {
  find "$ROOT/02_renders" -name '*.m4v' -printf '%s\n' 2>/dev/null | sort -nr | head -1
}

: > "$LOG"
say "stall guard up (stall threshold ${STALL_MIN} min)"
last_size="-1"
unchanged=0

while true; do
  sleep 300                                   # 5 min between samples
  # nothing to guard if the driver has finished
  if ! powershell -NoProfile -Command "@(Get-Process python -EA SilentlyContinue).Count" | grep -qv '^0'; then
    :
  fi
  n_aer="$(powershell -NoProfile -Command "@(Get-Process aerender -EA SilentlyContinue).Count" | tr -d '\r')"
  if [ "${n_aer:-0}" = "0" ]; then
    unchanged=0
    last_size="-1"
    continue
  fi
  size="$(m4v_bytes)"
  size="${size:-0}"
  if [ "$size" = "$last_size" ]; then
    unchanged=$((unchanged + 5))
  else
    unchanged=0
    last_size="$size"
  fi
  if [ "$unchanged" -ge "$STALL_MIN" ]; then
    say "in-flight m4v frozen at ${size} bytes for ${unchanged} min - killing the render"
    tail -2 "$DRIVER_LOG" >> "$LOG" 2>/dev/null
    powershell -NoProfile -Command "
      foreach(\$n in 'aerender','AfterFX.com','AdobeCrashReport'){
        Get-Process \$n -EA SilentlyContinue | Stop-Process -Force -EA SilentlyContinue }" >/dev/null 2>&1
    find "$ROOT/02_renders" -name '*.m4v' -delete 2>/dev/null
    unchanged=0
    last_size="-1"
    say "killed; the driver will re-queue this comp on its next round"
  fi
done
