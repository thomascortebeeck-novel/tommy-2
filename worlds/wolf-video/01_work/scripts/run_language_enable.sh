#!/usr/bin/env bash
# run_language_enable.sh LANG [PAR] -- full WL ENABLE pass for one language:
#   check fonts -> build_jobs -> seam check -> localize (AE) -> render 31
#   -> verify -> re-render the failures until the sweep is clean.
#
# Error 6662 / black tails are INTERMITTENT on this machine (see CLAUDE.md): the
# fix is to keep re-queueing, which converges. Rounds are capped so a genuinely
# broken comp cannot loop forever.
#
# Run the Adobe-temp purge watchdog alongside this (run_all_enable.sh starts one).
set -u
L="${1:?usage: run_language_enable.sh LANG [PAR]}"
PAR="${2:-2}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
S="$ROOT/01_work/scripts"
MAXROUNDS=4

say() { echo "[$(date +%H:%M:%S)] $L: $*"; }

if [ "${SKIP_LOCALIZE:-0}" = "1" ]; then
  say "SKIP_LOCALIZE=1 - jumping straight to verify/re-render rounds"
else
  # Fonts FIRST: AE silently substitutes a missing face and you only find out on
  # a rendered frame, after ~2 hours of work (this is how ENABLE lost a pass to
  # Titillium-Bold). Cheap check, catastrophic to skip.
  say "font check"
  if ! PYTHONIOENCODING=utf-8 python "$S/check_fonts.py" "$L" WLENABLE; then
    say "ABORT - fonts missing; install them machine-wide and restart AE"
    exit 1
  fi

  say "build_jobs"
  pend=$(PYTHONIOENCODING=utf-8 python "$S/build_jobs.py" "$L" WLENABLE 2>&1 \
         | grep -oE 'pending: [0-9]+' | grep -oE '[0-9]+')
  if [ "${pend:-1}" != "0" ]; then
    say "ABORT - $pend units still PENDING; author them first"
    exit 1
  fi

  say "seam check"
  PYTHONIOENCODING=utf-8 python "$S/check_dup_seams.py" "$L" WLENABLE 2>&1 | tail -3

  say "start AE"
  bash "$S/ae_start.sh" 3 || { say "ABORT - After Effects will not start"; exit 1; }

  say "localize (AE) - takes ~35 min"
  PYTHONIOENCODING=utf-8 python "$S/run_localize.py" "$L" WLENABLE 2>&1 | tail -6

  AEP="$ROOT/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Enable pillar folder/${L}_WL_AMF_2026_360 Tree_Enable pillar.aep"
  [ -f "$AEP" ] || { say "ABORT - no localized aep"; exit 1; }

  # AE holds RAM and a font cache; close it before handing the machine to
  # aerender, and never let a 3rd AE-family process run beside 2 renders.
  say "close AE for rendering"
  powershell -NoProfile -Command "Get-Process AfterFX -EA SilentlyContinue | Stop-Process -Force -EA SilentlyContinue" >/dev/null 2>&1
  find "$ROOT/02_renders" -name '*.m4v' -delete 2>/dev/null

  say "render all 31 (PAR=$PAR)"
  bash "$S/render_enable.sh" "$L" "$PAR" | tail -35
fi

for round in $(seq 1 "$MAXROUNDS"); do
  say "verify (round $round)"
  # NOT piped into tee|tail: a pipeline returns the LAST command's status, so
  # `verify | tee | tail` always looks successful. Redirect, branch on the real
  # exit code, then show it.
  if bash "$S/verify_renders_enable.sh" "$L" > "$ROOT/01_work/verify_${L}_ENABLE.log" 2>&1; then
    tail -3 "$ROOT/01_work/verify_${L}_ENABLE.log"
    say "ALL CLEAN after round $round"
    exit 0
  fi
  tail -4 "$ROOT/01_work/verify_${L}_ENABLE.log"

  PYTHONIOENCODING=utf-8 python - "$L" "$ROOT" <<'PY'
import os, sys
L, root = sys.argv[1], sys.argv[2]
aep = os.path.join(root, "00_source", "aep_sources",
                   "EN_WL_AMF_2026_360 Tree_Enable pillar folder",
                   f"{L}_WL_AMF_2026_360 Tree_Enable pillar.aep")
t0 = os.path.getmtime(aep)
dark = set()
vlog = os.path.join(root, "01_work", f"verify_{L}_ENABLE.log")
if os.path.exists(vlog):
    for line in open(vlog, encoding="utf-8", errors="replace"):
        if line.startswith(("BLACK", "UNREADABLE", "MISSING")):
            name = line.split(None, 1)[1].split(" (")[0].strip()
            tool, n = name.rsplit("_", 1)
            dark.add((tool, int(n)))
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
        bad = (not os.path.exists(p)
               or os.path.getmtime(p) < t0
               or os.path.getsize(p) < 5 * 1024 * 1024
               or (tool, i) in dark)
        if bad:
            q.append(f"{tool}|{i}")
open(os.path.join(root, "01_work", f"rerender_{L}_ENABLE.txt"), "w", encoding="utf-8").write(
    "# auto-queued by run_language_enable.sh: missing | stale | <5MB | black\n"
    + "\n".join(q) + "\n")
print(f"re-queued {len(q)}")
PY
  n=$(grep -cvE '^\s*(#|$)' "$ROOT/01_work/rerender_${L}_ENABLE.txt")
  [ "$n" -eq 0 ] && { say "nothing to re-queue but verify failed - inspect the log"; exit 1; }
  say "re-render $n comp(s), round $round"
  bash "$S/rerender_enable.sh" "$L" "$PAR" | tail -20
done

say "STILL FAILING after $MAXROUNDS rounds - see 01_work/verify_${L}_ENABLE.log"
exit 1
