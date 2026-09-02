#!/usr/bin/env bash
# Vendor the tommy-2 worlds into tommy-2/worlds/ as plain files.
# Copies only. Originals are never touched.
# Excludes: nested .git, build artifacts, video/binary media, anything >25MB, secrets.
set -uo pipefail

SRC_ROOT="/c/Users/ThomasCortebeeck"
DEST_ROOT="$SRC_ROOT/tommy-2/worlds"
LOG="$SRC_ROOT/tommy-2/worlds/_VENDOR-MANIFEST.md"
SKIPLOG="/tmp/vendor-skipped.txt"

WORLDS="novel-experience-paperclip novel-experience-comm-flows novel-experience-flowfix novel-experience-design luwte ora-retreats wolfoil wolf-video waypoint techwolf techwolf-presentation kidsnovel korea momento aiwebatelier aiwebatelier-spec aiwebatelier-video-studio"

PRUNE_DIRS=".git node_modules dist build .next out .venv venv __pycache__ .dart_tool Pods .firebase .terraform .turbo coverage .cache .gradle DerivedData .parcel-cache .svelte-kit .expo Beeldmateriaal"

MEDIA_EXT="mp4 mov avi mkv mxf webm m4v wmv flv mpg mpeg wav aiff aif flac zip 7z rar gz tgz bz2 xz iso dmg exe dll so dylib psd ai prproj aep sketch pkg msi jar bin img ttf_bak"

MAXSIZE="25M"

# ---- build find expressions ----
prune_expr=()
first=1
for d in $PRUNE_DIRS; do
  if [ $first -eq 1 ]; then prune_expr+=( -name "$d" ); first=0
  else prune_expr+=( -o -name "$d" ); fi
done

media_expr=()
for e in $MEDIA_EXT; do
  media_expr+=( ! -iname "*.${e}" )
done

secret_expr=( ! -name '.env' ! -name '.env.*' ! -name 'client_secret*.json'
              ! -name '*.pem' ! -name '*.key' ! -name '*.p12' ! -name '*.keystore'
              ! -name 'serviceAccount*.json' ! -name '*.jks' )
# keep the harmless templates
keep_examples() { grep -vE '\.env\.example$|\.env\.sample$' ; }

: > "$SKIPLOG"
mkdir -p "$DEST_ROOT"

printf '%-34s %10s %8s %8s\n' "WORLD" "COPIED" "FILES" "SKIPPED"
for w in $WORLDS; do
  src="$SRC_ROOT/$w"
  [ -d "$src" ] || { printf '%-34s %10s\n' "$w" "MISSING"; continue; }
  dest="$DEST_ROOT/$w"
  mkdir -p "$dest"

  list=$(mktemp)
  ( cd "$src" && find . \
      \( -type d \( "${prune_expr[@]}" \) -prune \) -o \
      \( -type f ! -size "+$MAXSIZE" "${media_expr[@]}" "${secret_expr[@]}" -print \) \
      2>/dev/null ) > "$list"

  # record what we deliberately left behind
  ( cd "$src" && find . \
      \( -type d \( "${prune_expr[@]}" \) -prune \) -o \
      \( -type f \( -size "+$MAXSIZE" -o $(printf -- '-iname *.%s -o ' $MEDIA_EXT | sed 's/ -o $//') \) \
         -printf "$w/%p\t%s\n" \) 2>/dev/null ) >> "$SKIPLOG"

  nfiles=$(wc -l < "$list")
  if [ "$nfiles" -gt 0 ]; then
    ( cd "$src" && tar --verbatim-files-from --no-recursion -cf - -T "$list" 2>/dev/null ) \
      | ( cd "$dest" && tar -xf - 2>/dev/null )
  fi
  rm -f "$list"

  size=$(du -sh "$dest" 2>/dev/null | cut -f1)
  nskip=$(grep -c "^$w/" "$SKIPLOG" 2>/dev/null || echo 0)
  printf '%-34s %10s %8s %8s\n' "$w" "$size" "$nfiles" "$nskip"
done

echo
echo "TOTAL vendored: $(du -sh "$DEST_ROOT" 2>/dev/null | cut -f1)"
echo "Largest file now in worlds/:"
find "$DEST_ROOT" -type f -printf '%s\t%p\n' 2>/dev/null | sort -rn | head -3 \
  | awk '{printf "  %.1fMB  %s\n", $1/1048576, $2}'
