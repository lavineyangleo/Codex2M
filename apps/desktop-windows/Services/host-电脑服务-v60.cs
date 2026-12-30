using System;
using System.IO;
using System.Net;
using System.Text;
using System.Diagnostics;
using System.Threading.Tasks;
using System.Collections.Generic;

namespace Codex2M.Desktop {
    public sealed class HostServices : IDisposable {
        readonly string bundle;
        readonly string localRoot;
        readonly object logLock = new object();
        Process web;
        Process ssh;
        readonly AutomaticTunnel automatic;
        bool connecting;
        bool recoveringWeb;
        DateTime nextWebRecovery = DateTime.MinValue;
        bool tunnelHealthy;
        int tunnelFailures;
        DateTime nextHealthCheck = DateTime.MinValue;
        string TunnelLease { get { return Path.Combine(localRoot,"tunnel-lease-v175.json"); } }
        public string ConnectionOrigin { get { return Config.TunnelEnabled ? Config.MobileOrigin : automatic.Origin; } }
        public bool Connecting { get { return connecting; } }
        public bool ConnectionReady { get { return Config.TunnelEnabled ? tunnelHealthy && Alive(ssh) : automatic.Running && automatic.Origin != null; } }
        bool paused, disposed;
        DateTime nextTunnelAttempt = DateTime.MinValue;
        public Settings Config { get; private set; }
        public Credentials Login { get; private set; }
        public string LastError { get; private set; }
        public bool OwnsWeb { get { return Alive(web); } }
        public bool OwnsTunnel { get { return Alive(ssh) || automatic.Running; } }
        public string Origin { get { return "http://127.0.0.1:" + Config.Port; } }
        public HostServices(string appRoot, Settings config, string stateRoot) {
            bundle = Path.Combine(appRoot, "runtime"); Config = config; localRoot = stateRoot; LastError = "";
            Directory.CreateDirectory(localRoot);
            automatic = new AutomaticTunnel(Path.Combine(bundle,"cloudflared.exe"),Path.Combine(localRoot,"automatic-tunnel"));
        }
        static bool Alive(Process process) { try { return process != null && !process.HasExited; } catch { return false; } }
        public async Task<bool> IsWebReady() {
            try {
                var request = (HttpWebRequest)WebRequest.Create(Origin + "/login"); request.Timeout = 2500; request.ReadWriteTimeout = 2500; request.Proxy = null;
                using (var response = (HttpWebResponse)await request.GetResponseAsync())
                using (var reader = new StreamReader(response.GetResponseStream())) {
                    string html = await reader.ReadToEndAsync(); return response.StatusCode == HttpStatusCode.OK && html.Contains("Codex2M");
                }
            } catch { return false; }
        }
        public async Task StartWeb() {
            if (disposed) throw new ObjectDisposedException("HostServices");
            paused = false;
            if (await IsWebReady()) return; // Existing service is never adopted for termination.
            if (disposed) throw new ObjectDisposedException("HostServices");
            if (Alive(web)) return;
            foreach (var ep in System.Net.NetworkInformation.IPGlobalProperties.GetIPGlobalProperties().GetActiveTcpListeners())
                if (ep.Port == Config.Port) throw new InvalidOperationException("端口被其他程序占用，请在设置中更换端口。");
            string node = Path.Combine(bundle, "node.exe"), entry = Path.Combine(bundle, "apps", "web", "server.js");
            if (!File.Exists(node) || !File.Exists(entry)) throw new FileNotFoundException("电脑服务文件不完整，请重新安装。");
            Login = LocalStore.Login(localRoot);
            var info = StartInfo(node, LocalStore.Quote(entry), Path.GetDirectoryName(entry));
            info.EnvironmentVariables["HOSTNAME"] = "127.0.0.1";
            info.EnvironmentVariables["PORT"] = Config.Port.ToString();
            info.EnvironmentVariables["NODE_ENV"] = "production";
            info.EnvironmentVariables["CODEX2M_REQUIRE_SETUP"] = "1";
            info.EnvironmentVariables["CODEX2M_PROJECT_ROOT"] = bundle;
            info.EnvironmentVariables["CODEXBRIDGE_WEB_STATE_DIR"] = Config.RuntimeStateRoot;
            info.EnvironmentVariables["CODEXBRIDGE_WEB_USERNAME"] = Login.Username;
            info.EnvironmentVariables["CODEXBRIDGE_WEB_PASSWORD"] = Login.Password;
            info.EnvironmentVariables["CODEXBRIDGE_WEB_SESSION_SECRET"] = Login.Secret;
            info.EnvironmentVariables.Remove("CODEX2M_NEXT_DIST_DIR");
            info.EnvironmentVariables.Remove("CODEXBRIDGE_WEB_PUBLIC_URL");
            info.EnvironmentVariables.Remove("CODEX_THREAD_ID");
            info.EnvironmentVariables.Remove("CODEX_APP_TOOLS_PIPE_PATH");
            string codex = FindCodex();
            if (!String.IsNullOrEmpty(codex)) {
                info.EnvironmentVariables["CODEX_REAL_BIN"] = codex;
                if (Config.CodexExecutable != codex && localRoot == LocalStore.Root) {
                    Config.CodexExecutable = codex; LocalStore.Save(Config);
                }
            }
            web = Start(info, "web");
            for (int i = 0; i < 45; i++) {
                if (disposed) throw new ObjectDisposedException("HostServices");
                if (await IsWebReady()) { LastError = ""; return; }
                if (!Alive(web)) break;
                await Task.Delay(1000);
            }
            StopWeb(); throw new InvalidOperationException("网页服务启动失败，请查看日志。");
        }
        public string FindCodex() {
            if (!String.IsNullOrWhiteSpace(Config.CodexExecutable) && File.Exists(Config.CodexExecutable)) return Config.CodexExecutable;
            try {
                foreach (var process in Process.GetProcessesByName("Codex")) {
                    try {
                        string app = Path.GetDirectoryName(process.MainModule.FileName);
                        foreach (string relative in new[] { "resources\\codex.exe", "codex.exe" }) {
                            string candidate = Path.Combine(app, relative); if (File.Exists(candidate)) return candidate;
                        }
                    } catch { }
                    finally { process.Dispose(); }
                }
            } catch { }
            try {
                string bin = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "OpenAI", "Codex", "bin");
                if (Directory.Exists(bin)) {
                    var dirs = new DirectoryInfo(bin).GetDirectories();
                    Array.Sort(dirs, (a, b) => b.LastWriteTimeUtc.CompareTo(a.LastWriteTimeUtc));
                    foreach (var dir in dirs) {
                        string candidate = Path.Combine(dir.FullName, "codex.exe");
                        if (File.Exists(candidate)) return candidate;
                    }
                }
            } catch (IOException) { } catch (UnauthorizedAccessException) { }
            return "";
        }
        public async Task TickTunnel() {
            // Recover only an owned process that exited; an explicit stop remains paused.
            if (!disposed && !paused && !recoveringWeb && web != null && !Alive(web) && DateTime.UtcNow >= nextWebRecovery) {
                recoveringWeb = true;
                nextWebRecovery = DateTime.UtcNow.AddSeconds(20);
                try {
                    int exitCode = web.ExitCode;
                    LogWebRecovery("Owned web process exited, code=" + exitCode + "; restarting");
                    web.Dispose(); web = null;
                    await StartWeb();
                    LogWebRecovery("Web service recovered");
                } catch (Exception error) {
                    LastError = "网页服务恢复失败：" + error.Message;
                    LogWebRecovery(LastError);
                } finally { recoveringWeb = false; }
            }

            if (disposed || paused || connecting || DateTime.UtcNow < nextTunnelAttempt) return;
            if (disposed) return;
            connecting = true;
            try {
                if (!await IsWebReady()) {
                    if (disposed || paused) return;
                    tunnelHealthy=false; ClearMobileOrigin();
                    LastError="电脑网页服务已断开，正在恢复…";
                    await StartWeb();
                    if (disposed || paused) return;
                    if (!await IsWebReady()) {
                        nextTunnelAttempt=DateTime.UtcNow.AddSeconds(15);
                        return;
                    }
                    nextHealthCheck=DateTime.MinValue;
                }
                if(Config.TunnelEnabled) {
                    if(!Alive(ssh)) { nextTunnelAttempt=DateTime.UtcNow.AddSeconds(15); StartTunnel(); }
                    if(DateTime.UtcNow >= nextHealthCheck) {
                        nextHealthCheck=DateTime.UtcNow.AddSeconds(10);
                        bool healthy=await Task.Run(() => TunnelHealth.Probe(Config));
                        if(disposed || paused) return;
                        if(healthy && Alive(ssh)) {
                            tunnelHealthy=true; tunnelFailures=0; WriteMobileOrigin(); LastError="";
                        } else {
                            tunnelHealthy=false; tunnelFailures++; ClearMobileOrigin();
                            LastError="手机通道检测未通过，正在重连指定 SOCKS5 节点。";
                            if(tunnelFailures>=3) { Stop(ref ssh); tunnelFailures=0; nextTunnelAttempt=DateTime.UtcNow.AddSeconds(3); }
                        }
                    }
                } else if(Config.AutomaticPublicConnection) {
                    if(await automatic.Connect(Config.Port)) {
                        if(disposed) return;
                        LocalStore.AtomicWrite(Path.Combine(Config.RuntimeStateRoot,"runtime","mobile-access-v1.json"), LocalStore.Json.Serialize(new { origin=automatic.Origin, transport="https", pid=automatic.ProcessId, updatedAt=DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() }));
                        LastError="";
                    } else {
                        LastError="自动公网连接暂未就绪，正在重试；请确认电脑可以访问外网。";
                        nextTunnelAttempt=DateTime.UtcNow.AddSeconds(15);
                    }
                }
            } catch(Exception error) { LastError=error.Message; nextTunnelAttempt=DateTime.UtcNow.AddSeconds(15); }
            finally { connecting=false; }
        }
        public void StartTunnel() {
            if (Alive(ssh)) return;
            ValidateTunnel(Config);
            ssh=TunnelHealth.Adopt(TunnelLease,Config);
            if(Alive(ssh)) { nextHealthCheck=DateTime.MinValue; return; }
            string sshBin = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.System), "OpenSSH", "ssh.exe");
            if (!File.Exists(sshBin)) throw new FileNotFoundException("请先在 Windows 可选功能中安装 OpenSSH 客户端。");
            string knownHosts = Path.Combine(localRoot, "known_hosts").Replace('\\', '/');
            string args = "-N -T -o BatchMode=yes -o ExitOnForwardFailure=yes -o ServerAliveInterval=15 -o ServerAliveCountMax=3 -o ConnectTimeout=15 -o StrictHostKeyChecking=accept-new -o "
                + LocalStore.Quote("UserKnownHostsFile=" + knownHosts) + " -p " + Config.SshPort + " -i " + LocalStore.Quote(Config.PrivateKey)
                + " -R " + LocalStore.Quote("127.0.0.1:" + Config.RemotePort + ":127.0.0.1:" + Config.Port)
                + " " + LocalStore.Quote(Config.SshUser + "@" + Config.SshHost);
            ssh = Start(StartInfo(sshBin, args, localRoot), "tunnel");
            TunnelHealth.Save(TunnelLease,Config,ssh);
            tunnelHealthy=false; nextHealthCheck=DateTime.MinValue;
        }
        public static void ValidateTunnel(Settings config) {
            if (!System.Text.RegularExpressions.Regex.IsMatch(config.SshHost ?? "", @"^[a-zA-Z0-9][a-zA-Z0-9.:-]{0,252}$")
                || !System.Text.RegularExpressions.Regex.IsMatch(config.SshUser ?? "", @"^[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,63}$")
                || !File.Exists(config.PrivateKey) || config.SshPort < 1 || config.SshPort > 65535 || config.RemotePort < 1 || config.RemotePort > 65535)
                throw new ArgumentException("请填写有效的 SSH 主机、用户、端口及已有私钥文件。");
            Uri origin;
            if (!Uri.TryCreate(config.MobileOrigin, UriKind.Absolute, out origin) || !String.IsNullOrEmpty(origin.UserInfo)
                || (origin.Scheme != "https" && !(origin.Scheme == "http" && System.Text.RegularExpressions.Regex.IsMatch(origin.Host, @"^10\.(\d{1,3}\.){2}\d{1,3}$"))))
                throw new ArgumentException("手机入口须为 HTTPS 地址或实际配置的 10.x 私网 HTTP 地址。");
        }
        void ClearMobileOrigin() {
            try {
                string file=Path.Combine(Config.RuntimeStateRoot,"runtime","mobile-access-v1.json");
                if(!File.Exists(file)) return;
                var saved=LocalStore.Json.Deserialize<Dictionary<string,object>>(File.ReadAllText(file));
                if(ssh!=null && saved.ContainsKey("pid") && Convert.ToInt32(saved["pid"])==ssh.Id) File.Delete(file);
            } catch { }
        }
        void WriteMobileOrigin() {
            if(!tunnelHealthy || !Alive(ssh)) return;
            Uri origin = new Uri(Config.MobileOrigin);
            var data = new { origin = origin.GetLeftPart(UriPartial.Authority), transport = "socks5", virtualIp = origin.Host,
                pid = ssh.Id, updatedAt = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() };
            LocalStore.AtomicWrite(Path.Combine(Config.RuntimeStateRoot, "runtime", "mobile-access-v1.json"), LocalStore.Json.Serialize(data));
        }
        ProcessStartInfo StartInfo(string file, string args, string cwd) {
            return new ProcessStartInfo(file, args) { WorkingDirectory = cwd, UseShellExecute = false, CreateNoWindow = true,
                WindowStyle = ProcessWindowStyle.Hidden, RedirectStandardOutput = true, RedirectStandardError = true };
        }
        Process Start(ProcessStartInfo info, string label) {
            var process = new Process { StartInfo = info };
            DataReceivedEventHandler log = (sender, args) => {
                if (args.Data == null) return;
                try { lock (logLock) {
                    string file = Path.Combine(localRoot, label + ".log");
                    if (File.Exists(file) && new FileInfo(file).Length > 4 * 1024 * 1024) File.Move(file, file + "." + DateTime.UtcNow.Ticks + ".old");
                    File.AppendAllText(file, DateTime.Now.ToString("s") + " " + args.Data + Environment.NewLine, Encoding.UTF8);
                } } catch { }
            };
            process.OutputDataReceived += log; process.ErrorDataReceived += log;
            process.Start(); process.BeginOutputReadLine(); process.BeginErrorReadLine(); return process;
        }
        void LogWebRecovery(string message) {
            try { lock (logLock) { File.AppendAllText(Path.Combine(localRoot, "web.log"), DateTime.Now.ToString("s") + " [recovery-v192] " + message + Environment.NewLine, Encoding.UTF8); } } catch { }
        }
        public void StopTunnel() { tunnelHealthy=false; ClearMobileOrigin(); automatic.Dispose(); Stop(ref ssh); }
        public void StopWeb() { paused = true; StopTunnel(); Stop(ref web); }
        static void Stop(ref Process process) {
            if (process == null) return;
            try { if (!process.HasExited) { process.Kill(); process.WaitForExit(5000); } } catch { }
            process.Dispose(); process = null;
        }
        public void Dispose() { disposed = true; StopWeb(); }
    }
}
