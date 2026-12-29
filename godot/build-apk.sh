#!/usr/bin/env bash
# Build an installable Android APK from the Godot 4.8 project (debug key, arm64-v8a).
# Usage: godot/build-apk.sh <output.apk> [preset_name]
# Needs: /tmp/godot/Godot_v4.8-stable_linux.x86_64, Android SDK in ANDROID_HOME
# (platform android-36 + build-tools 36.1.0), JDK in JAVA_HOME, and Godot export
# templates in $HOME/.local/share/godot/export_templates/4.8.stable.
set -uo pipefail

if [ $# -lt 1 ]; then
  echo "Usage: $0 <output.apk> [preset_name]" >&2
  exit 2
fi

PROJECT_DIR="$(cd "$(dirname "$0")" && pwd)"
OUT_APK="$1"
PRESET="${2:-Android}"
case "$OUT_APK" in /*) ;; *) OUT_APK="$(pwd)/$OUT_APK" ;; esac
mkdir -p "$(dirname "$OUT_APK")"

GODOT_BIN="${GODOT_BIN:-/tmp/godot/Godot_v4.8-stable_linux.x86_64}"
export JAVA_HOME="${JAVA_HOME:-/tmp/atools/jdk}"
export ANDROID_HOME="${ANDROID_HOME:-/tmp/atools/sdk}"
export ANDROID_SDK_ROOT="$ANDROID_HOME"
export PATH="$JAVA_HOME/bin:$PATH"

if [ ! -x "$GODOT_BIN" ]; then
  echo "Godot binary not found at $GODOT_BIN" >&2
  exit 1
fi

TEMPLATE_DIR="$HOME/.local/share/godot/export_templates/4.8.stable"
if [ ! -f "$TEMPLATE_DIR/android_debug.apk" ]; then
  echo "Godot Android templates missing in $TEMPLATE_DIR (need android_debug.apk, android_release.apk, android_source.zip, version.txt)." >&2
  echo "Re-extract them from Godot_v4.8-stable_export_templates.tpz (see README notes)." >&2
  exit 1
fi

# Debug keystore for signing (created once, outside the repo).
KEYSTORE="$HOME/.android/debug.keystore"
if [ ! -f "$KEYSTORE" ]; then
  mkdir -p "$(dirname "$KEYSTORE")"
  "$JAVA_HOME/bin/keytool" -keyalg RSA -genkeypair -keystore "$KEYSTORE" \
    -storepass android -alias androiddebugkey -keypass android \
    -dname "CN=Android Debug,O=Android,C=US" -validity 10000 \
    -deststoretype pkcs12 >/dev/null 2>&1 || { echo "Could not create debug keystore." >&2; exit 1; }
fi

# Godot editor settings must point at our JDK, Android SDK and debug keystore.
# If the settings file is missing, let the headless editor create a default one first.
SETTINGS="$HOME/.config/godot/editor_settings-4.8.tres"
if [ ! -f "$SETTINGS" ]; then
  "$GODOT_BIN" --headless --path "$PROJECT_DIR" --editor --quit >/dev/null 2>&1 || true
fi
if [ -f "$SETTINGS" ]; then
  SETTINGS="$SETTINGS" KEYSTORE="$KEYSTORE" JAVA_HOME="$JAVA_HOME" ANDROID_HOME="$ANDROID_HOME" python3 - <<'PY'
import os, re
p = os.environ['SETTINGS']
try:
    s = open(p).read()
except OSError:
    raise SystemExit(0)
vals = {
    'export/android/debug_keystore': os.environ['KEYSTORE'],
    'export/android/debug_keystore_pass': 'android',
    'export/android/debug_keystore_user': 'androiddebugkey',
    'export/android/java_sdk_path': os.environ['JAVA_HOME'],
    'export/android/android_sdk_path': os.environ['ANDROID_HOME'],
}
changed = False
for k, v in vals.items():
    line = '%s = "%s"' % (k, v)
    pat = r'^' + re.escape(k) + r' = .*$'
    if re.search(pat, s, re.M):
        ns = re.sub(pat, lambda m: line, s, flags=re.M)
    else:
        ns = s.rstrip('\n') + '\n' + line + '\n'
    if ns != s:
        s = ns
        changed = True
if changed:
    open(p, 'w').write(s)
PY
fi

# Godot 4.8 checks the project for Android's texture import flag before building.
if ! grep -q 'import_etc2_astc=true' "$PROJECT_DIR/project.godot"; then
  echo "project.godot needs textures/vram_compression/import_etc2_astc=true under [rendering]." >&2
  exit 1
fi

if [ ! -f "$PROJECT_DIR/export_presets.cfg" ]; then
  echo "Missing $PROJECT_DIR/export_presets.cfg (needs a preset named '$PRESET' for platform Android)." >&2
  exit 1
fi

cp "$PROJECT_DIR/../public/shared/data.json" "$PROJECT_DIR/shared/data.json"
"$GODOT_BIN" --headless --path "$PROJECT_DIR" --import > /tmp/godot-import.log 2>&1 || true
rm -f "$OUT_APK"
"$GODOT_BIN" --headless --path "$PROJECT_DIR" --export-debug "$PRESET" "$OUT_APK" > /tmp/godot-export.log 2>&1
RC=$?
if [ $RC -ne 0 ] || [ ! -s "$OUT_APK" ]; then
  echo "Godot Android export failed (exit $RC). Log tail:" >&2
  grep -E 'ERROR|error|failed' /tmp/godot-export.log | tail -8 >&2
  exit 1
fi
echo "APK written: $OUT_APK ($(du -h "$OUT_APK" | cut -f1))"
exit 0
