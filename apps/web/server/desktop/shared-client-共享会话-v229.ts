import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

export function sharedDesktopConfiguration() {
  const file = process.env.CODEX2M_SHARED_DESKTOP_CONFIG || path.join(process.env.LOCALAPPDATA || '', 'Codex2M', 'state', 'shared-desktop-v229.json');
  if (!fs.existsSync(file)) return null;
  const value = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  if (value.enabled !== true) return null;
  const url = new URL(value.url);
  if (url.protocol !== 'ws:' || url.hostname !== '127.0.0.1' || !/^\/connect\/[a-f0-9]{64}$/.test(url.pathname)) throw new Error('desktop_shared_config_invalid');
  return value as { url: string; enabled: boolean };
}

/** JSON-RPC client of the same app-server that the native desktop uses. */
export class SharedDesktopClient {
  private socket!: WebSocket;
  private pending = new Map<string, {resolve: (v:any)=>void; reject:(e:Error)=>void; timer: ReturnType<typeof setTimeout>; mutation:boolean}>();
  private states = new Map<string, any>();
  private reading = new Map<string, Promise<void>>();
  private settings = new Map<string, any>();
  private requests = new Map<string, any>();
  private refreshTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private failure: Error | null = null;
  private closed = false;

  static async connect(url: string, readTimeoutMs?: number) {
    const c = new SharedDesktopClient();
    try {
      await new Promise<void>((resolve,reject)=>{
        const timer=setTimeout(()=>reject(new Error('desktop_shared_unavailable')),readTimeoutMs ?? 5000);
        c.socket=new WebSocket(url);
        c.socket.addEventListener('open',()=>{clearTimeout(timer);resolve();},{once:true});
        c.socket.addEventListener('error',()=>{clearTimeout(timer);reject(new Error('desktop_shared_unavailable'));});
        c.socket.addEventListener('close',()=>c.close());
        c.socket.addEventListener('message',event=>c.receive(String(event.data)));
      });
      await c.rpc('initialize',{clientInfo:{name:'codex2m_mobile',title:'Codex2M',version:'1.0.4'},capabilities:{experimentalApi:true}},false,readTimeoutMs);
      c.socket.send(JSON.stringify({method:'initialized',params:{}}));
      return c;
    } catch(e) {c.close();throw e;}
  }
  async rpc(method:string,params:object,mutation=false,timeout=20000):Promise<any> {
    if(this.closed||this.socket.readyState!==WebSocket.OPEN) throw new Error('desktop_shared_unavailable');
    const id=randomUUID();
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{this.pending.delete(id);reject(new Error(mutation?'desktop_outcome_unknown':'desktop_read_timeout'));},timeout);
      this.pending.set(id,{resolve,reject,timer,mutation});
      try {this.socket.send(JSON.stringify({id,method,params}));}
      catch {clearTimeout(timer);this.pending.delete(id);reject(new Error('desktop_shared_unavailable'));}
    });
  }
  private receive(raw:string) {
    try {
      const m=JSON.parse(raw);
      if(m.id!=null && ('result' in m || 'error' in m)) {
        const p=this.pending.get(String(m.id));if(!p)return;
        this.pending.delete(String(m.id));clearTimeout(p.timer);
        m.error?p.reject(new Error(m.error.message||'desktop_request_failed')):p.resolve(m.result);
      } else if(m.method && m.id!=null) {
        // Surface the pending request; only an actual user/desktop response may resolve it.
        this.requests.set(String(m.id),m);
      } else if(m.method && m.id==null) {
        if(m.method==='serverRequest/resolved')this.requests.delete(String(m.params?.requestId));
        const id=m.params?.threadId??m.params?.thread?.id;
        if(id&&this.states.has(id)) this.refresh(id);
      }
      // Do not auto-approve or manufacture a response to server requests.
    } catch {this.failure=new Error('desktop_protocol_mismatch');this.close();}
  }
  async follow(threadId:string) {
    if(!/^[a-f0-9-]{36}$/i.test(threadId))throw new Error('invalid_thread_id');
    try {
      const result=await this.rpc('thread/resume',{threadId,excludeTurns:true});
      this.settings.set(threadId,result);
      await this.reload(threadId);
      return true;
    } catch(e) {
      if(e instanceof Error && /already has an active writer/i.test(e.message))throw new Error('desktop_shared_not_owner');
      throw e;
    }
  }
  private async reload(threadId:string) {
    if(this.reading.has(threadId))return this.reading.get(threadId)!;
    const job=(async()=>{
      const [metadata,page]=await Promise.all([
        this.rpc('thread/read',{threadId,includeTurns:false}),
        this.rpc('thread/turns/list',{threadId,limit:4,sortDirection:'desc',itemsView:'full'}),
      ]);
      const thread=metadata.thread, settings=this.settings.get(threadId);
      const turns=(page.data??[]).map((turn:any)=>({...turn,turnId:turn.id,turnStartedAtMs:turn.startedAt?turn.startedAt*1000:null}));
      this.states.set(threadId,{cwd:thread.cwd,threadRuntimeStatus:thread.status,turns,
        latestThreadSettings:settings?{model:settings.model,reasoningEffort:settings.reasoningEffort,approvalPolicy:settings.approvalPolicy,approvalsReviewer:settings.approvalsReviewer,sandboxPolicy:settings.sandbox}:null});
      this.failure=null;
    })();
    this.reading.set(threadId,job);
    try{await job;}finally{this.reading.delete(threadId);}
  }
  refresh(threadId:string) {
    if(this.closed||this.refreshTimers.has(threadId))return;
    this.refreshTimers.set(threadId,setTimeout(()=>{
      this.refreshTimers.delete(threadId);
      void this.reload(threadId).catch(e=>{this.failure=e instanceof Error?e:new Error(String(e));});
    },200));
  }
  snapshot(threadId:string) {
    if(this.failure)throw this.failure;
    const state=this.states.get(threadId);
    return state?{...state,requests:[...this.requests.values()].filter(r=>r.params?.threadId===threadId)}:null;
  }
  async readSnapshot(threadId:string){await this.reload(threadId);return this.snapshot(threadId);}
  async startTurn(threadId:string,text:string,model?:string|null,effort?:string|null) {
    const clientUserMessageId=randomUUID();
    const result=await this.rpc('turn/start',{threadId,clientUserMessageId,input:[{type:'text',text,text_elements:[]}],
      ...(model?{model}:{}),...(effort?{effort}:{})},true,30000);
    return {result,clientUserMessageId};
  }
  async interruptTurn(threadId:string,expectedTurnId:string) {return this.rpc('turn/interrupt',{threadId,turnId:expectedTurnId},true);}
  async updateSettings(threadId:string,settings:any) {
    const sandbox=({dangerFullAccess:'danger-full-access',workspaceWrite:'workspace-write',readOnly:'read-only'} as Record<string,string>)[settings.sandboxPolicy?.type];
    if(!sandbox)throw new Error('desktop_settings_not_applied');
    const result=await this.rpc('thread/resume',{threadId,excludeTurns:true,approvalPolicy:settings.approvalPolicy,approvalsReviewer:settings.approvalsReviewer,sandbox},true);
    this.settings.set(threadId,result);await this.reload(threadId);return {applied:true};
  }
  async waitFor(predicate:()=>boolean,timeoutMs:number) {
    const deadline=Date.now()+timeoutMs;
    while(Date.now()<deadline){if(this.failure)throw this.failure;if(this.closed)throw new Error('desktop_connection_lost');if(predicate())return;await new Promise(r=>setTimeout(r,100));}
    throw new Error('desktop_read_timeout');
  }
  close(){if(this.closed)return;this.closed=true;this.socket?.close();for(const t of this.refreshTimers.values())clearTimeout(t);this.refreshTimers.clear();for(const p of this.pending.values()){clearTimeout(p.timer);p.reject(new Error(p.mutation?'desktop_outcome_unknown':'desktop_connection_lost'));}this.pending.clear();}
}
