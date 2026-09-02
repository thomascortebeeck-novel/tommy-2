#!/usr/bin/env bash
# Wait for RU's low-mem render to finish, then verify RU and run FR + NL.
set -u
cd /c/Users/ThomasCortebeeck/wolf-video
until grep -q LOWMEM-FINISHED 01_work/ru_lowmem.log 2>/dev/null; do sleep 60; done
bash 01_work/scripts/verify_edited.sh RU > 01_work/verify_RU_r2.log 2>&1
echo "[$(date +%H:%M:%S)] RU verify exit=$? :: $(tail -1 01_work/verify_RU_r2.log)" >> 01_work/rest_lowmem.log
# if RU still has failures, retry them once under the cap before moving on
if grep -qE '^(BLACK|MISSING|STALE|UNREADABLE)' 01_work/verify_RU_r2.log; then
  grep -E '^(BLACK|MISSING|STALE|UNREADABLE)' 01_work/verify_RU_r2.log \
    | sed -E 's/^(BLACK|MISSING|STALE|UNREADABLE)[[:space:]]+//; s/ \(.*$//' \
    | sed -E 's/_([0-9]+)$/|\1/' | sort -u > 01_work/rerender_RU.txt
  find 02_renders -name '*.m4v' -delete 2>/dev/null
  bash 01_work/scripts/rerender_wl_lowmem.sh RU 20 40 >> 01_work/rest_lowmem.log 2>&1
  bash 01_work/scripts/verify_edited.sh RU > 01_work/verify_RU_r2.log 2>&1
  echo "[$(date +%H:%M:%S)] RU retry verify exit=$? :: $(tail -1 01_work/verify_RU_r2.log)" >> 01_work/rest_lowmem.log
fi
bash 01_work/scripts/render_rest_lowmem.sh FR NL
