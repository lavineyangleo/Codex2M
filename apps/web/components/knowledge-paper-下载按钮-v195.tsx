 'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
export function PaperDownload({ article, id, saved }: { article: string; id: string; saved: boolean }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const router = useRouter();
  return <div><button type="button" disabled={busy} aria-busy={busy} onClick={async () => {
    if (busy) return; setBusy(true); setMessage(/^10\./i.test(id) ? '正在电脑浏览器下载；如需登录或验证码，请在电脑处理。' : '');
    try {
      const response = await fetch('/api/knowledge-base/papers/download', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({article,id}) });
      const value = await response.json().catch(() => null);
      if (!response.ok || !value?.ok) throw Error(value?.error || `下载失败（HTTP ${response.status}）`);
      setMessage('PDF 已保存'); router.refresh();
    } catch (error) { setMessage(error instanceof Error ? error.message : '连接中断，请刷新确认下载状态'); }
    finally { setBusy(false); }
  }}>{busy ? <><span className="knowledge-spinner" aria-hidden="true"/> 正在下载…</> : saved ? '更新 PDF' : '下载 PDF'}</button><span role="status" style={{fontSize:12,marginLeft:10}}>{message}</span></div>;
}
