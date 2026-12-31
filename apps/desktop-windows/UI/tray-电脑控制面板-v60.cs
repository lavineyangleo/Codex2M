using System;
using System.IO;
using System.Drawing;
using System.Diagnostics;
using System.Threading.Tasks;
using System.Windows.Forms;

namespace Codex2M.Desktop {
    public sealed class DesktopPanel : Form {
        readonly NotifyIcon tray;
        readonly Timer timer = new Timer { Interval = 5000 };
        readonly Label webStatus = new Label(), tunnelStatus = new Label(), codexStatus = new Label(), detail = new Label();
        readonly Button stop;
        readonly PictureBox qr = new PictureBox { SizeMode = PictureBoxSizeMode.Zoom, BackColor = Color.White };
        readonly Label pairingHint = new Label { Text = "正在准备连接…", TextAlign = ContentAlignment.MiddleCenter, Dock = DockStyle.Fill };
        readonly Button refreshQr = new Button { Text = "生成连接二维码", Dock = DockStyle.Fill, FlatStyle = FlatStyle.Flat };
        readonly Label pairingCode = new Label { Text = "— — —", Font = new Font("Microsoft YaHei UI", 23, FontStyle.Bold), TextAlign = ContentAlignment.MiddleCenter, Dock = DockStyle.Fill };
        string customCode;
        DesktopPairing pairing;
        string pairingId, pairingOrigin;
        string pairingError = "";
        DateTime expires;
        bool generating, sharingSocks, initialQr = true;
        readonly Label connectionPlaceholder = new Label { Text="正在准备手机连接…", Dock=DockStyle.Fill, TextAlign=ContentAlignment.MiddleCenter, BackColor=Color.White, ForeColor=Color.Gray };
        readonly ProgressBar connectionProgress = new ProgressBar { Dock=DockStyle.Bottom, Height=10, Style=ProgressBarStyle.Marquee, MarqueeAnimationSpeed=30 };
        ContextMenuStrip settingsMenu;
        HostServices host;
        bool polling, exiting, changing;
        readonly bool background;
        public DesktopPanel(bool startHidden) {
            background = startHidden; host = new HostServices(AppDomain.CurrentDomain.BaseDirectory, LocalStore.Load(), LocalStore.Root);
            Text = "Codex2M · 电脑端"; Font = new Font("Microsoft YaHei UI", 10F); BackColor = Color.FromArgb(247,249,252);
            ClientSize = new Size(480, 720); MinimumSize = new Size(480,760); StartPosition = FormStartPosition.CenterScreen;
            AutoScaleMode = AutoScaleMode.Dpi;
            Icon = new Icon(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "codex2m.ico"));
            var layout = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 1, RowCount = 10, Padding = new Padding(32,24,32,20) };
            foreach (int h in new[] { 55, 42, 36, 0, 32, 48, 36, 44, 55, 34 }) layout.RowStyles.Add(h == 0 ? new RowStyle(SizeType.Percent,100) : new RowStyle(SizeType.Absolute,h));
            Controls.Add(layout);
            var title = new FlowLayoutPanel { Dock = DockStyle.Fill };
            title.Controls.Add(new PictureBox { Image = Image.FromFile(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "logo.png")), Width = 38, Height = 38, SizeMode = PictureBoxSizeMode.Zoom });
            title.Controls.Add(new Label { Text = "Codex2M", Font = new Font(Font.FontFamily, 21, FontStyle.Bold), AutoSize = true, Margin = new Padding(10,0,0,0) });
            layout.Controls.Add(title,0,0);
            layout.Controls.Add(new Label { Text = "扫码连接，继续电脑上的对话", Dock = DockStyle.Fill, ForeColor = Color.FromArgb(95,106,118) },0,1);
            webStatus.Dock = DockStyle.Fill; layout.Controls.Add(webStatus,0,2);
            qr.Controls.Add(connectionPlaceholder); qr.Controls.Add(connectionProgress);
            qr.Dock = DockStyle.Fill; qr.Padding = new Padding(16); layout.Controls.Add(qr,0,3);
            layout.Controls.Add(pairingHint,0,4);
            refreshQr.FlatAppearance.BorderColor = Color.FromArgb(220,225,235); refreshQr.BackColor = Color.White;
            refreshQr.Click += (s,e) => GenerateQr(); layout.Controls.Add(pairingCode,0,5);
            var custom = new LinkLabel { Text = "自定义 6 位配对码", Dock = DockStyle.Fill, TextAlign = ContentAlignment.MiddleCenter, LinkColor = Color.FromArgb(66,75,125) };
            custom.LinkClicked += (s,e) => EditPairingCode(); layout.Controls.Add(custom,0,6);
            layout.Controls.Add(refreshQr,0,7);
            var actions = new FlowLayoutPanel { Dock = DockStyle.Fill, Padding = new Padding(0,8,0,0) };
            actions.Controls.Add(Action("打开聊天", () => Open("/sessions")));
            var settingsButton = Action("设置", () => {}); actions.Controls.Add(settingsButton); layout.Controls.Add(actions,0,8);
            detail.Dock = DockStyle.Fill; detail.AutoEllipsis = true; detail.ForeColor = Color.FromArgb(95,106,118); layout.Controls.Add(detail,0,9);
            stop = Action("停止自有服务", () => { host.StopWeb(); ClearQr("服务已停止"); RefreshStatus(); });
            settingsMenu = new ContextMenuStrip { Font = Font, ShowImageMargin = false };
            settingsMenu.Items.Add("连接设置", null, (s,e) => EditSettings());
            var accountMenu = new ToolStripMenuItem("账号与设备");
            accountMenu.DropDownItems.Add("登录账号", null, (s,e) => LoginInfo());
            accountMenu.DropDownItems.Add("配对与设备管理", null, (s,e) => Open("/connect"));
            var proxyQr = accountMenu.DropDownItems.Add("生成含代理信息的二维码", null, (s,e) => GenerateQr(true));
            accountMenu.DropDownOpening += (s,e) => { proxyQr.Visible = host.Config.TunnelEnabled; };
            settingsMenu.Items.Add(accountMenu);
            settingsMenu.Items.Add("检查更新", null, (s,e) => CheckUpdates());
            var moreMenu = new ToolStripMenuItem("更多");
            settingsMenu.Items.Add(moreMenu);
            moreMenu.DropDownItems.Add("启动服务", null, (s,e) => Run(async () => { await host.StartWeb(); await host.TickTunnel(); }));
            moreMenu.DropDownItems.Add("修复 Codex 连接", null, (s,e) => RepairSharedConnection(false));
            moreMenu.DropDownItems.Add("恢复普通 Codex 连接", null, (s,e) => RepairSharedConnection(true));
            var stopItem = moreMenu.DropDownItems.Add("停止自有服务", null, (s,e) => { host.StopWeb(); ClearQr("服务已停止"); RefreshStatus(); });
            moreMenu.DropDownItems.Add("连接诊断", null, (s,e) => MessageBox.Show(this, webStatus.Text + "\n" + tunnelStatus.Text + "\n" + codexStatus.Text + "\n" + host.LastError, "连接诊断"));
            moreMenu.DropDownItems.Add("查看日志", null, (s,e) => Process.Start("explorer.exe", LocalStore.Quote(LocalStore.Root)));
            moreMenu.DropDownItems.Add(new ToolStripSeparator());
            var startup = new ToolStripMenuItem("登录 Windows 时启动") { Checked = Startup.Enabled, CheckOnClick = true };
            startup.Click += (s,e) => { try { Startup.Set(startup.Checked); } catch (Exception ex) { startup.Checked = Startup.Enabled; Error(ex); } }; moreMenu.DropDownItems.Add(startup);
            moreMenu.DropDownItems.Add("关于 · v" + LocalStore.Version + " / " + LocalStore.Build, null, (s,e) => MessageBox.Show(this, "Codex2M\nv" + LocalStore.Version + " · 构建 " + LocalStore.Build + "\n作者：lavineyangleo", "关于"));
            moreMenu.DropDownItems.Add("退出电脑服务", null, (s,e) => Quit());
            settingsMenu.Opening += (s,e) => { foreach (ToolStripItem item in settingsMenu.Items) item.Enabled = !generating && !changing; stopItem.Enabled = !generating && !changing && (host.OwnsWeb || host.OwnsTunnel); };
            settingsButton.Click += (s,e) => settingsMenu.Show(settingsButton, new Point(0,settingsButton.Height));
            var menu = new ContextMenuStrip(); menu.Items.Add("打开控制面板", null, (s,e) => Reveal()); menu.Items.Add("扫码配对", null, (s,e) => Reveal());
            menu.Items.Add("检查更新", null, (s,e) => CheckUpdates()); menu.Items.Add(new ToolStripSeparator()); menu.Items.Add("退出电脑服务", null, (s,e) => Quit());
            tray = new NotifyIcon { Icon = Icon, Text = "Codex2M · 电脑服务", Visible = true, ContextMenuStrip = menu };
            tray.DoubleClick += (s,e) => Reveal();
            timer.Tick += (s,e) => RefreshStatus(); timer.Start();
            Shown += (s,e) => { if (background) Hide(); Run(async () => { await host.StartWeb(); if (!background && !OwnerConfigured()) OpenSetup(); await host.TickTunnel(); if (OwnerConfigured()) GenerateQr(); await SharedConnection.RestoreOnStart(); }); };
            FormClosing += (s,e) => { if (!exiting && e.CloseReason == CloseReason.UserClosing) { e.Cancel = true; Hide(); tray.ShowBalloonTip(2500, "Codex2M", "已在托盘继续运行。右键托盘图标可退出。", ToolTipIcon.Info); } };
            FormClosed += (s,e) => { if (!exiting) { exiting = true; timer.Stop(); host.Dispose(); tray.Visible = false; tray.Dispose(); } };
        }
        FlowLayoutPanel Row() { return new FlowLayoutPanel { Width = 520, Height = 49, Margin = new Padding(0,10,0,0) }; }
        Button Action(string text, System.Action action) {
            var button = new Button { Text = text, AutoSize = true, MinimumSize = new Size(145,40), FlatStyle = FlatStyle.Flat,
                BackColor = Color.White, ForeColor = Color.FromArgb(37,50,61), Margin = new Padding(0,0,10,0) };
            button.FlatAppearance.BorderColor = Color.FromArgb(221,228,233); button.Click += (s,e) => { try { action(); } catch (Exception ex) { Error(ex); } }; return button;
        }
        async void Run(Func<Task> operation) {
            if (changing) return; changing = true;
            try { detail.Text = "正在处理…"; await operation(); } catch (Exception e) { if (!exiting) Error(e); }
            finally { changing = false; RefreshStatus(); }
        }
        void RepairSharedConnection(bool rollback) {
            if (MessageBox.Show(this,"需要重启原生 Codex，正在运行的任务会中断。请先保存工作。现在继续吗？", "Codex 连接",MessageBoxButtons.YesNo,MessageBoxIcon.Question)!=DialogResult.Yes) return;
            Run(async () => { string result=await SharedConnection.Connect(true,rollback); MessageBox.Show(this,result,"Codex 连接"); });
        }
        async void RefreshStatus() {
            if (polling || exiting) return; polling = true;
            try {
                bool ready = await host.IsWebReady(); if (exiting) return;
                webStatus.Text = ready ? "● 电脑服务已就绪" : "● 电脑服务未启动";
                webStatus.ForeColor = ready ? Color.FromArgb(31,132,87) : Color.FromArgb(136,99,53);
                await host.TickTunnel(); if (exiting) return;
                  await SharedConnection.Maintain(); if (exiting) return;
                if(pairingId != null && !generating && host.ConnectionReady && pairingOrigin != host.ConnectionOrigin) { ClearQr("连接地址已更新，正在刷新…"); initialQr=true; }
                if(initialQr && !generating && !changing && host.ConnectionReady && OwnerConfigured()) GenerateQr();
                tunnelStatus.Text = !host.Config.TunnelEnabled ? (host.ConnectionReady ? "自动公网入口已就绪" : "自动公网连接中") : "中转连接：" + (host.ConnectionReady ? "TCP 转发已验证" : host.Config.TunnelEnabled ? "等待连接 / 自动重试" : "未启用；可使用已有连接");
                codexStatus.Text = "Codex 桌面：" + (String.IsNullOrEmpty(host.FindCodex()) ? "请打开并登录，或在设置指定程序路径" : "已找到可执行程序");
                stop.Enabled = host.OwnsWeb || host.OwnsTunnel;
                detail.Text = !String.IsNullOrEmpty(pairingError) ? pairingError : String.IsNullOrEmpty(host.LastError) ? "关闭窗口后仍在托盘运行" : "连接异常 · 请打开设置查看连接诊断";
                if (pairingId != null && !generating) {
                    if (!ready || DateTime.UtcNow >= expires) ClearQr("二维码已失效，请刷新");
                    else {
                        string checkingId = pairingId;
                        var state = await pairing.Request("/api/pairing?id=" + Uri.EscapeDataString(checkingId), false);
                        if (exiting || pairingId != checkingId || generating) return;
                        string status = Convert.ToString(state["status"]);
                        if (status == "used") ClearQr("手机已连接，可以开始聊天");
                        else if (status != "ready") ClearQr("二维码已失效，请刷新");
                        else pairingHint.Text = PairingHint() + " · " + Math.Ceiling((expires - DateTime.UtcNow).TotalMinutes) + " 分钟内有效";
                    }
                }
            } catch (Exception e) { if (!exiting) detail.Text = e.Message; } finally { polling = false; }
        }
        string PairingHint() {
            if (sharingSocks) return "含代理账号和密码，仅供自己的手机扫描";
            return host.Config.TunnelEnabled ? "普通配对，请在 APP 选好自己的代理" : "用 Codex2M APP 扫码连接";
        }
        void ClearQr(string hint) {
            connectionPlaceholder.Visible=true; connectionPlaceholder.Text=hint;
            pairingId = null; pairingCode.Text = customCode ?? "— — —";
            var old = qr.Image; qr.Image = null; if (old != null) old.Dispose();
            sharingSocks = false;
            pairingHint.Text = hint; refreshQr.Text = host.Config.TunnelEnabled ? "刷新普通二维码和配对码" : "刷新二维码";
        }
        async void GenerateQr(bool userRequested = false) {
            if (generating || exiting) return;
            bool shareProxy = host.Config.TunnelEnabled && userRequested;
            pairingError = ""; generating = true; connectionProgress.Visible=true; refreshQr.Enabled = false; ClearQr("正在生成二维码…");
            try {
                await host.StartWeb();
                connectionPlaceholder.Text="正在建立手机连接…";
                await host.TickTunnel();
                while(host.Connecting && !exiting) await Task.Delay(250);
                if(exiting) return;
                if (pairing == null) pairing = new DesktopPairing(host.Origin);
                var data = await pairing.Request("/api/pairing", true, "POST", LocalStore.Json.Serialize(new { includeSocks = shareProxy }));
                if (exiting) return;
                if (shareProxy && (!data.ContainsKey("apkIncludesSocks") || !Convert.ToBoolean(data["apkIncludesSocks"])))
                    throw new InvalidOperationException("请检查自己的 SOCKS5 设置及手机访问地址后再生成二维码。");
                string image = Convert.ToString(data[shareProxy ? "apkQrDataUrl" : "qrDataUrl"]);
                using (var bytes = new MemoryStream(Convert.FromBase64String(image.Substring(image.IndexOf(',') + 1))))
                using (var decoded = Image.FromStream(bytes)) qr.Image = new Bitmap(decoded);
                initialQr=false; connectionPlaceholder.Visible=false;
                pairingId = Convert.ToString(data["id"]); pairingOrigin=Convert.ToString(data["origin"]);
                string code = customCode ?? Convert.ToString(data["code"]);
                pairingCode.Text = code.Length == 6 ? code.Substring(0,3) + " " + code.Substring(3) : code;
                expires = new DateTime(1970,1,1,0,0,0,DateTimeKind.Utc).AddMilliseconds(Convert.ToDouble(data["expiresAt"]));
                sharingSocks = shareProxy;
                pairingHint.Text = PairingHint();
            } catch (Exception error) { if (!exiting) { ClearQr("连接暂不可用"); pairingError = error.Message; detail.Text = error.Message; } }
            finally { generating = false; if (!exiting) { connectionProgress.Visible=false; refreshQr.Enabled = true; } }
        }
        void EditPairingCode() {
            if (generating || changing) return;
            using (var form = new Form { Text = "自定义配对码", ClientSize = new Size(360,210), StartPosition = FormStartPosition.CenterParent, Font = Font, FormBorderStyle = FormBorderStyle.FixedDialog, MaximizeBox = false, MinimizeBox = false }) {
                var label = new Label { Text = "输入 6 位数字，可重复配对。", AutoSize = true, Location = new Point(20,20) };
                var input = new TextBox { MaxLength = 6, Width = 310, Location = new Point(20,55), Text = customCode ?? "" };
                var status = new Label { AutoSize = false, Width = 320, Height = 45, Location = new Point(20,145) };
                var save = new Button { Text = "保存", Width = 145, Height = 38, Location = new Point(20,100) };
                var reset = new Button { Text = "恢复自动生成", Width = 155, Height = 38, Location = new Point(175,100) };
                bool saving = false;
                form.FormClosing += (s,e) => { if (saving) e.Cancel = true; };
                Func<string,Task> persist = async value => {
                    if (saving) return;
                    saving = true; save.Enabled = reset.Enabled = false; input.Enabled = false;
                    try {
                        if (pairing == null) pairing = new DesktopPairing(host.Origin);
                        await pairing.Request("/api/pairing", false, "PATCH", LocalStore.Json.Serialize(new { code = value }));
                        customCode = value; saving = false; form.Close(); GenerateQr();
                    } catch (Exception error) { status.Text = error.Message; }
                    finally { saving = false; save.Enabled = reset.Enabled = input.Enabled = true; }
                };
                save.Click += async (s,e) => {
                    if (!System.Text.RegularExpressions.Regex.IsMatch(input.Text, "^[0-9]{6}$")) { status.Text = "请输入恰好 6 位数字。"; return; }
                    await persist(input.Text);
                };
                reset.Click += async (s,e) => await persist(null);
                form.Controls.AddRange(new Control[] { label,input,save,reset,status }); form.AcceptButton = save; form.ShowDialog(this);
            }
        }
        void Open(string path) { Run(async () => { await host.StartWeb(); Process.Start(new ProcessStartInfo(host.Origin + path) { UseShellExecute = true }); }); }
        bool OwnerConfigured() { return File.Exists(Path.Combine(host.Config.RuntimeStateRoot, "runtime", "web-owner-v94.json")); }
        void OpenSetup() {
            var login = LocalStore.Login(LocalStore.Root);
            string proof;
            using (var sha = System.Security.Cryptography.SHA256.Create()) proof = BitConverter.ToString(sha.ComputeHash(System.Text.Encoding.UTF8.GetBytes(login.Secret + ":codex2m-owner-setup-v94"))).Replace("-", "").ToLowerInvariant();
            Process.Start(new ProcessStartInfo(host.Origin + "/login#setup=" + proof) { UseShellExecute = true });
        }
        void LoginInfo() {
            if (!OwnerConfigured()) { OpenSetup(); return; }
            var account = LocalStore.Json.Deserialize<System.Collections.Generic.Dictionary<string, object>>(File.ReadAllText(Path.Combine(host.Config.RuntimeStateRoot, "runtime", "web-owner-v94.json")));
            MessageBox.Show(this, "用户名：" + Convert.ToString(account["username"]) + "\n密码由你在首次使用时设置，系统不保存可查看的明文密码。", "登录账号");
        }
        void EditSettings() {
            if (generating || changing) return;
            using (var settings = new ConnectionSettings(host.Config)) if (settings.ShowDialog(this) == DialogResult.OK) {
                initialQr=true; pairing = null; host.Dispose(); host = new HostServices(AppDomain.CurrentDomain.BaseDirectory, LocalStore.Load(), LocalStore.Root);
                ClearQr("正在应用连接设置…");
                Run(async () => { await host.StartWeb(); await host.TickTunnel(); });
            }
        }
        void CheckUpdates() { Run(async () => {
            var progress = new UpdateProgress("正在检查更新，请稍候…");
            progress.Show(this); progress.Refresh();
            DesktopRelease release;
            try { release = await DesktopUpdates.Check(host.Config); }
            catch (Exception error) { throw new InvalidOperationException("检查更新失败：" + error.Message, error); }
            finally { progress.Dispose(); }
            if (release.build <= LocalStore.Build) { MessageBox.Show(this, "更新源中的最新版本为 v" + release.version + "（构建 " + release.build + "），当前无需更新。", "检查更新"); return; }
            if (MessageBox.Show(this, "发现 v" + release.version + "（构建 " + release.build + "）。下载校验后打开安装程序？", "检查更新", MessageBoxButtons.YesNo) != DialogResult.Yes) return;
            string installer;
            using (var downloading = new UpdateProgress("正在下载并校验更新，请稍候…")) {
                downloading.Show(this); downloading.Refresh();
                try { installer = await DesktopUpdates.Download(host.Config, release); }
                catch (Exception error) { throw new InvalidOperationException("下载更新失败：" + error.Message, error); }
            }
            Process.Start(new ProcessStartInfo(installer) { UseShellExecute = true }); Quit();
        }); }
        void Error(Exception error) { detail.Text = error.Message; MessageBox.Show(this, error.Message, "Codex2M", MessageBoxButtons.OK, MessageBoxIcon.Information); }
        public void Reveal() { Show(); WindowState = FormWindowState.Normal; Activate(); if (!OwnerConfigured()) OpenSetup(); else if (pairingId == null) GenerateQr(); }
        public void Quit() { if (exiting) return; exiting = true; ClearQr(""); settingsMenu.Dispose(); timer.Stop(); host.Dispose(); tray.Visible = false; tray.Dispose(); Close(); }
    }
}
