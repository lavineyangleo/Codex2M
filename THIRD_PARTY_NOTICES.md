# Third-party notices / 第三方说明

- Codex2M builds on Gan-Xing/CodexBridge. Original contributors are acknowledged in both README files and the project license.
- npm and pnpm dependencies retain their individual licenses. Versions are recorded in `package-lock.json` and `apps/web/pnpm-lock.yaml`; dependency caches are not committed.
- Android dependencies, including AndroidX and ZXing, retain their upstream licenses. Existing bundled notices remain under `apps/mobile-web-socks/app/src/main/assets/licenses/`.
- Codex is an externally installed program. This repository does not redistribute Codex, account credentials, or conversation data.
- Windows packaging bundles Node.js and operator-supplied cloudflared. Their matching license files must accompany the binaries; the build places them in `ThirdParty/`.
- The web reader uses PDF.js (`pdfjs-dist`, Apache-2.0), Papa Parse (MIT), Mammoth (BSD-2-Clause), `@file-viewer/doc` (MIT), DOMPurify (MPL-2.0 OR Apache-2.0) and Marked (MIT). The build loader rewrites PDF.js's optional Node dependency lookup to avoid embedding the build path. React, Next.js, and Lucide icons retain their upstream notices.
- The desktop packager excludes the optional `ffmpeg-static` (GPL-3.0-or-later) and `ffprobe-static` packages. Media features can invoke separately installed executables. A wrapper's license does not cover all possible builds of its external binary.
- EasyTier and Tailscale are optional external tools, not bundled network engines. The helper scripts do not include a provisioned network. Every Code, the DOI retrieval skill, PyMuPDF, graph snapshots, and journal rating datasets are also supplied separately.

项目许可不替代第三方依赖、外部程序、数据及商标的各自声明。安装包构建时会保留项目许可、前端依赖的许可文件以及 Node.js 和 cloudflared 的来源与许可。再次分发二进制文件时请核对实际使用的版本并保留所需声明。
