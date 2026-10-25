using System;
using System.IO;
using System.Net;
using System.Text;
using System.Threading.Tasks;
using System.Collections.Generic;

namespace Codex2M.Desktop {
    // Uses the existing owner login and pairing API; credentials never enter a URL.
    public sealed class DesktopPairing {
        readonly string origin;
        readonly CookieContainer cookies = new CookieContainer();
        bool authenticated;
        public DesktopPairing(string origin) { this.origin = origin; }
        public async Task<Dictionary<string, object>> Request(string path, bool post, string method = null, string payload = null) {
            if (!authenticated) {
                string file = Path.Combine(LocalStore.Root, "web-login.dpapi");
                if (!File.Exists(file)) throw new InvalidOperationException("请在设置中打开网页配对，使用现有网页账号登录。");
                var login = LocalStore.Login(LocalStore.Root);
                await Send("/api/auth/desktop", LocalStore.Json.Serialize(new { secret = login.Secret }));
                authenticated = true;
            }
            return await Send(path, payload ?? (post ? "{}" : null), method);
        }
        async Task<Dictionary<string, object>> Send(string path, string payload, string method = null) {
            var request = (HttpWebRequest)WebRequest.Create(origin + path);
            request.Proxy = null; request.CookieContainer = cookies; request.Accept = "application/json";
            request.Headers["Origin"] = origin; request.AllowAutoRedirect = false;
            request.Timeout = 15000; request.ReadWriteTimeout = 15000;
            using (var timeout = new System.Threading.Timer(s => request.Abort(), null, 15000, System.Threading.Timeout.Infinite)) {
            try {
            if (payload != null) {
                request.Method = method ?? "POST"; request.ContentType = "application/json";
                byte[] body = Encoding.UTF8.GetBytes(payload);
                using (var stream = await request.GetRequestStreamAsync()) await stream.WriteAsync(body, 0, body.Length);
            }
                using (var response = await request.GetResponseAsync())
                using (var reader = new StreamReader(response.GetResponseStream()))
                    return LocalStore.Json.Deserialize<Dictionary<string, object>>(await reader.ReadToEndAsync());
            } catch (WebException error) {
                var response = error.Response as HttpWebResponse;
                if (response == null) throw new InvalidOperationException("暂时无法连接电脑服务，请在设置中检查服务状态。");
                using (response) {
                    if (response.StatusCode == HttpStatusCode.Unauthorized || response.StatusCode == HttpStatusCode.Forbidden) {
                        authenticated = false;
                        throw new InvalidOperationException("本机登录信息与网页服务不一致，请在设置中打开网页配对。");
                    }
                    using (var reader = new StreamReader(response.GetResponseStream())) {
                        var data = LocalStore.Json.Deserialize<Dictionary<string, object>>(reader.ReadToEnd());
                        throw new InvalidOperationException(data.ContainsKey("error") ? Convert.ToString(data["error"]) : "配对暂不可用，请重试。");
                    }
                }
            }
            }
        }
    }
}
