#!/usr/bin/env bash
# Resume after the session died mid-run: IT is already localized (aep intact,
# 17/31 rendered) so skip straight to its re-queue loop, then DE and RU in full.
set -u
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
(
  while true; do
    powershell -NoProfile -Command "\$p=\"\$env:LOCALAPPDATA\Temp\Adobe\"; if (Test-Path \$p) { \$s=(Get-ChildItem \$p -Recurse -File -ErrorAction SilentlyContinue | Measure-Object Length -Sum).Sum; if (\$s -gt 3GB) { Get-ChildItem \$p -Recurse -File -ErrorAction SilentlyContinue | Remove-Item -Force -ErrorAction SilentlyContinue } }" >/dev/null 2>&1
    sleep 20
  done
) & WD=$!
trap 'kill $WD 2>/dev/null' EXIT

echo "==================== IT (resume) ===================="
if SKIP_LOCALIZE=1 bash "$ROOT/01_work/scripts/run_language.sh" IT 2; then
  echo "==================== IT OK ===================="
else
  echo "==================== IT FAILED ===================="; kill $WD 2>/dev/null; exit 1
fi
kill $WD 2>/dev/null
bash "$ROOT/01_work/scripts/run_all_languages.sh" DE RU
