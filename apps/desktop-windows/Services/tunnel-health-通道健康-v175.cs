using System;
using System.IO;
using System.Text;
using System.Net;
using System.Net.Sockets;
using System.Diagnostics;
using System.Security.Cryptography;

namespace Codex2M.Desktop {
    public static class TunnelHealth {
        public sealed class Lease { public int Pid; public long Started; public string Identity; public string Executable; }
        static string Identity(Settings c) {
            using (var hash = SHA256.Create()) return Convert.ToBase64String(hash.ComputeHash(Encoding.UTF8.GetBytes(
                c.SshHost + "|" + c.SshPort + "|" + c.SshUser + "|" + c.PrivateKey + "|" + c.RemotePort + "|" + c.Port + "|" + c.MobileOrigin)));
        }
        public static void Save(string file, Settings config, Process process) {
            LocalStore.AtomicWrite(file, LocalStore.Json.Serialize(new Lease { Pid=process.Id, Started=process.StartTime.ToUniversalTime().Ticks, Identity=Identity(config), Executable=process.MainModule.FileName }));
        }
        public static Process Adopt(string file, Settings config) {
            Process process = null;
            try {
                var lease=LocalStore.Json.Deserialize<Lease>(File.ReadAllText(file));
                if(lease.Identity != Identity(config)) return null;
                process=Process.GetProcessById(lease.Pid);
                if(!process.HasExited && process.StartTime.ToUniversalTime().Ticks==lease.Started
                    && String.Equals(process.MainModule.FileName,lease.Executable,StringComparison.OrdinalIgnoreCase)
                    && String.Equals(Path.GetFileName(lease.Executable),"ssh.exe",StringComparison.OrdinalIgnoreCase)) return process;
            } catch { }
            if(process!=null) process.Dispose(); return null;
        }
        static byte[] Read(NetworkStream stream,int length) {
            var bytes=new byte[length]; int offset=0;
            while(offset<length) { int got=stream.Read(bytes,offset,length-offset); if(got==0) throw new IOException("代理连接已关闭"); offset+=got; }
            return bytes;
        }
        static void Send(NetworkStream stream,byte[] bytes) { stream.Write(bytes,0,bytes.Length); }
        public static bool Probe(Settings config) {
            try {
                var proxy=SocksProfile.Load(config); if(proxy==null) return false; proxy.Validate();
                var target=new Uri(config.MobileOrigin);
                using(var client=new TcpClient()) {
                    var pending=client.BeginConnect(proxy.Host,proxy.Port,null,null);
                    using(pending.AsyncWaitHandle) { if(!pending.AsyncWaitHandle.WaitOne(4000)) return false; client.EndConnect(pending); }
                    client.ReceiveTimeout=4000; client.SendTimeout=4000;
                    using(var stream=client.GetStream()) {
                        Send(stream,new byte[]{5,1,2}); var method=Read(stream,2); if(method[0]!=5 || method[1]!=2) return false;
                        var user=Encoding.UTF8.GetBytes(proxy.Username); var password=Encoding.UTF8.GetBytes(proxy.Password);
                        using(var auth=new MemoryStream()) { auth.WriteByte(1);auth.WriteByte((byte)user.Length);auth.Write(user,0,user.Length);auth.WriteByte((byte)password.Length);auth.Write(password,0,password.Length);Send(stream,auth.ToArray()); }
                        var authenticated=Read(stream,2); if(authenticated[0]!=1 || authenticated[1]!=0) return false;
                        var address=Encoding.ASCII.GetBytes(target.Host);
                        using(var connect=new MemoryStream()) { connect.Write(new byte[]{5,1,0,3,(byte)address.Length},0,5);connect.Write(address,0,address.Length);connect.WriteByte((byte)(target.Port>>8));connect.WriteByte((byte)target.Port);Send(stream,connect.ToArray()); }
                        var reply=Read(stream,4); if(reply[0]!=5 || reply[1]!=0) return false;
                        int size=reply[3]==1?4:reply[3]==4?16:reply[3]==3?Read(stream,1)[0]:0; if(size==0) return false; Read(stream,size+2);
                        Send(stream,Encoding.ASCII.GetBytes("GET /login HTTP/1.1\r\nHost: "+target.Authority+"\r\nConnection: close\r\n\r\n"));
                        // Bounded response check: a listening SSH process alone is not readiness.
                        var data=new byte[8192]; int count=stream.Read(data,0,data.Length);
                        string response=Encoding.UTF8.GetString(data,0,count);
                        return response.StartsWith("HTTP/1.1 200 ") || response.StartsWith("HTTP/1.0 200 ");
                    }
                }
            } catch { return false; }
        }
    }
}
