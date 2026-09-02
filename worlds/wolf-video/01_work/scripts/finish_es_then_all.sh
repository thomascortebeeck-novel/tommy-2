#!/usr/bin/env bash
# finish_es_then_all.sh -- wait for the running ES batch to drain, verify it
# (re-rendering failures until clean), then run FR NL IT DE RU end to end.
#
# Chained rather than parallel on purpose: localizing spawns a THIRD After
# Effects instance and over-subscribing aerender reliably produces failures.
set -u
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"

say() { echo "[$(date +%H:%M:%S)] chain: $*"; }

# --- 1. wait for the current batch to finish -------------------------------
# Idle = no aerender.exe and no AfterFX.com, seen twice in a row (a batch is
# briefly processless between comps).
idle=0
while [ "$idle" -lt 2 ]; do
  n=$(powershell -NoProfile -Command "@(Get-Process aerender,AfterFX.com,xargs -ErrorAction SilentlyContinue).Count" 2>/dev/null | tr -d '\r')
  case "$n" in ''|*[!0-9]*) n=1 ;; esac
  if [ "$n" -eq 0 ]; then idle=$((idle+1)); else idle=0; fi
  sleep 30
done
say "ES batch drained"

# --- 2. finish ES: verify, re-render failures until the sweep is clean ------
(
  while true; do
    powershell -NoProfile -Command "\$p=\"\$env:LOCALAPPDATA\Temp\Adobe\"; if (Test-Path \$p) { \$s=(Get-ChildItem \$p -Recurse -File -ErrorAction SilentlyContinue | Measure-Object Length -Sum).Sum; if (\$s -gt 3GB) { Get-ChildItem \$p -Recurse -File -ErrorAction SilentlyContinue | Remove-Item -Force -ErrorAction SilentlyContinue } }" >/dev/null 2>&1
    sleep 20
  done
) & WD=$!

say "verifying ES"
if SKIP_LOCALIZE=1 bash "$ROOT/01_work/scripts/run_language.sh" ES 2; then
  say "ES CLEAN"
else
  say "ES still failing after its rounds - stopping before the other languages"
  kill $WD 2>/dev/null
  exit 1
fi
kill $WD 2>/dev/null

# --- 3. the rest -----------------------------------------------------------
say "starting FR NL IT DE RU"
bash "$ROOT/01_work/scripts/run_all_languages.sh" FR NL IT DE RU
