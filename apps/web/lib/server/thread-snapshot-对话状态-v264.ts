import { existsSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { resolveCodexHome } from '../../../../src/providers/codex/auth_state';
import { readExecutionProgress } from './execution-progress-执行明细-v50';
import { listWebCodexThreadMessages } from './queries';
import { readLiveTurn } from './turn-state-轮次状态-v264';

// Wait for the desktop before opening a transaction. Both projections then see the
// same committed turn, including when a new reply starts during a phone refresh.
export async function readThreadSnapshot(threadId: string, limit: number, includeProgress: boolean, strict = true) {
  const live = await readLiveTurn(threadId);
  const file = path.join(resolveCodexHome(), 'thread_history_1.sqlite');
  let db: DatabaseSync | undefined;
  try {
    if (existsSync(file)) {
      db = new DatabaseSync(file, { readOnly: true });
      db.exec('BEGIN');
    }
    const page = await listWebCodexThreadMessages(threadId, 0, limit, null, strict, { db, live });
    if (!includeProgress) return page;
    return { ...page, progress: readExecutionProgress(threadId, live, db) };
  } catch (error) {
    if (strict) throw error;
    return { items: [], hasMore: false };
  } finally { db?.close(); }
}
