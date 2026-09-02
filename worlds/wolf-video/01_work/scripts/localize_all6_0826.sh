#!/usr/bin/env bash
# 2026-08-26 all-six CONNECT localize (one AE session — AE startup is the
# fragile step, pay it once). Renders are a SEPARATE script so the fit reports
# and a pill test-render can be checked before committing ~13 h of rendering.
set -u
ROOT="C:/Users/ThomasCortebeeck/wolf-video"
cd "$ROOT" || exit 1
LOG="$ROOT/01_work/localize_all6_0826.log"

say() { echo "[$(date +%H:%M:%S)] $*" | tee -a "$LOG"; }

ensure_watchdog() {
  local wd now then_
  wd=$(tail -1 "$ROOT/01_work/purge_watchdog.ps.log" 2>/dev/null \
       | grep -oE '[0-9]{2}:[0-9]{2}:[0-9]{2}' | tail -1)
  if [ -n "$wd" ]; then
    now=$(date +%s); then_=$(date -d "$wd" +%s 2>/dev/null || echo "$now")
    [ $((now - then_)) -le 420 ] && return 0
  fi
  say "watchdog heartbeat stale or absent - restarting it"
  powershell -Command "Start-Process powershell -WindowStyle Hidden -ArgumentList '-File','$ROOT\\01_work\\scripts\\purge_watchdog.ps1'" >/dev/null 2>&1
}

say "===== ALL-6 LOCALIZE ====="
ensure_watchdog
bash "$ROOT/01_work/scripts/ae_start.sh" >> "$LOG" 2>&1 || { say "AE would not start - aborting"; exit 1; }

FAIL=0
for L in NL DE IT ES FR RU; do
  if ! python "$ROOT/01_work/scripts/check_fonts.py" "$L" WLCONNECT >> "$LOG" 2>&1; then
    say "$L FONT GATE FAILED - skipping localize"
    FAIL=1
    continue
  fi
  say "===== LOCALIZE $L ====="
  if python "$ROOT/01_work/scripts/run_localize.py" "$L" WLCONNECT > "$ROOT/01_work/localize_${L}_0826.log" 2>&1; then
    say "$L localize done"
  else
    say "$L LOCALIZE FAILED - see 01_work/localize_${L}_0826.log"
    FAIL=1
  fi
done
say "ALL6-LOCALIZE-DONE fail=$FAIL"
exit "$FAIL"
