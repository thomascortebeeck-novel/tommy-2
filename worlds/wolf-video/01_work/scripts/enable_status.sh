#!/usr/bin/env bash
# enable_status.sh -- one-screen state of the WL ENABLE batch.
# Kept terse on purpose: this gets polled repeatedly during a long unattended
# run, so it prints counts and health signals rather than logs.
set -u
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
. "$(dirname "$0")/wl_enable_tools.sh"

printf 'renders: '
for L in ES FR NL IT DE RU; do
  n=$(find "$ROOT/02_renders/$L/WL_ENABLE" -name '*.mp4' 2>/dev/null | wc -l)
  printf '%s=%s/31  ' "$L" "$n"
done
echo

printf 'localized aeps: '
for L in ES FR NL IT DE RU; do
  f="$ROOT/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Enable pillar folder/${L}_WL_AMF_2026_360 Tree_Enable pillar.aep"
  [ -f "$f" ] && printf '%s ' "$L"
done
echo

# A silent log is NOT progress: check that the in-flight .m4v files are still
# growing and that AfterFX.com is burning CPU. Frozen both = hung batch.
echo "procs: $(powershell -NoProfile -Command "(Get-Process aerender,'AfterFX.com',AfterFX -EA SilentlyContinue | Measure-Object).Count" 2>/dev/null | tr -d '\r')  (2 aerender + 2 AfterFX.com = healthy render, 1 AfterFX = localize)"
find "$ROOT/02_renders" -name '*.m4v' -printf 'in-flight: %s bytes  %TH:%TM  %f\n' 2>/dev/null | cut -c1-95
df -h /c | tail -1
powershell -NoProfile -Command "\$p=\"\$env:LOCALAPPDATA\Temp\Adobe\"; if(Test-Path \$p){'adobe temp: {0:N1} GB' -f ((Get-ChildItem \$p -Recurse -File -EA SilentlyContinue|Measure-Object Length -Sum).Sum/1GB)}" 2>/dev/null | tr -d '\r'
