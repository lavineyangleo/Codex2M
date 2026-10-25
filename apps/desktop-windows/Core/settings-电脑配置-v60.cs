using System;
using System.IO;
using System.Text;
using System.Security.Cryptography;
using System.Web.Script.Serialization;

namespace Codex2M.Desktop {
    public sealed class Settings {
        public int Port { get; set; }
        public string RuntimeStateRoot { get; set; }
        public string UpdateSource { get; set; }
        public string SshHost { get; set; }
        public string SshUser { get; set; }
        public int SshPort { get; set; }
        public int RemotePort { get; set; }
        public string PrivateKey { get; set; }
        public string MobileOrigin { get; set; }
        public bool TunnelEnabled { get; set; }
        public bool AutomaticPublicConnection { get; set; }
        public string CodexExecutable { get; set; }
        public Settings() {
            AutomaticPublicConnection = true; Port = 3000; SshPort = 22; RemotePort = 13000;
            RuntimeStateRoot = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), ".codexbridge");
            UpdateSource = ""; SshHost = ""; SshUser = ""; PrivateKey = ""; MobileOrigin = ""; CodexExecutable = "";
        }
    }
    public sealed class Credentials {
        public string Username { get; set; }
        public string Password { get; set; }
        public string Secret { get; set; }
    }
    public static class LocalStore {
        public const int Build = 101;
        public const string Version = "1.0.1";
        public static readonly string Root = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Codex2M", "state");
        public static readonly JavaScriptSerializer Json = new JavaScriptSerializer { MaxJsonLength = 16 * 1024 * 1024 };
        public static Settings Load() {
            string file = Path.Combine(Root, "desktop-settings-v60.json");
            return File.Exists(file) ? Json.Deserialize<Settings>(File.ReadAllText(file, Encoding.UTF8)) : new Settings();
        }
        public static void Save(Settings settings) {
            Directory.CreateDirectory(Root);
            AtomicWrite(Path.Combine(Root, "desktop-settings-v60.json"), Json.Serialize(settings));
        }
        public static void AtomicWrite(string file, string text) {
            Directory.CreateDirectory(Path.GetDirectoryName(file));
            string tmp = file + "." + Guid.NewGuid().ToString("N") + ".tmp";
            File.WriteAllText(tmp, text, new UTF8Encoding(false));
            if (File.Exists(file)) File.Replace(tmp, file, null); else File.Move(tmp, file);
        }
        public static Credentials Login(string root) {
            Directory.CreateDirectory(root);
            string file = Path.Combine(root, "web-login.dpapi");
            if (File.Exists(file)) return Json.Deserialize<Credentials>(Encoding.UTF8.GetString(ProtectedData.Unprotect(File.ReadAllBytes(file), null, DataProtectionScope.CurrentUser)));
            var value = new Credentials { Username = "codex2m", Password = RandomSecret(), Secret = RandomSecret() };
            File.WriteAllBytes(file, ProtectedData.Protect(Encoding.UTF8.GetBytes(Json.Serialize(value)), null, DataProtectionScope.CurrentUser));
            return value;
        }
        static string RandomSecret() { byte[] bytes = new byte[24]; using (var rng = RandomNumberGenerator.Create()) rng.GetBytes(bytes); return Convert.ToBase64String(bytes); }
        public static string Quote(string text) {
            if (text == null || text.IndexOfAny(new[] { '"', '\r', '\n', '\0' }) >= 0) throw new ArgumentException("配置包含不支持的字符");
            return "\"" + text.TrimEnd('\\') + "\"";
        }
        public static string InstanceName(string directory) {
            using (var sha = SHA256.Create()) return "Local\\Codex2M.Desktop." + BitConverter.ToString(sha.ComputeHash(Encoding.UTF8.GetBytes(Path.GetFullPath(directory).ToLowerInvariant()))).Replace("-", "").Substring(0, 20);
        }
    }
}
