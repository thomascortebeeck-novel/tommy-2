#!/usr/bin/env bash
# Wait for the ES/FR version-stack upload to finish, then verify all 6 languages.
set -u
W=/c/Users/ThomasCortebeeck/wolf-video/01_work
cd "$W/frameio"
while ! grep -qE '^stacked [0-9]+ file\(s\)' "$W/upload_versions_esfr.log" 2>/dev/null; do sleep 20; done
echo "=== ES/FR upload finished, verifying all 6 languages ==="
python -u verify_versions.py IT DE NL RU ES FR > "$W/verify_versions.log" 2>&1
echo "=== VERIFY EXIT $? ==="
tail -12 "$W/verify_versions.log"
