#!/usr/bin/env bash
# NL + DE + IT CONNECT feedback pass (2026-08-25 late): localize all three in
# ONE AE session, then render each serially and verify until clean.
#
# PAR=1 THROUGHOUT: "CONNECT 4K renders are PAR=1 on this machine, full stop"
# (CLAUDE.md, 2026-08-25 - the 32 GB pagefile max at 2-parallel expands the
# pagefile until free disk slams to 0 and everything in flight freezes).
set -u
ROOT="C:/Users/ThomasCortebeeck/wolf-video"
cd "$ROOT" || exit 1
LOG="$ROOT/01_work/connect_nldeit_0825.log"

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

write_rejects() {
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

drop_rejects() {
  local lang="$1" tool n f
  while IFS='|' read -r tool n; do
    [ -z "${tool:-}" ] && continue
    f="$ROOT/02_renders/$lang/WL_CONNECT/CONNECT_CAT+DATA_${tool}/${lang}_WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_${tool}_${n}.mp4"
    [ -f "$f" ] && rm -f "$f" && say "  dropped rejected $tool $n"
  done < "$ROOT/01_work/rerender_${lang}.txt"
}

verify_loop() {
  local lang="$1"
  local par="$2"
  local vlog="$ROOT/01_work/verify_${lang}_nldeit.log"
  local rc n round
  for round in 1 2 3 4; do
    bash "$ROOT/01_work/scripts/verify_renders.sh" "$lang" > "$vlog" 2>&1
    rc=$?
    tail -1 "$vlog" | tee -a "$LOG"
    if [ "$rc" -eq 0 ]; then say "$lang VERIFIED CLEAN (round $round)"; return 0; fi
    n=$(write_rejects "$lang" "$vlog")
    if [ "$n" -eq 0 ]; then
      say "$lang failed verify with NO parseable rejects - needs a human ($vlog)"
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

# ---- phase 1: localize NL DE IT in ONE AE session ----
say "===== LOCALIZE: bringing AE up ====="
ensure_watchdog
bash "$ROOT/01_work/scripts/ae_start.sh" >> "$LOG" 2>&1 || { say "AE would not start - aborting before touching anything"; exit 1; }

LOCFAIL=0
for L in NL DE IT; do
  say "===== LOCALIZE $L ====="
  if python "$ROOT/01_work/scripts/run_localize.py" "$L" WLCONNECT > "$ROOT/01_work/localize_${L}_review0825.log" 2>&1; then
    say "$L localize done"
  else
    say "$L LOCALIZE FAILED - see 01_work/localize_${L}_review0825.log"
    LOCFAIL=1
  fi
done
[ "$LOCFAIL" -ne 0 ] && { say "a localize failed - NOT rendering; fix and rerun"; exit 1; }

say "closing After Effects before rendering"
taskkill //F //IM AfterFX.exe >/dev/null 2>&1
sleep 5

# ---- phase 2: render serially, verify until clean ----
RC=0
for L in NL DE IT; do
  say "===== RENDER $L (PAR=1) ====="
  find "$ROOT/02_renders/$L/WL_CONNECT" -name '*.m4v' -delete 2>/dev/null
  ensure_watchdog
  bash "$ROOT/01_work/scripts/render_wl.sh" "$L" 1 >> "$LOG" 2>&1
  say "$L render pass done"
  verify_loop "$L" 1 || RC=1
done

if [ "$RC" -eq 0 ]; then say "CONNECT-NLDEIT-DONE all three clean"; else say "CONNECT-NLDEIT-DONE with failures - read the log"; fi
exit "$RC"
