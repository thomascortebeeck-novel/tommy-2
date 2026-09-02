#!/usr/bin/env bash
# Wait for the running DE/RU chain to drain, then finish IT's missing comps.
# IT was wrongly marked complete by the old verify_renders.sh (which globbed
# existing files instead of the expected set), so 14 comps were never rendered.
set -u
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
idle=0
while [ "$idle" -lt 2 ]; do
  n=$(powershell -NoProfile -Command "@(Get-Process aerender,AfterFX.com,AfterFX,xargs -ErrorAction SilentlyContinue).Count" 2>/dev/null | tr -d '\r')
  case "$n" in ''|*[!0-9]*) n=1 ;; esac
  if [ "$n" -eq 0 ]; then idle=$((idle+1)); else idle=0; fi
  sleep 30
done
echo "[$(date +%H:%M:%S)] chain drained - finishing IT"
(
  while true; do
    powershell -NoProfile -Command "\$p=\"\$env:LOCALAPPDATA\Temp\Adobe\"; if (Test-Path \$p) { \$s=(Get-ChildItem \$p -Recurse -File -ErrorAction SilentlyContinue | Measure-Object Length -Sum).Sum; if (\$s -gt 3GB) { Get-ChildItem \$p -Recurse -File -ErrorAction SilentlyContinue | Remove-Item -Force -ErrorAction SilentlyContinue } }" >/dev/null 2>&1
    sleep 20
  done
) & WD=$!
trap 'kill $WD 2>/dev/null' EXIT
SKIP_LOCALIZE=1 bash "$ROOT/01_work/scripts/run_language.sh" IT 2
