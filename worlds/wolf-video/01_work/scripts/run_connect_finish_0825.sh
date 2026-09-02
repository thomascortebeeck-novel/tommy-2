#!/usr/bin/env bash
# Finish the 2026-08-25 CONNECT pass: close out FR, then render RU.
#
# Replaces run_connect_all_0825.sh, which stalled on FR. Two bugs there, both
# fixed here:
#
#  1. `write_rejects` reported an EMPTY count and wrote an empty list, so every
#     round called rerender_wl.sh with nothing to do ("no list") and the loop
#     burned four rounds changing nothing. The count is now taken from an
#     in-memory array instead of `wc -l < "$out"`, so the number reported and the
#     number written cannot disagree, and an empty result STOPS the language
#     instead of looping.
#  2. A rejected-but-present mp4 (a black tail) is indistinguishable from a good
#     one to render_wl.sh's skip check, so rejects are DELETED before re-render.
#
# `Market Analyzer_2` is rendered SOLO and last: it is the heaviest comp in
# CONNECT and loses under 2-parallel (proven on ES - three failures with a
# monotonically GROWING black tail, then clean in 13 min alone). That signature
# is contention, not the frame-random Error 6662, so batch rounds cannot fix it.
#
# New file, not a patch: bash reads a running script by byte offset.
set -u
ROOT="C:/Users/ThomasCortebeeck/wolf-video"
cd "$ROOT" || exit 1
LOG="$ROOT/01_work/connect_finish_0825.log"
AER="/c/Program Files/Adobe/Adobe After Effects 2026/Support Files/aerender.exe"

say() { echo "[$(date +%H:%M:%S)] $*" | tee -a "$LOG"; }

aep_of() {
  echo "$ROOT/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package/${1}_WL_AMF_2026_360 Tree_Connect pillar.aep"
}

# Render one comp alone, with aerender's output KEPT. The batch scripts send it
# to /dev/null, which is why a failing comp can never explain itself.
solo() {
  local lang="$1" tool="$2" n="$3"
  local comp="${lang}_WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_${tool}_${n}"
  local dir="$ROOT/02_renders/$lang/WL_CONNECT/CONNECT_CAT+DATA_${tool}"
  local out="$dir/${comp}.mp4"
  local slog="$ROOT/01_work/solo_${lang}_${tool// /-}_${n}.log"
  mkdir -p "$dir"; rm -f "$out"
  say "solo render: $comp (log: $(basename "$slog"))"
  "$AER" -project "$(aep_of "$lang")" -comp "$comp" \
    -RStemplate "Best Settings" \
    -OMtemplate "H.264 - Match Render Settings - 15 Mbps" \
    -output "$out" > "$slog" 2>&1
  if [ -f "$out" ]; then
    say "solo done: $comp ($(( $(stat -c%s "$out") / 1000000 ))MB)"
  else
    say "solo FAILED: $comp - read $slog, it holds the reason"
  fi
}

# "BLACK   TecDoc_3 (dark at: ...)" -> "TecDoc|3"; prints the count.
write_rejects() {
  local lang="$1" vlog="$2" out="$ROOT/01_work/rerender_${lang}.txt"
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

# A rejected file that still EXISTS looks current to the skip check.
drop_rejects() {
  local lang="$1" r tool n f
  while IFS='|' read -r tool n; do
    [ -z "${tool:-}" ] && continue
    f="$ROOT/02_renders/$lang/WL_CONNECT/CONNECT_CAT+DATA_${tool}/${lang}_WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_${tool}_${n}.mp4"
    [ -f "$f" ] && rm -f "$f" && say "  dropped rejected $tool $n"
  done < "$ROOT/01_work/rerender_${lang}.txt"
}

watchdog_alive() {
  local wd now then_
  wd=$(tail -1 "$ROOT/01_work/purge_watchdog.ps.log" 2>/dev/null \
       | grep -oE '[0-9]{2}:[0-9]{2}:[0-9]{2}' | tail -1)
  [ -z "$wd" ] && return 1
  now=$(date +%s); then_=$(date -d "$wd" +%s 2>/dev/null || echo "$now")
  [ $((now - then_)) -le 420 ]
}

ensure_watchdog() {
  watchdog_alive && return 0
  say "watchdog heartbeat stale or absent - restarting it"
  powershell -Command "Start-Process powershell -WindowStyle Hidden -ArgumentList '-File','$ROOT\\01_work\\scripts\\purge_watchdog.ps1'" >/dev/null 2>&1
}

verify_loop() {
  local lang="$1" vlog="$ROOT/01_work/verify_${lang}_finish.log" rc n round
  for round in 1 2 3 4; do
    bash "$ROOT/01_work/scripts/verify_renders.sh" "$lang" > "$vlog" 2>&1
    rc=$?
    tail -1 "$vlog" | tee -a "$LOG"
    if [ "$rc" -eq 0 ]; then say "$lang VERIFIED CLEAN (round $round)"; return 0; fi
    n=$(write_rejects "$lang" "$vlog")
    if [ "$n" -eq 0 ]; then
      say "$lang failed verify but produced NO parseable rejects - stopping, needs a human"
      say "  (the verify log is $vlog)"
      return 1
    fi
    say "$lang round $round: $n reject(s): $(tr '\n' ' ' < "$ROOT/01_work/rerender_${lang}.txt")"
    drop_rejects "$lang"
    ensure_watchdog
    bash "$ROOT/01_work/scripts/rerender_wl.sh" "$lang" 2 >> "$LOG" 2>&1
  done
  say "$lang still not clean after 4 rounds"
  return 1
}

say "closing After Effects before rendering"
taskkill //F //IM AfterFX.exe >/dev/null 2>&1
sleep 5
find "$ROOT/02_renders" -name '*.m4v' -delete 2>/dev/null
ensure_watchdog

# ---- FR: finish the rejects the stalled chain never re-rendered ----
say "===== FR : re-render rejects ====="
bash "$ROOT/01_work/scripts/rerender_wl.sh" FR 2 >> "$LOG" 2>&1
say "FR reject pass done"
solo FR "Market Analyzer" 2
verify_loop FR

# ---- RU: full render ----
say "===== RU : render ====="
find "$ROOT/02_renders" -name '*.m4v' -delete 2>/dev/null
ensure_watchdog
bash "$ROOT/01_work/scripts/render_wl.sh" RU 2 >> "$LOG" 2>&1
say "RU render pass done"
verify_loop RU

say "CONNECT-FINISH-DONE"
