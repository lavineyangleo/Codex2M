'use client';

import { useEffect, useId, useRef } from 'react';
import type { ThreadSyncState, ThreadSyncStatus } from './hooks/use-thread-sync-消息同步-v1';
import { UiIcon } from './ui-界面图标-v1';

const syncLabels: Record<ThreadSyncStatus, string> = {
  connecting: '正在连接本机消息', synced: '已与本机记录同步', sending: '正在发送并同步',
  unknown: '已同步消息，任务状态待确认', paused: '返回页面时继续同步', offline: '网络已断开，恢复后自动同步', reconnecting: '同步暂时中断，正在重新连接',
};

export function ThreadConnectionState({ state, onDetails }: { state: ThreadSyncState; onDetails: () => void }) {
  const interrupted = state.status === 'offline' || state.status === 'reconnecting';
  return <>
    <span className="thread-visually-hidden" role="status">{syncLabels[state.status]}</span>
    {interrupted ? <button className="thread-connection-badge" type="button" onClick={onDetails}
      aria-label={`查看同步详情：${syncLabels[state.status]}`}><span aria-hidden="true" />{state.status === 'offline' ? '离线' : '重连中'}</button> : null}
  </>;
}

export function ThreadDetails({ open, title, cwd, updatedAt, sync, onClose }: {
  open: boolean; title: string; cwd?: string | null; updatedAt?: string | null; sync: ThreadSyncState; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  useEffect(() => {
    if (open && !dialog.current?.open) dialog.current?.showModal();
    if (!open && dialog.current?.open) dialog.current?.close();
  }, [open]);
  return <dialog ref={dialog} className="thread-details-dialog" aria-labelledby={headingId} onClose={onClose}
    onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="thread-details-content">
      <header><h2 id={headingId}>会话详情</h2><button type="button" autoFocus aria-label="关闭会话详情" onClick={onClose}><UiIcon name="close" /></button></header>
      <dl>
        <div><dt>聊天名称</dt><dd>{title}</dd></div>
        <div><dt>项目目录</dt><dd className="thread-details-path">{cwd || '尚未指定项目目录'}</dd></div>
        <div><dt>更新时间</dt><dd>{updatedAt || '暂无更新记录'}</dd></div>
        <div><dt>同步状态</dt><dd className={sync.status === 'offline' || sync.status === 'reconnecting' ? 'thread-details-warning' : ''}>{syncLabels[sync.status]}</dd></div>
        {sync.lastSyncedAt ? <div><dt>最近同步</dt><dd>{new Date(sync.lastSyncedAt).toLocaleTimeString('zh-CN')}</dd></div> : null}
      </dl>
      <p>手机和电脑使用同一份 Codex 会话记录。</p>
    </div>
  </dialog>;
}
