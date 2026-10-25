'use client';
import { useEffect, useRef, useState } from 'react';
type Item = { id: string; type: string; title: string; status: 'running' | 'completed' | 'failed' | 'recorded'; command: string; summary: string; tool: string; exitCode: number | null; durationMs: number | null; files: Array<{ name: string; counts: { added: number; removed: number } | null }> };
type Progress = { available: boolean; running: boolean; items: Item[]; checkedAt: number; limit: number };
const labels = { running: '执行中', completed: '已完成', failed: '失败', recorded: '已记录' };
export function ExecutionProgress({ threadId }: { threadId: string }) {
  const [progress, setProgress] = useState<Progress | null>(null), [offline, setOffline] = useState(false);
  const [open, setOpen] = useState(false); const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let disposed = false; let controller: AbortController | null = null;
    const refresh = async () => {
      if (controller || document.hidden) return;
      if (!navigator.onLine) { setOffline(true); return; }
      controller = new AbortController(); const current = controller; const timeout = setTimeout(() => current.abort(), 10000);
      try { const response = await fetch(`/api/codex-threads/${encodeURIComponent(threadId)}/progress`, { cache: 'no-store', signal: current.signal });
        if (!response.ok) throw new Error('unavailable'); const data = await response.json();
        if (!disposed) { setProgress(data); setOffline(false); }
      } catch { if (!disposed) setOffline(true); } finally { clearTimeout(timeout); controller = null; }
    };
    const disconnected = () => { controller?.abort(); setOffline(true); };
    void refresh(); const timer = setInterval(refresh, 2500); window.addEventListener('online', refresh); window.addEventListener('offline', disconnected); document.addEventListener('visibilitychange', refresh);
    return () => { disposed = true; controller?.abort(); clearInterval(timer); window.removeEventListener('online', refresh); window.removeEventListener('offline', disconnected); document.removeEventListener('visibilitychange', refresh); };
  }, [threadId]);
  useEffect(() => { if (open && list.current) list.current.scrollTop = list.current.scrollHeight; }, [open, progress?.items.at(-1)?.id]);
  return <details className="execution-progress-v50" open={open} onToggle={e => setOpen(e.currentTarget.open)}>
    <summary><span className="execution-state-dot" data-running={Boolean(progress?.running && !offline)} /><span>处理进展</span>
      <small>{offline ? '同步中断' : progress ? `${progress.items.length}${progress.items.length === progress.limit ? '+' : ''} 项${progress.running ? ' · 进行中' : ''}` : '正在同步'}</small><span className="execution-caret">⌄</span></summary>
    <div className="execution-list" ref={list}>
      {progress?.items.map(item => <details className="execution-item" key={item.id}>
        <summary><span className="execution-item-state" data-status={item.status}>{offline && item.status === 'running' ? '待同步' : labels[item.status]}</span><span className="execution-item-title">{item.title} <em>{item.files.map(f => f.name).join('、') || item.summary || item.tool}</em></span></summary>
        {item.command ? <pre>{item.command}</pre> : null}
        {item.files.map((file, i) => <div className="execution-file" key={i}><span>{file.name}</span>{file.counts ? <span><b>+{file.counts.added}</b> <i>−{file.counts.removed}</i></span> : null}</div>)}
        {typeof item.exitCode === 'number' ? <small>退出码 {item.exitCode}</small> : null}
        {typeof item.durationMs === 'number' ? <small> · {(item.durationMs / 1000).toFixed(1)} 秒</small> : null}
      </details>)}
      {progress && !progress.items.length ? <p>{progress.available ? '本轮尚无工具执行记录' : '电脑端暂未提供执行记录'}</p> : null}
    </div>
    <p className="execution-note">{offline ? '连接恢复后自动同步。' : '部分操作完成后才会出现在电脑记录中。'}{progress?.checkedAt ? ` 最近同步 ${new Date(progress.checkedAt).toLocaleTimeString()}` : ''}</p>
  </details>;
}
