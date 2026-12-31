using System;
using System.IO;
using System.Text;
using System.Collections.Generic;

namespace Codex2M.Desktop {
    public sealed class SocksProfile {
        public const string Example = "socks5://YOUR_USER:YOUR_PASSWORD@proxy.invalid:1080";
        public string Host, Username, Password, Name;
        public int Port;
        public static SocksProfile Parse(string text) {
            Uri uri;
            if (String.IsNullOrWhiteSpace(text) || text.Length > 4096 || !Uri.TryCreate(text.Trim(), UriKind.Absolute, out uri)
                || uri.Scheme != "socks5" || String.IsNullOrEmpty(uri.Host) || uri.Port < 1 || uri.Port > 65535
                || (uri.AbsolutePath != "" && uri.AbsolutePath != "/") || uri.Query != "")
                throw new ArgumentException("请粘贴完整的 socks5://用户名:密码@服务器:端口 链接。");
            int split = uri.UserInfo.IndexOf(':');
            if (split < 1) throw new ArgumentException("请提供 SOCKS5 用户名和密码。");
            var result = new SocksProfile { Host = uri.Host.Trim('[', ']'), Port = uri.Port,
                Username = Uri.UnescapeDataString(uri.UserInfo.Substring(0,split)), Password = Uri.UnescapeDataString(uri.UserInfo.Substring(split+1)),
                Name = Uri.UnescapeDataString(uri.Fragment.TrimStart('#')) };
            result.Validate(); return result;
        }
        public void Validate() {
            if ((Host ?? "").TrimEnd('.').EndsWith(".invalid", StringComparison.OrdinalIgnoreCase)
                || String.Equals(Username, "YOUR_USER", StringComparison.OrdinalIgnoreCase)
                || String.Equals(Password, "YOUR_PASSWORD", StringComparison.OrdinalIgnoreCase))
                throw new ArgumentException("这只是格式示例，请换成自己的 SOCKS5 服务器、端口、用户名和密码。");
            if (Uri.CheckHostName(Host ?? "") == UriHostNameType.Unknown || Port < 1 || Port > 65535
                || String.IsNullOrEmpty(Username) || String.IsNullOrEmpty(Password)
                || Encoding.UTF8.GetByteCount(Username) > 255 || Encoding.UTF8.GetByteCount(Password) > 255)
                throw new ArgumentException("请填写有效的 SOCKS5 服务器、端口、用户名和密码。");
        }
        static string FileName(Settings settings) { return Path.Combine(settings.RuntimeStateRoot,"network","socks5","private-v1.json"); }
        static Dictionary<string,object> Read(Settings settings) {
            string file = FileName(settings);
            return File.Exists(file) ? LocalStore.Json.Deserialize<Dictionary<string,object>>(File.ReadAllText(file,Encoding.UTF8)) : new Dictionary<string,object>();
        }
        public static SocksProfile Load(Settings settings) {
            var data = Read(settings); if (!data.ContainsKey("host")) return null;
            return new SocksProfile { Host = Convert.ToString(data["host"]), Port = Convert.ToInt32(data["port"]),
                Username = Convert.ToString(data["username"]), Password = Convert.ToString(data["password"]),
                Name = data.ContainsKey("name") ? Convert.ToString(data["name"]) : "" };
        }
        public void Save(Settings settings) {
            Validate(); var data = Read(settings);
            data["host"] = Host; data["port"] = Port; data["username"] = Username; data["password"] = Password; data["name"] = Name ?? "";
            Uri target;
            if (Uri.TryCreate(settings.MobileOrigin,UriKind.Absolute,out target) && String.IsNullOrEmpty(target.UserInfo)
                && (target.Scheme == "https" || (target.Scheme == "http" && target.Host.StartsWith("10.")))) {
                data["allowedHost"] = target.Host; data["allowedPort"] = target.Port;
            } else {
                data.Remove("allowedHost"); data.Remove("allowedPort");
            }
            LocalStore.AtomicWrite(FileName(settings),LocalStore.Json.Serialize(data));
        }
    }
}
