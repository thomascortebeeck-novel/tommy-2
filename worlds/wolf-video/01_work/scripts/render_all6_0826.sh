#!/usr/bin/env bash
# 2026-08-26 all-six CONNECT render: ES FR RU are SUBSET re-renders (only the
# comps whose content changed in this wave — lists in 01_work/subset_{L}_0826.txt,
# "Tool Name|N" per line); NL DE IT render all 31. Subsets run FIRST (fast wins,
# and the pill/counter fixes get real-frame verification early).
#
# PAR=1 THROUGHOUT: CONNECT 4K renders are PAR=1 on this machine, full stop.
#
# Verify: full languages use verify_renders.sh as-is. Subset languages tolerate
# STALE on comps OUTSIDE the subset — the re-localize rewrote the whole aep, so
# every untouched comp's mp4 is older than the aep BY DESIGN; its content is
# unchanged (fit-report diff checked before launch). BLACK/MISSING/UNREADABLE
# anywhere is still a failure.
set -u
ROOT="C:/Users/ThomasCortebeeck/wolf-video"
cd "$ROOT" || exit 1
LOG="$ROOT/01_work/render_all6_0826.log"

say() { echo "[$(date +%H:%M:%S)] $*" | tee -a "$LOG"; }

ensure_watchdog() {
  local wd now then_
  wd=$(tail -1 "$ROOT/01_work/purge_watchdog.ps.log" 2>/dev/null \
       | grep -oE '[0-9]{2}:[0-9]{2}:[0-9]{2}' | tail -1)
  if [ -n "$wd" ]; then
    now=$(date +%s); then_=$(date -d "$wd" +%s 2>/dev/null || echo "$now")
    [ $((now - then_)) -le 420 ] && return 0
  fi
  say "watchdog heartbeat stale or absent - restarting it"
  powershell -Command "Start-Process powershell -WindowStyle Hidden -ArgumentList '-File','$ROOT\\01_work\\scripts\\purge_watchdog.ps1'" >/dev/null 2>&1
}

drop_rejects() {
  local lang="$1" tool n f
  while IFS='|' read -r tool n; do
    [ -z "${tool:-}" ] && continue
    f="$ROOT/02_renders/$lang/WL_CONNECT/CONNECT_CAT+DATA_${tool}/${lang}_WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_${tool}_${n}.mp4"
    [ -f "$f" ] && rm -f "$f" && say "  dropped rejected $tool $n"
  done < "$ROOT/01_work/rerender_${lang}.txt"
}

# parse verify log -> rerender_{lang}.txt. Mode "full": every failure counts.
# Mode "subset": STALE lines for comps NOT in the subset file are tolerated.
write_rejects() {
  local lang="$1" vlog="$2" mode="$3"
  local out="$ROOT/01_work/rerender_${lang}.txt"
  local sub="$ROOT/01_work/subset_${lang}_0826.txt"
  local tolerated=0
  : > "$out"
  while IFS= read -r line; do
    [ -z "$line" ] && continue
    local kind item
    kind=$(echo "$line" | grep -oE '^(BLACK|MISSING|STALE|UNREADABLE)')
    [ -z "$kind" ] && continue
    item=$(echo "$line" | sed -E 's/^(BLACK|MISSING|STALE|UNREADABLE)[[:space:]]+//; s/ \(.*$//' \
           | sed -E 's/_([0-9]+)$/|\1/')
    if [ "$mode" = "subset" ] && [ "$kind" = "STALE" ] && ! grep -qxF "$item" "$sub" 2>/dev/null; then
      tolerated=$((tolerated + 1))
      continue
    fi
    echo "$item" >> "$out"
  done < <(grep -E '^(BLACK|MISSING|STALE|UNREADABLE)' "$vlog" 2>/dev/null)
  sort -u -o "$out" "$out"
  [ "$tolerated" -gt 0 ] && say "  ($lang: tolerated $tolerated STALE outside subset - content unchanged)"
  grep -c . "$out"
}

verify_loop() {
  local lang="$1" mode="$2"
  local vlog="$ROOT/01_work/verify_${lang}_0826.log"
  local rc n round
  for round in 1 2 3 4; do
    bash "$ROOT/01_work/scripts/verify_renders.sh" "$lang" > "$vlog" 2>&1
    rc=$?
    tail -1 "$vlog" | tee -a "$LOG"
    n=$(write_rejects "$lang" "$vlog" "$mode")
    if [ "$rc" -eq 0 ] || { [ "$mode" = "subset" ] && [ "$n" -eq 0 ]; }; then
      say "$lang VERIFIED CLEAN for this wave (round $round, mode=$mode)"
      return 0
    fi
    if [ "$n" -eq 0 ]; then
      say "$lang failed verify with NO parseable rejects - needs a human ($vlog)"
      return 1
    fi
    say "$lang round $round: $n reject(s): $(tr '\n' ' ' < "$ROOT/01_work/rerender_${lang}.txt")"
    drop_rejects "$lang"
    ensure_watchdog
    bash "$ROOT/01_work/scripts/rerender_wl.sh" "$lang" 1 >> "$LOG" 2>&1
  done
  say "$lang still not clean after 4 rounds"
  return 1
}

if powershell -Command "@(Get-Process AfterFX -EA SilentlyContinue).Count" | grep -qv '^0'; then
  say "AfterFX GUI still running - close it before rendering"; exit 1
fi

RC=0

# ---- subset languages first ----
for L in ES FR RU; do
  SUB="$ROOT/01_work/subset_${L}_0826.txt"
  if [ ! -s "$SUB" ]; then say "$L: no subset file - SKIPPING"; continue; fi
  say "===== SUBSET RENDER $L (PAR=1): $(tr '\n' ' ' < "$SUB") ====="
  find "$ROOT/02_renders/$L/WL_CONNECT" -name '*.m4v' -delete 2>/dev/null
  cp "$SUB" "$ROOT/01_work/rerender_${L}.txt"
  drop_rejects "$L"
  ensure_watchdog
  bash "$ROOT/01_work/scripts/rerender_wl.sh" "$L" 1 >> "$LOG" 2>&1
  say "$L subset render pass done"
  verify_loop "$L" subset || RC=1
done

# ---- full languages ----
for L in NL DE IT; do
  say "===== RENDER $L (PAR=1, all 31) ====="
  find "$ROOT/02_renders/$L/WL_CONNECT" -name '*.m4v' -delete 2>/dev/null
  ensure_watchdog
  bash "$ROOT/01_work/scripts/render_wl.sh" "$L" 1 >> "$LOG" 2>&1
  say "$L render pass done"
  verify_loop "$L" full || RC=1
done

if [ "$RC" -eq 0 ]; then say "ALL6-RENDER-DONE clean"; else say "ALL6-RENDER-DONE with failures - read the log"; fi
exit "$RC"
