import { safeToolName, toolActivityLabel, type ThreadActivity } from '../lib/thread-activity-处理状态-v1';

type Client = {
  on: (name: string, listener: (event: any) => void) => unknown;
  off: (name: string, listener: (event: any) => void) => unknown;
};

/** Observe the existing native client; never start an additional turn or expose reasoning. */
export function observeNativeActivity(client: Client | null | undefined, threadId: string, emit: (activity: ThreadActivity) => void) {
  let turnId: string | null = null;
  let startedAt: string | null = null;
  const active = new Map<string, ThreadActivity>();
  const working = (): ThreadActivity => ({ kind: 'working', label: '正在处理', startedAt });
  const notify = (event: any) => {
    const p = event?.params ?? {};
    if (!turnId || (p.threadId && p.threadId !== threadId)
      || (p.turnId ?? p.item?.turnId ?? p.turn?.id) !== turnId) return;
    const item = p.item;
    if (event.method === 'item/completed' && item?.id) {
      if (active.delete(item.id)) emit([...active.values()].at(-1) ?? working());
      return;
    }
    if (event.method !== 'item/started' || !item) return;
    const label = toolActivityLabel(item.type);
    if (label && item.id) {
      const activity: ThreadActivity = { kind: 'tool', label, startedAt, detail: safeToolName(item.tool ?? item.name) };
      active.set(item.id, activity); emit(activity);
    } else if (!active.size && item.type === 'agentMessage') {
      emit({ kind: 'responding', label: '正在回复', startedAt });
    } else if (!active.size && item.type === 'reasoning') emit(working());
  };
  client?.on('notification', notify);
  return {
    start(id: string | null) { turnId = id; startedAt = new Date().toISOString(); emit(working()); },
    approval() { emit({ kind: 'approval', label: '等待电脑端确认', startedAt }); },
    close() { client?.off('notification', notify); active.clear(); },
  };
}
