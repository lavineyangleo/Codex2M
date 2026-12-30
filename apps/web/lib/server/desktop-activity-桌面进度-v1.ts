import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import fs from 'node:fs';
import { resolveCodexHome } from '../../../../src/providers/codex/auth_state';
import { resolveTurnStatus, type LiveTurn } from './turn-state-轮次状态-v264';
import { safeToolName, toolActivityLabel, type ThreadActivity } from '../thread-activity-处理状态-v1';

/** Desktop history may persist tools only after completion. Never label those tools as running. */
export function readDesktopActivity(threadId: string, existingDb?: DatabaseSync, live?: LiveTurn): { turnId: string; activity: ThreadActivity } | null {
  let db = existingDb;
  try {
    if (!db) {
      const file = path.join(resolveCodexHome(), 'thread_history_1.sqlite');
      if (!fs.existsSync(file)) return null;
      db = new DatabaseSync(file, { readOnly: true });
    }
    const turn = db.prepare(`SELECT turn_id, status, started_at FROM thread_turns
      WHERE thread_id = ? ORDER BY rollout_ordinal DESC LIMIT 1`).get(threadId) as
      { turn_id: string; status: string; started_at: number | null } | undefined;
    if (!turn || resolveTurnStatus(turn, live) !== 'inProgress') return null;
    const startedAt = turn.started_at ? new Date(turn.started_at * 1000).toISOString() : null;
    const activity: ThreadActivity = { kind: 'working', label: '正在处理', startedAt };
    // Extract only metadata in SQLite, not large outputs or private reasoning content.
    const items = db.prepare(`SELECT item_type, completed_at_ms,
      json_extract(item_json, '$.status') AS status,
      json_extract(item_json, '$.tool') AS tool,
      json_extract(item_json, '$.phase') AS phase
      FROM thread_items WHERE thread_id = ? AND turn_id = ?
      ORDER BY rollout_ordinal DESC LIMIT 32`).all(threadId, turn.turn_id) as Array<{
        item_type: string; completed_at_ms: number | null; status: string | null; tool: string | null; phase: string | null;
      }>;
    const running = items.find(item => toolActivityLabel(item.item_type)
      && (item.status === 'inProgress' || item.status === 'running' || item.status === 'pendingApproval')
      && item.completed_at_ms === null);
    if (running) {
      activity.kind = running.status === 'pendingApproval' ? 'approval' : 'tool';
      activity.label = activity.kind === 'approval' ? '等待电脑端确认' : toolActivityLabel(running.item_type)!;
      activity.detail = safeToolName(running.tool);
    } else if (items[0]?.item_type === 'agentMessage' && items[0].phase === 'final_answer' && !items[0].completed_at_ms) {
      activity.kind = 'responding'; activity.label = '正在回复';
    } else {
      const recentTool = items.find(item => toolActivityLabel(item.item_type) && item.status === 'completed');
      if (recentTool) activity.detail = `最近完成 · ${safeToolName(recentTool.tool) ?? ({ commandExecution: '命令执行', fileChange: '文件修改', webSearch: '网页搜索' } as Record<string, string>)[recentTool.item_type] ?? '工具调用'}`;
    }
    return { turnId: turn.turn_id, activity };
  } catch { return null; }
  finally { if (!existingDb) db?.close(); }
}
