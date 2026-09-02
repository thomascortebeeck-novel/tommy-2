#!/usr/bin/env bash
# run_language.sh LANG [PAR] -- full WL CONNECT pass for one language:
#   build_jobs -> run_localize (AE) -> render all 31 -> verify -> re-render the
#   failures until the sweep is clean.
#
# Error 6662 / black tails are INTERMITTENT (see CLAUDE.md): the fix is to keep
# re-queueing the failures, which converges. Rounds are capped so a genuinely
# broken comp cannot loop forever.
#
# Run the Adobe-temp purge watchdog alongside this (run_all_languages.sh does).
set -u
L="${1:?usage: run_language.sh LANG [PAR]}"
PAR="${2:-2}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
MAXROUNDS=4

say() { echo "[$(date +%H:%M:%S)] $L: $*"; }

if [ "${SKIP_LOCALIZE:-0}" = "1" ]; then
  say "SKIP_LOCALIZE=1 - jumping straight to verify/re-render rounds"
else

say "build_jobs"
PYTHONIOENCODING=utf-8 python "$ROOT/01_work/scripts/build_jobs.py" "$L" WLCONNECT 2>&1 | tail -3
pend=$(PYTHONIOENCODING=utf-8 python "$ROOT/01_work/scripts/build_jobs.py" "$L" WLCONNECT 2>&1 | grep -oE 'pending: [0-9]+' | grep -oE '[0-9]+')
if [ "${pend:-1}" != "0" ]; then
  say "ABORT - $pend units still PENDING; author them into overrides.json first"
  exit 1
fi

say "seam check"
PYTHONIOENCODING=utf-8 python "$ROOT/01_work/scripts/check_dup_seams.py" "$L" WLCONNECT 2>&1 | tail -5

say "localize (AE)"
PYTHONIOENCODING=utf-8 python "$ROOT/01_work/scripts/run_localize.py" "$L" WLCONNECT 2>&1 | tail -8

AEP="$ROOT/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package/${L}_WL_AMF_2026_360 Tree_Connect pillar.aep"
[ -f "$AEP" ] || { say "ABORT - no localized aep at $AEP"; exit 1; }

# A killed aerender leaves partial .m4v behind; they confuse the next pass.
find "$ROOT/02_renders" -name '*.m4v' -delete 2>/dev/null

say "render all 31 (PAR=$PAR)"
bash "$ROOT/01_work/scripts/render_wl.sh" "$L" "$PAR"

fi

for round in $(seq 1 "$MAXROUNDS"); do
  say "verify (round $round)"
  # NOT piped into tee|tail: a pipeline returns the LAST command's status, so
  # `verify | tee | tail` always looked successful and a failing sweep was
  # reported as ALL CLEAN. Redirect, capture the real exit code, then show it.
  if bash "$ROOT/01_work/scripts/verify_renders.sh" "$L" > "$ROOT/01_work/verify_${L}.log" 2>&1; then
    tail -3 "$ROOT/01_work/verify_${L}.log"
    say "ALL CLEAN after round $round"
    exit 0
  fi
  tail -4 "$ROOT/01_work/verify_${L}.log"
  # Re-queue anything missing, stubbed or dark. mtime is compared against the
  # aep save time so a stale file from an earlier pass is caught too.
  PYTHONIOENCODING=utf-8 python - "$L" "$ROOT" <<'PY'
import os, sys
L, root = sys.argv[1], sys.argv[2]
aep = os.path.join(root, "00_source", "aep_sources",
                   "EN_WL_AMF_2026_360 Tree_Connect pillar Package",
                   f"{L}_WL_AMF_2026_360 Tree_Connect pillar.aep")
t0 = os.path.getmtime(aep)
dark = set()
vlog = os.path.join(root, "01_work", f"verify_{L}.log")
if os.path.exists(vlog):
    for line in open(vlog, encoding="utf-8", errors="replace"):
        if line.startswith(("BLACK", "UNREADABLE")):
            name = line.split()[1]
            tool, n = name.rsplit("_", 1)
            dark.add((tool, int(n)))
tools = [("API Feed", 6), ("Market Analyzer", 6), ("Range Analyzer", 7),
         ("Reco Tool", 5), ("TecDoc", 7)]
q = []
for tool, cnt in tools:
    for i in range(1, cnt + 1):
        p = os.path.join(root, "02_renders", L, "WL_CONNECT",
                         f"CONNECT_CAT+DATA_{tool}",
                         f"{L}_WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_{tool}_{i}.mp4")
        bad = (not os.path.exists(p)
               or os.path.getmtime(p) < t0
               or os.path.getsize(p) < 5 * 1024 * 1024
               or (tool, i) in dark)
        if bad:
            q.append(f"{tool}|{i}")
open(os.path.join(root, "01_work", f"rerender_{L}.txt"), "w", encoding="utf-8").write(
    "# auto-queued by run_language.sh: missing | stale | <5MB | black\n" + "\n".join(q) + "\n")
print(f"re-queued {len(q)}")
PY
  n=$(grep -cvE '^\s*(#|$)' "$ROOT/01_work/rerender_${L}.txt")
  [ "$n" -eq 0 ] && { say "nothing to re-queue but verify failed - inspect verify_${L}.log"; exit 1; }
  say "re-render $n comp(s), round $round"
  bash "$ROOT/01_work/scripts/rerender_wl.sh" "$L" "$PAR"
done

say "STILL FAILING after $MAXROUNDS rounds - see 01_work/verify_${L}.log"
exit 1
