[English](README.en.md) | [简体中文](README.md)

# Codex2M

<img src="apps/web/public/pwa/icon-192-v2.png" alt="Codex2M Logo" width="88">

在手机浏览器或 Android 客户端查看电脑上的 Codex 项目和对话，继续工作、预览附件、查阅个人知识库。代码和工具仍在你的电脑上运行。

**1.0.5** · Windows x64 Build 234 · Android Build 22（Android 8.0 起） · 网页默认端口 `5659`

[从源码运行](#从源码运行) · [连接手机](#连接手机) · [客户端构建](#客户端构建) · [可选服务](#可选服务)

[![查看 Android 操作实录](docs/media/codex2m-视频封面-v1.jpg)](docs/media/codex2m-项目效果-v1.mp4)

[Android 操作实录 · MP4，约 46 秒](docs/media/codex2m-项目效果-v1.mp4)。视频来自早期版本，已遮挡设备名，现版布局有所变化。

## 使用场景

- **接着聊**：在项目、置顶或按日期分组的活动视图里找到对话。通过右上角刷新同步记录，在输入框键入 `@` 选择本机 Skills。
- **换一条路线**：从对话菜单创建分支，保留上下文。需要独立修改代码时，选择 Git 工作区；它从已提交版本创建，不会复制未提交修改。
- **查看文件**：选择多张图片并在发送前检查缩略图。点击 PDF、CSV、Word 或 HTML 附件打开阅读窗口，右上角关闭；原文件仍可下载。
- **整理资料**：在知识库设置中选择电脑目录。每篇微信文章与图片、标签保存在同一文件夹；按标签查找相关文章，进入独立页面与 AI 讨论。

## 从源码运行

需要 Node.js 24、npm 和已登录的 Codex 桌面版。以下命令在仓库根目录的 PowerShell 中执行。先安装锁定的依赖并构建：

```powershell
npm ci --ignore-scripts --no-audit --no-fund
npx --yes pnpm@10.34.10 --dir apps/web install --frozen-lockfile --ignore-scripts --config.node-linker=hoisted
npm run build:release
npm --prefix apps/web run typecheck
npm --prefix apps/web run build
```

在同一窗口配置网页账号并启动。若 `codex` 不在 PATH 中，启动前将 `CODEX_REAL_BIN` 设为本机 Codex 可执行文件的绝对路径。

```powershell
$env:CODEXBRIDGE_WEB_USERNAME = Read-Host 'Username'
$loginPassword = Read-Host 'Password' -AsSecureString
$env:CODEXBRIDGE_WEB_PASSWORD = [System.Net.NetworkCredential]::new('', $loginPassword).Password
$env:CODEXBRIDGE_WEB_SESSION_SECRET = [guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N')
npm --prefix apps/web start
```

打开 [本机登录页](http://127.0.0.1:5659/login)。已有的本地账号优先。以上凭据只用于当前进程及其子进程；重新生成会话密钥会使旧登录失效。可用 `CODEXBRIDGE_WEB_STATE_DIR` 指定独立状态目录，默认使用当前用户的 `.codexbridge`。

## 连接手机

1. 在电脑上启动 Codex，确认能看到自己的项目。单独运行网页只监听本机；手机里的 `127.0.0.1` 指手机自己。
2. 使用 Windows 客户端时，从托盘设置账号，等待自动公网入口就绪；已有可达入口时，也可配置 `CODEXBRIDGE_WEB_PUBLIC_URL` 后启动源码版网页。临时公网地址变化后需要重新配对。
3. 打开电脑的 [连接手机](http://127.0.0.1:5659/connect) 页面，生成二维码。在 Android 客户端用相机或相册识别，或在已知电脑地址时使用配对码。可选的 SOCKS5 节点必须能访问目标服务。
4. 若能看到记录但无法续聊，先保存桌面工作，再从 Windows 客户端选择“修复 Codex 连接”。切换共享连接会重启 Codex。需要撤销时选择“恢复普通 Codex 连接”。

### 可选：使用自己的 SOCKS5

能直连电脑时可跳过。项目不提供共享代理。下面只展示格式，不能直接连接：

```text
socks5://YOUR_USER:YOUR_PASSWORD@proxy.invalid:1080
```

把 `YOUR_USER`、`YOUR_PASSWORD`、`proxy.invalid` 和 `1080` 换成你的代理用户名、密码、主机和端口。用户名或密码里的特殊字符要做 URL 编码，例如 `@` 写成 `%40`。

- **在手机上设置**：打开「连接设置 → 新增连接」，填写电脑网页地址，关闭「直连」，逐项填写或导入自己的链接。检查连接并保存，再用配对码连接。无需认证的代理可把用户名、密码都留空。
- **普通配对**：普通二维码和配对码均不含代理凭据。在手机上选中已保存的电脑，扫码或输入配对码即可沿用自己的连接。
- **可选导入**：使用已有的 SOCKS5 转发通道时，电脑所有者可以在 Windows「设置 → 连接设置」或网页「连接手机 → SOCKS5 连接设置」保存自己的认证链接。若需把凭据导入手机，在 Windows「设置 → 账号与设备」或网页「连接手机」中选择「生成含代理信息的二维码」，仅供自己的手机扫描。

代理必须能访问电脑网页地址。保存链接不会创建 SSH 隧道或切换现有的 HTTPS 通道。电脑仅从当前用户的状态目录读取配置，不要分享私有配置文件或含代理信息的二维码。

## 客户端构建

**Windows x64**：完成上述依赖安装，准备 Python 3.12、.NET Framework 4.8 编译器和自行取得的 cloudflared。将 `cloudflared.exe`、对应的 `cloudflared-LICENSE.txt` 和 `cloudflared-source.txt` 放入 `.codexbridge/desktop/dependencies/`。

```powershell
py -3.12 -m venv venv-3.12
$env:CODEX2M_DESKTOP_BUNDLE = '1'
$env:CODEX2M_NEXT_DIST_DIR = '.next-desktop-v60'
npm --prefix apps/web run build
./venv-3.12/Scripts/python.exe scripts/desktop/build-电脑安装包-v234.py
Remove-Item Env:CODEX2M_DESKTOP_BUNDLE, Env:CODEX2M_NEXT_DIST_DIR
```

安装包输出到 `.codexbridge/desktop/artifacts/`，未做 Windows 代码签名。打包器使用本机 Node.js 及配套许可，首次构建可能需要访问其官方许可文件。

**Android**：使用 JDK 21、Android SDK 34 和 Gradle 8.14.3。仓库不含 Gradle Wrapper。

```powershell
gradle -p apps/mobile-web-socks :app:assembleDebug :app:lintDebug
```

调试包在 `apps/mobile-web-socks/app/build/outputs/apk/debug/`。构建正式版需提供 `CODEX2M_KEYSTORE` 和 `CODEX2M_KEY_PASSWORD`，密钥别名为 `codexbridge`。公开源码不含作者签名、私人更新源、安装包或运行数据。

## 可选服务

按需在服务启动前配置。AI 解读会向所选模型服务发送问题和相关材料。请只将授权资料放入知识库，并妥善保管配对码和服务凭据。

| 功能 | 配置 |
| --- | --- |
| 知识库 AI | 设置 `CODEX2M_AI_BASE_URL`、`CODEX2M_AI_API_KEY`、`CODEX2M_AI_MODEL`。默认使用 Chat Completions；需要 Responses 时设 `CODEX2M_AI_WIRE_API=responses`。直接问答无需外部执行器，Harness 模式另需 `EVO_CODE_BIN` 指向 Every Code。 |
| 微信采集 | 可配置 `CODEX2M_WECHAT_ARTICLE_URL`、`CODEX2M_WECHAT_PDF_URL`、`CODEX2M_WECHAT_IMAGE_URL` 和 `CODEX2M_WECHAT_API_KEY`。 |

## 验证与许可

[CI](.github/workflows/ci.yml) 检查生产模块、核心会话、配置与文件传输测试、网页类型和生产构建。可单独运行同一组测试：

```powershell
npm test -- test/core/bridge_session_service.test.ts test/providers/codex/config.test.ts test/providers/codex/auth_state.test.ts test/platforms/weixin/official/transport.test.ts
```

Windows 本地验证涵盖 41 项自动化测试、网页类型检查和生产构建。文件传输测试使用仓库中的图片、视频与文档，不连接微信服务。实际设备上的跨网续聊取决于电脑的 Codex 版本、登录和网络连接。

[项目仓库](https://github.com/lavineyangleo/Codex2M) · [MIT 许可证](LICENSE) · [第三方说明](THIRD_PARTY_NOTICES.md)

## 致谢

感谢 [Gan-Xing](https://github.com/Gan-Xing) 和 [CodexBridge](https://github.com/Gan-Xing/CodexBridge) 的贡献者提供原始代码基础。Codex2M 在此基础上发展了 Windows 客户端、手机访问、扫码配对和 SOCKS5 连接，保留原有版权和许可声明。
