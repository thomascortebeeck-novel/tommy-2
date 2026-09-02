#!/usr/bin/env bash
# verify_brightness.sh {LANG} {comp-name ...}
#
# Brightness + staleness sweep for CONNECT mp4s. Two traps this exists to avoid,
# BOTH of which produced confident false readings on 2026-08-26:
#   1. bare `signalstats` prints nothing - you need
#      `metadata=print:key=lavfi.signalstats.YAVG`;
#   2. `metadata=print` writes at ffmpeg's INFO level, so `-v error` SILENTLY
#      suppresses it -> empty YAVG -> every clip reads as black.
# So this asserts it actually PARSED a number, and reports NOYAVG rather than
# defaulting to 0. A checker that cannot tell "black" from "I got no data" is
# worse than no checker.
set -u
REPO="C:/Users/ThomasCortebeeck/wolf-video"
LANG_="$1"; shift
AEP="$REPO/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package/${LANG_}_WL_AMF_2026_360 Tree_Connect pillar.aep"
AT=$(stat -c %Y "$AEP")
fail=0
for t in "$@"; do
  D="${t%_*}"
  F="$REPO/02_renders/$LANG_/WL_CONNECT/CONNECT_CAT+DATA_$D/${LANG_}_WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_$t.mp4"
  if [ ! -f "$F" ]; then echo "MISSING $t"; fail=1; continue; fi
  MT=$(stat -c %Y "$F")
  DUR=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$F")
  dark=0; noy=0; ys=""
  for fr in 0.1 0.3 0.5 0.7 0.9; do
    TS=$(python -c "print(f'{$DUR*$fr:.2f}')")
    Y=$(ffmpeg -nostdin -v info -ss "$TS" -i "$F" -vframes 1 \
          -vf "signalstats,metadata=print:key=lavfi.signalstats.YAVG" -f null - 2>&1 \
        | grep -oE 'YAVG=[0-9.]+' | head -1 | cut -d= -f2)
    if [ -z "$Y" ]; then noy=$((noy+1)); continue; fi
    ys="$ys ${Y%%.*}"
    [ "$(python -c "print(1 if float('$Y')<8 else 0)")" = "1" ] && dark=$((dark+1))
  done
  # An mp4 older than the aep is stale ONLY if a later save actually touched
  # this comp. A surgical one-comp fix re-saves the whole project, which would
  # otherwise condemn every correctly-rendered sibling (14 of them on
  # 2026-08-26). aep_save_manifest.json records what each save touched;
  # a comp not covered by any manifest entry stays STALE - the safe direction.
  if [ "$MT" -gt "$AT" ]; then
    ST=CURRENT
  else
    # NB the manifest path is passed IN: a script read from stdin has no
    # __file__, so deriving it here silently found nothing and every comp
    # reported STALE.
    ST=$(python - "$LANG_" "$t" "$MT" "$REPO/01_work/aep_save_manifest.json" <<'PY'
import json, sys, datetime
lang, comp, mt, p = sys.argv[1], sys.argv[2], int(sys.argv[3]), sys.argv[4]
try:
    saves = json.load(open(p, encoding="utf-8"))["saves"]
except Exception:
    print("STALE"); raise SystemExit
for s in saves:
    if s.get("lang") != lang:
        continue
    try:
        ts = datetime.datetime.fromisoformat(s["saved_at"]).timestamp()
    except Exception:
        continue
    # a save AFTER this render that touched this comp => genuinely stale
    if ts > mt and comp in s.get("touched_comps", []):
        print("STALE"); raise SystemExit
    if ts > mt and comp not in s.get("touched_comps", []):
        print("CURRENT-EXEMPT"); raise SystemExit
print("STALE")
PY
)
  fi
  if [ "$noy" -gt 0 ]; then echo "NOYAVG $t ($noy of 5 samples produced no data - CHECK THE COMMAND)"; fail=1
  elif [ "$dark" -gt 0 ]; then echo "BLACK $t dark=$dark/5 YAVG:$ys"; fail=1
  elif [ "$ST" = "STALE" ]; then echo "STALE $t (mp4 older than the aep, and no manifest entry clears it) YAVG:$ys"; fail=1
  else echo "ok    $t YAVG:$ys $ST"; fi
done
[ "$fail" = 0 ] && echo "ALL CLEAN" || echo "FAILURES PRESENT"
exit $fail
