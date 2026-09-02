#!/usr/bin/env bash
# build_r2_retry_lists.sh -- derive the ENABLE round-2 retry list per language
# from the chain log, and delete the rejected mp4s so a skip check cannot
# mistake a black render for a good one.
#
# Never hand-maintain a work list a checker does not regenerate: on 2026-08-25 a
# stale rerender_{LANG}.txt from a week earlier re-rendered TWELVE good comps to
# fix one black one. This regenerates from the log every time.
#
# Usage: bash 01_work/scripts/build_r2_retry_lists.sh [--delete-rejects]
set -u
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
LOG="$ROOT/01_work/r2_chain.log"
DEL="${1:-}"

for L in DE NL FR IT ES RU; do
  # the log has no per-language banner for comps, so key off the comp prefix
  out="$ROOT/01_work/rerender_${L}_ENABLE_retry.txt"
  grep -E "^(FAIL|BLACK|MISSING|STALE) ${L}_" "$LOG" 2>/dev/null \
    | sed -E 's/^(FAIL|BLACK|MISSING|STALE)[[:space:]]+//; s/ \(.*$//' \
    | sed -E 's/^.*HOME-ENABLE-[^_]*_//' \
    | sed -E 's/_([0-9]+)$/|\1/' \
    | sort -u > "$out"
  # NB no `|| echo 0` here: grep -c already PRINTS 0 when it matches nothing and
  # merely exits 1, so the fallback appended a second line and every test below
  # died with "integer expected".
  n=$(grep -cvE '^[[:space:]]*$' "$out" 2>/dev/null)
  n=${n:-0}
  echo "$L: $n comp(s) to retry -> $out"
  [ "$n" -eq 0 ] && rm -f "$out" && continue

  if [ "$DEL" = "--delete-rejects" ]; then
    # a BLACK render leaves a full-size mp4 behind; it must go, or the retry
    # skips it as "already rendered"
    grep -E "^(FAIL|BLACK) ${L}_" "$LOG" \
      | sed -E 's/^(FAIL|BLACK)[[:space:]]+//; s/ \(.*$//' \
      | while IFS= read -r comp; do
          find "$ROOT/02_renders/$L" -name "${comp}.mp4" -print -delete
        done
  fi
done
