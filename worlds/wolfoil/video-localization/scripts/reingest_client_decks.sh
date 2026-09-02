#!/usr/bin/env bash
# One command for a client deck re-issue: fetch, preserve, import, prove.
#
#   bash scripts/reingest_client_decks.sh <manifest.tsv> [baseline-suffix]
#
# Wolf Oil have re-issued these decks twice in two days and Toni's bold pass
# makes three.  Everything below is idempotent and touches NO After Effects:
# it stops at the apply files, which is exactly where the render wave picks up.
#
#  1. fetch the drop into client/_incoming_<date>/ (skips what is already there)
#  2. copy the CURRENT decks aside as translations_<suffix>/ -- the diff
#     baseline, and the thing that makes a partial drop survivable
#  3. install the new decks
#  4. import -> workbooks-client/
#  5. build apply files TWICE with the same code: once from the previous
#     workbooks (the baseline) and once from the new ones, so the diff
#     measures the client's change and not ours
#  6. census + the five checks in scripts/reingest_check.py
#
# The previous apply files are kept as ae-work/apply_<suffix>/ before anything
# overwrites them.
set -u

cd "$(dirname "$0")/.." || exit 1
MANIFEST="${1:?usage: reingest_client_decks.sh <manifest.tsv> [baseline-suffix]}"
SUFFIX="${2:-pre_$(date +%d%b | tr 'A-Z' 'a-z')}"
STAMP="$(date +%Y-%m-%d)"
INCOMING="client/_incoming_${STAMP}"
PKGS="CH_product_display WL_connect_pillar"

say() { printf '\n=== %s\n' "$*"; }

if tasklist 2>/dev/null | grep -qi afterfx; then
  say "NOTE: AfterFX is running.  This script never opens AE, but it DOES"
  echo "     rewrite ae-work/apply/*.txt, which an apply run reads at start."
  echo "     Coordinate before adopting, or pass the work to whoever holds AE."
fi

say "1. fetch -> ${INCOMING}"
python scripts/fetch_dropbox.py "${MANIFEST}" --root "${INCOMING}" || exit 1

say "2. preserve current decks as translations_${SUFFIX}"
for p in ${PKGS}; do
  src="client/${p}/translations"
  dst="client/${p}/translations_${SUFFIX}"
  if [ -d "${src}" ] && [ ! -d "${dst}" ]; then
    cp -r "${src}" "${dst}" && echo "   ${dst}"
  else
    echo "   ${dst} already exists or nothing to copy -- left alone"
  fi
done
[ -d workbooks-client ] && [ ! -d "workbooks-client_${SUFFIX}" ] && \
  cp -r workbooks-client "workbooks-client_${SUFFIX}" && \
  echo "   workbooks-client_${SUFFIX}"
[ -d ae-work/apply ] && [ ! -d "ae-work/apply_${SUFFIX}" ] && \
  cp -r ae-work/apply "ae-work/apply_${SUFFIX}" && \
  echo "   ae-work/apply_${SUFFIX}"

say "3. install the new decks"
for p in ${PKGS}; do
  if compgen -G "${INCOMING}/${p}/*.xlsx" > /dev/null; then
    rm -f "client/${p}/translations/"*.xlsx
    cp "${INCOMING}/${p}/"*.xlsx "client/${p}/translations/"
    echo "   ${p}: $(ls "client/${p}/translations" | wc -l) files"
  else
    echo "   ${p}: nothing in this drop -- previous deck kept"
  fi
done

say "4. self-test the markup grammar, then import"
python scripts/import_client_copy.py --selftest || exit 1
python scripts/import_client_copy.py || exit 1

say "5. apply files: baseline (old workbooks) and live (new workbooks)"
rm -rf ae-work/_apply_baseline
for L in NL FR ES IT DE RU; do
  python scripts/make_apply.py "workbooks-client_${SUFFIX}" "$L" \
      --out ae-work/_apply_baseline > /dev/null 2>&1
done
for L in NL FR ES IT DE RU; do
  python scripts/make_apply.py workbooks-client "$L" | grep -E "emphasis-lost=[1-9]"
done

say "6. rules, census, and the five checks"
python scripts/verify_rules.py 2>&1 | grep -E "layers checked|violations"
python scripts/census_untranslated.py 2>&1 | tail -20
python scripts/reingest_check.py --baseline-suffix "${SUFFIX}"
