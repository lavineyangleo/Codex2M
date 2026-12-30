'use client';
import { createPortal } from 'react-dom';
import { X, RotateCcw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
export function WeightedTag({article,tag,weight,selected,onSelect,onSaved}:{article:string;tag:string;weight:number;selected:boolean;onSelect:()=>void;onSaved:(weight:number)=>void}) {
  const [open,setOpen]=useState(false),[draft,setDraft]=useState(weight),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const single=useRef<ReturnType<typeof setTimeout>|undefined>(undefined),hold=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  const origin=useRef({x:0,y:0});const suppress=useRef(false);const locked=useRef(false);const dialog=useRef<HTMLDialogElement>(null);
  const confirmTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  const [waiting,setWaiting]=useState(false);
  const levels=['低','较低','中','较高','最高'];
  useEffect(()=>()=>{clearTimeout(single.current);clearTimeout(hold.current);clearTimeout(confirmTimer.current);},[]);
  useEffect(()=>{if(open)dialog.current?.showModal();},[open]);
  function close(){clearTimeout(confirmTimer.current);setWaiting(false);setOpen(false);}
  function adjust(value:number){clearTimeout(confirmTimer.current);setDraft(value);setError('');setWaiting(true);confirmTimer.current=setTimeout(()=>{setWaiting(false);void save('set',value);},1500);}
  function show(){clearTimeout(single.current);single.current=undefined;setDraft(weight);setError('');setOpen(true);}
  async function save(action:'set'|'increment',value=draft) {
    if(locked.current)return;locked.current=true;setBusy(true);setError('');
    try {const r=await fetch('/api/knowledge-base/tag-weight',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({path:article,tag,action,weight:value})});const v=await r.json();if(!r.ok)throw Error(v.error||'保存失败');onSaved(v.weight);setOpen(false);}
    catch(e){setError(e instanceof Error?e.message:'保存失败');}finally{locked.current=false;setBusy(false);}
  }
  return <span className="knowledge-weight-v214" data-weight={weight}><button type="button" aria-pressed={selected} disabled={busy} title={`${tag} · 权重 ${weight}/5；双击加1，长按调整`} onPointerDown={e=>{if(e.button!==0)return;suppress.current=false;origin.current={x:e.clientX,y:e.clientY};hold.current=setTimeout(()=>{suppress.current=true;show();},550);}} onPointerMove={e=>{if(Math.hypot(e.clientX-origin.current.x,e.clientY-origin.current.y)>10){clearTimeout(hold.current);suppress.current=true;}}} onPointerUp={()=>clearTimeout(hold.current)} onPointerCancel={()=>{clearTimeout(hold.current);clearTimeout(single.current);single.current=undefined;suppress.current=true;}} onContextMenu={e=>e.preventDefault()} onKeyDown={e=>{if(e.key==='ArrowUp'){e.preventDefault();show();}}} onClick={()=>{if(suppress.current){suppress.current=false;return;}if(single.current){clearTimeout(single.current);single.current=undefined;void save('increment');}else single.current=setTimeout(()=>{single.current=undefined;onSelect();},320);}}>{tag}</button>
    {open&&createPortal(<dialog ref={dialog} className="knowledge-weight-slider-v217" aria-label={`${tag}重要性`} onCancel={e=>{e.preventDefault();if(!busy)close();}}><header><button type="button" aria-label="取消调整" disabled={busy} onClick={close}><X size={20}/></button><strong>{levels[draft-1]}</strong><button type="button" aria-label="恢复低权重" disabled={busy} onClick={()=>adjust(1)}><RotateCcw size={20}/></button></header><p>{tag}</p><div className="knowledge-weight-range-v217"><div className="knowledge-weight-ticks-v217" aria-hidden="true">{levels.map(l=><i key={l}/>)}</div><input type="range" min="1" max="5" step="1" value={draft} disabled={busy} aria-label="重要性程度" aria-valuetext={levels[draft-1]} onChange={e=>adjust(Number(e.target.value))}/></div><footer><span>低</span><span>重要性程度</span><span>最高</span></footer><small role="status">{busy?'正在保存…':waiting?'停止调整 1.5 秒后自动确认':'滑动选择重要性'}</small>{error&&<div role="alert">{error}<button type="button" disabled={busy} onClick={()=>void save('set',draft)}>重试</button></div>}</dialog>,document.body)}{error&&!open&&<small role="alert">{error}</small>}
  </span>;
}
