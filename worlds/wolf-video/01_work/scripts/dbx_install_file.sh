#!/usr/bin/env bash
# dbx_install_file.sh <dest-subpath> <filename>
# Same wait-for-quiet as dbx_install.sh, but the download is a single raw file
# (no zip), so it is just moved into place. Used for multi-GB assets where
# zipping the folder would need double the disk.
set -u
DEST="${1:?dest subpath}"; NAME="${2:?filename}"
PKG="/c/Users/ThomasCortebeeck/wolf-video/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Enable pillar folder"
DL="$HOME/Downloads"
prev=-1; stable=0; f=""
for i in $(seq 1 720); do
  f=$(ls -t "$DL"/*.tmp 2>/dev/null | head -1)
  [ -z "$f" ] && { sleep 5; continue; }
  cur=$(stat -c%s "$f")
  if [ "$cur" = "$prev" ] && [ "$cur" -gt 0 ]; then
    stable=$((stable+1)); [ "$stable" -ge 3 ] && break
  else stable=0; fi
  prev=$cur; sleep 5
done
[ -z "$f" ] && { echo "NO DOWNLOAD FOUND"; exit 1; }
mkdir -p "$PKG/$DEST"
mv "$f" "$PKG/$DEST/$NAME" || exit 1
echo "installed $NAME ($(( cur / 1000000 )) MB)"
df -h /c | tail -1
