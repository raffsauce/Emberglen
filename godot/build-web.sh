#!/usr/bin/env bash
# Build the Godot web export (WebAssembly) into public/ (served at the site root).
# Usage: godot/build-web.sh [output_dir]   (default: ../public relative to the godot project)
# The classic JavaScript client stays at public/classic.html (served at /classic).
set -euo pipefail
PROJECT_DIR="$(cd "$(dirname "$0")" && pwd)"
OUT_DIR="${1:-$PROJECT_DIR/../public}"
OUT_DIR="$(cd "$OUT_DIR" && pwd)"
GODOT_BIN="${GODOT_BIN:-/tmp/godot/Godot_v4.8-stable_linux.x86_64}"

# One shared data file lives at public/shared/data.json; copy it into the Godot project for the build.
cp "$PROJECT_DIR/../public/shared/data.json" "$PROJECT_DIR/shared/data.json"

# Keep the classic JS client page; the Godot loader takes public/index.html.
if [ -f "$OUT_DIR/index.html" ] && grep -q 'screen-auth' "$OUT_DIR/index.html"; then
  cp "$OUT_DIR/index.html" "$OUT_DIR/classic.html"
fi

TEMPLATE_DIR="$HOME/.local/share/godot/export_templates/4.8.stable"
if [ ! -f "$TEMPLATE_DIR/web_nothreads_release.zip" ]; then
  echo "Missing web export template ($TEMPLATE_DIR/web_nothreads_release.zip)." >&2
  exit 1
fi
"$GODOT_BIN" --headless --path "$PROJECT_DIR" --import > /tmp/godot-import.log 2>&1 || true
rm -f "$OUT_DIR/index.html" "$OUT_DIR/index.js" "$OUT_DIR/index.wasm" "$OUT_DIR/index.pck"
"$GODOT_BIN" --headless --path "$PROJECT_DIR" --export-release "Web" "$OUT_DIR/index.html" > /tmp/godot-web-export.log 2>&1 || {
  echo "Godot web export failed. Log tail:" >&2
  grep -E 'ERROR|error|failed' /tmp/godot-web-export.log | tail -8 >&2
  exit 1
}
[ -s "$OUT_DIR/index.html" ] && [ -s "$OUT_DIR/index.wasm" ] && [ -s "$OUT_DIR/index.pck" ] || {
  echo "Godot web export did not write index.html/index.wasm/index.pck." >&2
  tail -12 /tmp/godot-web-export.log >&2
  exit 1
}
echo "Web export written to $OUT_DIR ($(du -sh "$OUT_DIR/index.pck" "$OUT_DIR/index.wasm" | awk '{print $1}' | tr '\n' ' '))"
