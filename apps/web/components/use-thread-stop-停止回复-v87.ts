import { useEffect, useRef, useState } from 'react';
import type { ManualThreadRefresh } from './hooks/use-thread-sync-消息同步-v1';

export function useThreadStop(threadId: string, turnId: string | null, refresh: ManualThreadRefresh) {
  const [stopping, setStopping] = useState(false);
  const [error, setError] = useState('');
  const active = useRef<AbortController | null>(null);
  useEffect(() => {
    setStopping(false);
    setError('');
    return () => { active.current?.abort(); active.current = null; };
  }, [threadId, turnId]);
  async function stop() {
    if (!turnId || active.current) return;
    const controller = new AbortController();
    active.current = controller;
    const timeout = setTimeout(() => controller.abort(), 30000);
    setStopping(true);
    setError('');
    try {
      const response = await fetch(`/api/codex-threads/${encodeURIComponent(threadId)}/interrupt`, {
        method: 'POST', signal: controller.signal, headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ turnId }),
      });
      const body = await response.json();
      if (!response.ok || !body.stopped) throw new Error(body.error || '电脑尚未确认停止，请查看任务状态。');
    } catch (error) {
      if (active.current === controller) setError(controller.signal.aborted ? '停止请求超时，正在核对状态。'
        : error instanceof Error ? error.message : '停止失败');
    } finally {
      clearTimeout(timeout);
      if (active.current === controller) {
        // A conflict or a lost acknowledgement also needs a fresh read, never a second POST.
        await refresh.current?.().catch(() => {});
        if (active.current === controller) { active.current = null; setStopping(false); }
      }
    }
  }
  return { running: Boolean(turnId), stopping, stop, error };
}
