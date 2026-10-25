[English](README.en.md) | [简体中文](README.md)

# Codex2M

<img src="apps/web/public/pwa/icon-192-v2.png" alt="Codex2M Logo" width="96">

Continue desktop Codex conversations through the web and Android client, with automatic public access and optional SOCKS5 routing.

This source corresponds to Windows Build 101 and Android Build 12, with product version 1.0.1.

## Demo video

A recording of mobile interaction and the conversation interface, approximately 46 seconds long. Click the thumbnail to view the video.

[![Codex2M mobile demo video](docs/media/codex2m-视频封面-v1.jpg)](docs/media/codex2m-项目效果-v1.mp4)

[View or download the full video (MP4)](docs/media/codex2m-项目效果-v1.mp4)

## Project highlights

**Preserve the original UI, local Skills and plugins, and continuity of conversation history across desktop and mobile.** Codex2M uses the computer's existing Codex environment, retaining conversation layouts, core interactions, and the presentation of images, documents, and HTML pages wherever possible.

- **Familiar UI**: retains the existing interface and interactions while adapting them to phone screens, preserving familiar conversation browsing and controls where possible.
- **Reuse local Skills**: reads the skills enabled in desktop Codex and retains the existing configuration. Continue using Codex from your phone without reinstalling those skills on the phone.
- **Retain local plugins**: displays installed desktop plugins and their enabled status, using the computer's existing Codex plugin environment. Plugin execution and permissions remain on the computer.
- **Synchronized history and conversation continuity**: reads and refreshes real desktop conversation records, allowing you to review history, continue existing conversations, and follow reply progress from your phone within the same conversation.
- **Inline image previews**: displays PNG, JPG, GIF, WebP, and SVG images in conversations, with an option to open them in a new window.
- **Document and file access**: preserves links to PDF, TXT, Markdown, CSV, JSON, and other supported files. Opening and preview behavior depends on the browser and device.
- **HTML page presentation**: embeds HTML previews in conversations and handles related local images, CSS, and JavaScript to preserve page layout, styling, and interactions where possible.
- **Desktop-to-mobile continuity**: accesses desktop Codex conversations through the web or Android client, with QR pairing, automatic public access, and optional SOCKS5 routing.

Staying close to the original experience is a design goal, not a guarantee of identical behavior across all devices, file formats, and pages.

## Modules

- `apps/web`: web interface and server endpoints.
- `apps/desktop-windows`: Windows companion, public tunnel, and installer.
- `apps/mobile-web-socks`: Android WebView, QR pairing, and SOCKS5.
- `src` and `packages`: original engine and shared modules.
- `scripts`: original build and support tooling.

## Run from source

Requires Node.js 24+ and an installed, signed-in Codex. Run these commands from the repository root:

```powershell
npm ci
npx --yes pnpm@10 --dir apps/web install --frozen-lockfile
npm run build:release
npm --prefix apps/web run build -- --webpack
```

For a new environment, set your login credentials in the current PowerShell process:

```powershell
$env:CODEXBRIDGE_WEB_USERNAME = Read-Host 'Login username'
$password = Read-Host 'Login password' -AsSecureString
$env:CODEXBRIDGE_WEB_PASSWORD = [System.Net.NetworkCredential]::new('', $password).Password
$env:CODEXBRIDGE_WEB_SESSION_SECRET = [guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N')
npm --prefix apps/web exec -- next start --hostname 127.0.0.1 --port 3000
```

The local endpoint is `http://127.0.0.1:3000`. Environments with an existing account retain that account. These commands start the web service only; mobile access requires a reachable endpoint. The Windows companion provides automatic public tunneling. Accounts, conversation data, signing keys, and prebuilt installers are not included.

## Build the clients

Windows x64 builds require Python 3.12, the .NET Framework 4.8 compiler, and the web dependencies above. Supply cloudflared, its matching license, and a source note under `.codexbridge/desktop/dependencies/` as `cloudflared.exe`, `cloudflared-LICENSE.txt`, and `cloudflared-source.txt`, then run:

```powershell
py -3.12 -m venv venv-3.12
$env:CODEX2M_DESKTOP_BUNDLE = '1'
$env:CODEX2M_NEXT_DIST_DIR = '.next-desktop-v60'
npm --prefix apps/web run build -- --webpack
./venv-3.12/Scripts/python.exe scripts/desktop/build-电脑安装包-v101.py
```

Installers are written to `.codexbridge/desktop/artifacts/`. The build bundles the local Node.js runtime and obtains its matching license. Installers are not Windows code-signed.

Android builds require JDK 21, Android SDK 34, and a compatible Gradle version; local verification used Gradle 8.14.3. No Gradle Wrapper is included:

```powershell
gradle -p apps/mobile-web-socks :app:assembleDebug :app:lintDebug
```

For release signing, configure `CODEX2M_KEYSTORE` and `CODEX2M_KEY_PASSWORD`, using key alias `codexbridge`. Private default update endpoints are disabled. Self-hosted updates require your own manifests and signature-verification public keys.

## Workflow

Sign into Codex on the computer, start the companion, configure an account, wait for the public endpoint, then pair the phone by scanning its QR code.

SOCKS5 is optional. Public-tunnel QR codes select direct access. Temporary endpoints may change after restarting and require pairing again.

## Future plans

We will consider evaluating networking and connectivity options such as **Tailscale and EasyTier** to make connecting computers and phones more convenient. Integration decisions will depend on practical testing, user experience, and maintenance costs. This is a future direction, not a claim that these integrations are already complete.

## Compatibility

Internal package/class names, environment variables, cookies, and Android identifiers remain unchanged for compatibility. No business logic or dependency versions were changed.

## Verification and license

Repository: [lavineyangleo/Codex2M](https://github.com/lavineyangleo/Codex2M). See the [MIT LICENSE](LICENSE) and [third-party notices](THIRD_PARTY_NOTICES.md).

Production-module compilation, the production web build, and 30 core session/configuration tests passed locally. CI runs the same core checks. `build:release` compiles production modules; it does not imply that all historical experiments and tests pass type checking. Desktop synchronization depends on Codex protocols and local state. Cross-device networking and physical-phone behavior still need verification in the intended environment.

## Acknowledgments

We thank [Gan-Xing](https://github.com/Gan-Xing) and the contributors to [CodexBridge](https://github.com/Gan-Xing/CodexBridge) for the original codebase on which Codex2M was built. Codex2M extends that foundation with mobile access, a Windows companion, an Android client, QR pairing, and SOCKS5 connectivity.

We appreciate the original authors' work and willingness to share it. Existing copyright and license notices are retained.
