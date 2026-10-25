using System;
using System.IO;
using System.Net;
using System.Diagnostics;
using System.Text.RegularExpressions;
using System.Threading.Tasks;

namespace Codex2M.Desktop {
    public sealed class AutomaticTunnel : IDisposable {
        readonly string binary, directory;
        Process process;
        volatile string candidate;
        public string Origin { get; private set; }
        public bool Running { get { try { return process != null && !process.HasExited; } catch { return false; } } }
        public int ProcessId { get { return Running ? process.Id : 0; } }
        public AutomaticTunnel(string binary, string directory) { this.binary=binary; this.directory=directory; }
        public async Task<bool> Connect(int port) {
            if (!Running) {
                Dispose(); candidate=null; Origin=null;
                if (!File.Exists(binary)) throw new FileNotFoundException("自动连接组件缺失，请安装完整新版电脑端。");
                Directory.CreateDirectory(directory);
                var info=new ProcessStartInfo(binary,"tunnel --url http://127.0.0.1:"+port+" --protocol http2 --no-autoupdate") {
                    WorkingDirectory=directory,UseShellExecute=false,CreateNoWindow=true,WindowStyle=ProcessWindowStyle.Hidden,
                    RedirectStandardOutput=true,RedirectStandardError=true
                };
                process=new Process { StartInfo=info };
                DataReceivedEventHandler received=(sender,e)=>{
                    if (e.Data==null) return;
                    var match=Regex.Match(e.Data,@"https://[a-z0-9-]+\.trycloudflare\.com");
                    if(match.Success) candidate=match.Value;
                };
                process.OutputDataReceived+=received;process.ErrorDataReceived+=received;
                process.Start();process.BeginOutputReadLine();process.BeginErrorReadLine();
            }
            if(Origin!=null) return true;
            var deadline=DateTime.UtcNow.AddSeconds(45);
            while(DateTime.UtcNow < deadline && Running) {
                string url=candidate;
                if(url!=null && await Reachable(url)) { if(!Running) return false; Origin=url; return true; }
                await Task.Delay(1000);
            }
            return false;
        }
        static Task<bool> Reachable(string origin) { return Task.Run(()=>{
            try {
                var request=(HttpWebRequest)WebRequest.Create(origin+"/login");request.Proxy=null;request.Timeout=5000;request.ReadWriteTimeout=5000;
                using(var response=(HttpWebResponse)request.GetResponse())
                using(var reader=new StreamReader(response.GetResponseStream())) return response.StatusCode==HttpStatusCode.OK && reader.ReadToEnd().Contains("Codex2M");
            } catch { return false; }
        }); }
        public void Dispose() {
            Origin=null;
            if(process==null)return;
            try { if(!process.HasExited){process.Kill();process.WaitForExit(3000);} } catch {}
            process.Dispose();process=null;
        }
    }
}
