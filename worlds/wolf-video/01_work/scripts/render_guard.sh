#!/usr/bin/env bash
# render_guard.sh LOGFILE [LABEL]
#
# Sits alongside an overnight render and protects it from the two failure modes
# that have each already cost this project a whole batch:
#
#   1. the purge watchdog dies silently, Adobe temp grows ~0.6 GB/min unnoticed,
#      free space falls into the zone where renders come back with black tails;
#   2. free space hits zero, Windows can no longer fork, and the render driver
#      AND the watchdog both die - taking the in-flight comps with them.
#
# A warning nobody is awake to read protects nothing, so this RESTARTS a stale
# watchdog rather than reporting it. It never touches the render itself.
set -u
LOG="${1:?usage: render_guard.sh LOGFILE [LABEL]}"
LABEL="${2:-render}"
# Terminator to wait for. Must be given when the log is APPENDED to across
# runs: grepping the whole file for a previous run's marker makes the guard
# exit instantly, leaving the render unprotected.
DONEMARK="${3:-RERENDER-FINISHED}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
WDLOG="$ROOT/01_work/purge_watchdog.ps.log"
WD="$ROOT/01_work/scripts/purge_watchdog.ps1"
GUARD="$ROOT/01_work/render_guard.log"

say() { echo "[$(date +%H:%M:%S)] $*" >> "$GUARD"; }

say "guard up for $LABEL (log=$LOG)"

while :; do
  # ---- finished? -------------------------------------------------------
  if tail -5 "$LOG" 2>/dev/null | grep -q "$DONEMARK"; then
    say "$LABEL FINISHED (done=$(grep -c '^DONE' "$LOG"))"
    break
  fi

  free=$(powershell -NoProfile -Command "[math]::Round((Get-PSDrive C).Free/1GB,1)" 2>/dev/null | tr -d '\r')
  ae=$(powershell -NoProfile -Command "@(Get-Process aerender -EA SilentlyContinue).Count" 2>/dev/null | tr -d '\r')

  # ---- watchdog alive? -------------------------------------------------
  # Silence means dead: the PS watchdog logs an 'ok:' heartbeat every ~5 min,
  # so a last line older than ~7 min is a corpse, not an idle process.
  wdline=$(tail -1 "$WDLOG" 2>/dev/null | grep -oE '[0-9]{2}:[0-9]{2}:[0-9]{2}' | head -1)
  stale=1
  if [ -n "$wdline" ]; then
    now=$(date +%s)
    wsec=$(date -d "$wdline" +%s 2>/dev/null || echo 0)
    # a heartbeat from just before midnight is not stale, it has wrapped
    [ "$wsec" -gt 0 ] && { d=$(( now - wsec )); [ $d -lt 0 ] && d=$(( d + 86400 )); [ $d -lt 420 ] && stale=0; }
  fi
  if [ "$stale" = "1" ]; then
    say "WATCHDOG STALE (last=${wdline:-none}) - restarting"
    powershell -NoProfile -Command "Start-Process powershell -WindowStyle Hidden -ArgumentList '-File','$WD'" >/dev/null 2>&1
  fi

  # ---- disk headroom ---------------------------------------------------
  # ~40 GB free has run 31/31 clean here; ~12 GB failed ~40% of the time.
  case "$free" in
    ''|*[!0-9.]*) : ;;
    *) if awk "BEGIN{exit !($free < 12)}"; then
         say "DISK CRITICAL ${free}GB aerender=$ae - purging hard"
         rm -rf "$LOCALAPPDATA/Temp/Adobe"/* 2>/dev/null
         find "$ROOT/02_renders" -name '*.m4v' -mmin +240 -delete 2>/dev/null
       elif awk "BEGIN{exit !($free < 18)}"; then
         say "disk low ${free}GB aerender=$ae done=$(grep -c '^DONE' "$LOG" 2>/dev/null)"
       fi ;;
  esac

  sleep 120
done
