#!/usr/bin/env bash
# Shared ENABLE (Wolf pillar 2) tool table. Sourced by the render/verify/QC
# scripts so the expected set lives in exactly one place.
#
# Fields: <comp mid-segment>|<comp tool token>|<count>|<_Export folder name>
#
# The comp token and the delivery folder name are NOT the same string - the
# client's _Export folders spell out what the comps abbreviate:
#   Technical Services -> Technical Services Inbox
#   P&O Training       -> Physical+Online Training
#   PTA                -> Product Training Academy
# Getting this wrong is how CONNECT nearly shipped into a duplicate Frame.io
# tree, so the mapping is data, not string surgery.
ENABLE_TOOLS=(
  "HOME-ENABLE-TECH SUP+CONSULT|Co-Visits|7|ENABLE_TECH SUP+CONS_Co-Visits"
  "HOME-ENABLE-TECH SUP+CONSULT|Lubriscan Oil Analysis|6|ENABLE_TECH SUP+CONS_Lubriscan Oil Analysis"
  "HOME-ENABLE-TECH SUP+CONSULT|Technical Services|6|ENABLE_TECH SUP+CONS_Technical Services Inbox"
  "HOME-ENABLE-TRAINING|P&O Training|6|ENABLE_TRAINING_Physical+Online Training"
  "HOME-ENABLE-TRAINING|PTA|6|ENABLE_TRAINING_Product Training Academy"
)
ENABLE_EXPECTED=31

# enable_comp <LANG> <mid> <tool> <n>  -> the comp / output basename
enable_comp() { printf '%s_WL_AMF26_360Tree_%s_%s_%s' "$1" "$2" "$3" "$4"; }

enable_aep() {  # enable_aep <ROOT> <LANG>   ("" LANG = the EN master)
  local root="$1" lang="$2"
  local pkg="$root/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Enable pillar folder"
  if [ -z "$lang" ]; then printf '%s/WL_AMF_2026_360 Tree_Enable pillar.aep' "$pkg"
  else printf '%s/%s_WL_AMF_2026_360 Tree_Enable pillar.aep' "$pkg" "$lang"; fi
}
