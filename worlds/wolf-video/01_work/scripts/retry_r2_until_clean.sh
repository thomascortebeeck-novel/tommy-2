#!/usr/bin/env bash
# retry_r2_until_clean.sh LANG [LANG...] -- re-render the ENABLE round-2 rejects
# for each language at PAR=1, looping until nothing fails or MAXR rounds.
#
# The work list is REGENERATED from the previous round's own output every time
# (never hand-maintained): on 2026-08-25 a stale rerender_{LANG}.txt re-rendered
# TWELVE good comps to fix one black one.
#
# A BLACK render leaves a full-size mp4 behind, so each round deletes its
# rejects before re-queueing -- otherwise a skip check reads black as done.
set -u
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
MAXR="${MAXR:-4}"
LOG="$ROOT/01_work/r2_retry.log"

ts() { date '+%H:%M:%S'; }

ensure_watchdog() {
  local last
  local age
  last=$(tail -1 "$ROOT/01_work/purge_watchdog.ps.log" 2>/dev/null \
         | grep -oE '[0-9]{2}:[0-9]{2}:[0-9]{2}' | head -1)
  if [ -n "${last:-}" ]; then
    age=$(( $(date +%s) - $(date -d "$last" +%s 2>/dev/null || echo 0) ))
  else
    age=99999
  fi
  # silence means dead, and a dead watchdog eats ~0.6 GB/min of Adobe temp
  if [ "$age" -gt 420 ] || [ "$age" -lt 0 ]; then
    echo "[$(ts)] watchdog stale (${age}s) - relaunching" >> "$LOG"
    powershell -NoProfile -Command \
      "Start-Process powershell -WindowStyle Hidden -ArgumentList '-File','$ROOT\\01_work\\scripts\\purge_watchdog.ps1'" \
      >/dev/null 2>&1
  fi
}

# never start beside a live render: a 2nd AE instance reliably causes failures
running=$(powershell -NoProfile -Command "@(Get-Process aerender -EA SilentlyContinue).Count" | tr -d '\r')
if [ "${running:-0}" != "0" ]; then
  echo "ABORT - aerender already running ($running)"; exit 1
fi

echo "[$(ts)] === retry pass start ===" >> "$LOG"

for L in "$@"; do
  src="$ROOT/01_work/rerender_${L}_ENABLE_retry.txt"
  dst="$ROOT/01_work/rerender_${L}_ENABLE.txt"
  [ -f "$src" ] || { echo "[$(ts)] $L: nothing to retry" >> "$LOG"; continue; }
  cp "$src" "$dst"

  for r in $(seq 1 "$MAXR"); do
    n=$(grep -cvE '^[[:space:]]*(#|$)' "$dst"); n=${n:-0}
    [ "$n" -eq 0 ] && { echo "[$(ts)] $L: clean after round $((r-1))" >> "$LOG"; break; }
    ensure_watchdog
    echo "[$(ts)] ----- $L round $r : $n comp(s) -----" >> "$LOG"

    out="$ROOT/01_work/r2_retry_${L}_r${r}.out"
    bash "$ROOT/01_work/scripts/rerender_enable.sh" "$L" 1 > "$out" 2>&1
    grep -E '^(DONE|FAIL|BLACK) ' "$out" >> "$LOG"

    # delete this round's rejects, then rebuild the list from this round's output
    grep -E '^(FAIL|BLACK) ' "$out" \
      | sed -E 's/^(FAIL|BLACK)[[:space:]]+//; s/ \(.*$//' \
      | while IFS= read -r comp; do
          find "$ROOT/02_renders/$L" -name "${comp}.mp4" -delete 2>/dev/null
        done

    grep -E '^(FAIL|BLACK) ' "$out" \
      | sed -E 's/^(FAIL|BLACK)[[:space:]]+//; s/ \(.*$//' \
      | sed -E 's/^.*HOME-ENABLE-[^_]*_//' \
      | sed -E 's/_([0-9]+)$/|\1/' \
      | sort -u > "$dst"
  done

  left=$(grep -cvE '^[[:space:]]*(#|$)' "$dst"); left=${left:-0}
  if [ "$left" -gt 0 ]; then
    echo "[$(ts)] $L: STILL FAILING after $MAXR rounds:" >> "$LOG"
    sed -E 's/^/[$(ts)]   /' "$dst" >> "$LOG"
  fi
done

echo "[$(ts)] === retry pass complete ===" >> "$LOG"
