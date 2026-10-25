[English](README.en.md) | [简体中文](README.md)

# Codex2M

<img src="apps/web/public/pwa/icon-192-v2.png" alt="Codex2M Logo" width="96">

通过网页和 Android 客户端继续电脑上的 Codex 会话，支持自动公网连接和可选 SOCKS5 通道。

当前源码对应 Windows Build 101、Android Build 12，产品版本为 1.0.1。

## 项目效果视频

手机端操作与会话展示实录，约 46 秒。点击封面查看视频。

[![Codex2M 手机端效果视频](docs/media/codex2m-视频封面-v1.jpg)](docs/media/codex2m-项目效果-v1.mp4)

[查看或下载完整视频（MP4）](docs/media/codex2m-项目效果-v1.mp4)

## 项目特色

**保留原版 UI、本机 Skills 与插件，衔接电脑和手机的对话记录。** Codex2M 沿用电脑端的 Codex 工作环境，注重保留会话布局、主要交互，以及图片、文档、HTML 页面等内容的展示方式，在移动端尽量还原原版的视觉与操作体验。

- **保留原版 UI**：沿用现有界面和交互，结合手机屏幕适配，尽量保持熟悉的会话浏览与操作方式。
- **沿用本机 Skills**：读取电脑端 Codex 已启用的技能，保留现有技能配置；通过手机继续使用本机 Codex，无需在手机上重新安装这些技能。
- **保留本机插件**：展示电脑端已安装插件及其启用状态，沿用本机 Codex 的插件环境；插件的执行与权限仍由电脑端处理。
- **同步对话记录与续聊**：读取并同步展示电脑端的真实会话记录，在手机查看历史、继续原有对话并跟进回复进展，让两端围绕同一会话衔接工作。
- **图片直接预览**：支持 PNG、JPG、GIF、WebP、SVG 等图片在对话中展示，并可在新窗口打开查看。
- **文档与文件访问**：保留 PDF、TXT、Markdown、CSV、JSON 等文件的访问入口；具体打开或预览方式由浏览器和设备能力决定。
- **HTML 页面展示**：支持在会话中嵌入预览 HTML 页面，并处理其本地图片、CSS、JavaScript 等关联资源，尽量保留页面的布局、样式和交互效果。
- **电脑与手机衔接**：通过网页或 Android 客户端访问电脑上的 Codex 会话，配合扫码配对、自动公网连接和可选 SOCKS5 通道，延续已有工作流程。

“尽量还原原版”是项目的设计目标，不代表所有设备、文件格式和页面效果都完全一致。

## 模块

- `apps/web`：网页界面与服务端接口。
- `apps/desktop-windows`：Windows 电脑端、自动公网通道和安装程序。
- `apps/mobile-web-socks`：Android WebView、扫码配对和 SOCKS5。
- `src`、`packages`：原版内核与共享模块。
- `scripts`：原版构建和辅助工具。

## 从源码运行

需要 Node.js 24+，以及已安装并登录的 Codex。以下命令在仓库根目录执行：

```powershell
npm ci
npx --yes pnpm@10 --dir apps/web install --frozen-lockfile
npm run build:release
npm --prefix apps/web run build -- --webpack
```

首次在新环境运行网页时，在当前 PowerShell 进程设置自己的登录信息：

```powershell
$env:CODEXBRIDGE_WEB_USERNAME = Read-Host '登录用户名'
$password = Read-Host '登录密码' -AsSecureString
$env:CODEXBRIDGE_WEB_PASSWORD = [System.Net.NetworkCredential]::new('', $password).Password
$env:CODEXBRIDGE_WEB_SESSION_SECRET = [guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N')
npm --prefix apps/web exec -- next start --hostname 127.0.0.1 --port 3000
```

本机入口为 `http://127.0.0.1:3000`。已有账号配置的环境继续使用原账号。上述命令只启动网页服务；手机访问还需要可达的连接入口，自动公网隧道由 Windows 电脑端提供。源码仓库不包含账号、会话数据、签名私钥或预编译安装包。

## 客户端构建

Windows x64 构建需要 Python 3.12、.NET Framework 4.8 编译器及上述网页依赖。将 cloudflared 可执行文件、对应的许可证和来源说明分别准备到 `.codexbridge/desktop/dependencies/cloudflared.exe`、`cloudflared-LICENSE.txt`、`cloudflared-source.txt`，再执行：

```powershell
py -3.12 -m venv venv-3.12
$env:CODEX2M_DESKTOP_BUNDLE = '1'
$env:CODEX2M_NEXT_DIST_DIR = '.next-desktop-v60'
npm --prefix apps/web run build -- --webpack
./venv-3.12/Scripts/python.exe scripts/desktop/build-电脑安装包-v101.py
```

安装包输出到 `.codexbridge/desktop/artifacts/`。构建会包含本机 Node.js 运行时并取得对应许可证；安装包未做 Windows 代码签名。

Android 构建需要 JDK 21、Android SDK 34 和兼容的 Gradle；本地验证使用 Gradle 8.14.3。仓库不附 Gradle Wrapper：

```powershell
gradle -p apps/mobile-web-socks :app:assembleDebug :app:lintDebug
```

正式签名需要自行配置 `CODEX2M_KEYSTORE`、`CODEX2M_KEY_PASSWORD`，密钥别名为 `codexbridge`。默认私人更新源已停用，自建更新服务需要配置自己的更新清单与验签公钥。

## 使用流程

电脑登录 Codex → 启动电脑端 → 设置账号 → 等待公网入口就绪 → 手机扫码。

SOCKS5 是可选通道，自动公网二维码默认直连。临时公网地址重启后可能改变，届时需要重新扫码。

## 后续规划

后续会考虑评估 **Tailscale、EasyTier** 等组网与连接方案，探索更便捷的电脑与手机连接方式。具体接入方案将根据实际测试、使用体验和维护成本确定；此处为后续规划，不代表相关集成已经完成。

## 兼容性

内部包名、类名、环境变量、Cookie 和 Android 标识保持原值，以兼容已有调用和安装。本次没有修改业务逻辑或依赖版本。

## 验证与许可

仓库：[lavineyangleo/Codex2M](https://github.com/lavineyangleo/Codex2M)。许可证见 [MIT LICENSE](LICENSE)，第三方依赖说明见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

生产模块编译、网页生产构建和 30 项核心会话/配置测试已在本地通过；CI 使用同样的核心检查。`build:release` 编译生产模块，不代表旧实验示例及全部测试均通过类型检查。桌面同步依赖 Codex 协议与本机状态，跨设备网络及真实手机体验仍需按实际环境验证。

## 致谢

感谢 [Gan-Xing](https://github.com/Gan-Xing) 及 [CodexBridge](https://github.com/Gan-Xing/CodexBridge) 项目的贡献者，为 Codex2M 提供了最初的代码基础。Codex2M 在此基础上，围绕手机访问、Windows 电脑端、Android 客户端、扫码配对及 SOCKS5 连接进行了后续开发与改进。

感谢原作者的工作与分享。原有版权及许可声明予以保留。
