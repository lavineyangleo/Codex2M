using System;
using System.IO;
using System.Net;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using System.Collections.Generic;

namespace Codex2M.Desktop {
    static class Program {
        [STAThread]
        static int Main(string[] args) {
            try {
                ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12;
                if (args.Length > 0 && args[0] == "--smoke") { Smoke(args).GetAwaiter().GetResult(); return 0; }
                Application.EnableVisualStyles(); Application.SetCompatibleTextRenderingDefault(false);
                string root = AppDomain.CurrentDomain.BaseDirectory;
                string installRoot = Path.GetFullPath(Path.Combine(root, "..", ".."));
                if (!File.Exists(Path.Combine(installRoot, "install-v60.json"))) installRoot = root;
                string instance = LocalStore.InstanceName(installRoot);
                if (Array.IndexOf(args, "--quit") >= 0) {
                    try { using (var quit = EventWaitHandle.OpenExisting(instance + ".quit")) quit.Set(); } catch (WaitHandleCannotBeOpenedException) { }
                    return 0;
                }
                bool created;
                using (var mutex = new Mutex(true, instance, out created)) {
                    if (!created) {
                        try { using (var show = EventWaitHandle.OpenExisting(instance + ".show")) show.Set(); } catch { }
                        return 0;
                    }
                    using (var quit = new EventWaitHandle(false, EventResetMode.AutoReset, instance + ".quit"))
                    using (var show = new EventWaitHandle(false, EventResetMode.AutoReset, instance + ".show"))
                    using (var panel = new DesktopPanel(Array.IndexOf(args, "--background") >= 0)) {
                        panel.CreateControl();
                        var quitWait = ThreadPool.RegisterWaitForSingleObject(quit, (s,t) => { try { panel.BeginInvoke(new Action(panel.Quit)); } catch { } }, null, Timeout.Infinite, false);
                        var showWait = ThreadPool.RegisterWaitForSingleObject(show, (s,t) => { try { panel.BeginInvoke(new Action(panel.Reveal)); } catch { } }, null, Timeout.Infinite, false);
                        Application.Run(panel); quitWait.Unregister(null); showWait.Unregister(null);
                    }
                    mutex.ReleaseMutex();
                }
                return 0;
            } catch (Exception error) {
                if (args.Length > 0 && args[0] == "--smoke") {
                    File.WriteAllText(Path.Combine(args[1], "error.txt"), error.ToString());
                } else MessageBox.Show(error.Message, "Codex2M", MessageBoxButtons.OK, MessageBoxIcon.Error);
                return 1;
            }
        }
        static async Task Smoke(string[] args) {
            if (args.Length < 3) throw new ArgumentException("--smoke <state directory> <unused port>");
            string state = Path.GetFullPath(args[1]); Directory.CreateDirectory(state);
            int port = Int32.Parse(args[2]);
            var config = new Settings { Port = port, RuntimeStateRoot = Path.Combine(state, "runtime-state") };
            using (var host = new HostServices(AppDomain.CurrentDomain.BaseDirectory, config, state)) {
                await host.StartWeb(); if (!host.OwnsWeb) throw new InvalidOperationException("Smoke requires its own unused port");
                var jar = new CookieContainer();
                var login = (HttpWebRequest)WebRequest.Create(host.Origin + "/api/auth/setup");
                login.Proxy = null; login.Method = "POST"; login.ContentType = "application/json"; login.Accept = "application/json"; login.CookieContainer = jar;
                string proof;
                using (var sha = System.Security.Cryptography.SHA256.Create()) proof = BitConverter.ToString(sha.ComputeHash(Encoding.UTF8.GetBytes(host.Login.Secret + ":codex2m-owner-setup-v94"))).Replace("-", "").ToLowerInvariant();
                byte[] body = Encoding.UTF8.GetBytes(LocalStore.Json.Serialize(new { username = host.Login.Username, password = host.Login.Password, confirmation = host.Login.Password, proof = proof }));
                using (var output = await login.GetRequestStreamAsync()) await output.WriteAsync(body, 0, body.Length);
                using (var response = (HttpWebResponse)await login.GetResponseAsync()) if (response.StatusCode != HttpStatusCode.OK) throw new InvalidOperationException("Login failed");
                var checks = new Dictionary<string, int>();
                foreach (string endpoint in new[] { "/sessions", "/connect", "/api/codex-threads", "/api/workbench/context", "/api/workbench/capabilities?kind=skills" }) {
                    var request = (HttpWebRequest)WebRequest.Create(host.Origin + endpoint); request.CookieContainer = jar; request.Proxy = null; request.Timeout = 60000;
                    using (var response = (HttpWebResponse)await request.GetResponseAsync()) {
                        checks[endpoint] = (int)response.StatusCode;
                        using (var reader = new StreamReader(response.GetResponseStream())) {
                            string text = await reader.ReadToEndAsync();
                            if (endpoint == "/api/codex-threads" && !text.Contains("threadId")) throw new InvalidOperationException("Real desktop threads not available");
                        }
                    }
                }
                host.StopWeb(); if (await host.IsWebReady()) throw new InvalidOperationException("Owned web did not stop");
                LocalStore.AtomicWrite(Path.Combine(state, "smoke.json"), LocalStore.Json.Serialize(new { build = LocalStore.Build, checks = checks, stopped = true, credentialsEncrypted = true }));
            }
        }
    }
}
