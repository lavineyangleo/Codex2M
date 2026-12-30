// Local capability gateway: desktop and mobile bridge connect to one authenticated app-server.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),net=require('node:net');
const {spawn}=require('node:child_process');
const {timingSafeEqual}=require('node:crypto');
const {WebSocket,WebSocketServer}=require('ws');
const configPath=process.argv[2];
if(!configPath)throw Error('Missing configuration path');
const config=JSON.parse(fs.readFileSync(configPath,'utf8').replace(/^\uFEFF/,''));
const endpoint=new URL(config.url);
if(endpoint.protocol!=='ws:'||endpoint.hostname!=='127.0.0.1'||!/^\/connect\/[a-f0-9]{64}$/.test(endpoint.pathname))throw Error('Invalid local endpoint');
const token=fs.readFileSync(config.backendTokenFile,'utf8').trim();
const sockets=new Set();let backend,backendPromise,stopping=false;
const statusFile=path.join(path.dirname(configPath),'shared-status-v229.json');
function status(){fs.writeFileSync(statusFile,JSON.stringify({gatewayPid:process.pid,backendPid:backend?.pid??null,clients:sockets.size,updatedAt:new Date().toISOString()}));}
function pipe(){return fs.readdirSync('\\\\.\\pipe\\').filter(p=>/^codex-app-tools-[a-f0-9-]{36}$/i.test(p));}
async function freePort(){return new Promise((resolve,reject)=>{const s=net.createServer();s.on('error',reject);s.listen(0,'127.0.0.1',()=>{const port=s.address().port;s.close(()=>resolve(port));});});}
async function startBackend(){
 if(backendPromise)return backendPromise;
 backendPromise=(async()=>{
  const backendPort=await freePort();
  const env={...process.env};
  delete env.CODEX_THREAD_ID;delete env.CODEX_APP_SERVER_WS_URL;
  // Bundled desktop binaries are not the separately registered Windows Core.
  // Follow the native launcher's identity handling; never inherit Core identity
  // from the Codex task that happened to start the gateway.
  if(/[\\/]app[\\/]resources[\\/]codex\.exe$/i.test(config.executable)) {
    delete env.CODEX_WINDOWS_REGISTERED_CORE;
  }
  let pipes=pipe();
  for(let attempt=0;!pipes.length&&attempt<50;attempt++){await new Promise(r=>setTimeout(r,100));pipes=pipe();}
  if(pipes.length===1)env.CODEX_APP_TOOLS_PIPE_PATH='\\\\.\\pipe\\'+pipes[0];
  else delete env.CODEX_APP_TOOLS_PIPE_PATH;
  const args=[...(config.nativeArgs||[]),'--listen',`ws://127.0.0.1:${backendPort}`,'--ws-auth','capability-token','--ws-token-file',config.backendTokenFile];
  const log=fs.openSync(path.join(path.dirname(configPath),'shared-app-server-v229.log'),'a');
  const child=spawn(config.executable,args,{env,windowsHide:true,stdio:['ignore','ignore',log]});backend=child;fs.closeSync(log);status();
  child.once('error',()=>{if(backend===child){backendPromise=null;backend=null;status();}for(const s of sockets)s.close(1011,'Desktop session service unavailable');});
  child.once('exit',()=>{if(backend===child){backendPromise=null;backend=null;status();}for(const s of sockets)s.close(1011,'Desktop session service stopped');});
  const backendUrl=`ws://127.0.0.1:${backendPort}`;
  for(let attempt=0;attempt<100;attempt++){
   const ready=await new Promise(resolve=>{const s=net.createConnection({host:'127.0.0.1',port:backendPort});s.once('connect',()=>{s.destroy();resolve(true);});s.once('error',()=>resolve(false));s.setTimeout(200,()=>{s.destroy();resolve(false);});});
   if(ready)return backendUrl;
   if(!backend||backend.exitCode!=null)throw Error('Shared app-server failed to start');
   await new Promise(r=>setTimeout(r,100));
  }
  child.kill();throw Error('Shared app-server startup timed out');
 })().catch(e=>{backendPromise=null;throw e;});return backendPromise;
}
const server=http.createServer((req,res)=>{res.writeHead(404);res.end();});
const wss=new WebSocketServer({noServer:true,maxPayload:64*1024*1024,perMessageDeflate:false});
server.on('upgrade',(req,socket,head)=>{
 const supplied=Buffer.from(req.url||''), expected=Buffer.from(endpoint.pathname);
 if(req.headers.origin || req.headers.host!==endpoint.host || supplied.length!==expected.length || !timingSafeEqual(supplied,expected)){
  socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');return;
 }
 wss.handleUpgrade(req,socket,head,client=>{
  sockets.add(client);status();let upstream,queued=[],size=0;
  client.on('message',(bytes,binary)=>{
   if(upstream?.readyState===WebSocket.OPEN)upstream.send(bytes,{binary});
   else if((size+=bytes.length)<=8*1024*1024)queued.push([bytes,binary]);else client.close(1009,'Startup queue exceeded');
  });
  client.on('close',()=>{sockets.delete(client);status();upstream?.close();});client.on('error',()=>upstream?.close());
  startBackend().then(url=>{
   if(client.readyState!==WebSocket.OPEN)return;
   upstream=new WebSocket(url,{headers:{Authorization:`Bearer ${token}`},perMessageDeflate:false,maxPayload:64*1024*1024});
   upstream.on('open',()=>{for(const [b,binary]of queued)upstream.send(b,{binary});queued=[];});
   upstream.on('message',(b,binary)=>{if(client.readyState===WebSocket.OPEN)client.send(b,{binary});});
   upstream.on('close',()=>client.close(1011,'Shared desktop connection closed'));
   upstream.on('error',()=>client.close(1011,'Shared desktop connection unavailable'));
  }).catch(()=>client.close(1011,'Shared desktop service unavailable'));
 });
});
server.on('error',error=>{console.error(error.code||'gateway_failed');stop();process.exitCode=1;});
server.listen(Number(endpoint.port),'127.0.0.1',()=>{status();console.log('Shared desktop gateway ready on loopback');});
const heartbeat=setInterval(()=>{for(const s of sockets){if(s.readyState===WebSocket.OPEN)s.ping();}},20000);
function stop(){if(stopping)return;stopping=true;clearInterval(heartbeat);for(const s of sockets)s.close();server.close();backend?.kill();}
process.on('SIGTERM',stop);process.on('SIGINT',stop);
