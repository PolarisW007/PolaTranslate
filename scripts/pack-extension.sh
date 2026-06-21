#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MANIFEST="$ROOT_DIR/manifest.json"
ARTIFACT_DIR="${ARTIFACT_DIR:-$ROOT_DIR/release/artifacts}"
STAGING_DIR="$ARTIFACT_DIR/staging"

VERSION="$(node -e "const m=require(process.argv[1]); console.log(m.version)" "$MANIFEST")"
NAME="PolaTranslate-${VERSION}"
ZIP_PATH="$ARTIFACT_DIR/${NAME}.zip"
CRX_PATH="$ARTIFACT_DIR/${NAME}.crx"

rm -rf "$STAGING_DIR"
mkdir -p "$STAGING_DIR" "$ARTIFACT_DIR"

copy_path() {
  local path="$1"
  mkdir -p "$STAGING_DIR/$(dirname "$path")"
  cp -R "$ROOT_DIR/$path" "$STAGING_DIR/$path"
}

copy_path manifest.json
copy_path background
copy_path content
copy_path icons
copy_path lib
copy_path options
copy_path popup

rm -f "$ZIP_PATH"
(cd "$STAGING_DIR" && zip -qr "$ZIP_PATH" .)

echo "Created ZIP: $ZIP_PATH"

if [[ -n "${CHROME_EXTENSION_KEY:-}" ]]; then
  CHROME_BIN="${CHROME_BIN:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
  if [[ ! -x "$CHROME_BIN" ]]; then
    echo "Chrome binary not found: $CHROME_BIN" >&2
    exit 1
  fi
  if [[ ! -f "$CHROME_EXTENSION_KEY" ]]; then
    echo "CHROME_EXTENSION_KEY not found: $CHROME_EXTENSION_KEY" >&2
    exit 1
  fi

  rm -f "$CRX_PATH"
  "$CHROME_BIN" \
    --pack-extension="$STAGING_DIR" \
    --pack-extension-key="$CHROME_EXTENSION_KEY" >/dev/null

  mv "$ARTIFACT_DIR/staging.crx" "$CRX_PATH"
  echo "Created CRX: $CRX_PATH"
else
  echo "Skipped CRX: set CHROME_EXTENSION_KEY=/path/to/extension.pem to build a signed CRX."
fi

rm -rf "$STAGING_DIR"
