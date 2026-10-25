import type { ReplyRunSnapshot } from '../server/reply-run-manager';

/** HTTPS polling also works through proxies that buffer or reject SSE. Never resends the user's message. */
export function observeReplyRun(threadId: string, runId: string, onSnapshot: (snapshot: ReplyRunSnapshot) => void, onError: (message: string) => void, onConnectionChange?: (connected: boolean) => void) {
  let closed = false, failures = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let request: AbortController | null = null;
  async function poll() {
    if (closed) return;
    request = new AbortController();
    const timeout = setTimeout(() => request?.abort(), 15000);
    try {
      const response = await fetch(`/api/codex-threads/${encodeURIComponent(threadId)}/runs/${encodeURIComponent(runId)}`, { cache: 'no-store', signal: request.signal });
      if (closed) return;
      if (response.status === 404 || response.status === 401) {
        onError(response.status === 401 ? '手机连接已失效，请重新配对后查看会话。' : '回复状态已过期，请重新打开会话查看记录。');
        closed = true; return;
      }
      if (!response.ok) throw new Error('reply_snapshot_unavailable');
      const snapshot = await response.json() as ReplyRunSnapshot;
      if (closed) return;
      failures = 0;
      onConnectionChange?.(true);
      onSnapshot(snapshot);
      if (snapshot.status === 'completed' || snapshot.status === 'failed') closed = true;
    } catch {
      if (closed) return;
      failures += 1;
      onConnectionChange?.(false);
      if (failures >= 12) { closed = true; onError('网络暂时无法连接，请重新打开会话查看结果。'); }
    } finally {
      clearTimeout(timeout);
      if (!closed) timer = setTimeout(() => void poll(), Math.min(8000, 1000 * 2 ** Math.min(failures, 3)));
    }
  }
  void poll();
  return { close() { closed = true; clearTimeout(timer); request?.abort(); } };
}
