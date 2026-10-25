import { ensureDesktopOwner } from './ensure-owner-会话连接-v85';
import { setTimeout as delay } from 'node:timers/promises';
import { DesktopFollower } from './native-follower-桌面会话-v54';
import { clearWebQueryCaches, getWebCodexThreadRecentMessages } from '../../lib/server/queries';
import { clearRuntimeJsonCache, readRuntimeJson } from '../../lib/server/runtime';
import type { executeWebThreadReply } from '../reply-executor';
import { toolActivityLabel } from '../../lib/thread-activity-处理状态-v1';

export function desktopTurns(state: any): any[] {
  return state?.turnHistory?.kind === 'canonical'
    ? Object.values(state.turnHistory.history?.entitiesByKey ?? {}) : state?.turns ?? [];
}

export async function replyThroughDesktop(args: Parameters<typeof executeWebThreadReply>[0]) {
  let desktop: DesktopFollower;
  try { desktop = await DesktopFollower.connect(); }
  catch (error) { if (error instanceof Error && error.message === 'desktop_unavailable') return null; throw error; }
  const { threadId, text } = args;
  try {
    if (!await ensureDesktopOwner(desktop, threadId)) return null;
    const initial = desktop.snapshot(threadId);
    if (initial.threadRuntimeStatus?.type === 'active' || desktopTurns(initial).some(t => t.status === 'inProgress')) throw new Error('desktop_thread_busy');
    const sessions = readRuntimeJson<any[]>('bridge_sessions.json', []);
    const session = sessions.find(s => s.codexThreadId === threadId);
    const settings = readRuntimeJson<any[]>('session_settings.json', []).find(s => s.bridgeSessionId === session?.id);
    // Permissions are deliberately inherited from the live owner, including custom scopes.
    const receipt = await desktop.startTurn(threadId, text, settings?.model, settings?.reasoningEffort);
    const deadline = Date.now() + 30 * 60 * 1000;
    let started = false, outputText = '', commentary = '', refreshAt = 0;
    while (Date.now() < deadline) {
      if (Date.now() >= refreshAt) { desktop.refresh(threadId); refreshAt = Date.now() + 2000; }
      const state = desktop.snapshot(threadId);
      const turn = desktopTurns(state).find(t => t.params?.clientUserMessageId === receipt.clientUserMessageId
        || t.turnId && t.turnId === receipt.result?.turn?.id);
      if (turn) {
        if (!started && turn.turnId) {
          started = true;
          await args.onTurnStarted?.({ bridgeSessionId: session?.id ?? '', providerProfileId: 'native-desktop', threadId, turnId: turn.turnId });
        }
        const items = Array.isArray(turn.items) ? turn.items : [];
        const next = items.filter((i: any) => i.type === 'agentMessage' && i.phase !== 'commentary').map((i: any) => i.text ?? '').join('\n\n');
        const progress = items.filter((i: any) => i.type === 'agentMessage' && i.phase === 'commentary').map((i: any) => i.text ?? '').join('\n\n');
        if (next && next !== outputText) { outputText = next; await args.onAssistantText?.(next); }
        if (progress && progress !== commentary) { commentary = progress; await args.onCommentaryText?.(progress); }
        const tool = items.findLast((i: any) => toolActivityLabel(i.type) && ['inProgress', 'running'].includes(i.status));
        const approval = (state.requests ?? []).some((r: any) => /approval|requestPermissions/i.test(r.method ?? r.type ?? ''));
        args.onActivity?.({ kind: approval ? 'approval' : tool ? 'tool' : next ? 'responding' : 'working',
          label: approval ? '等待电脑端确认' : tool ? toolActivityLabel(tool.type)! : next ? '正在回复' : '正在处理',
          startedAt: turn.turnStartedAtMs ? new Date(turn.turnStartedAtMs).toISOString() : null });
        if (turn.status === 'failed') throw new Error(turn.error?.message || '电脑端本次回复失败，请查看聊天详情。');
        if (turn.status === 'interrupted') throw new Error('电脑端已停止本次回复。');
        if (turn.status === 'completed') {
          // Accepted text deltas can be separate from structural patches. Fetch
          // the owner's final snapshot before reporting a complete answer.
          const finalState = await desktop.readSnapshot(threadId);
          const finalTurn = desktopTurns(finalState).find(t => t.turnId === turn.turnId);
          if (finalTurn) outputText = (finalTurn.items ?? []).filter((i: any) => i.type === 'agentMessage' && i.phase !== 'commentary')
            .map((i: any) => i.text ?? '').join('\n\n');
          clearWebQueryCaches(); clearRuntimeJsonCache();
          const recent = await getWebCodexThreadRecentMessages(threadId, 8);
          return { bridgeSessionId: session?.id ?? '', outputText, threadId, items: recent.items, hasMore: recent.hasMore };
        }
      }
      await delay(300);
    }
    throw new Error('消息已交给电脑处理，观察已超时。请查看聊天最新记录，不要重复发送。');
  } finally { desktop.close(); }
}
