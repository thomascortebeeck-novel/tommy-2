#!/usr/bin/env bash
# render_r2_rest.sh [LANG ...] -- render the round-2 comps for the remaining
# CONNECT languages, one language after another, and verify each before moving
# on. Default order IT RU FR NL.
#
# PAR is 1 and not configurable. CONNECT's 4K comps at 2-parallel expanded the
# pagefile ~20 GB on this machine, took free disk from 54 to 0 twice, and froze
# both in-flight renders for 40 minutes. Serial is what actually finishes.
#
# The comp list per language is DERIVED from the round-2 worklist (comps whose
# review status is "Needs Review"), never hand-maintained: a stale
# rerender_{LANG}.txt once caused twelve good comps to be re-rendered to fix one
# black one, three rounds running.
set -u
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"
LANGS=("$@")
[ ${#LANGS[@]} -eq 0 ] && LANGS=(IT RU FR NL)
CHAIN="$ROOT/01_work/r2_rest_chain.log"

echo "[$(date +%H:%M:%S)] chain start: ${LANGS[*]}" >> "$CHAIN"

for L in "${LANGS[@]}"; do
  echo "" >> "$CHAIN"
  echo "===== $L  $(date +%H:%M:%S) =====" >> "$CHAIN"

  # Prefer the manifest of comps the fix script actually EDITED. Rendering by
  # "what was commented" re-renders comps nobody touched - wasted hours, and a
  # pointless new version on Frame.io that costs Thomas a re-approval for
  # identical content. FR Market Analyzer_4 is the live example: it carries a
  # round-2 comment, but that comment is a QUESTION to Julissa, so the comp is
  # never edited and must not be re-rendered.
  if [ -s "01_work/edited_${L}.txt" ]; then
    cp "01_work/edited_${L}.txt" "01_work/rerender_${L}.txt"
    echo "[$(date +%H:%M:%S)] $L: list from edited manifest" >> "$CHAIN"
  else
    echo "[$(date +%H:%M:%S)] $L: NO edited manifest - falling back to commented comps" >> "$CHAIN"
  # derive the list: "Tool|N" per line, from the worklist
  python - "$L" <<'PY' > "01_work/rerender_${L}.txt"
import json, re, sys
lang = sys.argv[1]
work = json.load(open("01_work/connect_round2_worklist.json", encoding="utf-8"))
comps = sorted({r["comp"] for r in work
                if r["lang"] == lang and r.get("status") == "Needs Review"})
for c in comps:
    m = re.match(r"^(.*)_(\d+)$", c)
    if m:
        sys.stdout.write(f"{m.group(1)}|{m.group(2)}\n")
PY
  fi
  n=$(grep -c '|' "01_work/rerender_${L}.txt" || echo 0)
  echo "[$(date +%H:%M:%S)] $L: $n comps to render" >> "$CHAIN"
  [ "$n" -gt 0 ] || { echo "[$(date +%H:%M:%S)] $L: nothing to do" >> "$CHAIN"; continue; }

  # never start on top of a live render - a 3rd AE-family process reliably
  # produces failures here, and pgrep does not exist in Git Bash
  while [ "$(powershell -NoProfile -Command '@(Get-Process aerender -EA SilentlyContinue).Count' | tr -d '\r')" != "0" ]; do
    sleep 60
  done

  find 02_renders -name '*.m4v' -delete 2>/dev/null   # partials from any kill
  bash 01_work/scripts/rerender_wl.sh "$L" 1 >> "$CHAIN" 2>&1
  echo "[$(date +%H:%M:%S)] $L render pass done" >> "$CHAIN"

  # Verify ONLY the comps this round edited. verify_renders.sh checks all 31
  # and treats "older than the aep" as STALE - correct for a creation pass, and
  # catastrophic here: saving the aep to fix 8 comps makes the other 23 stale,
  # so the re-queue below would re-render 23 comps nobody asked to change.
  # That fired for real on 2026-08-30 and had to be killed mid-flight.
  vlog="$ROOT/01_work/verify_${L}_r2.log"
  bash 01_work/scripts/verify_edited.sh "$L" > "$vlog" 2>&1
  rc=$?
  echo "[$(date +%H:%M:%S)] $L verify exit=$rc :: $(tail -1 "$vlog")" >> "$CHAIN"

  # re-queue ONLY what the verifier actually rejected, derived from ITS log
  if [ $rc -ne 0 ]; then
    for round in 1 2 3; do
      grep -E '^(BLACK|MISSING|STALE)' "$vlog" \
        | sed -E 's/^(BLACK|MISSING|STALE)[[:space:]]+//; s/ \(.*$//' \
        | sed -E 's/_([0-9]+)$/|\1/' | sort -u > "01_work/rerender_${L}.txt"
      k=$(grep -c '|' "01_work/rerender_${L}.txt" || echo 0)
      [ "$k" -gt 0 ] || break
      echo "[$(date +%H:%M:%S)] $L round $round: re-queueing $k" >> "$CHAIN"
      bash 01_work/scripts/rerender_wl.sh "$L" 1 >> "$CHAIN" 2>&1
      bash 01_work/scripts/verify_edited.sh "$L" > "$vlog" 2>&1
      rc=$?
      echo "[$(date +%H:%M:%S)] $L verify exit=$rc :: $(tail -1 "$vlog")" >> "$CHAIN"
      [ $rc -eq 0 ] && break
    done
  fi
  echo "[$(date +%H:%M:%S)] ===== $L FINAL exit=$rc =====" >> "$CHAIN"
done

echo "" >> "$CHAIN"
echo "[$(date +%H:%M:%S)] CHAIN-FINISHED" >> "$CHAIN"
