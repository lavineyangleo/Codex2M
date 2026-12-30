'use client';
import { useEffect, useRef, useState } from 'react';
import { turnLabels, type ThreadProgress } from '@/lib/thread-progress-轮次快照-v264';
import type { ThreadSyncState } from './hooks/use-thread-sync-消息同步-v1';

const labels = { running: '执行中', completed: '已完成', failed: '失败', recorded: '已记录' };
export function ExecutionProgress({ progress, sync }: { progress: ThreadProgress | null; sync: ThreadSyncState }) {
  const [open, setOpen] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const offline = sync.status === 'offline' || sync.status === 'reconnecting' || sync.status === 'paused';
  const summary = offline ? '同步中断' : !progress ? '正在同步'
    : !progress.available ? turnLabels.unknown
    : `${progress.items.length}${progress.items.length === progress.limit ? '+' : ''} 项 · ${turnLabels[progress.status]}`;
  useEffect(() => { if (open && list.current) list.current.scrollTop = list.current.scrollHeight; }, [open, progress?.items.at(-1)?.id]);
  return <details className="execution-progress-v50" open={open} onToggle={e => setOpen(e.currentTarget.open)}>
    <summary><span className="execution-state-dot" data-running={Boolean(progress?.running && !offline)} /><span>处理进展</span>
      <small role="status">{summary}</small><span className="execution-caret">⌄</span></summary>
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
    <p className="execution-note">{offline ? '连接恢复后自动同步。' : '部分操作完成后才会出现在电脑记录中。'}{sync.lastSyncedAt ? ` 最近同步 ${new Date(sync.lastSyncedAt).toLocaleTimeString()}` : ''}</p>
  </details>;
}
