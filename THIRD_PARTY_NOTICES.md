# Third-party notices / 第三方说明

- Codex2M builds on Gan-Xing/CodexBridge. Original contributors are acknowledged in both README files and the project license.
- npm and pnpm dependencies retain their individual licenses. Versions are recorded in `package-lock.json` and `apps/web/pnpm-lock.yaml`; dependency caches are not committed.
- Android dependencies, including AndroidX and ZXing, retain their upstream licenses. Existing bundled notices remain under `apps/mobile-web-socks/app/src/main/assets/licenses/`.
- Codex is an externally installed program. This repository does not redistribute Codex, account credentials, or conversation data.
- Windows packaging bundles Node.js and operator-supplied cloudflared. Their matching license files must accompany the binaries; the build places them in `ThirdParty/`.
- Historical private EasyTier deployment materials are excluded from this source publication. Tailscale and EasyTier are listed as future evaluation directions, not bundled networking engines in this release.

项目许可不替代第三方依赖、外部程序及商标的各自声明。请在再次分发二进制安装包时一并保留其许可证与必要说明。
