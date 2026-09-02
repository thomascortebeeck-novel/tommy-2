#!/usr/bin/env bash
# render_pass4.sh LANG [LANG ...] -- render the comps edited in the 2026-08-30
# second apply pass, and verify ONLY those.
#
# Differs from render_rest_lowmem.sh in one way that matters: it renders and
# verifies 01_work/render4_{LANG}.txt, not the full edited manifest. The second
# apply pass re-saved every aep, so comps rendered and verified after the FIRST
# pass are now older than their project and any staleness check will re-queue
# them - RU Market Analyzer_2 alone is 95 minutes of render for a comp whose
# content did not change. Checked before scoping: the pass-2 edits are all
# top-level layers of their own comps, and the single precomp edit
# (Reco Tool_Benefits_EN, alignBullets) is used by one comp.
#
# Everything else is inherited: -mem_usage 20 40 because uncapped AE took
# 25.59 GB of commit and rendered fully black, PAR=1 because CONNECT 4K at 2
# parallel expands the pagefile until the disk hits zero.
set -u
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"
LOG="$ROOT/01_work/pass4_render.log"
say() { echo "[$(date +%H:%M:%S)] $*" >> "$LOG"; }

say "start: $*"
for L in "$@"; do
  say "===== $L ====="
  LIST="01_work/render4_${L}.txt"
  if [ ! -s "$LIST" ]; then say "$L: no render3 list, skipping"; continue; fi

  # never start on top of a live render: two AE families at once is what took
  # free commit to 1.15 GB
  while [ "$(powershell -NoProfile -Command '@(Get-Process aerender -EA SilentlyContinue).Count' | tr -d '\r')" != "0" ]; do
    sleep 60
  done
  find 02_renders -name '*.m4v' -delete 2>/dev/null

  cp "$LIST" "01_work/rerender_${L}.txt"
  say "$L: $(grep -c '|' "01_work/rerender_${L}.txt") comps"
  bash 01_work/scripts/rerender_wl_lowmem.sh "$L" 20 40 >> "$LOG" 2>&1

  vlog="$ROOT/01_work/verify_${L}_pass4.log"
  bash 01_work/scripts/verify_edited.sh "$L" "$ROOT/$LIST" > "$vlog" 2>&1
  rc=$?
  say "$L verify exit=$rc :: $(tail -1 "$vlog")"

  # re-queue only what the verifier rejected, derived from ITS log - never from
  # a hand-maintained list, which on 2026-08-25 was three days stale and
  # re-rendered twelve good comps to fix one
  if [ $rc -ne 0 ]; then
    for round in 1 2 3; do
      grep -E '^(BLACK|MISSING|STALE|UNREADABLE)' "$vlog" \
        | sed -E 's/^(BLACK|MISSING|STALE|UNREADABLE)[[:space:]]+//; s/ \(.*$//' \
        | sed -E 's/_([0-9]+)$/|\1/' | sort -u > "01_work/rerender_${L}.txt"
      k=$(grep -c '|' "01_work/rerender_${L}.txt" || echo 0)
      [ "$k" -gt 0 ] || break
      say "$L round $round: re-queueing $k"
      find 02_renders -name '*.m4v' -delete 2>/dev/null
      bash 01_work/scripts/rerender_wl_lowmem.sh "$L" 20 40 >> "$LOG" 2>&1
      bash 01_work/scripts/verify_edited.sh "$L" "$ROOT/$LIST" > "$vlog" 2>&1
      rc=$?
      say "$L verify exit=$rc :: $(tail -1 "$vlog")"
      [ $rc -eq 0 ] && break
    done
  fi
done
say "PASS4-FINISHED"
