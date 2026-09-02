#!/usr/bin/env bash
# localize_all_enable.sh LANG... -- localize several ENABLE languages in ONE
# already-running After Effects instance.
#
# WHY THIS EXISTS: After Effects wedges when launched from a non-interactive
# process chain (bash -> powershell -> Start-Process, or `cmd /c start`): it
# reaches ~2 s CPU, creates NO window, and never gets as far as loading plugins.
# Launched in the user's interactive session it is up in ~10 seconds. So AE must
# be started ONCE, from the desktop session, and then reused - which is what
# this script assumes. It never starts or stops AE.
#
# Consequence for sequencing: do ALL the localizes first, then all the renders
# (render_all_enable.sh), instead of interleaving them per language. That way
# the fragile step happens exactly once per batch instead of once per language.
#
# Refuses to run if AE is not already up with a real window, because
# `AfterFX.exe -r` against a wedged instance hangs forever rather than failing.
set -u
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
S="$ROOT/01_work/scripts"
LANGS=("$@"); [ ${#LANGS[@]} -eq 0 ] && LANGS=(FR NL IT DE RU)

say() { echo "[$(date +%H:%M:%S)] $*"; }

ae_windowed() {
  powershell -NoProfile -Command \
    "if ((Get-Process AfterFX -EA SilentlyContinue | Where-Object {\$_.MainWindowTitle -ne ''}).Count -gt 0) { exit 0 } else { exit 1 }"
}

if ! ae_windowed; then
  say "ABORT - After Effects is not up with a window."
  say "Launch it from the desktop session first (Start menu), then re-run."
  exit 1
fi
say "AE is up - localizing: ${LANGS[*]}"

ok=(); bad=()
for L in "${LANGS[@]}"; do
  say "$L: font check"
  if ! PYTHONIOENCODING=utf-8 python "$S/check_fonts.py" "$L" WLENABLE >/dev/null 2>&1; then
    say "$L: SKIP - fonts missing (run check_fonts.py to see which)"
    bad+=("$L"); continue
  fi

  pend=$(PYTHONIOENCODING=utf-8 python "$S/build_jobs.py" "$L" WLENABLE 2>&1 \
         | grep -oE 'pending: [0-9]+' | grep -oE '[0-9]+')
  if [ "${pend:-1}" != "0" ]; then
    say "$L: SKIP - $pend units still PENDING"
    bad+=("$L"); continue
  fi

  say "$L: localize (~35 min)"
  PYTHONIOENCODING=utf-8 python "$S/run_localize.py" "$L" WLENABLE 2>&1 | tail -4

  AEP="$ROOT/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Enable pillar folder/${L}_WL_AMF_2026_360 Tree_Enable pillar.aep"

  # A run_localize timeout is a CLAIM, not proof: AE may well still be working,
  # and the aep lands minutes later. On 2026-08-20 DE timed out at 90 min while
  # AE was mid-save; this loop used to move straight on to the next language,
  # whose run then stamped over the in-flight job (the job file is shared). So
  # if the aep is not there yet, wait while AE is still BURNING CPU, and only
  # give up once it has gone quiet.
  if [ ! -f "$AEP" ]; then
    say "$L: no aep yet - waiting while AE is still working"
    stall=0; prev=0
    for _w in $(seq 1 120); do          # up to 60 min
      [ -f "$AEP" ] && break
      cpu=$(powershell -NoProfile -Command         "[int]((Get-Process AfterFX -EA SilentlyContinue | Measure-Object CPU -Sum).Sum)" 2>/dev/null | tr -d '')
      cpu=${cpu:-0}
      if [ "$cpu" -gt "$prev" ]; then stall=0; else stall=$((stall+1)); fi
      prev=$cpu
      if [ "$stall" -ge 5 ]; then say "$L: AE has gone idle - giving up"; break; fi
      sleep 30
    done
    [ -f "$AEP" ] && say "$L: aep appeared after the timeout - NOT a failure"
  fi

  if [ -f "$AEP" ]; then
    say "$L: localized aep saved"
    ok+=("$L")
  else
    say "$L: FAILED - no aep produced"
    bad+=("$L")
  fi

  if ! ae_windowed; then
    say "AE lost its window after $L - stopping so the remaining languages are not silently skipped"
    break
  fi
done

say "localized OK: ${ok[*]:-none}"
[ ${#bad[@]} -gt 0 ] && say "not localized: ${bad[*]}"
echo "LOCALIZE-ALL-FINISHED"
