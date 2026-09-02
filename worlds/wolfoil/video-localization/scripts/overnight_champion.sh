#!/usr/bin/env bash
# Unattended Champion PRODUCT wave: wait out the apply, then render until dawn.
#
#   bash scripts/overnight_champion.sh
#
# The one hard constraint this script exists to honour: AFTER EFFECTS IS
# SINGLE-OCCUPANCY.  apply_all.py holds AE while it builds the 36
# <project>_<LANG>.aep, and run_batch.py needs the same AE to render.  Starting
# the render while an apply is still open corrupts both sides, so the wait
# below is not politeness -- it is the whole reason this is a script and not
# two commands typed one after the other.
#
# Waiting is therefore deliberately conservative.  It releases on 36 built
# projects, or -- if the apply died -- only once AfterFX has been ABSENT for
# three consecutive checks.  A single absent sample is not enough: apply_all
# restarts AE between projects, so a gap of a few seconds is normal traffic,
# not an exit.
#
# Ordering: products are rendered one at a time, ALL SIX LANGUAGES of a product
# before the next product starts.  make_jobs has a --spread flag that would
# round-robin instead, and it is the wrong choice here even though it looks
# fairer: R9.4 publishes only COMPLETE product decks, so a spread run that gets
# through 200 videos leaves every product incomplete and nothing publishable,
# while the same 200 rendered in order finish two or three products outright.
#
# Nothing here uploads.  run_batch QCs each video as it lands, but the frame.io
# folder is the one surface Wolf actually look at, so publishing waits for a
# human to read the QC summary first.
set -u
cd "$(dirname "$0")/.." || exit 1

LOG=run-logs/overnight_champion.log
JOBS=run-logs/jobs_ch_products.json
MARKER=run-logs/.apply_wave_marker
PROJECTS="CH_e_pulse,CH_Product_Pro_Racing,CH_Product_Coolant_Gear,CH_Product_Engine_oil_HD,CH_Product_OEM_Specific"
LANGS="NL,FR,ES,IT,DE,RU"

say() { printf '[%s] %s\n' "$(date +%H:%M:%S)" "$*" >> "$LOG"; }

say "=== overnight Champion wave starting"

# ---------------------------------------------------------------- 1. the wait
absent=0
while true; do
  built=$(find ae-work -maxdepth 1 -name 'CH_*_??.aep' -newer "$MARKER" 2>/dev/null | wc -l)
  if [ "$built" -ge 36 ]; then
    say "apply complete: 36/36 project-languages"
    break
  fi
  if tasklist 2>/dev/null | grep -qi afterfx; then
    absent=0
  else
    absent=$((absent + 1))
    if [ "$absent" -ge 3 ]; then
      say "apply stopped early at ${built}/36 (AfterFX gone) -- rendering what was built"
      break
    fi
  fi
  sleep 60
done

# A project whose apply never finished has no .aep to render from, and
# run_batch would fail every one of its jobs in turn.  Drop those projects here
# instead, so a partial apply costs us that product and not the night.
READY=""
IFS=',' read -ra PS <<< "$PROJECTS"
for p in "${PS[@]}"; do
  n=$(ls "ae-work/${p}_"{NL,FR,ES,IT,DE,RU}.aep 2>/dev/null | wc -l)
  if [ "$n" -eq 6 ]; then
    READY="${READY:+$READY,}$p"
  else
    say "SKIP $p -- only $n/6 language projects built"
  fi
done
if [ -z "$READY" ]; then
  say "FATAL: no project has all six languages built; nothing to render"
  exit 1
fi
say "rendering projects: $READY"

# ------------------------------------------------------------- 2. the joblist
python scripts/make_jobs.py --projects "$READY" --langs "$LANGS" \
    --renderable --frames --out "$JOBS" >> "$LOG" 2>&1 || {
  say "FATAL: make_jobs failed"; exit 1; }

# Drop the comps whose apply reports say the heading cannot reach the screen.
# Rendering them is worse than skipping them: the frame shows the ENGLISH
# outline artwork, the machine time has to be spent again after the outline
# rebuild, and make_delivery would happily carry the file to the client tree,
# because delivery is not a QC step and nothing downstream re-reads PAINTWARN.
python scripts/drop_paintfail_jobs.py "$JOBS" >> "$LOG" 2>&1 || {
  say "FATAL: paintfail filter failed"; exit 1; }
say "joblist -> $JOBS"

# --------------------------------------------------------------- 3. the night
# --skip-apply reuses the .aep apply_all just built (never re-applies mid-run,
# which would reopen AE underneath the renderer).  --resume makes every restart
# cheap: finished videos are recognised from the manifest and skipped, so this
# can be re-run in the morning to carry straight on.
say "render starting"
python scripts/run_batch.py --jobs "$JOBS" --skip-apply --resume >> "$LOG" 2>&1
rc=$?
say "render exited rc=$rc"

say "=== overnight Champion wave finished"
