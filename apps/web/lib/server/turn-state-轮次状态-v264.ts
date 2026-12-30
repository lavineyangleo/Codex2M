import { SharedDesktopClient, sharedDesktopConfiguration } from '../../server/desktop/shared-client-共享会话-v229';

import type { TurnStatus } from '../thread-progress-轮次快照-v264';
type Turn = { id: string; status: TurnStatus };
/** Undefined selects the legacy local-only mode. Null means verification failed. */
export type LiveTurn = Turn | null | undefined;

function statusOf(value: unknown): TurnStatus {
  return value === 'inProgress' || value === 'completed' || value === 'failed' || value === 'interrupted'
    ? value : 'unknown';
}

// Reading a status must not resume dormant threads, acquire a writer, or fetch tool output.
export async function readSharedTurns(ids: string[]): Promise<Map<string, Turn> | undefined> {
  const results = new Map<string, Turn>();
  let client: SharedDesktopClient | undefined;
  try {
    const config = sharedDesktopConfiguration();
    if (!config) return undefined;
    const valid = [...new Set(ids)].filter(id => /^[a-f0-9-]{36}$/i.test(id));
    if (!valid.length) return results;
    client = await SharedDesktopClient.connect(config.url, 1800);
    const deadline = Date.now() + 2400;
    for (let start = 0; start < valid.length && Date.now() < deadline; start += 8) {
      await Promise.allSettled(valid.slice(start, start + 8).map(async threadId => {
        const page = await client!.rpc('thread/turns/list', {
          threadId, limit: 1, sortDirection: 'desc', itemsView: 'notLoaded',
        }, false, Math.max(1, deadline - Date.now()));
        const turn = page.data?.[0];
        if (typeof turn?.id === 'string') results.set(threadId, { id: turn.id, status: statusOf(turn.status) });
      }));
    }
  } catch { /* Keep the stored messages readable even if the desktop is restarting. */ }
  finally { client?.close(); }
  return results;
}

export async function readLiveTurn(threadId: string): Promise<LiveTurn> {
  const result = await readSharedTurns([threadId]);
  return result ? result.get(threadId) ?? null : undefined;
}

export function resolveTurnStatus(local: { turn_id: string; status: string }, live: LiveTurn): TurnStatus {
  const saved = statusOf(local.status);
  if (live === undefined) return saved;
  if (live && live.id !== local.turn_id) return 'unknown';
  // SQLite may still say "inProgress" after an interruption or desktop restart.
  // Never apply a terminal event to another turn, or reopen an already finished turn.
  if (saved !== 'inProgress' && saved !== 'unknown') return saved;
  return live?.status ?? 'unknown';
}
