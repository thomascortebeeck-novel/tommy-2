#!/usr/bin/env bash
# render_rest_lowmem.sh LANG [LANG ...] -- finish the round-2 renders with AE's
# memory capped, verifying only what this round edited.
#
# Replaces render_r2_rest.sh for the remainder of the night. Two differences,
# both learned the hard way on 2026-08-30:
#
#  1. `-mem_usage 20 40` (via rerender_wl_lowmem.sh). Uncapped, a single
#     AfterFX.com took 25.59 GB of commit against a 63.69 GB limit, free commit
#     fell to 2.27 GB, and every RU comp came back FULLY black - AE failing at
#     startup, not the intermittent Error 6662.
#  2. verify_edited.sh, not verify_renders.sh. The creation-mode verifier treats
#     "older than the aep" as STALE, which after a feedback save means every
#     comp the round correctly did NOT touch - it re-queued 23 innocent comps.
#
# Waits for the machine to be idle before each language, so two AE families
# never overlap. That overlap is what produced 1.15 GB of free commit earlier.
set -u
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"
LOG="$ROOT/01_work/rest_lowmem.log"
say() { echo "[$(date +%H:%M:%S)] $*" >> "$LOG"; }

say "start: $*"
for L in "$@"; do
  say "===== $L ====="
  if [ ! -s "01_work/edited_${L}.txt" ]; then say "$L: no edited manifest, skipping"; continue; fi

  # never start on top of a live render
  while [ "$(powershell -NoProfile -Command '@(Get-Process aerender -EA SilentlyContinue).Count' | tr -d '\r')" != "0" ]; do
    sleep 60
  done
  find 02_renders -name '*.m4v' -delete 2>/dev/null

  cp "01_work/edited_${L}.txt" "01_work/rerender_${L}.txt"
  say "$L: $(grep -c '|' "01_work/rerender_${L}.txt") comps"
  bash 01_work/scripts/rerender_wl_lowmem.sh "$L" 20 40 >> "$LOG" 2>&1

  vlog="$ROOT/01_work/verify_${L}_r2.log"
  bash 01_work/scripts/verify_edited.sh "$L" > "$vlog" 2>&1
  rc=$?
  say "$L verify exit=$rc :: $(tail -1 "$vlog")"

  # re-queue only what the verifier rejected, derived from ITS log
  if [ $rc -ne 0 ]; then
    for round in 1 2; do
      grep -E '^(BLACK|MISSING|STALE|UNREADABLE)' "$vlog" \
        | sed -E 's/^(BLACK|MISSING|STALE|UNREADABLE)[[:space:]]+//; s/ \(.*$//' \
        | sed -E 's/_([0-9]+)$/|\1/' | sort -u > "01_work/rerender_${L}.txt"
      k=$(grep -c '|' "01_work/rerender_${L}.txt" || echo 0)
      [ "$k" -gt 0 ] || break
      say "$L round $round: re-queueing $k"
      find 02_renders -name '*.m4v' -delete 2>/dev/null
      bash 01_work/scripts/rerender_wl_lowmem.sh "$L" 20 40 >> "$LOG" 2>&1
      bash 01_work/scripts/verify_edited.sh "$L" > "$vlog" 2>&1
      rc=$?
      say "$L verify exit=$rc :: $(tail -1 "$vlog")"
      [ $rc -eq 0 ] && break
    done
  fi
  say "===== $L FINAL exit=$rc ====="
done
say "REST-LOWMEM-FINISHED"
