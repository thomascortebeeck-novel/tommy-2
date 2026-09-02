#!/usr/bin/env bash
# Render + verify CONNECT languages after the 2026-08-24 feedback pass.
#
# Supersedes run_connect_all_0824.sh, which re-rendered a WEEK-OLD reject list.
# `verify_renders.sh` reports failures but never writes rerender_{LANG}.txt, so
# the 0824 chain kept feeding rerender_wl.sh a stale 12-comp list from
# 2026-08-18 - every "re-render the rejects" round redid a dozen good comps to
# fix one bad one, turning a ~10 min round into ~50 min. This version DERIVES
# the list from the verify output each round.
#
# New file rather than a patch: bash reads a script by byte offset, so editing
# one that is running makes the live instance resume mid-token.
set -u
ROOT="C:/Users/ThomasCortebeeck/wolf-video"
cd "$ROOT" || exit 1
LOG="$ROOT/01_work/connect_render_0825.log"
LANGS="${*:-ES FR RU}"

say() { echo "[$(date +%H:%M:%S)] $*" | tee -a "$LOG"; }

# "BLACK   Market Analyzer_2 (dark at: ...)" / "MISSING TecDoc_7" / "STALE ..."
#   -> "Market Analyzer|2"  (the Tool|N form rerender_wl.sh expects)
write_rejects() {
  local lang="$1" vlog="$2" out="$ROOT/01_work/rerender_${lang}.txt"
  grep -E '^(BLACK|MISSING|STALE)' "$vlog" 2>/dev/null \
    | sed -E 's/^(BLACK|MISSING|STALE)[[:space:]]+//; s/ \(.*$//' \
    | sed -E 's/_([0-9]+)$/|\1/' \
    | sort -u > "$out"
  wc -l < "$out"
}

say "closing After Effects before rendering"
taskkill //F //IM AfterFX.exe >/dev/null 2>&1
sleep 5

for L in $LANGS; do
  say "===== $L : render ====="
  find "$ROOT/02_renders" -name '*.m4v' -delete 2>/dev/null

  wd=$(tail -1 "$ROOT/01_work/purge_watchdog.ps.log" 2>/dev/null | grep -oE '[0-9]{2}:[0-9]{2}:[0-9]{2}' | tail -1)
  if [ -n "$wd" ]; then
    now=$(date +%s); then_=$(date -d "$wd" +%s 2>/dev/null || echo "$now")
    if [ $((now - then_)) -gt 420 ]; then
      say "watchdog heartbeat stale ($wd) - restarting"
      powershell -Command "Start-Process powershell -WindowStyle Hidden -ArgumentList '-File','$ROOT\\01_work\\scripts\\purge_watchdog.ps1'" >/dev/null 2>&1
    fi
  fi

  bash "$ROOT/01_work/scripts/render_wl.sh" "$L" 2 >> "$LOG" 2>&1
  say "$L render pass done"

  for round in 1 2 3 4; do
    VLOG="$ROOT/01_work/verify_${L}_0825.log"
    bash "$ROOT/01_work/scripts/verify_renders.sh" "$L" > "$VLOG" 2>&1
    rc=$?
    tail -1 "$VLOG" | tee -a "$LOG"
    if [ "$rc" -eq 0 ]; then say "$L VERIFIED CLEAN (round $round)"; break; fi

    n=$(write_rejects "$L" "$VLOG")
    say "$L verify failed (round $round) - re-rendering $n reject(s): $(tr '\n' ' ' < "$ROOT/01_work/rerender_${L}.txt")"
    if [ "$n" -eq 0 ]; then
      say "$L verify failed but produced no parseable rejects - stopping, needs a human"
      break
    fi
    bash "$ROOT/01_work/scripts/rerender_wl.sh" "$L" 2 >> "$LOG" 2>&1
  done
done

say "ALL-CONNECT-RENDERS-FINISHED"
