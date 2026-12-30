'use client';
import { KnowledgeMarkdown } from './knowledge-markdown-解读排版-v212';
import { createPortal } from 'react-dom';
import { useEffect, useRef, useState } from 'react';
import { MessageSquare, Plus, Send, LoaderCircle, RefreshCw, History, Square } from 'lucide-react';
import type { Conversation, Source } from '@/lib/server/knowledge-chat-文章解读-v211';
function requestKey() { return Array.from(crypto.getRandomValues(new Uint8Array(16)), b=>b.toString(16).padStart(2,'0')).join(''); }

export function ArticleChat({article}:{article:string}) {
  const [mounted,setMounted] = useState(false);
  const [sessions,setSessions] = useState<Conversation[]>([]);
  const [selected,setSelected] = useState('');
  const [related,setRelated] = useState<Source[]>([]);
  const [question,setQuestion] = useState('');
  const [linked,setLinked] = useState(true);
  const [busy,setBusy] = useState(false);
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState('');
  const [pending,setPending] = useState('');
  const [mode,setMode] = useState<'harness'|'direct'>('harness');
  const [available,setAvailable] = useState<boolean|null>(null);
  const [progress,setProgress] = useState('');
  const [answer,setAnswer] = useState('');
  const abortRef = useRef<AbortController|null>(null);
  const lock = useRef(false);
  const messagesRef = useRef<HTMLDivElement>(null);
  const mobileHistory = useRef<HTMLDetailsElement>(null);
  const current = sessions.find(s=>s.id===selected);
  useEffect(()=>{ const box=messagesRef.current; if(box) box.scrollTop=box.scrollHeight; },[selected,current?.turns.length,busy,answer]);
  useEffect(()=>()=>abortRef.current?.abort(),[]);
  async function reload() {
    setLoading(true);setError('');
    try {
      const r=await fetch(`/api/knowledge-base/chat?article=${encodeURIComponent(article)}`,{cache:'no-store'});
      const v=await r.json();if(!r.ok)throw Error(v.error || '历史读取失败');
      setSessions(v.sessions);setRelated(v.related);
      setAvailable(v.harness?.available ?? false);
      setSelected(previous=>previous || v.sessions[0]?.id || '');
      if(v.busy)setError('这篇文章正在生成回答，请稍后刷新历史。');
    } catch(e){setError(e instanceof Error?e.message:'连接失败');}
    finally {setLoading(false);}
  }
  useEffect(()=>{setMounted(true);void reload();},[article]);
  async function send(text=question,requestId=requestKey(),selectedMode=mode) {
    if(lock.current || !text.trim())return;
    lock.current=true;setBusy(true);setError('');setPending(text);setQuestion('');setAnswer('');setProgress('正在准备解读');
    const abort=new AbortController();abortRef.current=abort;
    try {
      const r=await fetch('/api/knowledge-base/chat',{method:'POST',signal:abort.signal,headers:{'Content-Type':'application/json',Accept:'text/event-stream'},body:JSON.stringify({article,session:selected || undefined,question:text,requestId,linked,mode:selectedMode})});
      if(!r.ok){const v=await r.json();throw Error(v.error || '生成失败');}
      if(!r.body)throw Error('未收到回答');
      const reader=r.body.getReader();const decoder=new TextDecoder();let buffer='';let complete=false;
      try {while(true){const {value,done}=await reader.read();buffer+=done?decoder.decode():decoder.decode(value,{stream:true});const lines=buffer.split('\n');buffer=lines.pop()||'';
        for(const line of lines){if(!line.startsWith('data:'))continue;const event=JSON.parse(line.slice(5));
          if(event.type==='status')setProgress(event.text);
          if(event.type==='answer')setAnswer(event.text);
          if(event.type==='error')throw Error(event.text);
          if(event.type==='done'){complete=true;setSessions(previous=>[event.session,...previous.filter(s=>s.id!==event.session.id)]);setSelected(event.session.id);}
        }if(done)break;
      }}finally{await reader.cancel().catch(()=>{});}
      if(!complete)throw Error('连接提前结束');
    } catch(e){setError(abort.signal.aborted?'已请求停止，稍后刷新历史确认状态。':(e instanceof Error?e.message:'连接中断')+'；请先刷新历史确认结果，避免重复提问。');if(!abort.signal.aborted)setQuestion(text);}
    finally {lock.current=false;setBusy(false);setPending('');setAnswer('');abortRef.current=null;}
  }
  const link=(p:string)=>`/knowledge-base/article?path=${encodeURIComponent(p)}`;
  function chooseSession(id:string) { setSelected(id);setError('');if(mobileHistory.current)mobileHistory.current.open=false; }
  const historyList = <nav className="knowledge-history-list-v213" aria-label="本篇文章的对话历史">{loading ? <p>正在读取历史…</p> : sessions.length ? sessions.map(s=><button key={s.id} type="button" disabled={busy} aria-current={selected===s.id?'true':undefined} onClick={()=>chooseSession(s.id)} title={s.title}><span>{s.title}</span><small>{new Date(s.createdAt).toLocaleDateString('zh-CN',{timeZone:'Asia/Shanghai'})} · {s.turns.length} 轮</small></button>) : <p>暂无历史对话，发送问题后自动保存。</p>}</nav>;
  return <section className="knowledge-card knowledge-chat-v211" aria-label="文章 AI 解读">
    <header><h2><MessageSquare size={20}/> AI 解读</h2><div><button type="button" disabled={busy || loading} onClick={()=>{setSelected('');setError('');setQuestion('');}}><Plus size={16}/>新对话</button><button type="button" disabled={busy || loading} onClick={()=>void reload()} title="刷新历史" aria-label="刷新对话历史"><RefreshCw size={16}/></button></div></header>
    <p className="knowledge-chat-hint-v211">围绕这篇文章持续追问，对话自动保存在文章文件夹中。</p>
    <label className="knowledge-chat-mode-v260">对话模式 <select aria-label="对话模式" value={mode} disabled={busy} onChange={e=>setMode(e.target.value as 'harness'|'direct')}><option value="harness">Evo-Harness · 资料核验</option><option value="direct">Direct API · 直接问答</option></select></label>
    {mode==='harness' && available===false && <p role="status">Every Code 尚未就绪，可选择直接问答。</p>}
    {mounted && createPortal(<div className="knowledge-history-portal-v213"><aside className="knowledge-history-sidebar-v213" aria-label="对话历史侧栏"><a href="/knowledge-base" className="knowledge-history-back-v213">← 返回知识库</a><h2><History size={18}/>对话历史</h2><p>当前文章 · {sessions.length} 个对话</p><button className="knowledge-history-new-v213" type="button" disabled={busy || loading} onClick={()=>chooseSession('')}><Plus size={16}/>新对话</button>{historyList}</aside></div>, document.body)}
    <details className="knowledge-history-mobile-v213" ref={mobileHistory}><summary><History size={16}/>对话历史 <small>{sessions.length}</small></summary>{historyList}</details>
    <details className="knowledge-related-v211"><summary>相近标签的收藏 · {related.length} 篇</summary><p>命中标签越多越靠前；同数量按双方标签权重排序。联动开启时引用前三篇正文。</p>{related.length?related.map(s=><div key={s.path}><a href={link(s.path)} target="_blank" rel="noreferrer">{s.title}</a><small>命中 {s.matchCount ?? s.shared.length} 个标签{s.weightedScore !== undefined ? ` · 权重分 ${s.weightedScore}` : ''}：{s.shared.join('、')}</small></div>):<p>暂无共享标签的文章，可先为收藏整理标签。</p>}</details>
    <div ref={messagesRef} className="knowledge-chat-messages-v211" aria-live="polite">
      {loading && <p>正在读取对话历史…</p>}
      {!loading && !current?.turns.length && <p className="knowledge-chat-hint-v211">可以问：这篇文章的核心观点、证据和局限是什么？与我收藏的相关文章有何联系？</p>}
      {current?.turns.map(t=><div className="knowledge-chat-turn-v211" key={t.id}><div className="knowledge-chat-question-v211"><strong>我的问题</strong><p>{t.question}</p></div>{t.answer?<div className="knowledge-chat-answer-v211"><strong>AI 解读</strong><KnowledgeMarkdown text={t.answer}/><details><summary>参考文章 · {t.sources?.length || 0}</summary>{t.sources?.map((s,i)=><div key={s.path}><a href={link(s.path)} target="_blank" rel="noreferrer">[{i+1}] {s.title}</a>{s.truncated&&<small>（正文节选）</small>}</div>)}</details></div>:<div role="status"><p>{t.error || '回答尚未完成，稍后刷新历史可查看结果。'}</p><button type="button" disabled={busy} onClick={()=>void send(t.question,t.id,t.mode ?? 'direct')}>重试这条问题</button></div>}</div>)}
      {busy && <div role="status" className="knowledge-chat-pending-v211"><LoaderCircle size={18} className="knowledge-chat-spin-v211"/><span>{progress}<small>{pending}</small></span></div>}
      {busy && answer && <div className="knowledge-chat-answer-v211"><KnowledgeMarkdown text={answer}/></div>}
    </div>
    {error&&<p role="alert" className="knowledge-chat-error-v211">{error}</p>}
    <form onSubmit={e=>{e.preventDefault();void send();}}><label className="knowledge-chat-linked-v211"><input type="checkbox" checked={linked} onChange={e=>setLinked(e.target.checked)} disabled={busy}/>联动相似收藏解读</label><textarea aria-label="向 AI 提问" value={question} onChange={e=>setQuestion(e.target.value)} maxLength={6000} placeholder="问问这篇文章，也可以让 AI 对照相关收藏…" disabled={busy || loading} rows={2} onKeyDown={e=>{if(e.key==='Enter' && (e.ctrlKey || e.metaKey) && !e.nativeEvent.isComposing){e.preventDefault();if(!busy && !loading)void send();}}}/><footer><small>Ctrl / ⌘ + Enter 发送 · 默认通俗解释</small>{busy ? <button type="button" onClick={()=>{setProgress('正在停止…');abortRef.current?.abort();}} aria-label="停止本轮解读"><Square size={16}/>停止</button> : <button type="submit" disabled={loading || !question.trim() || (mode==='harness' && available===false)}><Send size={16}/>发送</button>}</footer></form>
  </section>;
}
