#!/usr/bin/env bash
# Installs the standalone Agent Archive CLI (and optionally the desktop app on
# Linux) from official GitHub Releases. Readable and reviewable before running.
set -euo pipefail

REPO="OPBR/agent-archive"
API="https://api.github.com/repos/${REPO}/releases/latest"
INSTALL_DIR="${HOME}/.local/bin"

need() { command -v "$1" >/dev/null 2>&1; }

api_get() { curl -fsSL "$1"; }

platform="$(uname -s | tr '[:upper:]' '[:lower:]')"
arch="$(uname -m)"
case "$arch" in
  x86_64|amd64) aa_arch="x64" ;;
  arm64|aarch64) aa_arch="arm64" ;;
  *) echo "Unsupported architecture: $arch" >&2; exit 1 ;;
esac

release_json="$(api_get "$API")"
tag="$(printf '%s' "$release_json" | sed -n 's/.*"tag_name": *"\([^"]*\)".*/\1/p' | head -n1)"
version="${tag#v}"
if [ -z "$version" ]; then
  echo "Could not determine latest release version" >&2
  exit 1
fi

download() {
  url="$1"; dest="$2"
  echo "Downloading $url"
  curl -fL --retry 2 -o "$dest" "$url"
}

if [ "$platform" = "darwin" ]; then
  if need brew; then
    echo "Installing desktop app with Homebrew..."
    brew install --cask opbr/tap/agent-archive
    exit 0
  fi
  echo "Homebrew is not installed. Download the matching DMG from:"
  echo "  https://github.com/${REPO}/releases/tag/${tag}"
  echo "  (${arch} -> $([ "$aa_arch" = "arm64" ] && echo aarch64 || echo x64).dmg)"
  echo "Or install the standalone CLI:"
  mkdir -p "$INSTALL_DIR"
  download "https://github.com/${REPO}/releases/download/${tag}/aa-macos-${aa_arch}" "${INSTALL_DIR}/aa"
  chmod +x "${INSTALL_DIR}/aa"
  echo "Installed ${INSTALL_DIR}/aa"
  exit 0
fi

if [ "$platform" = "linux" ]; then
  mkdir -p "$INSTALL_DIR"
  download "https://github.com/${REPO}/releases/download/${tag}/aa-linux-${aa_arch}" "${INSTALL_DIR}/aa"
  chmod +x "${INSTALL_DIR}/aa"
  echo "Installed ${INSTALL_DIR}/aa"
  if [ "${1:-}" = "--app" ]; then
    appimage="Agent.Archive_${version}_$([ "$aa_arch" = "arm64" ] && echo aarch64 || echo amd64).AppImage"
    download "https://github.com/${REPO}/releases/download/${tag}/${appimage}" "${INSTALL_DIR}/agent-archive.AppImage"
    chmod +x "${INSTALL_DIR}/agent-archive.AppImage"
    echo "Installed ${INSTALL_DIR}/agent-archive.AppImage"
  fi
  echo "Ensure ${INSTALL_DIR} is on PATH."
  exit 0
fi

echo "This script supports macOS and Linux. On Windows run scripts/install.ps1." >&2
exit 1
