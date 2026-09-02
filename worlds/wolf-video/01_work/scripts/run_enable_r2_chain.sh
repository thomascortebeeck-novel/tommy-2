#!/usr/bin/env bash
# run_enable_r2_chain.sh -- render the ENABLE round-2 languages back to back at
# PAR=1, keeping the purge watchdog alive across the whole run.
#
# PAR=1 is not a preference: this machine cannot hold two AE commit bursts on
# these 4K comps, and the pagefile that backs them eats the disk (2026-08-25).
#
# The watchdog is restarted whenever its heartbeat goes stale rather than merely
# warned about - a warning nobody is awake to read protects nothing, and its
# silent death has twice taken free space to ~10 GB, which is inside the zone
# where renders start failing.
set -u
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
LOG="$ROOT/01_work/r2_chain.log"
WD="$ROOT/01_work/purge_watchdog.ps.log"

say() { echo "[$(date '+%H:%M:%S')] $*" | tee -a "$LOG"; }

watchdog_ok() {
  local last now age
  last=$(tail -1 "$WD" 2>/dev/null | grep -oE '[0-9]{2}:[0-9]{2}:[0-9]{2}' | head -1)
  [ -z "$last" ] && return 1
  now=$(date '+%s')
  last=$(date -d "$last" '+%s' 2>/dev/null) || return 1
  age=$(( now - last ))
  [ "$age" -lt 0 ] && age=$(( age + 86400 ))
  [ "$age" -lt 420 ]
}

ensure_watchdog() {
  if ! watchdog_ok; then
    say "watchdog heartbeat stale or missing - relaunching"
    powershell -NoProfile -Command \
      "Start-Process powershell -WindowStyle Hidden -ArgumentList '-File','$ROOT\\01_work\\scripts\\purge_watchdog.ps1'" \
      >/dev/null 2>&1
    sleep 5
  fi
}

say "=== ENABLE round-2 render chain, PAR=1 ==="
for L in "$@"; do
  n=$(grep -cvE '^\s*(#|$)' "$ROOT/01_work/rerender_${L}_ENABLE.txt" 2>/dev/null || echo 0)
  say "----- $L : $n comp(s) -----"
  ensure_watchdog
  bash "$ROOT/01_work/scripts/rerender_enable.sh" "$L" 1 >> "$LOG" 2>&1
  ensure_watchdog
  done_n=$(grep -c "^DONE" "$LOG" || true)
  say "$L finished (cumulative DONE lines: $done_n)"
done
say "=== chain complete ==="
