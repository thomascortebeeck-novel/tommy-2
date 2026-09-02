#!/usr/bin/env bash
# Finish RU CONNECT SERIALLY. Fourth chain of 2026-08-25, and the reason is new:
#
# After the reboot the 32 GB pagefile fixed commit exhaustion - but at 2-parallel
# the pagefile EXPANSION ate the disk instead: free space slammed to 0 MB twice
# (watchdog log 14:52, 14:54, with Adobe temp at 0 - it was pagefile.sys, not
# temp), both in-flight m4vs froze, and no comp finished for 40 minutes. The
# machine cannot hold 2 AE instances x ~16 GB commit AND a pagefile big enough
# to back them AND this little free disk. One instance halves the burst, keeps
# the pagefile small, and is what got FR over the line.
#
# render_wl.sh's skip logic keeps everything already DONE (13 comps at last
# count) - only stale/missing comps re-render.
set -u
ROOT="C:/Users/ThomasCortebeeck/wolf-video"
cd "$ROOT" || exit 1
LOG="$ROOT/01_work/ru_serial_0825.log"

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
  # Declare-then-assign: `local a="$1" b="${a}"` dies under set -u (see CLAUDE.md).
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
  local lang="$1"
  local tool n f
  while IFS='|' read -r tool n; do
    [ -z "${tool:-}" ] && continue
    f="$ROOT/02_renders/$lang/WL_CONNECT/CONNECT_CAT+DATA_${tool}/${lang}_WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_${tool}_${n}.mp4"
    [ -f "$f" ] && rm -f "$f" && say "  dropped rejected $tool $n"
  done < "$ROOT/01_work/rerender_${lang}.txt"
}

say "closing After Effects before rendering"
taskkill //F //IM AfterFX.exe >/dev/null 2>&1
sleep 5
find "$ROOT/02_renders" -name '*.m4v' -delete 2>/dev/null
ensure_watchdog

say "===== RU : render SERIALLY ====="
bash "$ROOT/01_work/scripts/render_wl.sh" RU 1 >> "$LOG" 2>&1
say "RU render pass done"

for round in 1 2 3 4; do
  VLOG="$ROOT/01_work/verify_RU_serial.log"
  bash "$ROOT/01_work/scripts/verify_renders.sh" RU > "$VLOG" 2>&1
  rc=$?
  tail -1 "$VLOG" | tee -a "$LOG"
  if [ "$rc" -eq 0 ]; then say "RU VERIFIED CLEAN (round $round)"; break; fi
  n=$(write_rejects RU "$VLOG")
  if [ "$n" -eq 0 ]; then
    say "RU failed verify but produced NO parseable rejects - stopping, needs a human ($VLOG)"
    break
  fi
  say "RU round $round: $n reject(s) at par=1: $(tr '\n' ' ' < "$ROOT/01_work/rerender_RU.txt")"
  drop_rejects RU
  ensure_watchdog
  bash "$ROOT/01_work/scripts/rerender_wl.sh" RU 1 >> "$LOG" 2>&1
done

say "RU-SERIAL-DONE"
