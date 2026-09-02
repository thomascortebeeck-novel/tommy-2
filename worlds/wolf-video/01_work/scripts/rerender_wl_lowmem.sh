#!/usr/bin/env bash
# rerender_wl_lowmem.sh LANG -- re-render 01_work/rerender_{LANG}.txt with AE's
# memory appetite CAPPED.
#
# Copy of rerender_wl.sh with one change: `-mem_usage`. It is a separate file on
# purpose - bash reads a script incrementally by byte offset, so patching one
# while it runs makes the running copy resume mid-token.
#
# WHY, and why this is not the thing CLAUDE.md says was ruled out:
# `-mem_usage` was tested against Error 6662 (intermittent, frame-random black
# TAILS) and made no difference. This is a different failure. On 2026-08-30 the
# RU comps came back black from 0.15 onward - i.e. AE produced almost nothing,
# which is an allocation failure, not 6662. Measured at the time:
# FreeVirtualMemory 2.27 GB of 63.69 GB, with a single AfterFX.com holding
# 25.59 GB of commit, and the shell throwing
# `bash: fork: Resource temporarily unavailable`.
# Capping what AE asks for is the direct remedy for THAT.
#
# 20 / 40 means: use 20% of RAM for the image cache and hold AE to 40% of RAM
# (~12.7 GB of 31.7 GB) rather than letting it balloon past 25 GB.
set -u
L="${1:?usage: rerender_wl_lowmem.sh LANG}"
IMG="${2:-20}"
MAXMEM="${3:-40}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
LIST="$ROOT/01_work/rerender_${L}.txt"
AEP="$ROOT/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package/${L}_WL_AMF_2026_360 Tree_Connect pillar.aep"
AER="/c/Program Files/Adobe/Adobe After Effects 2026/Support Files/aerender.exe"
OUT="$ROOT/02_renders/$L/WL_CONNECT"
[ -f "$LIST" ] || { echo "no list: $LIST"; exit 1; }

echo "low-mem render: $L  (-mem_usage $IMG $MAXMEM)  $(date +%H:%M:%S)"

# strictly serial: no xargs, no parallelism. Two AE instances is what makes the
# commit burst unsurvivable on this machine.
while IFS= read -r line; do
  line="${line%$'\r'}"
  case "$line" in *"|"*) : ;; *) continue ;; esac
  tool="${line%%|*}"; n="${line##*|}"
  comp="${L}_WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_${tool}_${n}"
  dir="$OUT/CONNECT_CAT+DATA_${tool}"
  mkdir -p "$dir"
  out="$dir/${comp}.mp4"
  rm -f "$out"
  "$AER" -project "$AEP" -comp "$comp" \
    -RStemplate "Best Settings" \
    -OMtemplate "H.264 - Match Render Settings - 15 Mbps" \
    -mem_usage "$IMG" "$MAXMEM" \
    -output "$out" > /dev/null 2>&1
  if [ ! -f "$out" ]; then echo "MISSING $comp"; continue; fi
  sz=$(stat -c%s "$out")
  if [ "$sz" -lt 4000000 ]; then echo "SUSPECT $comp ($((sz/1000))kB)"; continue; fi
  dur=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$out")
  dark=""
  for frac in 0.15 0.45 0.75 0.92; do
    t=$(awk "BEGIN{print $dur*$frac}")
    mean=$(ffmpeg -v error -ss "$t" -i "$out" -frames:v 1 -vf "scale=64:-1,format=gray" -f rawvideo - 2>/dev/null \
           | od -An -tu1 -v | awk '{for(i=1;i<=NF;i++){s+=$i;n++}} END{print (n?int(s/n):0)}')
    [ -z "$mean" ] && mean=0
    [ "$mean" -lt 8 ] && dark="$dark ${frac}"
  done
  if [ -n "$dark" ]; then echo "BLACK $comp (dark at:$dark)"
  else echo "DONE $comp ($((sz/1000000))MB)"; fi
done < "$LIST"
echo "LOWMEM-FINISHED $(date +%H:%M:%S)"
