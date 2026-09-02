#!/usr/bin/env bash
# Wait for the IT/DE/NL/RU version-stack upload to finish, then do ES + FR.
# Serial on purpose: two uploaders against the v4 API trip 429 rate limiting.
set -u
LOG=/c/Users/ThomasCortebeeck/wolf-video/01_work/upload_versions.log
ES=/c/Users/ThomasCortebeeck/wolf-video/01_work/upload_versions_esfr.log
cd /c/Users/ThomasCortebeeck/wolf-video/01_work/frameio
# the driver prints "stacked N file(s); M already current" exactly once, at the end
while ! grep -qE '^stacked [0-9]+ file\(s\)' "$LOG"; do sleep 20; done
echo "=== first run finished, starting ES FR ===" 
python -u upload_versions.py ES FR --go > "$ES" 2>&1
echo "=== ES FR done ==="
