import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { resolveCodexHome } from '../../../../src/providers/codex/auth_state';
import { resolveTurnStatus, type LiveTurn } from './turn-state-轮次状态-v264';
import type { ThreadProgress, ProgressItem } from '../thread-progress-轮次快照-v264';

export function redactCommand(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.replace(/(\b(?:password|passwd|token|secret|api[_-]?key)\b["']?\s*[:=]\s*)(["'])(.*?)\2/gi, '$1"[已隐藏]"')
    .replace(/(\b(?:password|passwd|token|secret|api[_-]?key)\s*[=:]\s*)([^\s,;"']+)/gi, '$1[已隐藏]')
    .replace(/(--(?:password|token|api-key|secret)\s+)([^\s]+)/gi, '$1[已隐藏]')
    .replace(/(Authorization["']?\s*[:=]\s*["']?(?:Bearer|Basic)\s+)[A-Za-z0-9+/_.=-]+/gi, '$1[已隐藏]')
    .replace(/(socks5h?:\/\/)[^\s/@]+:[^\s/@]+@/gi, '$1[已隐藏]@').slice(0, 4000);
}

function lineCounts(change: any) {
  if (typeof change.diff !== 'string') return null;
  const lines = change.diff.replace(/\n$/, '').split('\n');
  if (change.kind?.type === 'add') return { added: change.diff ? lines.length : 0, removed: 0 };
  if (change.kind?.type === 'delete') return { added: 0, removed: change.diff ? lines.length : 0 };
  if (!change.diff.includes('@@')) return null;
  return { added: lines.filter(l => l.startsWith('+') && !l.startsWith('+++')).length,
    removed: lines.filter(l => l.startsWith('-') && !l.startsWith('---')).length };
}

/** Whitelist tool metadata only. Reasoning and raw tool output are never selected. */
export function readExecutionProgress(threadId: string, live?: LiveTurn, existingDb?: DatabaseSync): ThreadProgress {
  const file = path.join(resolveCodexHome(), 'thread_history_1.sqlite');
  if (!existingDb && !fs.existsSync(file)) return { available: false, status: 'unknown', items: [], running: false, checkedAt: Date.now() };
  const db = existingDb ?? new DatabaseSync(file, { readOnly: true });
  try {
    const turn = db.prepare('SELECT turn_id, status FROM thread_turns WHERE thread_id = ? ORDER BY rollout_ordinal DESC LIMIT 1').get(threadId) as { turn_id: string; status: string } | undefined;
    if (!turn) return { available: true, status: live ? 'unknown' : 'idle', items: [], running: false, checkedAt: Date.now() };
    const turnStatus = resolveTurnStatus(turn, live);
    const rows = db.prepare(`SELECT item_id,item_type,completed_at_ms,
      json_extract(item_json,'$.status') AS status,
      json_extract(item_json,'$.command') AS command,
      json_extract(item_json,'$.tool') AS tool,
      json_extract(item_json,'$.exitCode') AS exit_code,
      json_extract(item_json,'$.durationMs') AS duration_ms,
      json_extract(item_json,'$.changes') AS changes
      FROM thread_items WHERE thread_id = ? AND turn_id = ?
      AND item_type IN ('commandExecution','fileChange','mcpToolCall','dynamicToolCall','webSearch','imageGeneration')
      ORDER BY rollout_ordinal DESC LIMIT 80`).all(threadId, turn.turn_id) as any[];
    const items = rows.reverse().map((row): ProgressItem => {
      const status = row.status === 'failed' || row.status === 'declined' || typeof row.exit_code === 'number' && row.exit_code !== 0 ? 'failed'
        : row.completed_at_ms !== null || row.status === 'completed' ? 'completed'
        : turnStatus === 'inProgress' && ['inProgress', 'running', 'pendingApproval'].includes(row.status) ? 'running' : 'recorded';
      let changes: any[] = []; try { changes = row.changes ? JSON.parse(row.changes) : []; } catch { /* Leave unavailable details empty. */ }
      const files = changes.slice(0, 80).map(change => ({ name: path.win32.basename(String(change.path || '')), counts: lineCounts(change) }));
      return { id: row.item_id, type: row.item_type, status,
        title: row.item_type === 'commandExecution' ? '运行命令' : row.item_type === 'fileChange' ? '修改文件' : row.item_type === 'webSearch' ? '搜索网页' : row.item_type === 'imageGeneration' ? '生成图片' : '调用工具',
        command: row.item_type === 'commandExecution' ? redactCommand(row.command) : '',
        summary: row.item_type === 'commandExecution' ? redactCommand(row.command).replace(/^.*?\s-Command\s+/is, '').replace(/^["']/, '').replace(/\s+/g, ' ').slice(0, 180) : '',
        tool: typeof row.tool === 'string' && /^[\w.\/:_-]{1,100}$/.test(row.tool) ? row.tool : '',
        files, exitCode: row.exit_code, durationMs: row.duration_ms };
    });
    return { available: true, turnId: turn.turn_id, status: turnStatus, running: turnStatus === 'inProgress', items, checkedAt: Date.now(), limit: 80 };
  } finally { if (!existingDb) db.close(); }
}
