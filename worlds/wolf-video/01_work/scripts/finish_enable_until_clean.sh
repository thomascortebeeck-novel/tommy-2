#!/usr/bin/env bash
# finish_enable_until_clean.sh [LANG...] -- render ENABLE languages until the
# verifier actually passes, not until one render pass has been attempted.
#
# Everything here exists because a single pass is not enough on this machine:
#   * Error 6662 black tails are INTERMITTENT - a comp that failed four times
#     then rendered clean. The only fix is to re-queue until it stops failing.
#   * a fork cascade under disk pressure kills the driver mid-batch, so "the
#     script finished" and "the work finished" are different claims.
#   * the purge watchdog does not survive a session teardown, and 18 minutes
#     without it let Adobe temp reach 31 GB.
#
# So: verify, delete what failed, re-render only that, repeat. Judge the batch
# by the verifier's exit code, never by a file listing or by DONE lines.
set -u
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
S="$ROOT/01_work/scripts"
LANGS=("$@"); [ ${#LANGS[@]} -eq 0 ] && LANGS=(RU DE)
PAR="${PAR:-1}"          # 1 by default: 2 aerender is what drives the memory
MAXROUNDS="${MAXROUNDS:-8}"
WDLOG="$ROOT/01_work/purge_watchdog.ps.log"

say() { echo "[$(date +%H:%M:%S)] $*"; }

# REFUSE to start beside a render that is already going. Two concurrent passes
# put a third AE-family process on the machine, which reliably produces render
# failures here - and it is an easy mistake to make, because `pgrep` does not
# exist in Git Bash, so the obvious "wait for the other one" guard silently
# succeeds and starts immediately (2026-08-21: it did exactly that).
running=$(powershell -NoProfile -Command "@(Get-Process aerender -EA SilentlyContinue).Count" 2>/dev/null | tr -d '')
if [ "${running:-0}" != "0" ]; then
  say "ABORT - ${running} aerender already running. Wait for it, or stop it first."
  exit 2
fi

ensure_watchdog() {
  local wd now wsec
  wd=$(tail -1 "$WDLOG" 2>/dev/null | grep -oE '[0-9]{2}:[0-9]{2}:[0-9]{2}' | head -1)
  now=$(date +%s); wsec=$(date -d "$wd" +%s 2>/dev/null || echo 0)
  if [ $((now - wsec)) -gt 420 ] || [ -z "$wd" ]; then
    say "purge watchdog is silent - restarting it"
    powershell -NoProfile -Command \
      "Start-Process powershell -WindowStyle Hidden -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-File','C:\Users\ThomasCortebeeck\wolf-video\01_work\scripts\purge_watchdog.ps1'" >/dev/null 2>&1
    sleep 5
  fi
}

for round in $(seq 1 "$MAXROUNDS"); do
  alldone=1
  for L in "${LANGS[@]}"; do
    ensure_watchdog
    VLOG="$ROOT/01_work/verify_${L}_ENABLE.log"
    if bash "$S/verify_renders_enable.sh" "$L" > "$VLOG" 2>&1; then
      say "$L: CLEAN (round $round)"
      continue
    fi
    alldone=0
    tail -1 "$VLOG"

    # delete every file the verifier rejected, so render_enable.sh cannot skip
    # it: a black-but-present mp4 is otherwise indistinguishable from a good one
    ndel=0
    while IFS= read -r line; do
      case "$line" in BLACK*|UNREADABLE*|STALE*) ;; *) continue;; esac
      name=$(echo "$line" | sed -E 's/^[A-Z]+[[:space:]]+//; s/ \(.*//')
      while IFS= read -r f; do
        base=$(basename "$f" .mp4)
        case "$base" in *"${name%_*}_${name##*_}") rm -f "$f"; ndel=$((ndel+1));; esac
      done < <(find "$ROOT/02_renders/$L/WL_ENABLE" -name '*.mp4' 2>/dev/null)
    done < "$VLOG"
    [ "$ndel" -gt 0 ] && say "$L: removed $ndel failed render(s)"

    find "$ROOT/02_renders/$L" -name '*.m4v' -delete 2>/dev/null
    say "$L: render pass (round $round, PAR=$PAR)"
    bash "$S/render_enable.sh" "$L" "$PAR" 2>&1 | grep -E '^(FAIL|RESTALE)' | tail -10
  done
  [ "$alldone" -eq 1 ] && { say "ALL LANGUAGES CLEAN after round $round"; break; }
done

say "final independent verify:"
fail=0
for L in "${LANGS[@]}"; do
  if bash "$S/verify_renders_enable.sh" "$L" >/dev/null 2>&1; then echo "  $L: CLEAN"; else echo "  $L: NOT CLEAN"; fail=1; fi
done
echo "ENABLE-FINISH-UNTIL-CLEAN-DONE"
exit $fail
