#!/usr/bin/env bash
# purge_watchdog.sh -- keep %LOCALAPPDATA%\Temp\Adobe from filling the disk
# during a render batch. Run it ONCE, standalone, for the whole session.
#
# Why it matters more than it looks: AE writes temp faster than a 31-comp run
# consumes wall-clock, and on 2026-08-20 the disk went to zero mid-batch. At
# zero, Windows could not fork - `bash: fork: Resource temporarily unavailable`
# - so the render driver AND an earlier copy of this watchdog both died, and the
# comps in flight came out FAILED/BLACK. That looked like a fitting bug and was
# not one.
#
# Lessons baked in here:
#   * purge on BOTH signals - Adobe temp size and absolute free space. Watching
#     only the temp folder misses everything else eating the disk.
#   * poll every 10 s, not 20: a 4K comp can write several GB between polls.
#   * NEVER start this from the render driver. It used to be a child of it, so
#     killing the driver killed the watchdog exactly when it was needed most.
set -u
TEMP_LIMIT_GB="${TEMP_LIMIT_GB:-1.5}"   # purge Adobe temp above this
FREE_FLOOR_MB="${FREE_FLOOR_MB:-12000}" # force a purge below this much free

purge() {
  powershell -NoProfile -Command \
    "\$p=\"\$env:LOCALAPPDATA\Temp\Adobe\"; if (Test-Path \$p) { Get-ChildItem \$p -Recurse -File -ErrorAction SilentlyContinue | Remove-Item -Force -ErrorAction SilentlyContinue }" >/dev/null 2>&1
}

echo "[$(date +%H:%M:%S)] purge watchdog up (temp>${TEMP_LIMIT_GB}GB or free<${FREE_FLOOR_MB}MB)"
while true; do
  free=$(df -m /c 2>/dev/null | tail -1 | awk '{print $4}')
  gb=$(powershell -NoProfile -Command \
        "\$p=\"\$env:LOCALAPPDATA\Temp\Adobe\"; if (Test-Path \$p) { '{0:N2}' -f (((Get-ChildItem \$p -Recurse -File -ErrorAction SilentlyContinue | Measure-Object Length -Sum).Sum)/1GB) } else { '0' }" 2>/dev/null | tr -d '\r')

  if [ "${free:-999999}" -lt "$FREE_FLOOR_MB" ]; then
    echo "[$(date +%H:%M:%S)] free ${free}MB below floor - purging (adobe temp ${gb}GB)"
    purge
  elif awk "BEGIN{exit !(${gb:-0} > $TEMP_LIMIT_GB)}"; then
    echo "[$(date +%H:%M:%S)] adobe temp ${gb}GB - purging (free ${free}MB)"
    purge
  fi
  sleep 10
done
