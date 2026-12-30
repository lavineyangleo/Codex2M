const fs=require('node:fs');
const config=JSON.parse(fs.readFileSync(process.argv[2],'utf8').replace(/^\uFEFF/,''));
const socket=new WebSocket(config.url);
const pending=new Map();let serial=0;
function rpc(method,params){const id=++serial;return new Promise((resolve,reject)=>{const timeout=setTimeout(()=>{pending.delete(id);reject(Error('RPC timeout'));},10000);pending.set(id,{resolve,reject,timeout});socket.send(JSON.stringify({id,method,params}));});}
socket.onmessage=e=>{const m=JSON.parse(e.data),p=pending.get(m.id);if(!p)return;clearTimeout(p.timeout);pending.delete(m.id);m.error?p.reject(Error('Shared protocol request failed')):p.resolve(m.result);};
const timer=setTimeout(()=>{console.error('Shared connection timed out');socket.close();process.exitCode=1;},20000);
socket.onopen=async()=>{try{await rpc('initialize',{clientInfo:{name:'codex2m_connection_check',version:'1.0.5'},capabilities:{experimentalApi:true}});socket.send(JSON.stringify({method:'initialized',params:{}}));const result=await rpc('thread/list',{limit:1});if(!Array.isArray(result.data))throw Error('Invalid thread list');console.log('共享连接协议读取成功；未发送消息。');}catch{process.exitCode=1;console.error('共享连接协议读取失败。');}finally{clearTimeout(timer);socket.close();}};
socket.onerror=()=>{clearTimeout(timer);process.exitCode=1;socket.close();};
