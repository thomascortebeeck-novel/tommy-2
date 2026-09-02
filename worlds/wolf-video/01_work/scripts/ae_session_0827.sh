#!/usr/bin/env bash
# ae_session_0827.sh - one AE session: correct the duplicated headline lines,
# then MEASURE every edited layer so the fitting defects are found before 103
# comps get rendered carrying them.
#
# Getting AE up is the fragile step on this machine, so pay it once per batch
# rather than once per task. Nothing here renders; aerender must be idle first
# because two AE-family processes competing for commit is what wedges this box.
set -u
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
AE="/c/Program Files/Adobe/Adobe After Effects 2026/Support Files/AfterFX.exe"
LOG="$ROOT/01_work/ae_session_0827.log"

say() { echo "[$(date +%H:%M:%S)] $*" | tee -a "$LOG"; }

run_jsx() {   # run_jsx <script-basename> <done-marker-path> <timeout-sec>
  local script
  local marker
  local limit
  script="$1"
  marker="$2"
  limit="$3"
  rm -f "$marker" "${marker%.done}"
  say "running $script"
  "$AE" -r "$(cygpath -w "$ROOT/01_work/scripts/$script")"
  local waited
  waited=0
  while [ ! -f "$marker" ] && [ "$waited" -lt "$limit" ]; do
    sleep 10
    waited=$((waited + 10))
  done
  if [ -f "$marker" ]; then
    say "$script finished in ${waited}s"
    cat "${marker%.done}" >> "$LOG"
  else
    say "$script TIMED OUT after ${limit}s - AE may be showing a dialog"
    return 1
  fi
}

: > "$LOG"
# never start while a render is live
for i in $(seq 1 120); do
  n="$(powershell -NoProfile -Command "@(Get-Process aerender -EA SilentlyContinue).Count" | tr -d '\r')"
  [ "${n:-0}" = "0" ] && break
  say "aerender still up ($n) - waiting"
  sleep 30
done

W="$ROOT/01_work"
run_jsx apply_de.jsx "$W/apply_de_out.txt.done" 900 || true
run_jsx apply_nl.jsx "$W/apply_nl_out.txt.done" 900 || true
run_jsx measure_de.jsx "$W/measure_de_out.txt.done" 900 || true
run_jsx measure_nl.jsx "$W/measure_nl_out.txt.done" 900 || true
run_jsx measure_it.jsx "$W/measure_it_out.txt.done" 900 || true
run_jsx measure_ru.jsx "$W/measure_ru_out.txt.done" 900 || true

say "AE session done"
