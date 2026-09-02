#!/usr/bin/env bash
# render_all_enable.sh LANG... -- render + verify several ENABLE languages that
# have ALREADY been localized (see localize_all_enable.sh).
#
# Closes After Effects first and never reopens it: aerender is a separate
# binary that works fine from a non-interactive process chain, unlike the AE
# GUI. Keeping the GUI shut also avoids a third AE-family process sitting beside
# the two aerenders, which is a documented cause of render failures here.
#
# Requires 01_work/scripts/purge_watchdog.sh to be running separately - see the
# note further down for why it is no longer started from here.
set -u
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
S="$ROOT/01_work/scripts"
LANGS=("$@"); [ ${#LANGS[@]} -eq 0 ] && LANGS=(FR NL IT DE RU)
PAR="${PAR:-2}"
MAXROUNDS=4

say() { echo "[$(date +%H:%M:%S)] $*"; }

# Quit AE CLEANLY, and only force-kill if that fails. A force-killed AE raises
# "Crash Repair Options" on the next launch - a modal with an EMPTY window
# title, which every health check here misreads as "AE wedged with no window".
# This line used to be a plain Stop-Process -Force, and it is what kept
# re-arming that trap between batches.
if powershell -NoProfile -Command "if ((Get-Process AfterFX -EA SilentlyContinue).Count -gt 0) { exit 0 } else { exit 1 }"; then
  say "closing After Effects cleanly"
  powershell -NoProfile -Command     "Start-Process 'C:\Program Files\Adobe\Adobe After Effects 2026\Support Files\AfterFX.exe' -ArgumentList '-r','$ROOT/01_work/scripts/ae_quit.jsx'" >/dev/null 2>&1
  for _q in $(seq 1 20); do
    sleep 3
    powershell -NoProfile -Command "if ((Get-Process AfterFX -EA SilentlyContinue).Count -gt 0) { exit 1 } else { exit 0 }" && break
  done
fi
powershell -NoProfile -Command "Get-Process AfterFX -EA SilentlyContinue | Stop-Process -Force -EA SilentlyContinue" >/dev/null 2>&1
find "$ROOT/02_renders" -name '*.m4v' -delete 2>/dev/null

# The purge watchdog is NOT started here any more. It used to be, and killing
# this driver therefore killed it too - which filled the disk to 4 MB free in
# twenty minutes and produced a BLACK render that looked like a fitting bug.
# Run 01_work/scripts/purge_watchdog.sh once, standalone, for the session.
if ! df -m /c | tail -1 | awk '{exit ($4>6000)?0:1}'; then
  say "WARNING: less than 6 GB free - start purge_watchdog.sh before rendering"
fi

for L in "${LANGS[@]}"; do
  AEP="$ROOT/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Enable pillar folder/${L}_WL_AMF_2026_360 Tree_Enable pillar.aep"
  echo "=================================================================="
  if [ ! -f "$AEP" ]; then
    say "$L: SKIP - not localized yet"
    continue
  fi
  say "=== $L === render all 31 (PAR=$PAR)"
  df -h /c | tail -1
  bash "$S/render_enable.sh" "$L" "$PAR" | tail -35

  for round in $(seq 1 "$MAXROUNDS"); do
    say "$L: verify (round $round)"
    # never pipe the verifier into anything whose status you then test
    if bash "$S/verify_renders_enable.sh" "$L" > "$ROOT/01_work/verify_${L}_ENABLE.log" 2>&1; then
      tail -2 "$ROOT/01_work/verify_${L}_ENABLE.log"
      say "$L: ALL CLEAN after round $round"
      break
    fi
    tail -3 "$ROOT/01_work/verify_${L}_ENABLE.log"

    PYTHONIOENCODING=utf-8 python - "$L" "$ROOT" <<'PY'
import os, sys
L, root = sys.argv[1], sys.argv[2]
aep = os.path.join(root, "00_source", "aep_sources",
                   "EN_WL_AMF_2026_360 Tree_Enable pillar folder",
                   f"{L}_WL_AMF_2026_360 Tree_Enable pillar.aep")
t0 = os.path.getmtime(aep)
bad_named = set()
vlog = os.path.join(root, "01_work", f"verify_{L}_ENABLE.log")
if os.path.exists(vlog):
    for line in open(vlog, encoding="utf-8", errors="replace"):
        if line.startswith(("BLACK", "UNREADABLE", "MISSING")):
            name = line.split(None, 1)[1].split(" (")[0].strip()
            tool, n = name.rsplit("_", 1)
            bad_named.add((tool, int(n)))
tools = [("HOME-ENABLE-TECH SUP+CONSULT", "Co-Visits", 7, "ENABLE_TECH SUP+CONS_Co-Visits"),
         ("HOME-ENABLE-TECH SUP+CONSULT", "Lubriscan Oil Analysis", 6, "ENABLE_TECH SUP+CONS_Lubriscan Oil Analysis"),
         ("HOME-ENABLE-TECH SUP+CONSULT", "Technical Services", 6, "ENABLE_TECH SUP+CONS_Technical Services Inbox"),
         ("HOME-ENABLE-TRAINING", "P&O Training", 6, "ENABLE_TRAINING_Physical+Online Training"),
         ("HOME-ENABLE-TRAINING", "PTA", 6, "ENABLE_TRAINING_Product Training Academy")]
q = []
for mid, tool, cnt, exp in tools:
    for i in range(1, cnt + 1):
        p = os.path.join(root, "02_renders", L, "WL_ENABLE", exp,
                         f"{L}_WL_AMF26_360Tree_{mid}_{tool}_{i}.mp4")
        if (not os.path.exists(p) or os.path.getmtime(p) < t0
                or os.path.getsize(p) < 5 * 1024 * 1024 or (tool, i) in bad_named):
            q.append(f"{tool}|{i}")
open(os.path.join(root, "01_work", f"rerender_{L}_ENABLE.txt"), "w", encoding="utf-8").write(
    "# auto-queued: missing | stale | <5MB | black\n" + "\n".join(q) + "\n")
print(f"re-queued {len(q)}")
PY
    n=$(grep -cvE '^\s*(#|$)' "$ROOT/01_work/rerender_${L}_ENABLE.txt")
    [ "$n" -eq 0 ] && { say "$L: nothing to re-queue but verify failed - inspect the log"; break; }
    say "$L: re-render $n comp(s), round $round"
    bash "$S/rerender_enable.sh" "$L" "$PAR" | tail -15
  done
done

echo "=================================================================="
say "independent re-verify:"
for L in "${LANGS[@]}"; do
  printf '  %s: ' "$L"
  if bash "$S/verify_renders_enable.sh" "$L" >/dev/null 2>&1; then echo "CLEAN"; else echo "NOT CLEAN"; fi
done
echo "RENDER-ALL-FINISHED"
