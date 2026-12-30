import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { resolveCodexHome } from '../../../../src/providers/codex/auth_state';
import { callNativeDesktop } from '../../server/desktop/native-pipe-原生桌面-v52';
import { DesktopFollower } from '../../server/desktop/native-follower-桌面会话-v54';
import type { WebCodexThreadSummary } from './queries';
import type { ProjectActivity } from '../project-activity-项目运行-v56';
import { readSharedTurns, resolveTurnStatus } from './turn-state-轮次状态-v264';

type RuntimeSnapshot = { checkedAt: number; running: Set<string>; unknown: Set<string>; verified?: Set<string> };
let cached: RuntimeSnapshot | null = null;
let pending: Promise<RuntimeSnapshot | null> | null = null;

async function readRuntime(): Promise<RuntimeSnapshot | null> {
  let db: DatabaseSync | undefined;
  let follower: DesktopFollower | undefined;
  try {
    db = new DatabaseSync(path.join(resolveCodexHome(), 'thread_history_1.sqlite'), { readOnly: true });
    // Only the latest turn can be active; interrupted historical turns are not tasks.
    const candidates = db.prepare(`SELECT thread_id, turn_id, status FROM thread_turns t WHERE status = 'inProgress'
      AND rollout_ordinal = (SELECT MAX(rollout_ordinal) FROM thread_turns x WHERE x.thread_id = t.thread_id)`)
      .all() as Array<{ thread_id: string; turn_id: string; status: string }>;
    db.close(); db = undefined;

    const shared = await readSharedTurns(candidates.map(t => t.thread_id));
    if (shared) {
      const running = new Set<string>(), unknown = new Set<string>();
      const verified = new Set<string>();
      for (const candidate of candidates) {
        const id = candidate.thread_id;
        const status = resolveTurnStatus(candidate, shared.get(id) ?? null);
        if (status === 'unknown') unknown.add(id);
        else if (status === 'inProgress') running.add(id);
        else verified.add(id);
      }
      return { checkedAt: Date.now(), running, unknown, verified };
    }

    // The desktop catalog is capped at 50. Verify older candidates individually
    // instead of treating omitted chats as idle or trusting stale SQLite status.
    // A standalone desktop companion has no agent caller context. Use the
    // read-only follower protocol for all candidates in that case, never invent
    // a caller thread ID to invoke desktop app-tools.
    const live = process.env.CODEX_THREAD_ID
      ? await callNativeDesktop('list_threads', { limit: 50 })
      : { threads: [], pinnedThreads: [] };
    if (!Array.isArray(live.threads) || !Array.isArray(live.pinnedThreads)
      || live.unavailableHosts?.includes('local')) return null;
    const statuses = new Map<string, string>([...live.pinnedThreads, ...live.threads]
      .filter(t => t.kind === 'codex' && t.hostId === 'local')
      .map(t => [t.id, t.status]));
    const result: RuntimeSnapshot = { checkedAt: Date.now(), running: new Set(), unknown: new Set() };
    for (const [id, status] of statuses) {
      if (status === 'active') result.running.add(id);
      else if (status !== 'idle' && status !== 'notLoaded') result.unknown.add(id);
    }
    const omitted = candidates.filter(t => !statuses.has(t.thread_id));
    if (omitted.length) {
      follower = await DesktopFollower.connect();
      for (let offset = 0; offset < omitted.length; offset += 8) {
        await Promise.all(omitted.slice(offset, offset + 8).map(async ({ thread_id: id }) => {
          try {
            if (!await follower!.follow(id)) return;
            const status = follower!.snapshot(id)?.threadRuntimeStatus?.type;
            if (status === 'active') result.running.add(id);
            else if (status !== 'idle' && status !== 'notLoaded') result.unknown.add(id);
          } catch { result.unknown.add(id); }
        }));
      }
    }
    result.checkedAt = Date.now();
    return result;
  } catch { return null; }
  finally { db?.close(); follower?.close(); }
}

async function runtimeSnapshot(force: boolean) {
  if (!force && cached && Date.now() - cached.checkedAt < 3000) return cached;
  // Concurrent phones share one read; failed reads never reuse stale counts.
  if (force || !pending) {
    cached = null;
    const task = readRuntime().then(value => {
      if (pending === task) cached = value;
      return value;
    }).finally(() => { if (pending === task) pending = null; });
    pending = task;
  }
  return pending;
}

export async function readProjectActivity(
  threads: WebCodexThreadSummary[], activeWebThreadIds: string[], force = false,
): Promise<ProjectActivity | null> {
  const snapshot = await runtimeSnapshot(force);
  if (!snapshot) return null;
  const webRunning = new Set(activeWebThreadIds.filter(id => !snapshot.verified?.has(id)));
  const seen = new Set<string>();
  const runningThreadIds: string[] = [];
  const counts: Record<string, number | null> = Object.create(null);
  for (const thread of threads) {
    if (thread.isArchived || seen.has(thread.threadId)) continue;
    seen.add(thread.threadId);
    if (snapshot.running.has(thread.threadId) || webRunning.has(thread.threadId)) runningThreadIds.push(thread.threadId);
    const key = thread.folderKey?.trim() || thread.cwd?.trim() || '__ungrouped__';
    if (!(key in counts)) counts[key] = 0;
    if (snapshot.unknown.has(thread.threadId) && !webRunning.has(thread.threadId)) counts[key] = null;
    else if (counts[key] !== null && (snapshot.running.has(thread.threadId) || webRunning.has(thread.threadId))) counts[key]!++;
  }
  return { checkedAt: snapshot.checkedAt, counts, runningThreadIds };
}
