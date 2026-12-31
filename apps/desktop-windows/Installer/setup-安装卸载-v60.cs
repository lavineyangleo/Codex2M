using System;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Text;
using System.Diagnostics;
using System.Drawing;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Win32;

namespace Codex2M.Setup {
    static class Installer {
        const string Product = "Codex2MDesktop";
        const string Marker = "codex2m.desktop.install.v60";
        const string UninstallKey = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\Codex2MDesktop";
        static string DefaultRoot { get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "Codex2M"); } }
        static string ExistingRoot(string candidate) {
            if (String.IsNullOrWhiteSpace(candidate)) return null;
            try { return VerifyRoot(candidate, true); } catch { return null; }
        }
        static string DetectRoot() {
            foreach (var candidate in new[] { Path.GetDirectoryName(Assembly.GetExecutingAssembly().Location), Environment.CurrentDirectory }) {
                string found = ExistingRoot(candidate); if (found != null) return found;
            }
            using (var key = Registry.CurrentUser.OpenSubKey(UninstallKey)) {
                string found = ExistingRoot(key == null ? null : key.GetValue("InstallLocation") as string);
                if (found != null) return found;
            }
            return ExistingRoot(DefaultRoot) ?? DefaultRoot;
        }
        [STAThread]
        static int Main(string[] args) {
            Application.EnableVisualStyles(); Application.SetCompatibleTextRenderingDefault(false);
            try {
                if (args.Length > 0 && args[0] == "--remove-root") { Remove(args[1], Array.IndexOf(args, "--silent") >= 0); return 0; }
                if (Array.IndexOf(args, "--uninstall") >= 0 || (args.Length == 0 && Path.GetFileName(Assembly.GetExecutingAssembly().Location).Equals("Uninstall.exe", StringComparison.OrdinalIgnoreCase))) {
                    string root = Path.GetDirectoryName(Assembly.GetExecutingAssembly().Location);
                    if (MessageBox.Show("卸载电脑端程序？个人配置、登录凭证和 Codex 聊天将保留。", "Codex2M", MessageBoxButtons.YesNo) != DialogResult.Yes) return 0;
                    string temporary = Path.Combine(Path.GetTempPath(), "Codex2M-Uninstall-" + Guid.NewGuid().ToString("N") + ".exe");
                    File.Copy(Assembly.GetExecutingAssembly().Location, temporary);
                    Process.Start(new ProcessStartInfo(temporary, "--remove-root " + Quote(root)) { UseShellExecute = true }); return 0;
                }
                if (Array.IndexOf(args, "--silent") >= 0) {
                    int index = Array.IndexOf(args, "--install-dir");
                    if (index < 0 || index + 1 >= args.Length) throw new ArgumentException("Silent install requires --install-dir");
                    Install(args[index + 1], Array.IndexOf(args, "--no-shortcuts") < 0, progress => { }); return 0;
                }
                Application.Run(new SetupForm()); return 0;
            } catch (Exception error) {
                string file = Path.Combine(Path.GetTempPath(), "Codex2M-setup-error-v60.txt"); File.WriteAllText(file, error.ToString(), Encoding.UTF8);
                if (Array.IndexOf(args, "--silent") < 0) MessageBox.Show(error.Message + "\n日志：" + file, "安装未完成", MessageBoxButtons.OK, MessageBoxIcon.Error);
                return 1;
            }
        }
        static string Quote(string text) { if (text.IndexOf('"') >= 0) throw new ArgumentException("Invalid path"); return "\"" + text.TrimEnd('\\') + "\""; }
        static string VerifyRoot(string root, bool requireMarker) {
            root = Path.GetFullPath(root).TrimEnd(Path.DirectorySeparatorChar);
            if (root.Length < 12 || root == Path.GetPathRoot(root).TrimEnd('\\')) throw new InvalidOperationException("安装目录不安全");
            string marker = Path.Combine(root, "install-v60.json");
            if (requireMarker && (!File.Exists(marker) || File.ReadAllText(marker).Trim() != Marker)) throw new InvalidOperationException("此目录不是 Codex2M 安装目录");
            if (Directory.Exists(root) && !File.Exists(marker) && Directory.GetFileSystemEntries(root).Length > 0) throw new InvalidOperationException("请选择空目录或既有 Codex2M 安装目录");
            return root;
        }
        public static string Install(string root, bool shortcuts, Action<int> progress) {
            root = VerifyRoot(root, false); Directory.CreateDirectory(root);
            string version = Path.Combine(root, "versions", "build-234");
            string staging = Path.Combine(root, "staging-" + Guid.NewGuid().ToString("N")); Directory.CreateDirectory(staging);
            using (Stream stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("payload.zip")) {
                if (stream == null) throw new InvalidDataException("安装负载缺失");
                using (var archive = new ZipArchive(stream, ZipArchiveMode.Read)) {
                    int done = 0;
                    foreach (var entry in archive.Entries) {
                        string target = Path.GetFullPath(Path.Combine(staging, entry.FullName.Replace('/', '\\')));
                        if (!target.StartsWith(staging + "\\", StringComparison.OrdinalIgnoreCase)) throw new InvalidDataException("安装包包含越界路径");
                        if (String.IsNullOrEmpty(entry.Name)) Directory.CreateDirectory(target);
                        else { Directory.CreateDirectory(Path.GetDirectoryName(target)); using (var input = entry.Open()) using (var output = File.Create(target)) input.CopyTo(output); }
                        if (++done % 100 == 0) progress(done * 90 / archive.Entries.Count);
                    }
                }
            }
            if (!File.Exists(Path.Combine(staging, "Codex2M.exe")) || !File.Exists(Path.Combine(staging, "runtime", "node.exe"))) throw new InvalidDataException("安装文件不完整");
            string old = Path.Combine(root, "current.txt");
            if (File.Exists(old)) {
                string current = Path.GetFullPath(Path.Combine(root, File.ReadAllText(old).Trim(), "Codex2M.exe"));
                if (current.StartsWith(root + "\\", StringComparison.OrdinalIgnoreCase) && File.Exists(current)) {
                    var quit = Process.Start(new ProcessStartInfo(current, "--quit") { UseShellExecute = false, CreateNoWindow = true }); quit.WaitForExit(5000); quit.Dispose();
                }
            }
            Directory.CreateDirectory(Path.Combine(root, "versions"));
            if (Directory.Exists(version)) version += "-" + DateTime.UtcNow.ToString("yyyyMMddHHmmss");
            Directory.Move(staging, version);
            File.WriteAllText(Path.Combine(root, "install-v60.json"), Marker, new UTF8Encoding(false));
            File.WriteAllText(old, version.Substring(root.Length + 1), new UTF8Encoding(false));
            string uninstall = Path.Combine(root, "Uninstall.exe");
            File.Copy(Path.Combine(version, "Uninstall.exe"), uninstall, true);
            string exe = Path.Combine(version, "Codex2M.exe");
            if (shortcuts) {
                Shortcut(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "Codex2M.lnk"), exe);
                Shortcut(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "Codex2M.lnk"), exe);
                using (var key = Registry.CurrentUser.CreateSubKey(UninstallKey)) {
                    key.SetValue("DisplayName", "Codex2M 电脑端"); key.SetValue("DisplayVersion", "1.0.5 (build 234)"); key.SetValue("Publisher", "lavineyangleo");
                    key.SetValue("InstallLocation", root); key.SetValue("DisplayIcon", exe); key.SetValue("UninstallString", Quote(uninstall) + " --uninstall");
                    key.SetValue("NoModify", 1); key.SetValue("NoRepair", 1);
                }
                using (var run = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run", true))
                    if (run != null && run.GetValue(Product) != null) run.SetValue(Product, Quote(exe) + " --background");
            }
            progress(100); return exe;
        }
        static void Shortcut(string file, string target) {
            Type type = Type.GetTypeFromProgID("WScript.Shell"); object shell = Activator.CreateInstance(type);
            object link = type.InvokeMember("CreateShortcut", BindingFlags.InvokeMethod, null, shell, new object[] { file });
            Type linkType = link.GetType(); linkType.InvokeMember("TargetPath", BindingFlags.SetProperty, null, link, new object[] { target });
            linkType.InvokeMember("WorkingDirectory", BindingFlags.SetProperty, null, link, new object[] { Path.GetDirectoryName(target) });
            linkType.InvokeMember("Save", BindingFlags.InvokeMethod, null, link, null);
            System.Runtime.InteropServices.Marshal.FinalReleaseComObject(link); System.Runtime.InteropServices.Marshal.FinalReleaseComObject(shell);
        }
        static void Remove(string root, bool silent) {
            root = VerifyRoot(root, true);
            string currentFile = Path.Combine(root, "current.txt");
            if (File.Exists(currentFile)) {
                string exe = Path.GetFullPath(Path.Combine(root, File.ReadAllText(currentFile).Trim(), "Codex2M.exe"));
                if (!exe.StartsWith(root + "\\", StringComparison.OrdinalIgnoreCase)) throw new InvalidDataException("程序路径越界");
                if (File.Exists(exe)) { using (var child = Process.Start(new ProcessStartInfo(exe, "--quit") { UseShellExecute = false, CreateNoWindow = true })) child.WaitForExit(5000); }
            }
            // Only registered artifacts for this exact installation are removed.
            using (var key = Registry.CurrentUser.OpenSubKey(UninstallKey)) {
                if (key != null && String.Equals(key.GetValue("InstallLocation") as string, root, StringComparison.OrdinalIgnoreCase)) {
                    foreach (string folder in new[] { Environment.GetFolderPath(Environment.SpecialFolder.Programs), Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory) }) {
                        string link = Path.Combine(folder, "Codex2M.lnk"); if (File.Exists(link)) File.Delete(link);
                    }
                }
            }
            using (var run = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run", true)) {
                string value = run == null ? null : run.GetValue(Product) as string;
                if (value != null && value.StartsWith(Quote(root).TrimEnd('"') + "\\", StringComparison.OrdinalIgnoreCase)) run.DeleteValue(Product, false);
            }
            using (var key = Registry.CurrentUser.OpenSubKey(UninstallKey)) {
                if (key != null && String.Equals(key.GetValue("InstallLocation") as string, root, StringComparison.OrdinalIgnoreCase)) {
                    key.Close(); Registry.CurrentUser.DeleteSubKeyTree(UninstallKey, false);
                }
            }
            for (int attempt = 0; attempt < 15; attempt++) {
                try { Directory.Delete(root, true); break; } catch (IOException) { if (attempt == 14) throw; Thread.Sleep(500); }
            }
            if (!silent) MessageBox.Show("电脑端程序已卸载，个人配置与 Codex 聊天已保留。", "Codex2M");
        }
        sealed class SetupForm : Form {
            readonly TextBox destination = new TextBox { Dock = DockStyle.Top, Text = DetectRoot() };
            readonly ProgressBar progress = new ProgressBar { Dock = DockStyle.Top, Height = 16 };
            readonly Button install = new Button { Text = "安装到当前用户", Height = 42, Dock = DockStyle.Top };
            public SetupForm() {
                Text = "安装 Codex2M 电脑端"; ClientSize = new Size(520,310); StartPosition = FormStartPosition.CenterScreen;
                Font = new Font("Microsoft YaHei UI", 10F); BackColor = Color.FromArgb(247,249,252); Padding = new Padding(26);
                var title = new Label { Text = "Codex2M", Font = new Font(Font.FontFamily,24,FontStyle.Bold), Height = 52, Dock = DockStyle.Top };
                var hint = new Label { Text = "托盘运行 · 扫码配对 · 服务管理\n内含 Node.js 和网页服务。请另行安装并登录 Codex。\n不会把当前电脑的账号、密钥或聊天装入安装包。", Height = 85, Dock = DockStyle.Top };
                Controls.Add(install); Controls.Add(progress); Controls.Add(destination); Controls.Add(hint); Controls.Add(title);
                Action updateLabel = () => {
                    bool existing = ExistingRoot(destination.Text) != null;
                    install.Text = existing ? "更新现有安装" : "安装到此目录";
                    Text = existing ? "更新 Codex2M 电脑端" : "安装 Codex2M 电脑端";
                };
                destination.TextChanged += (s,e) => updateLabel(); updateLabel();
                install.Click += async (s,e) => {
                    install.Enabled = false; destination.Enabled = false;
                    try {
                        string root = destination.Text;
                        string exe = await Task.Run(() => Install(root, true, n => BeginInvoke(new Action(() => progress.Value = n))));
                        if (MessageBox.Show(this, "安装完成。现在打开电脑端？", "Codex2M", MessageBoxButtons.YesNo) == DialogResult.Yes)
                            Process.Start(new ProcessStartInfo(exe) { UseShellExecute = true });
                        Close();
                    } catch (Exception error) { MessageBox.Show(this, error.Message, "安装未完成"); install.Enabled = true; destination.Enabled = true; }
                };
            }
        }
    }
}
