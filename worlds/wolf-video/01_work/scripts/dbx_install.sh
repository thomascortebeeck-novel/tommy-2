#!/usr/bin/env bash
# dbx_install.sh <dest-dir-relative-to-ENABLE-package>
# Waits for the browser-pane download in ~/Downloads to go quiet, then extracts
# the .tmp zip into the ENABLE package and deletes it.
#
# The browser pane saves downloads under a GUID .tmp name with no extension, so
# "newest .tmp" is the only handle we have - hence the stability wait (two equal
# size samples) before touching it.
set -u
DEST="${1:?usage: dbx_install.sh <subpath under the ENABLE package>}"
PKG="/c/Users/ThomasCortebeeck/wolf-video/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Enable pillar folder"
DL="$HOME/Downloads"

prev=-1; stable=0
for i in $(seq 1 240); do
  f=$(ls -t "$DL"/*.tmp 2>/dev/null | head -1)
  [ -z "$f" ] && { sleep 5; continue; }
  cur=$(stat -c%s "$f")
  if [ "$cur" = "$prev" ] && [ "$cur" -gt 0 ]; then
    stable=$((stable+1)); [ "$stable" -ge 3 ] && break
  else
    stable=0
  fi
  prev=$cur
  sleep 5
done
[ -z "${f:-}" ] && { echo "NO DOWNLOAD FOUND"; exit 1; }
echo "downloaded $(( cur / 1000000 )) MB"

PYTHONIOENCODING=utf-8 python - "$f" "$PKG" "$DEST" <<'PY'
import zipfile, sys, os, shutil
src, pkg, dest = sys.argv[1], sys.argv[2], sys.argv[3]
out = os.path.join(pkg, dest)
with zipfile.ZipFile(src) as z:
    bad = z.testzip()
    if bad:
        raise SystemExit(f"CORRUPT ZIP at {bad}")
    n = len(z.namelist())
    os.makedirs(out, exist_ok=True)
    z.extractall(out)
print(f"extracted {n} entries -> {dest}")
PY
rc=$?
[ $rc -eq 0 ] && rm -f "$f"
df -h /c | tail -1
exit $rc
