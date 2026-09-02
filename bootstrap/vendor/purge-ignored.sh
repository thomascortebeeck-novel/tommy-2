#!/usr/bin/env bash
# Remove from the vendored copies every file the ORIGINAL repo deliberately
# gitignores. The vendor script bypassed per-project .gitignore, which pulled in
# credentials the projects had explicitly excluded.
set -uo pipefail

SRC_ROOT="/c/Users/ThomasCortebeeck"
DEST_ROOT="$SRC_ROOT/tommy-2/worlds"
REPORT="/tmp/purged-ignored.txt"
: > "$REPORT"

WORLDS="novel-experience-paperclip novel-experience-comm-flows novel-experience-flowfix luwte ora-retreats wolf-video waypoint techwolf techwolf-presentation kidsnovel momento aiwebatelier aiwebatelier-video-studio"

total=0
for w in $WORLDS; do
  src="$SRC_ROOT/$w"; dest="$DEST_ROOT/$w"
  [ -d "$src/.git" ] || continue
  [ -d "$dest" ] || continue

  n=0
  while IFS= read -r rel; do
    [ -z "$rel" ] && continue
    target="$dest/$rel"
    if [ -e "$target" ]; then
      echo "$w/$rel" >> "$REPORT"
      rm -f "$target"
      n=$((n+1))
    fi
  done < <(git -C "$src" ls-files --others --ignored --exclude-standard 2>/dev/null)

  [ "$n" -gt 0 ] && printf '%-32s purged %s ignored files\n' "$w" "$n"
  total=$((total+n))
done

echo "----"
echo "total purged: $total"
echo "worlds size now: $(du -sh "$DEST_ROOT" 2>/dev/null | cut -f1)"
