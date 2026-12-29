#!/usr/bin/env bash
set -euo pipefail

REPO="${1:-zenkey-opt/bitwarden-clients-clef}"
INSTALL_DIR="${2:-$HOME/BitwardenClefExtension}"

echo "Checking latest release from https://github.com/${REPO} ..."
RELEASE_JSON=$(curl -fsSL -H "Accept: application/vnd.github+json" "https://api.github.com/repos/${REPO}/releases/latest")

TAG_NAME=$(printf '%s' "$RELEASE_JSON" | jq -r '.tag_name')
ASSET_URL=$(printf '%s' "$RELEASE_JSON" | jq -r '.assets[] | select(.name | test("^bitwarden-clef-chrome-mv3-.*\\.zip$")) | .browser_download_url' | head -n 1)

if [[ -z "$ASSET_URL" || "$ASSET_URL" == "null" ]]; then
  echo "Error: No Chrome MV3 zip asset found in release ${TAG_NAME}." >&2
  exit 1
fi

VERSION_FILE="${INSTALL_DIR}/.clef-installed-release"
if [[ -f "$VERSION_FILE" && "$(cat "$VERSION_FILE")" == "$TAG_NAME" ]]; then
  echo "Already up to date (${TAG_NAME}) at ${INSTALL_DIR}"
  exit 0
fi

TMP_DIR=$(mktemp -d)
trap 'rm -rf "$TMP_DIR"' EXIT

echo "Downloading ${TAG_NAME} ..."
curl -fsSL "$ASSET_URL" -o "${TMP_DIR}/ext.zip"
mkdir -p "${TMP_DIR}/unpacked" "$INSTALL_DIR"
unzip -q "${TMP_DIR}/ext.zip" -d "${TMP_DIR}/unpacked"

find "$INSTALL_DIR" -mindepth 1 -maxdepth 1 ! -name ".clef-installed-release" -exec rm -rf {} +
cp -R "${TMP_DIR}/unpacked/." "$INSTALL_DIR/"
printf '%s' "$TAG_NAME" > "$VERSION_FILE"

echo "Updated unpacked extension to ${TAG_NAME} at: ${INSTALL_DIR}"
echo "Open chrome://extensions and click Reload on Bitwarden."
