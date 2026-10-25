using System;
using System.IO;
using System.Net;
using System.Text;
using System.Security.Cryptography;
using System.Threading.Tasks;

namespace Codex2M.Desktop {
    public sealed class DesktopRelease {
        public int schemaVersion { get; set; }
        public string productId { get; set; }
        public int build { get; set; }
        public string version { get; set; }
        public string sha256 { get; set; }
        public long size { get; set; }
        public string file { get; set; }
    }
    public static class DesktopUpdates {
        const string NasBase = "https://updates.example.invalid/windows/";
        static bool IsDefault(Settings c) { return false; }
        static HttpWebRequest NasRequest(string name) {
            if (Path.GetFileName(name) != name) throw new InvalidDataException("Invalid filename");
            var r = (HttpWebRequest)WebRequest.Create(NasBase + Uri.EscapeDataString(name));
            r.Proxy = null; r.Timeout = 3000; r.ReadWriteTimeout = 15000; r.AllowAutoRedirect = false; return r;
        }
        static Task<string> DirectManifest() { return Task.Run(() => {
            var r = NasRequest("latest.json"); r.ReadWriteTimeout = 3000;
            using (var response = (HttpWebResponse)r.GetResponse()) {
                if (response.StatusCode != HttpStatusCode.OK) throw new IOException("NAS unavailable");
                using (var reader = new StreamReader(response.GetResponseStream())) {
                    var b = new char[32769]; int count=0,n;
                    while(count<b.Length && (n=reader.Read(b,count,b.Length-count))>0) count+=n;
                    if(count>32768) throw new InvalidDataException("Manifest too large");
                    return new string(b,0,count);
                }
            }
        }); }
        static Task DirectDownload(DesktopRelease release,string target) { return Task.Run(() => {
            using(var response=(HttpWebResponse)NasRequest(release.file).GetResponse()) {
                if(response.StatusCode!=HttpStatusCode.OK || response.ContentLength!=release.size) throw new IOException("NAS package unavailable");
                using(var input=response.GetResponseStream()) using(var output=File.Create(target)) {
                    byte[] b=new byte[262144]; long size=0; int n;
                    while((n=input.Read(b,0,b.Length))>0) { size+=n; if(size>release.size) throw new InvalidDataException("Package too large"); output.Write(b,0,n); }
                }
            }
        }); }
        public static string Source(Settings config) {
            return String.IsNullOrWhiteSpace(config.UpdateSource)
                ? "" : config.UpdateSource;
        }
        public static async Task<DesktopRelease> Check(Settings config) {
            string source = Source(config), text = null;
            if(IsDefault(config)) { try { text=await DirectManifest(); } catch(WebException) {} catch(IOException) {} }
            if(text==null) {
            if (source.StartsWith("https://", StringComparison.OrdinalIgnoreCase)) {
                using (var client = new WebClient()) { client.Proxy = WebRequest.DefaultWebProxy; text = await client.DownloadStringTaskAsync(new Uri(source)); }
            } else {
                if (!Path.IsPathRooted(source) || !File.Exists(source)) throw new InvalidOperationException("尚未配置可用的电脑端更新源，可在设置中填写 HTTPS 更新清单地址，或安装新版本安装包。");
                text = await Task.Run(() => File.ReadAllText(source, Encoding.UTF8));
            }
            }
            if (text.Length > 32768) throw new InvalidDataException("更新清单过大");
            var envelope = LocalStore.Json.Deserialize<System.Collections.Generic.Dictionary<string, object>>(text);
            byte[] payload = Convert.FromBase64String((string)envelope["payload"]);
            byte[] signature = Convert.FromBase64String((string)envelope["signature"]);
            using (var rsa = new RSACryptoServiceProvider()) {
                rsa.PersistKeyInCsp = false;
                rsa.FromXmlString(@"<RSAKeyValue><Modulus>xAZo/FbufqpdDT2mIUwr8w0j0Q0L3QLfkTZN3Jy8Kwd8Kgu3J75DFsTy8oLQwKHdMCjEBoO3KNr7lsukiJRi9ToIFGo42MgpmS9CK9rWw8C0i/bgF0SloNDciycws5+4ffVezIUcaSlPsn5f+znkfIvC9KrboEmjycPMAaEtgJr4yG5rILiG3ONPLerI1MqtD8cyaPgQYEPdQea5APNiIBQaDkPvDJt5pnOt4qMCglR9Ftwn8zFLBdJsZgBsimlRvJF6rseLNcJrctuJqLSN/ZvHE26hFYP17cEaxESauOpJOTwKuVmTg1TVTF4lr6XSbX25sueQisamziUafMN9ar4fww5n4ghRnrg9C+SNRwayyS5/mhraVpzhr/MsaCHlgI1w9Sh4dDgomIhG/lgd+hNaRc6GhU6Epo4eAF0gwpJofw+fovuF3+PXfzYXUNg8gWLYonM/b7KmjrEy0WwF98L4D+kqxco9JhGQJVVuQxrpGQPQtmYOvTC6Pwncx8k9</Modulus><Exponent>AQAB</Exponent></RSAKeyValue>");
                if (!rsa.VerifyData(payload, CryptoConfig.MapNameToOID("SHA256"), signature)) throw new InvalidDataException("Invalid update signature");
            }
            var release = LocalStore.Json.Deserialize<DesktopRelease>(Encoding.UTF8.GetString(payload));
            if (release.schemaVersion != 1 || release.productId != "codex2m.desktop" || release.build < 1
                || !System.Text.RegularExpressions.Regex.IsMatch(release.version ?? "", @"^\d+\.\d+\.\d+$")
                || !System.Text.RegularExpressions.Regex.IsMatch(release.sha256 ?? "", "^[a-f0-9]{64}$")
                || release.size < 1 || release.size > 1024L * 1024 * 1024 || String.IsNullOrEmpty(release.file))
                throw new InvalidDataException("更新清单格式不正确");
            return release;
        }
        public static async Task<string> Download(Settings config, DesktopRelease release) {
            string source = Source(config), root = Path.Combine(LocalStore.Root, "updates"); Directory.CreateDirectory(root);
            string file = Path.Combine(root, release.sha256 + ".exe"), part = file + ".part";
            try {
                bool direct=false;
                if(IsDefault(config)) {
                    try { await DirectDownload(release,part); direct=true; } catch(WebException) {} catch(IOException) {}
                    if(!direct && File.Exists(part)) File.Delete(part);
                }
                if(!direct) {
                if (source.StartsWith("https://", StringComparison.OrdinalIgnoreCase)) {
                    Uri manifest = new Uri(source), url = new Uri(manifest, release.file);
                    if (url.Scheme != "https" || url.Authority != manifest.Authority || !String.IsNullOrEmpty(url.UserInfo)) throw new InvalidDataException("安装包必须来自同一 HTTPS 更新站点");
                    using (var client = new WebClient()) await client.DownloadFileTaskAsync(url, part);
                } else {
                    string directory = Path.GetFullPath(Path.GetDirectoryName(source));
                    string origin = Path.GetFullPath(Path.Combine(directory, release.file));
                    if (!origin.StartsWith(directory.TrimEnd('\\') + "\\", StringComparison.OrdinalIgnoreCase)) throw new InvalidDataException("安装包超出更新目录");
                    await Task.Run(() => File.Copy(origin, part, true));
                }
                }
                if (new FileInfo(part).Length != release.size) throw new InvalidDataException("安装包大小校验失败");
                using (var stream = File.OpenRead(part)) using (var sha = SHA256.Create()) {
                    if (BitConverter.ToString(sha.ComputeHash(stream)).Replace("-", "").ToLowerInvariant() != release.sha256) throw new InvalidDataException("安装包哈希校验失败");
                }
                if (File.Exists(file)) File.Delete(file);
                File.Move(part, file); return file;
            } catch { if (File.Exists(part)) File.Delete(part); throw; }
        }
    }
}
