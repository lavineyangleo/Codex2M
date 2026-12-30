import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { resolveCodexHome } from '../../../../src/providers/codex/auth_state';
import { readDesktopState } from './desktop-桌面状态-v1';

import { readSharedTurns, resolveTurnStatus } from './turn-state-轮次状态-v264';

export async function readTaskNotifications() {
  const desktop = readDesktopState();
  if (!desktop) throw new Error('电脑任务目录暂不可读');
  const catalog = new Map(desktop.threads.filter(t => !t.archived).map(t => [t.id, t]));
  const db = new DatabaseSync(path.join(resolveCodexHome(), 'thread_history_1.sqlite'), { readOnly: true });
  const checkedAt = Date.now();
  const rows = (() => {
    try {
      return db.prepare(`SELECT t.thread_id, t.turn_id, t.status, t.started_at, t.completed_at,
      (SELECT MAX(i.created_at_ms) FROM thread_items i WHERE i.thread_id=t.thread_id AND i.turn_id=t.turn_id) last_item_at
      FROM thread_turns t WHERE t.rollout_ordinal =
      (SELECT MAX(x.rollout_ordinal) FROM thread_turns x WHERE x.thread_id=t.thread_id)`)
      .all() as Array<{ thread_id: string; turn_id: string; status: string; started_at: number | null; completed_at: number | null; last_item_at: number | null }>;
    } finally { db.close(); }
  })();
  const live = await readSharedTurns(rows.filter(t => catalog.has(t.thread_id) && t.status === 'inProgress')
    .map(t => t.thread_id));
  const tasks = rows.flatMap(row => {
    const thread = catalog.get(row.thread_id);
    if (!thread) return [];
    const updatedAt = Math.max(row.last_item_at ?? 0, (row.completed_at ?? row.started_at ?? 0) * 1000);
    const resolved = resolveTurnStatus(row, live ? live.get(row.thread_id) ?? null : undefined);
    const status = resolved === 'inProgress'
      ? (live || checkedAt - updatedAt < 5 * 60 * 1000 ? 'running' : 'unknown') : resolved;
    if (status !== 'running' && updatedAt < checkedAt - 24 * 60 * 60 * 1000) return [];
    return [{ threadId: row.thread_id, turnId: row.turn_id, title: (thread.name || thread.title || '未命名对话').slice(0, 120), status, updatedAt }];
  }).sort((a, b) => Number(b.status === 'running') - Number(a.status === 'running') || b.updatedAt - a.updatedAt);
  return { checkedAt, source: 'desktop-history', tasks: tasks.slice(0, 100), truncated: tasks.length > 100 };
}
