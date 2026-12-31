using System;
using System.IO;
using System.Drawing;
using System.Windows.Forms;
using Microsoft.Win32;

namespace Codex2M.Desktop {
    public sealed class ConnectionSettings : Form {
        readonly CheckBox automatic = new CheckBox { Text="自动公网连接（推荐，无需填写地址）", AutoSize=true };
        readonly Settings value;
        readonly TextBox socksLink = new TextBox { UseSystemPasswordChar = true }, socksHost = new TextBox(), socksUser = new TextBox(), socksPassword = new TextBox { UseSystemPasswordChar = true }, socksName = new TextBox();
        readonly NumericUpDown socksPort = Number(1080);
        readonly Label socksHint = new Label { AutoSize = true, ForeColor = Color.FromArgb(90,101,114) };
        readonly NumericUpDown port = Number(5659), sshPort = Number(22), remotePort = Number(13000);
        readonly TextBox host = new TextBox(), user = new TextBox(), key = new TextBox(), origin = new TextBox(), update = new TextBox(), codex = new TextBox();
        readonly CheckBox tunnel = new CheckBox { Text = "启用 SSH 中转（已有可用连接时不必重复配置）", AutoSize = true };
        static NumericUpDown Number(int value) { return new NumericUpDown { Minimum = 1, Maximum = 65535, Value = value, Width = 110 }; }
        public ConnectionSettings(Settings settings) {
            value = settings; Text = "Codex2M · 连接设置"; Font = new Font("Microsoft YaHei UI", 9F); BackColor = Color.FromArgb(247,249,252);
            ClientSize = new Size(660, 730); StartPosition = FormStartPosition.CenterParent; MinimumSize = new Size(600, 650);
            var panel = new TableLayoutPanel { Dock = DockStyle.Fill, Padding = new Padding(22), ColumnCount = 2, AutoScroll = true };
            panel.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 130)); panel.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
            Controls.Add(panel);
            Add(panel,"连接方式",automatic);
            var importRow = new TableLayoutPanel { ColumnCount = 2, Dock = DockStyle.Fill };
            importRow.ColumnStyles.Add(new ColumnStyle(SizeType.Percent,100)); importRow.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute,100));
            socksLink.Dock = DockStyle.Fill;
            var import = new Button { Text = "一键识别", Dock = DockStyle.Fill };
            importRow.Controls.Add(socksLink); importRow.Controls.Add(import); Add(panel,"SOCKS5 链接",importRow);
            Add(panel,"服务器",socksHost); Add(panel,"SOCKS5 端口",socksPort); Add(panel,"用户名",socksUser); Add(panel,"密码",socksPassword); Add(panel,"备注",socksName);
            socksHint.Text = "格式示例：" + SocksProfile.Example + "\n请填写自己的代理信息，或粘贴自己的链接后点「一键识别」。";
            panel.Controls.Add(socksHint); panel.SetColumnSpan(socksHint,2);
            import.Click += (sender,args) => {
                try { var proxy = SocksProfile.Parse(socksLink.Text); socksHost.Text=proxy.Host; socksPort.Value=proxy.Port; socksUser.Text=proxy.Username; socksPassword.Text=proxy.Password; socksName.Text=proxy.Name; socksLink.Clear(); socksHint.Text="识别成功，请点击保存设置。SSH 配置保持不变。"; }
                catch(Exception error) { MessageBox.Show(this,error.Message,"链接未识别",MessageBoxButtons.OK,MessageBoxIcon.Information); }
            };
            try { var saved = SocksProfile.Load(settings); if(saved != null) { socksHost.Text=saved.Host; socksPort.Value=saved.Port; socksUser.Text=saved.Username; socksPassword.Text=saved.Password; socksName.Text=saved.Name; } }
            catch { socksHint.Text="已有 SOCKS5 配置无法读取，请检查配置文件后重试。"; }
            Add(panel, "本机服务端口", port); Add(panel, "手机访问地址", origin);
            var advanced = new CheckBox { Text="高级设置 · SSH 转发与程序路径", AutoSize=true };
            panel.Controls.Add(advanced); panel.SetColumnSpan(advanced,2);
            var advancedPanel = new TableLayoutPanel { ColumnCount=2, AutoSize=true, Dock=DockStyle.Top, Visible=false };
            advancedPanel.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute,130)); advancedPanel.ColumnStyles.Add(new ColumnStyle(SizeType.Percent,100));
            panel.Controls.Add(advancedPanel); panel.SetColumnSpan(advancedPanel,2);
            advanced.CheckedChanged += (sender,args) => advancedPanel.Visible=advanced.Checked;
            Add(advancedPanel, "远程连接", tunnel); Add(advancedPanel, "SSH 服务器", host); Add(advancedPanel, "SSH 用户", user);
            Add(advancedPanel, "SSH 端口", sshPort); Add(advancedPanel, "服务器回环端口", remotePort);
            var keyPanel = new FlowLayoutPanel { Dock = DockStyle.Fill, Height = 38 }; key.Width = 265;
            var browse = new Button { Text = "选择…", AutoSize = true }; browse.Click += (s,e) => { using (var picker = new OpenFileDialog { Title = "选择已配置的 SSH 私钥" }) if (picker.ShowDialog(this) == DialogResult.OK) key.Text = picker.FileName; };
            keyPanel.Controls.Add(key); keyPanel.Controls.Add(browse); Add(advancedPanel, "SSH 私钥文件", keyPanel);
            Add(advancedPanel, "更新清单地址", update); Add(advancedPanel, "Codex 可执行文件", codex);
            var hint = new Label { Text = "SOCKS5 和 SSH 是两种独立连接，导入代理不会启用或修改 SSH。\n手机访问地址需为实际可达的电脑转发入口；保存后重新扫码导入手机。", AutoSize = true, MaximumSize = new Size(540, 0), ForeColor = Color.FromArgb(90,101,114) };
            panel.Controls.Add(hint); panel.SetColumnSpan(hint, 2);
            var save = new Button { Text = "保存设置", AutoSize = true, Height = 38, Padding = new Padding(12,4,12,4) }; panel.Controls.Add(save); panel.SetColumnSpan(save, 2);
            port.Value = settings.Port; sshPort.Value = settings.SshPort; remotePort.Value = settings.RemotePort;
            tunnel.Checked = settings.TunnelEnabled; host.Text = settings.SshHost; user.Text = settings.SshUser; key.Text = settings.PrivateKey;
            origin.Text = settings.MobileOrigin; update.Text = settings.UpdateSource; codex.Text = settings.CodexExecutable;
            automatic.Checked = settings.AutomaticPublicConnection && !settings.TunnelEnabled;
            automatic.CheckedChanged += (sender,args) => { if(automatic.Checked) tunnel.Checked=false; };
            tunnel.CheckedChanged += (sender,args) => { if(tunnel.Checked) automatic.Checked=false; };
            save.Click += Save;
        }
        static void Add(TableLayoutPanel panel, string label, Control control) {
            panel.RowStyles.Add(new RowStyle(SizeType.Absolute, 42));
            panel.Controls.Add(new Label { Text = label, AutoSize = true, Anchor = AnchorStyles.Left });
            if (!(control is NumericUpDown)) control.Dock = DockStyle.Fill;
            panel.Controls.Add(control);
        }
        void Save(object sender, EventArgs e) {
            try {
                var next = new Settings { Port = (int)port.Value, SshPort = (int)sshPort.Value, RemotePort = (int)remotePort.Value,
                    AutomaticPublicConnection=automatic.Checked, TunnelEnabled = tunnel.Checked && !automatic.Checked, SshHost = host.Text.Trim(), SshUser = user.Text.Trim(), PrivateKey = key.Text.Trim(),
                    MobileOrigin = origin.Text.Trim(), UpdateSource = update.Text.Trim(), CodexExecutable = codex.Text.Trim(), RuntimeStateRoot = value.RuntimeStateRoot };
                if (next.TunnelEnabled) HostServices.ValidateTunnel(next);
                if (!String.IsNullOrEmpty(next.UpdateSource) && !next.UpdateSource.StartsWith("https://", StringComparison.OrdinalIgnoreCase)
                    && !Path.IsPathRooted(next.UpdateSource)) throw new ArgumentException("更新源应是 HTTPS 清单地址或本地文件绝对路径。");
                if (!String.IsNullOrEmpty(next.CodexExecutable) && !File.Exists(next.CodexExecutable)) throw new ArgumentException("Codex 可执行文件不存在。");
                if (!String.IsNullOrWhiteSpace(socksLink.Text)) throw new ArgumentException("请先点击一键识别，再保存设置。");
                SocksProfile proxy = null;
                if (!String.IsNullOrWhiteSpace(socksHost.Text) || !String.IsNullOrEmpty(socksUser.Text) || !String.IsNullOrEmpty(socksPassword.Text)) {
                    proxy = new SocksProfile { Host=socksHost.Text.Trim(), Port=(int)socksPort.Value, Username=socksUser.Text, Password=socksPassword.Text, Name=socksName.Text.Trim() }; proxy.Validate();
                }
                if(proxy != null) proxy.Save(next);
                LocalStore.Save(next); DialogResult = DialogResult.OK; Close();
            } catch (Exception error) { MessageBox.Show(this, error.Message, "配置未保存", MessageBoxButtons.OK, MessageBoxIcon.Information); }
        }
    }
    public static class Startup {
        const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
        public static bool Enabled { get { using (var key = Registry.CurrentUser.OpenSubKey(RunKey)) return key != null && key.GetValue("Codex2MDesktop") != null; } }
        public static void Set(bool enabled) {
            using (var key = Registry.CurrentUser.CreateSubKey(RunKey)) {
                if (enabled) key.SetValue("Codex2MDesktop", LocalStore.Quote(Application.ExecutablePath) + " --background");
                else key.DeleteValue("Codex2MDesktop", false);
            }
        }
    }
}
