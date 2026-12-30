import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { resolveCodexHome } from '../../../../src/providers/codex/auth_state';
import { describeArtifact, prepareMessageArtifacts, type ThreadArtifact } from './artifacts-本地附件-v1';
import type { WebCodexThreadMessage } from './queries';
import { readDesktopActivity } from './desktop-activity-桌面进度-v1';
import type { LiveTurn } from './turn-state-轮次状态-v264';

export function readDesktopMessages(threadId: string, cwd?: string | null, strict = false,
  snapshot?: { db?: DatabaseSync; live: LiveTurn }): WebCodexThreadMessage[] | null {
  const file = path.join(resolveCodexHome(), 'thread_history_1.sqlite');
  if (!fs.existsSync(file)) return null;
  let db: DatabaseSync | undefined;
  try {
    db = snapshot?.db ?? new DatabaseSync(file, { readOnly: true });
    const currentActivity = readDesktopActivity(threadId, db, snapshot?.live);
    const rows = db.prepare(`SELECT i.item_json, i.turn_id, i.created_at_ms, i.rollout_ordinal, t.status AS turn_status
      FROM thread_items i LEFT JOIN thread_turns t ON t.thread_id = i.thread_id AND t.turn_id = i.turn_id
      WHERE i.thread_id = ? AND i.item_type IN ('userMessage', 'agentMessage', 'imageView')
      ORDER BY i.rollout_ordinal, i.item_id`).all(threadId) as Array<{
        item_json: string; turn_id: string; created_at_ms: number; rollout_ordinal: number; turn_status: string | null;
      }>;
    if (!rows.length) return null;
    const messages: WebCodexThreadMessage[] = [];
    const commentary = new Map<string, { parts: string[]; ordinal: number; timestamp: string; status: string | null }>();
    const ordinals = new Map<string, number>();
    for (const row of rows) {
      let item;
      try { item = JSON.parse(row.item_json); } catch { continue; }
      if (item.type === 'userMessage' && currentActivity?.turnId === row.turn_id && !commentary.has(row.turn_id)) {
        commentary.set(row.turn_id, { parts: [], ordinal: row.rollout_ordinal + 0.5,
          timestamp: new Date(row.created_at_ms).toISOString(), status: row.turn_status });
      }
      if (item.type === 'agentMessage' && item.phase === 'commentary') {
        const current = commentary.get(row.turn_id) ?? { parts: [], ordinal: row.rollout_ordinal,
          timestamp: new Date(row.created_at_ms).toISOString(), status: row.turn_status };
        if (item.text) current.parts.push(item.text);
        current.ordinal = row.rollout_ordinal;
        commentary.set(row.turn_id, current);
        continue;
      }
      let text = item.type === 'agentMessage' ? String(item.text ?? '') : '';
      const attachments: ThreadArtifact[] = [];
      if (item.type === 'imageView' && typeof item.path === 'string') {
        const artifact = describeArtifact(item.path, cwd);
        if (artifact) attachments.push(artifact);
      }
      if (item.type === 'userMessage') {
        const content = Array.isArray(item.content) ? item.content : [];
        text = content.filter((p: any) => p.type === 'text').map((p: any) => p.text ?? '').join('\n\n');
        const requestMarker = text.indexOf('## My request:');
        if (requestMarker >= 0) text = text.slice(requestMarker + '## My request:'.length).trim();
        else text = text.replace(/<in-app-browser-context[\s\S]*?<\/in-app-browser-context>/g, '').trim();
        for (const part of content) {
          if (typeof part.path === 'string') {
            const artifact = describeArtifact(part.path, cwd);
            if (artifact) attachments.push(artifact);
          }
        }
      }
      const prepared = prepareMessageArtifacts(text, cwd);
      attachments.push(...prepared.artifacts);
      if (!prepared.text && !attachments.length) continue;
      messages.push({
        id: item.id, turnId: row.turn_id, role: item.type === 'userMessage' ? 'user' : 'assistant', source: 'history',
        timestamp: new Date(row.created_at_ms).toISOString(), text: prepared.text,
        artifacts: attachments,
        processText: item.type === 'agentMessage' ? commentary.get(row.turn_id)?.parts.join('\n\n') ?? null : null,
      });
      ordinals.set(item.id, row.rollout_ordinal);
      if (item.type === 'agentMessage') commentary.delete(row.turn_id);
    }
    // A visible final fragment is not necessarily the end of a still-running turn.
    if (currentActivity && !commentary.has(currentActivity.turnId)) {
      const last = rows.at(-1)!;
      commentary.set(currentActivity.turnId, { parts: [], ordinal: last.rollout_ordinal + 0.5,
        timestamp: currentActivity.activity.startedAt ?? new Date(last.created_at_ms).toISOString(), status: 'inProgress' });
    }
    // Keep unfinished, persisted commentary visible instead of waiting for a final answer.
    for (const [turnId, progress] of commentary) {
      const id = `desktop-progress:${turnId}`;
      const active = currentActivity?.turnId === turnId;
      messages.push({ id, turnId, role: 'assistant', source: 'history', timestamp: progress.timestamp,
        text: '', processText: progress.parts.join('\n\n'), pending: active, processPending: active,
        failed: progress.status === 'failed', activity: active ? currentActivity.activity : null });
      ordinals.set(id, progress.ordinal);
    }
    return messages.sort((a, b) => (ordinals.get(a.id) ?? 0) - (ordinals.get(b.id) ?? 0));
  } catch (error) {
    console.warn('Desktop message history unavailable:', error instanceof Error ? error.message : String(error));
    if (strict) throw error;
    return null;
  } finally { if (!snapshot?.db) db?.close(); }
}
