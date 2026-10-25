#!/usr/bin/env bash
set -euo pipefail
PROJECT_ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
BUILD_ROOT="${CODEX2M_BUILD_ROOT:-/root/codex2m-web-socks-v49}"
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
# Optional preconfigured real public entry; no sample/default proxy credentials are embedded.
export CODEX2M_DEFAULT_WEB_URL="${CODEX2M_DEFAULT_WEB_URL:-}"
export CODEX2M_PRODUCT_VERSION="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1],encoding="utf-8"))["releaseVersion"])' "$PROJECT_ROOT/config/product-release-产品发布信息-v1.json")"
mkdir -p "$BUILD_ROOT" "$PROJECT_ROOT/.codexbridge/android/artifacts"
python3 - "$PROJECT_ROOT/apps/mobile-web-socks" "$BUILD_ROOT" <<'PY'
import os, shutil, sys
from pathlib import Path
from urllib.parse import urlsplit
default = os.environ.get('CODEX2M_DEFAULT_WEB_URL', '')
if default:
    url = urlsplit(default)
    if url.scheme not in ('http', 'https') or not url.hostname or url.username or url.password or url.query or url.fragment:
        raise ValueError('Default web entry must be a real HTTP(S) address without credentials, query or fragment')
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
"$ANDROID_HOME/build-tools/34.0.0/apksigner" verify --verbose --print-certs "$APK"
"$ANDROID_HOME/build-tools/34.0.0/aapt" dump badging "$APK" | grep -E '^(package:|sdkVersion:|targetSdkVersion:|uses-permission:|application:|launchable-activity:)'
DESTINATION="$PROJECT_ROOT/.codexbridge/android/artifacts/codex2m-玻璃工作台-v49.apk"
cp "$APK" "$DESTINATION"
cp "$BUILD_ROOT/probe/build/libs/transport-probe-v36.jar" "$PROJECT_ROOT/.codexbridge/android/artifacts/update-probe-v49.jar"
sha256sum "$DESTINATION"
unset CODEX2M_KEY_PASSWORD
