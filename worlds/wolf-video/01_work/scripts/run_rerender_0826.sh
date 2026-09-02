#!/usr/bin/env bash
# run_rerender_0826.sh - the 10 CONNECT comps left stale by the 04:13 counter/pill
# fixes, plus the IT Range Analyzer_6 wording fix. IT -> DE -> NL, SERIAL.
#
# PAR=1 is not a tuning choice. This machine cannot hold 2 x 16 GB of AE commit
# plus the pagefile that backs it plus this little free disk: at PAR=2 the RU run
# on 2026-08-25 expanded the pagefile ~20 GB, drove free disk 54 -> 0 twice, and
# froze both in-flight m4vs for 40 minutes. CONNECT 4K renders are PAR=1 here.
#
# Declare then assign, one per line: `local a="$1" b="${a}"` aborts under set -u
# because bash expands every word of the `local` command before assigning any of
# them, and that killed a whole chain launch on 2026-08-25.
set -u
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
LOG="$ROOT/01_work/rerender_chain_0826.log"
WDLOG="$ROOT/01_work/purge_watchdog.ps.log"

say() { echo "[$(date +%H:%M:%S)] $*" >> "$LOG"; }

# The watchdog does not merely need to be WARNED about - it needs restarting.
# It has died silently mid-render twice; 18 unwatched minutes took Adobe temp to
# 24.6 GB and free space to 10.8 GB, inside the zone where renders fail.
check_watchdog() {
  local last
  local now
  local age
  last="$(tail -1 "$WDLOG" 2>/dev/null | grep -oE '[0-9]{2}:[0-9]{2}:[0-9]{2}' | head -1)"
  if [ -z "$last" ]; then age=99999; else
    now="$(date +%s)"
    age=$(( now - $(date -d "$last" +%s 2>/dev/null || echo 0) ))
    [ "$age" -lt 0 ] && age=99999
  fi
  if [ "$age" -gt 420 ]; then
    say "watchdog stale (${age}s) - relaunching"
    powershell -NoProfile -Command "Start-Process powershell -WindowStyle Hidden -ArgumentList '-File','$ROOT\\01_work\\scripts\\purge_watchdog.ps1'" >/dev/null 2>&1
  fi
}

: > "$LOG"
say "start; free $(powershell -NoProfile -Command '[int]((Get-PSDrive C).Free/1MB)' | tr -d '\r')MB"

for L in IT DE NL; do
  check_watchdog
  say "===== $L ====="
  bash "$ROOT/01_work/scripts/rerender_wl.sh" "$L" 1 >> "$LOG" 2>&1
  say "----- $L done; free $(powershell -NoProfile -Command '[int]((Get-PSDrive C).Free/1MB)' | tr -d '\r')MB"
done

say "CHAIN-FINISHED"
