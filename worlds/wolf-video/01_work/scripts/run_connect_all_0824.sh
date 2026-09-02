#!/usr/bin/env bash
# Render + verify all six CONNECT languages after the 2026-08-24 feedback pass.
#
# Written as a NEW file on purpose: bash reads a script incrementally by byte
# offset, so patching one that is already running makes the live instance resume
# mid-token. Never edit this while it runs - copy it and edit the copy.
set -u
ROOT="C:/Users/ThomasCortebeeck/wolf-video"
cd "$ROOT" || exit 1
LOG="$ROOT/01_work/connect_render_0824.log"
LANGS="${*:-ES FR NL IT DE RU}"

say() { echo "[$(date +%H:%M:%S)] $*" | tee -a "$LOG"; }

# The GUI must be gone before aerender starts: three AE-family processes
# reliably produce failures on this machine.
say "closing After Effects before rendering"
taskkill //F //IM AfterFX.exe >/dev/null 2>&1
sleep 5

for L in $LANGS; do
  say "===== $L : render ====="

  # A killed aerender leaves partial .m4v files that look like progress.
  find "$ROOT/02_renders" -name '*.m4v' -delete 2>/dev/null

  # watchdog liveness: a warning nobody reads protects nothing, so RESTART it.
  wd=$(tail -1 "$ROOT/01_work/purge_watchdog.ps.log" 2>/dev/null | grep -oE '[0-9]{2}:[0-9]{2}:[0-9]{2}' | tail -1)
  if [ -n "$wd" ]; then
    now=$(date +%s); then_=$(date -d "$wd" +%s 2>/dev/null || echo "$now")
    if [ $((now - then_)) -gt 420 ]; then
      say "watchdog heartbeat is stale ($wd) - restarting it"
      powershell -Command "Start-Process powershell -WindowStyle Hidden -ArgumentList '-File','$ROOT\\01_work\\scripts\\purge_watchdog.ps1'" >/dev/null 2>&1
    fi
  fi

  bash "$ROOT/01_work/scripts/render_wl.sh" "$L" 2 >> "$LOG" 2>&1
  say "$L render pass done"

  # Finish by the VERIFIER's exit code, not by one render pass: 6662 black tails
  # are intermittent and converge on re-run.
  for round in 1 2 3 4; do
    bash "$ROOT/01_work/scripts/verify_renders.sh" "$L" > "$ROOT/01_work/verify_${L}_0824.log" 2>&1
    rc=$?
    tail -1 "$ROOT/01_work/verify_${L}_0824.log" | tee -a "$LOG"
    if [ "$rc" -eq 0 ]; then say "$L VERIFIED CLEAN (round $round)"; break; fi
    say "$L verify failed (round $round) - re-rendering the rejects"
    bash "$ROOT/01_work/scripts/rerender_wl.sh" "$L" 2 >> "$LOG" 2>&1
  done
done

say "ALL-CONNECT-RENDERS-FINISHED"
