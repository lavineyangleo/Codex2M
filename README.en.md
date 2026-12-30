[English](README.en.md) | [简体中文](README.md)

# Codex2M

<img src="apps/web/public/pwa/icon-192-v2.png" alt="Codex2M Logo" width="88">

Browse desktop Codex projects and conversations from a phone browser or the Android client. Continue a thread, preview files, or open your personal library. Code and tools run on your computer.

**1.0.5** · Windows x64 Build 234 · Android Build 22 (Android 8.0+) · Default web port `5659`

[Run from source](#run-from-source) · [Connect a phone](#connect-a-phone) · [Build the clients](#build-the-clients) · [Optional services](#optional-services)

[![Watch the Android walkthrough](docs/media/codex2m-视频封面-v1.jpg)](docs/media/codex2m-项目效果-v1.mp4)

[Android walkthrough · MP4, about 46 seconds](docs/media/codex2m-项目效果-v1.mp4). Recorded on an earlier build with the device name masked. The current layout differs.

## What you can do

- **Continue a conversation.** Browse projects, pins, or activity grouped by date. Refresh from the top bar and type `@` to choose a local Skill.
- **Explore an alternative.** Fork a thread with its context, or create a Git worktree to isolate code changes. A worktree starts at a commit and excludes uncommitted edits.
- **Review files.** Check multiple image thumbnails before sending. Click a PDF, CSV, Word, or HTML attachment to open the reader. Close it at the top right or download the original.
- **Organize reading.** Select a local folder in library settings. Each WeChat article stays with its papers. Browse related articles by tag and discuss them on a dedicated AI chat page.

## Run from source

Use Node.js 24, npm, and a signed-in Codex desktop app. Run these PowerShell commands at the repository root to install locked dependencies and build:

```powershell
npm ci --ignore-scripts --no-audit --no-fund
npx --yes pnpm@10.34.10 --dir apps/web install --frozen-lockfile --ignore-scripts --config.node-linker=hoisted
npm run build:release
npm --prefix apps/web run typecheck
npm --prefix apps/web run build
```

Configure the web login and start the server in the same window. If `codex` is not on PATH, set `CODEX_REAL_BIN` to the absolute path of the local Codex executable before starting.

```powershell
$env:CODEXBRIDGE_WEB_USERNAME = Read-Host 'Username'
$loginPassword = Read-Host 'Password' -AsSecureString
$env:CODEXBRIDGE_WEB_PASSWORD = [System.Net.NetworkCredential]::new('', $loginPassword).Password
$env:CODEXBRIDGE_WEB_SESSION_SECRET = [guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N')
npm --prefix apps/web start
```

Open the [local login page](http://127.0.0.1:5659/login). An existing local owner account takes precedence. The example sets credentials for this shell and its children. Regenerating the session secret invalidates old logins. Set `CODEXBRIDGE_WEB_STATE_DIR` for an isolated state directory; the default is `.codexbridge` under the current user's home.

## Connect a phone

1. Start Codex on the computer and verify that your projects are visible. The web command above listens on loopback only. On the phone, `127.0.0.1` points to the phone itself.
2. With the Windows client, set up the account in the tray app and wait for the public tunnel. If you already have a reachable endpoint, set `CODEXBRIDGE_WEB_PUBLIC_URL` before starting the web app from source. Pair again if the temporary public address changes.
3. Open [Connect a phone](http://127.0.0.1:5659/connect) on the computer. Scan its QR code with the Android camera or choose an image from the gallery. If you know the computer address, you can also use a pairing code. An optional SOCKS5 relay must be able to reach the service.
4. If history loads but replies fail, save your desktop work before selecting “修复 Codex 连接” in the Windows app. Switching to shared mode restarts Codex. Use “恢复普通 Codex 连接” to revert.

## Build the clients

**Windows x64**: Install the dependencies above, Python 3.12, and the .NET Framework 4.8 compiler. Supply your own `cloudflared.exe`, matching `cloudflared-LICENSE.txt`, and `cloudflared-source.txt` under `.codexbridge/desktop/dependencies/`.

```powershell
py -3.12 -m venv venv-3.12
$env:CODEX2M_DESKTOP_BUNDLE = '1'
$env:CODEX2M_NEXT_DIST_DIR = '.next-desktop-v60'
npm --prefix apps/web run build
./venv-3.12/Scripts/python.exe scripts/desktop/build-电脑安装包-v234.py
Remove-Item Env:CODEX2M_DESKTOP_BUNDLE, Env:CODEX2M_NEXT_DIST_DIR
```

The unsigned installer is written to `.codexbridge/desktop/artifacts/`. Packaging uses the local Node.js runtime and its license. A first build may need access to the upstream license file.

**Android**: Use JDK 21, Android SDK 34, and Gradle 8.14.3. The Gradle Wrapper is not included.

```powershell
gradle -p apps/mobile-web-socks :app:assembleDebug :app:lintDebug
```

Find the debug APK in `apps/mobile-web-socks/app/build/outputs/apk/debug/`. For a signed build, provide `CODEX2M_KEYSTORE` and `CODEX2M_KEY_PASSWORD` with key alias `codexbridge`. This source tree excludes the author's signing keys, private update feeds, installers, and runtime data.

## Optional services

Configure only the features you need before starting the service. AI analysis sends questions and relevant excerpts to your selected model endpoint. Use material you are authorized to process and keep pairing codes and service credentials private.

| Feature | Configuration |
| --- | --- |
| Library AI | Set `CODEX2M_AI_BASE_URL`, `CODEX2M_AI_API_KEY`, and `CODEX2M_AI_MODEL`. Chat Completions is the default. For Responses, set `CODEX2M_AI_WIRE_API=responses`. Direct chat needs no executor. Harness mode also requires `EVO_CODE_BIN` pointing to Every Code. |
| WeChat capture | Optional endpoints: `CODEX2M_WECHAT_ARTICLE_URL`, `CODEX2M_WECHAT_PDF_URL`, `CODEX2M_WECHAT_IMAGE_URL`, and `CODEX2M_WECHAT_API_KEY`. |
| Papers and citations | DOI retrieval uses the local `doi2full-text` skill and browser environment. Override paths with `CODEX2M_PAPER_PYTHON` and `DOI2FULL_TEXT_SKILL_DIR`. PDF analysis needs PyMuPDF installed for `py -3.12`. Set `CODEX2M_METADATA_URL` and optionally `CODEX2M_METADATA_API_KEY` for a compatible metadata endpoint. |
| Journal ratings | Set `CODEX2M_JOURNAL_FILE` to an absolute path to your licensed JSON file. Each entry in the top-level `journals` array has a `name` and `ratings` with `field`, `subject`, and `grade`. Without a dataset, no ratings are supplied. |
| Knowledge graph | Supply a trusted `graph.html` and `assets/vis-network.min.js` under `wiki-graph/` in the state directory. The SHA-384 of the script must match the HTML `integrity` value. |
| Media tools | Install FFmpeg and ffprobe on PATH or use `CODEXBRIDGE_FFMPEG_PATH` and `CODEXBRIDGE_FFPROBE_PATH`. |

## Checks and license

[CI](.github/workflows/ci.yml) builds the production modules, runs core session and configuration tests, checks web types, and builds the web app. To run the same test selection:

```powershell
npm test -- test/core/bridge_session_service.test.ts test/providers/codex/config.test.ts test/providers/codex/auth_state.test.ts
```

Local Windows checks covered 30 core tests, production web builds, desktop packaging, and Android debug assembly and lint. The packaged server was checked for login, project and thread listings, library indexing, and on-demand PDF, CSV, DOCX, and HTML previews. Remote replies on a physical phone remain unverified. Desktop integration depends on the local Codex version and login state.

[Repository](https://github.com/lavineyangleo/Codex2M) · [MIT license](LICENSE) · [Third-party notices](THIRD_PARTY_NOTICES.md)

## Acknowledgments

Thank you to [Gan-Xing](https://github.com/Gan-Xing) and the [CodexBridge](https://github.com/Gan-Xing/CodexBridge) contributors for the original codebase. Codex2M builds on it with a Windows client, mobile access, QR pairing, and SOCKS5 support. Original copyright and license notices are preserved.
