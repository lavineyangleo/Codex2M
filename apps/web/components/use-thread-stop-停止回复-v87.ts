import { useEffect, useRef, useState } from 'react';
export function useThreadStop(threadId: string) {
  const [turn, setTurn] = useState<{ threadId: string; turnId: string } | null>(null);
  const [stopping, setStopping] = useState(false);
  const [error, setError] = useState('');
  const current = useRef(threadId); current.current = threadId;
  useEffect(() => {
    let disposed = false; let timer: ReturnType<typeof setTimeout>;
    const controller = new AbortController(); setTurn(null); setError(''); setStopping(false);
    async function poll() {
      try {
        const r = await fetch(`/api/codex-threads/${encodeURIComponent(threadId)}/interrupt`, { cache: 'no-store', signal: controller.signal });
        const body = await r.json();
        if (!disposed) setTurn(r.ok && body.turnId ? { threadId, turnId: body.turnId } : null);
      } catch { if (!disposed) setTurn(null); }
      finally { if (!disposed) timer = setTimeout(poll, 3000); }
    }
    void poll(); return () => { disposed = true; clearTimeout(timer); controller.abort(); };
  }, [threadId]);
  async function stop() {
    if (!turn || turn.threadId !== threadId || stopping) return;
    setStopping(true); setError('');
    try {
      const r = await fetch(`/api/codex-threads/${encodeURIComponent(threadId)}/interrupt`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ turnId: turn.turnId }) });
      const body = await r.json();
      if (!r.ok || !body.stopped) throw new Error(body.error || '电脑尚未确认停止，请查看任务状态。');
      if (current.current === threadId) setTurn(null);
    } catch(e) { if (current.current === threadId) setError(e instanceof Error ? e.message : '停止失败'); }
    finally { if (current.current === threadId) setStopping(false); }
  }
  return { running: turn?.threadId === threadId, stopping, stop, error };
}
