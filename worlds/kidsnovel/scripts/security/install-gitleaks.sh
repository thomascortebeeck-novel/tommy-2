#!/usr/bin/env bash
# Portable gitleaks installer for the kidsnovel pre-commit hook.
# - Skips if a system-wide `gitleaks` is already on PATH.
# - Otherwise downloads the official release binary to .tmp-tools/.
# Works on Linux, macOS, Windows (Git Bash).
set -euo pipefail

GITLEAKS_VERSION="${GITLEAKS_VERSION:-8.21.2}"
REPO_ROOT="$(git rev-parse --show-toplevel 2>/dev/null || pwd)"
TOOLS_DIR="$REPO_ROOT/.tmp-tools"

# Already installed system-wide?
if command -v gitleaks >/dev/null 2>&1; then
  command -v gitleaks
  exit 0
fi

# Already installed locally?
BIN="$TOOLS_DIR/gitleaks"
[[ "$OSTYPE" == "msys" || "$OSTYPE" == "cygwin" || -n "${WINDIR:-}" ]] && BIN="$TOOLS_DIR/gitleaks.exe"
if [[ -x "$BIN" ]]; then
  echo "$BIN"
  exit 0
fi

mkdir -p "$TOOLS_DIR"

# Detect platform / arch
OS=""
ARCH="x64"
case "$(uname -s)" in
  Linux*) OS="linux" ;;
  Darwin*) OS="darwin" ;;
  MINGW*|MSYS*|CYGWIN*) OS="windows" ;;
  *) echo "unsupported OS: $(uname -s)" >&2; exit 1 ;;
esac
case "$(uname -m)" in
  x86_64|amd64) ARCH="x64" ;;
  arm64|aarch64) ARCH="arm64" ;;
  *) echo "unsupported arch: $(uname -m)" >&2; exit 1 ;;
esac

EXT="tar.gz"
[[ "$OS" == "windows" ]] && EXT="zip"
URL="https://github.com/gitleaks/gitleaks/releases/download/v${GITLEAKS_VERSION}/gitleaks_${GITLEAKS_VERSION}_${OS}_${ARCH}.${EXT}"

echo "Downloading gitleaks v${GITLEAKS_VERSION} (${OS}/${ARCH})..." >&2
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
curl -fsSL "$URL" -o "$TMP/gitleaks.$EXT"

if [[ "$EXT" == "zip" ]]; then
  unzip -o "$TMP/gitleaks.$EXT" -d "$TMP" >/dev/null
else
  tar -xzf "$TMP/gitleaks.$EXT" -C "$TMP"
fi

SRC="$TMP/gitleaks"
[[ "$OS" == "windows" ]] && SRC="$TMP/gitleaks.exe"
cp "$SRC" "$BIN"
chmod +x "$BIN"

echo "$BIN"
