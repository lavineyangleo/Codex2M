import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { StringDecoder } from 'node:string_decoder';
import { getWebPaths } from './runtime';
import { modelConfig } from './knowledge-model-模型配置-v211';

export type ChatMode = 'harness' | 'direct';
export type ChatProgress = {type:'status'|'answer'; text:string};
export type ChatExecution = {signal?:AbortSignal; emit?:(event:ChatProgress)=>void};

function binary() {
  let value=process.env.EVO_CODE_BIN || '';
  if(!value) {
    try {value=JSON.parse(fs.readFileSync(path.join(getWebPaths().runtimeDir,'evo-harness-v260.json'),'utf8').replace(/^\uFEFF/,'')).codeBin;} catch {}
  }
  return typeof value==='string' && path.isAbsolute(value) && fs.existsSync(value) ? value : '';
}
export function harnessStatus() {return {available:Boolean(binary()), defaultMode:'harness' as const};}

/** Only public operational statuses leave the adapter. Raw CLI events and stderr are never forwarded. */
export async function runHarness(messages:Array<{role:string;content:string}>, cwd:string, config:ReturnType<typeof modelConfig>, execution:ChatExecution={}) {
  const codeBin=binary();
  if(!codeBin) throw Error('Every Code 执行器未配置，请在电脑端配置 EVO_CODE_BIN 后重试；可选择直接问答。');
  execution.signal?.throwIfAborted();
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'codex2m-harness-'));
  const output=path.join(home,'answer.txt');
  const settings=[`model = ${JSON.stringify(config.model)}`,'model_provider = "knowledge"','approval_policy = "never"','sandbox_mode = "read-only"','[model_providers.knowledge]','name = "Knowledge"',`base_url = ${JSON.stringify(config.base)}`,'env_key = "EVO_API_KEY"',`wire_api = "${config.local?'responses':'chat'}"`].join('\n');
  fs.writeFileSync(path.join(home,'config.toml'),settings,'utf8');
  const env:NodeJS.ProcessEnv={NODE_ENV:process.env.NODE_ENV};
  for(const [name,value] of Object.entries(process.env)) if(/^(path|systemroot|windir|comspec|pathext|temp|tmp|userprofile|homedrive|homepath|localappdata|appdata|programfiles|programfiles\(x86\)|programdata)$/i.test(name))env[name]=value;
  Object.assign(env,{CODE_HOME:home,CODEX_HOME:home,EVO_API_KEY:config.key,CODEX_API_KEY:config.key});
  try {
    await new Promise<void>((resolve,reject)=>{
      const child=spawn(codeBin,['exec','--skip-git-repo-check','--sandbox','read-only','--json','--max-seconds','300','--output-last-message',output,'-'],{cwd,env,windowsHide:true,stdio:['pipe','pipe','pipe']});
      let failure:Error|undefined;let pending='';let bytes=0;let settled=false;let stopping=false;
      const decoder=new StringDecoder('utf8');
      const stop=(error:Error)=>{
        failure ??= error;if(stopping)return;stopping=true;
        if(child.pid && process.platform==='win32') {
          const killer=spawn('taskkill.exe',['/PID',String(child.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'});
          killer.on('error',()=>child.kill());
        } else child.kill('SIGTERM');
      };
      const abort=()=>stop(Error('已停止本轮解读'));
      const timer=setTimeout(()=>stop(Error('解读超过 5 分钟，已停止；可缩小问题范围后重试')),310000);
      const finish=(error?:Error)=>{if(settled)return;settled=true;clearTimeout(timer);execution.signal?.removeEventListener('abort',abort);error?reject(error):resolve();};
      execution.signal?.addEventListener('abort',abort,{once:true});
      if(execution.signal?.aborted)abort();
      execution.emit?.({type:'status',text:'Every Code 正在阅读资料'});
      child.stdout.on('data',(chunk:Buffer)=>{
        bytes+=chunk.length;if(bytes>16*1024*1024){stop(Error('执行输出过大，已停止'));return;}
        pending+=decoder.write(chunk);const lines=pending.split('\n');pending=lines.pop()||'';
        for(const line of lines)try{
          const event=JSON.parse(line);const kind=event.msg?.type || event.type;
          if(kind==='exec_command_begin'||(kind==='item.started'&&event.item?.type==='command_execution'))execution.emit?.({type:'status',text:'正在读取本地资料并核对证据'});
          if(kind==='exec_command_end')execution.emit?.({type:'status',text:'已结束一项资料检查，正在整理回答'});
          if(kind==='error'||kind==='turn.failed')failure=Error('Every Code 执行失败，请检查模型服务或稍后重试');
        }catch{/* Non-JSON diagnostics are not sent to clients. */}
      });
      child.stderr.resume();
      child.stdin.on('error',()=>{/* close/error handles startup failure */});
      child.on('error',()=>finish(Error('Every Code 无法启动，请检查执行器配置')));
      child.on('close',code=>finish(failure || (code===0?undefined:Error(`Every Code 退出（${code ?? '中断'}），未自动重发`))));
      child.stdin.end(JSON.stringify({instructions:messages[0].content,conversation:messages.slice(1),task:'围绕绑定文章回答用户问题。可以只读检查当前文章目录内资料；不要修改文件、运行其他代理或读取凭据。仅将最终回答写入最终消息。'}));
    });
    const answer=fs.existsSync(output)?fs.readFileSync(output,'utf8').trim():'';
    if(!answer)throw Error('Every Code 未返回最终答案');
    execution.emit?.({type:'answer',text:answer});
    return answer;
  } finally {fs.rmSync(home,{recursive:true,force:true});}
}

export async function runDirect(messages:Array<{role:string;content:string}>,config:ReturnType<typeof modelConfig>,execution:ChatExecution={}) {
  const signal=execution.signal?AbortSignal.any([execution.signal,AbortSignal.timeout(180000)]):AbortSignal.timeout(180000);
  const response=await fetch(config.base+(config.local?'/responses':'/chat/completions'),{method:'POST',signal,headers:{Authorization:`Bearer ${config.key}`,'Content-Type':'application/json'},body:JSON.stringify({model:config.model,stream:true,...(config.local?{store:false,input:messages}:{messages})})});
  if(!response.ok)throw Error(`模型服务返回 HTTP ${response.status}，未自动重发`);
  if(!response.body)throw Error('模型未返回流式内容');
  const reader=response.body.getReader();const decoder=new TextDecoder();let buffer='',answer='';let complete=false;
  const parse=(line:string)=>{
    if(!line.startsWith('data:'))return;const data=line.slice(5).trim();if(!data)return;
    if(data==='[DONE]'){complete=true;return;}
    const item=JSON.parse(data);
    if(item.error||item.type==='response.failed'||item.type==='response.incomplete')throw Error('模型生成未完成，请刷新历史后重试');
    if(item.type==='response.completed'||item.choices?.[0]?.finish_reason)complete=true;
    const delta=config.local?(item.type==='response.output_text.delta'?item.delta:''):item.choices?.[0]?.delta?.content;
    if(typeof delta==='string'){answer+=delta;execution.emit?.({type:'answer',text:answer});}
  };
  try {while(true){const {value,done}=await reader.read();buffer+=done?decoder.decode():decoder.decode(value,{stream:true});const lines=buffer.split('\n');buffer=lines.pop()||'';for(const line of lines)parse(line.trim());if(answer.length>200000)throw Error('回答过长，已停止');if(done){parse(buffer.trim());break;}}}
  finally {await reader.cancel().catch(()=>{});}
  if(!complete||!answer.trim())throw Error('回答连接提前结束，未保存为成功结果');
  return answer;
}
