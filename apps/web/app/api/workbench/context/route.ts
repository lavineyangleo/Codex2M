import os from 'node:os';
import { readLiveDesktopState } from '@/server/desktop/permissions-原生权限-v54';
export const dynamic = 'force-dynamic';
const pending = new Map<string, Promise<Awaited<ReturnType<typeof readLiveDesktopState>>>>();
function readState(threadId: string) {
  const existing = pending.get(threadId);
  if (existing) return existing;
  const task = readLiveDesktopState(threadId).finally(() => { setTimeout(() => pending.delete(threadId), 1000); });
  pending.set(threadId, task);
  return task;
}
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const threadId = params.get('threadId');
  const state = threadId && /^[a-f0-9-]{36}$/i.test(threadId) ? await (params.get('refresh') === '1' ? readLiveDesktopState(threadId) : readState(threadId)) : null;
  return Response.json({ computerName: os.hostname(), checkedAt: Date.now(),
    permissions: state?.permissions ?? null, model: state?.model ?? null, reasoningEffort: state?.reasoningEffort ?? null, connected: state?.connected ?? false },
    { headers: { 'Cache-Control': 'no-store' } });
}
