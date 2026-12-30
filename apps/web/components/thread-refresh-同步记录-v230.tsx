'use client';

import { useEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { turnLabels } from '@/lib/thread-progress-轮次快照-v264';
import type { ManualThreadRefresh } from './hooks/use-thread-sync-消息同步-v1';
import '../app/styles/thread-refresh-同步记录-v230.css';
import { useCodexWorkspace } from './codex-workspace-context';

export function ThreadRefresh({ refreshRef, threadId }: { refreshRef: ManualThreadRefresh; threadId: string }) {
  const { syncWorkspace } = useCodexWorkspace();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [failed, setFailed] = useState(false);
  const active = useRef(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    if (!notice || busy) return;
    const timer = setTimeout(() => setNotice(''), failed ? 7000 : 3500);
    return () => clearTimeout(timer);
  }, [notice, busy, failed]);
  async function refresh() {
    if (active.current) return;
    active.current = true; setBusy(true); setFailed(false); setNotice('正在同步电脑信息…');
    try {
      const refreshHistory = refreshRef.current;
      if (!refreshHistory) throw new Error('聊天尚未准备好，请稍后重试');
      if (!navigator.onLine) throw new Error('网络已断开，恢复后自动同步');
      const updateContext = async () => {
        const start = performance.now();
        const response = await fetch(`/api/workbench/context?threadId=${encodeURIComponent(threadId)}&refresh=1`,
          { cache: 'no-store', signal: AbortSignal.timeout(8000) });
        if (!response.ok) throw new Error('设备信息未更新');
        const state = await response.json();
        if (mounted.current) window.dispatchEvent(new CustomEvent('codex2m-desktop-state-v242', {
          detail: { ...state, threadId, manual: true, latency: Math.round(performance.now() - start) },
        }));
        if (!state.connected) throw new Error('共享连接待确认');
      };
      const [history, directory, context] = await Promise.allSettled([refreshHistory(), syncWorkspace(true), updateContext()]);
      if (!mounted.current) return;
      const issues: string[] = [];
      if (history.status === 'rejected') issues.push(history.reason instanceof Error ? history.reason.message : '聊天同步失败');
      else if (!history.value.available || history.value.status === 'unknown') issues.push('已同步消息，任务状态待确认');
      if (directory.status === 'rejected') issues.push('项目列表未更新');
      if (context.status === 'rejected') issues.push('设备信息待确认');
      const confirmed = history.status === 'fulfilled' && history.value.available && history.value.status !== 'unknown';
      setFailed(issues.length > 0);
      setNotice([confirmed ? `已同步 · ${turnLabels[history.value.status]}` : '', ...issues].filter(Boolean).join('，'));
    } catch (error) {
      if (mounted.current) { setFailed(true); setNotice(error instanceof Error ? error.message : '同步失败，请重试。'); }
    } finally {
      active.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  const label = busy ? '正在同步电脑信息' : '同步电脑信息';
  return <div className="thread-refresh-v230">
    <button type="button" className="workspace-thread-menu-trigger thread-refresh-button-v230"
      aria-label={label} title={label} aria-busy={busy} disabled={busy} onClick={() => void refresh()}>
      <RefreshCw size={19} strokeWidth={1.7} aria-hidden="true" className={busy ? 'is-syncing' : undefined}/>
    </button>
    <span role="status" aria-live="polite" className={`thread-refresh-notice-v230${notice ? ' is-visible' : ''}${failed ? ' is-error' : ''}`}>{notice}</span>
  </div>;
}
