#!/usr/bin/env bash
# run_all_languages.sh [LANG ...] -- localize + render + verify each language in
# turn (default FR NL IT DE RU), with the Adobe-temp purge watchdog running for
# the whole batch.
#
# The watchdog is NOT optional: %LOCALAPPDATA%\Temp\Adobe grows unbounded during
# a 31-comp run and once took the disk from 44 GB free to 109 MB, producing 0 kB
# stubs and black tails. See CLAUDE.md.
#
# Sequential by design - two aerender instances is the cap for the machine, and
# run_language.sh already uses both.
set -u
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
LANGS=("$@")
[ ${#LANGS[@]} -eq 0 ] && LANGS=(FR NL IT DE RU)

(
  while true; do
    powershell -NoProfile -Command "\$p=\"\$env:LOCALAPPDATA\Temp\Adobe\"; if (Test-Path \$p) { \$s=(Get-ChildItem \$p -Recurse -File -ErrorAction SilentlyContinue | Measure-Object Length -Sum).Sum; if (\$s -gt 3GB) { Get-ChildItem \$p -Recurse -File -ErrorAction SilentlyContinue | Remove-Item -Force -ErrorAction SilentlyContinue } }" >/dev/null 2>&1
    sleep 20
  done
) & WD=$!
trap 'kill $WD 2>/dev/null' EXIT

fail=0
for L in "${LANGS[@]}"; do
  echo "==================== $L ===================="
  df -h /c | tail -1
  if bash "$ROOT/01_work/scripts/run_language.sh" "$L" 2; then
    echo "==================== $L OK ===================="
  else
    echo "==================== $L FAILED ===================="
    fail=1
  fi
done

kill $WD 2>/dev/null
echo "ALL-LANGUAGES-FINISHED (fail=$fail)"
exit $fail
