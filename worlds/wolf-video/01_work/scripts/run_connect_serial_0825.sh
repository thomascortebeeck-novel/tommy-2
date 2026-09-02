#!/usr/bin/env bash
# Finish FR (serially) then render RU. Third and final chain of the 2026-08-25 pass.
#
# WHY SERIAL FOR FR
# -----------------
# FR's TecDoc comps fail under 2-parallel and succeed alone. Evidence, not guesswork:
#   TecDoc_1  batch: FAIL x2      solo: clean, 2 min 05 s, silent log
#   TecDoc_2  batch: FAIL x2      solo: clean, 4 min 21 s, silent log, 21.6 MB
#   TecDoc_3  batch: 3935 kB twice - within a few KB across runs
# Error 6662 is frame-RANDOM; a comp that fails repeatedly and produces the SAME
# output size is losing to contention instead. The remedy is documented in
# CLAUDE.md for ES `Market Analyzer_2` and it is the same remedy here: render the
# heavy comp alone. Four more 2-parallel rounds would have cost ~40 min and
# changed nothing.
#
# RU still renders at 2-parallel: ES completed 31/31 that way and there is no
# evidence RU behaves like FR. If RU's verify comes back with a repeating comp,
# apply the same treatment rather than adding rounds.
set -u
ROOT="C:/Users/ThomasCortebeeck/wolf-video"
cd "$ROOT" || exit 1
LOG="$ROOT/01_work/connect_serial_0825.log"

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

# Count from an in-memory array, never `wc -l < file`: the previous chain
# reported an EMPTY count while writing an empty list, so every round called the
# re-renderer with nothing to do and the loop span four times over unchanged.
write_rejects() {
  # NB: `local a="$1" b="${a}"` does NOT work - bash expands every word of the
  # `local` command before assigning any of them, so ${a} is still unset and
  # `set -u` aborts the script. Declare, then assign.
  local lang="$1"
  local vlog="$2"
  local out="$ROOT/01_work/rerender_${lang}.txt"
  local rej=()
  while IFS= read -r line; do [ -n "$line" ] && rej+=("$line"); done < <(
    grep -E '^(BLACK|MISSING|STALE|UNREADABLE)' "$vlog" 2>/dev/null \
      | sed -E 's/^(BLACK|MISSING|STALE|UNREADABLE)[[:space:]]+//; s/ \(.*$//' \
      | sed -E 's/_([0-9]+)$/|\1/' | sort -u )
  : > "$out"
  local r
  for r in ${rej+"${rej[@]}"}; do echo "$r" >> "$out"; done
  echo "${#rej[@]}"
}

# A rejected file that still exists looks "current" to the skip check, so the
# re-render would be silently skipped. Delete before re-rendering, always.
drop_rejects() {
  local lang="$1" tool n f
  while IFS='|' read -r tool n; do
    [ -z "${tool:-}" ] && continue
    f="$ROOT/02_renders/$lang/WL_CONNECT/CONNECT_CAT+DATA_${tool}/${lang}_WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_${tool}_${n}.mp4"
    [ -f "$f" ] && rm -f "$f" && say "  dropped rejected $tool $n"
  done < "$ROOT/01_work/rerender_${lang}.txt"
}

# par=1 for FR (contention), 2 for RU.
verify_loop() {
  local lang="$1"
  local par="$2"
  local vlog="$ROOT/01_work/verify_${lang}_serial.log"
  local rc n round
  for round in 1 2 3 4; do
    bash "$ROOT/01_work/scripts/verify_renders.sh" "$lang" > "$vlog" 2>&1
    rc=$?
    tail -1 "$vlog" | tee -a "$LOG"
    if [ "$rc" -eq 0 ]; then say "$lang VERIFIED CLEAN (round $round)"; return 0; fi
    n=$(write_rejects "$lang" "$vlog")
    if [ "$n" -eq 0 ]; then
      say "$lang failed verify but produced NO parseable rejects - stopping, needs a human ($vlog)"
      return 1
    fi
    say "$lang round $round: $n reject(s) at par=$par: $(tr '\n' ' ' < "$ROOT/01_work/rerender_${lang}.txt")"
    drop_rejects "$lang"
    ensure_watchdog
    bash "$ROOT/01_work/scripts/rerender_wl.sh" "$lang" "$par" >> "$LOG" 2>&1
  done
  say "$lang still not clean after 4 rounds"
  return 1
}

say "closing After Effects before rendering"
taskkill //F //IM AfterFX.exe >/dev/null 2>&1
sleep 5
find "$ROOT/02_renders" -name '*.m4v' -delete 2>/dev/null
ensure_watchdog

say "===== FR : finish rejects SERIALLY ====="
verify_loop FR 1

say "===== RU : render ====="
find "$ROOT/02_renders" -name '*.m4v' -delete 2>/dev/null
ensure_watchdog
bash "$ROOT/01_work/scripts/render_wl.sh" RU 2 >> "$LOG" 2>&1
say "RU render pass done"
verify_loop RU 2

say "CONNECT-SERIAL-DONE"
