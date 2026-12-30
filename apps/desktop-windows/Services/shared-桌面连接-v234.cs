using System;
using System.IO;
using System.Diagnostics;
using System.Threading.Tasks;
namespace Codex2M.Desktop {
    public static class SharedConnection {
        static bool maintaining;
        static DateTime retryAfter=DateTime.MinValue;
        public static string LastError="";
        public static async Task Maintain() {
            if(maintaining || DateTime.UtcNow<retryAfter)return;
            maintaining=true;
            try {
                string file=Path.Combine(LocalStore.Root,"shared-desktop-v229.json");
                if(!File.Exists(file))return;
                var config=LocalStore.Json.Deserialize<System.Collections.Generic.Dictionary<string,object>>(File.ReadAllText(file));
                if(!config.ContainsKey("enabled") || !(config["enabled"] is bool) || !(bool)config["enabled"])return;
                int port=new Uri(Convert.ToString(config["url"])).Port;
                bool listening=false;
                foreach(var endpoint in System.Net.NetworkInformation.IPGlobalProperties.GetIPGlobalProperties().GetActiveTcpListeners()) {
                    if(endpoint.Port==port && endpoint.Address.Equals(System.Net.IPAddress.Loopback)){listening=true;break;}
                }
                if(!listening)await Connect(false,false,true);
                LastError="";
            }catch(Exception error){LastError="共享连接恢复失败："+error.Message;retryAfter=DateTime.UtcNow.AddSeconds(30);}
            finally{maintaining=false;}
        }
        public static async Task RestoreOnStart() {
            string file=Path.Combine(LocalStore.Root,"shared-desktop-v229.json");
            if(!File.Exists(file)) return;
            var config=LocalStore.Json.Deserialize<System.Collections.Generic.Dictionary<string,object>>(File.ReadAllText(file));
            if(config.ContainsKey("enabled") && config["enabled"] is bool && (bool)config["enabled"]) await Connect(false,false,Process.GetProcessesByName("ChatGPT").Length>0);
        }
        public static async Task<string> Connect(bool restart, bool rollback, bool gatewayOnly=false) {
            string runtime = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "runtime");
            string script = Path.Combine(runtime, "scripts", "service", "connect-桌面共享连接-v234.ps1");
            if (!File.Exists(script)) throw new FileNotFoundException("连接修复组件缺失，请安装 1.0.5 电脑端。");
            var start = new ProcessStartInfo(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.System), "WindowsPowerShell", "v1.0", "powershell.exe"),
                "-NoProfile -ExecutionPolicy Bypass -File " + LocalStore.Quote(script) + " -RuntimeRoot " + LocalStore.Quote(runtime) + (restart ? " -RestartDesktop" : "") + (rollback ? " -Rollback" : "") + (gatewayOnly ? " -EnsureGatewayOnly" : ""));
            start.UseShellExecute=false;start.CreateNoWindow=true;start.RedirectStandardOutput=true;start.RedirectStandardError=true;
            using(var process=Process.Start(start)) {
                var output=process.StandardOutput.ReadToEndAsync();var error=process.StandardError.ReadToEndAsync();
                await Task.Run(() => process.WaitForExit());
                string text=await output, problem=await error;
                if(process.ExitCode!=0)throw new InvalidOperationException(String.IsNullOrWhiteSpace(problem)?"连接修复未完成，请查看日志。":problem);
                return text.Trim();
            }
        }
    }
}
