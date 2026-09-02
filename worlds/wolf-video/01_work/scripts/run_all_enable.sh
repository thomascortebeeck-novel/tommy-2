#!/usr/bin/env bash
# run_all_enable.sh LANG... -- chain WL ENABLE languages end to end, unattended.
#
# Holds the Adobe-temp purge watchdog open for the WHOLE batch. It does not fix
# Error 6662, but it is what KEEPS the disk headroom that does matter:
# %LOCALAPPDATA%\Temp\Adobe grows unbounded during a 31-comp run, and dropping
# it once took this disk from 44 GB free to 109 MB in ~45 minutes.
#
# One language at a time on purpose: localize spawns an AE instance, and a third
# AE-family process beside two aerenders reliably produces failures.
set -u
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
S="$ROOT/01_work/scripts"
LANGS=("$@"); [ ${#LANGS[@]} -eq 0 ] && LANGS=(FR NL IT DE)
PAR="${PAR:-2}"

(
  while true; do
    powershell -NoProfile -Command "\$p=\"\$env:LOCALAPPDATA\Temp\Adobe\"; if (Test-Path \$p) { \$s=(Get-ChildItem \$p -Recurse -File -ErrorAction SilentlyContinue | Measure-Object Length -Sum).Sum; if (\$s -gt 3GB) { Get-ChildItem \$p -Recurse -File -ErrorAction SilentlyContinue | Remove-Item -Force -ErrorAction SilentlyContinue } }" >/dev/null 2>&1
    sleep 20
  done
) & WD=$!
trap 'kill $WD 2>/dev/null' EXIT
echo "[$(date +%H:%M:%S)] purge watchdog pid $WD"

for L in "${LANGS[@]}"; do
  echo "=================================================================="
  echo "[$(date +%H:%M:%S)] === $L ==="
  df -h /c | tail -1
  if bash "$S/run_language_enable.sh" "$L" "$PAR"; then
    echo "[$(date +%H:%M:%S)] $L COMPLETE"
  else
    echo "[$(date +%H:%M:%S)] $L FAILED - continuing with the next language"
  fi
done

echo "=================================================================="
echo "[$(date +%H:%M:%S)] batch finished; independent re-verify:"
for L in "${LANGS[@]}"; do
  printf '  %s: ' "$L"
  if bash "$S/verify_renders_enable.sh" "$L" >/dev/null 2>&1; then echo "CLEAN"; else echo "NOT CLEAN"; fi
done
echo "ALL-LANGUAGES-FINISHED"
