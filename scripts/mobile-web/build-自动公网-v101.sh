#!/usr/bin/env bash
set -euo pipefail
# Run from WSL; build products stay outside the source tree. Reuses verified local SDK/JDK.
PROJECT_ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
BUILD_ROOT="${CODEX2M_BUILD_ROOT:-/root/codex2m-web-socks-v101}"
export JAVA_HOME="${CODEX2M_JAVA_HOME:-/usr/lib/jvm/java-21-openjdk-amd64}"
export ANDROID_HOME="${CODEX2M_ANDROID_HOME:-/opt/codexbridge-android-sdk-v1}"
export GRADLE_USER_HOME="${CODEX2M_GRADLE_HOME:-/root/codexbridge-gradle-v1}"
export PATH="$JAVA_HOME/bin:$PATH"
GRADLE="${CODEX2M_GRADLE:-$(find "$GRADLE_USER_HOME/wrapper/dists/gradle-8.14.3-bin" -path '*/bin/gradle' -type f -print -quit)}"
test -x "$GRADLE"
export CODEX2M_KEYSTORE="${CODEX2M_SIGNING_KEY:-$PROJECT_ROOT/.codexbridge/android/signing/codexbridge-private-v1.jks}"
PASSWORD_FILE="${CODEX2M_SIGNING_PASSWORD_FILE:-$PROJECT_ROOT/.codexbridge/android/signing/password.txt}"
test -f "$CODEX2M_KEYSTORE" && test -f "$PASSWORD_FILE"
export CODEX2M_KEY_PASSWORD="$(cat "$PASSWORD_FILE")"
mkdir -p "$BUILD_ROOT" "$PROJECT_ROOT/.codexbridge/android/artifacts"
python3 - "$PROJECT_ROOT/apps/mobile-web-socks" "$BUILD_ROOT" <<'PY'
import shutil, sys
from pathlib import Path
source, destination = map(Path, sys.argv[1:])
for item in source.rglob('*'):
    relative = item.relative_to(source)
    if any(part in ('build', '.gradle', '.kotlin') for part in relative.parts): continue
    if item.is_file():
        target = destination / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(item, target)
PY
cd "$BUILD_ROOT"
"$GRADLE" --offline --console=plain :app:assembleRelease :app:lintRelease :probe:transportProbe
APK="$BUILD_ROOT/app/build/outputs/apk/release/app-release.apk"
"$ANDROID_HOME/build-tools/34.0.0/apksigner" verify --verbose "$APK"
"$ANDROID_HOME/build-tools/34.0.0/aapt" dump badging "$APK"
DESTINATION="$PROJECT_ROOT/.codexbridge/android/artifacts/Codex2M-Android-1.0.1-build12.apk"
cp "$APK" "$DESTINATION"
cp "$BUILD_ROOT/probe/build/libs/transport-probe-v36.jar" "$PROJECT_ROOT/.codexbridge/android/artifacts/transport-probe-v36.jar"
sha256sum "$DESTINATION"
unset CODEX2M_KEY_PASSWORD
