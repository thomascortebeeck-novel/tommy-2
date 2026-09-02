#!/usr/bin/env bash
# Overnight chain: wait for the ES render already in flight, finish ES
# (verify + re-render rounds), then run FR NL IT DE end to end.
#
# RU is deliberately excluded: its Cyrillic must be set in Open Sans (brand
# rule) and that font is not installed on this machine yet, so localizing RU now
# would silently substitute a face and waste a full pass.
#
# Waits for genuine idle - two consecutive zero counts of the AE render family -
# because a single sample can catch the gap between two comps.
set -u
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
S="$ROOT/01_work/scripts"

count_ae() {
  powershell -NoProfile -Command \
    "(Get-Process aerender,'AfterFX.com',AfterFX -ErrorAction SilentlyContinue | Measure-Object).Count" 2>/dev/null | tr -d '\r'
}

echo "[$(date +%H:%M:%S)] waiting for the ES render to finish..."
zero=0
for _i in $(seq 1 720); do          # up to ~6 h
  n=$(count_ae); n=${n:-0}
  if [ "$n" = "0" ]; then zero=$((zero+1)); else zero=0; fi
  [ "$zero" -ge 2 ] && break
  sleep 30
done
echo "[$(date +%H:%M:%S)] render family idle - finishing ES"

SKIP_LOCALIZE=1 bash "$S/run_language_enable.sh" ES 2 || \
  echo "[$(date +%H:%M:%S)] ES did not come clean - see verify_ES_ENABLE.log"

echo "[$(date +%H:%M:%S)] starting FR NL IT DE"
bash "$S/run_all_enable.sh" FR NL IT DE
echo "CHAIN-FINISHED"
