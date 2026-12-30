import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { CodexAppClient } from '../../../src/providers/codex/app_client';
import { readExecutionProgress } from '../lib/server/execution-progress-执行明细-v50';
import { callNativeDesktop } from './desktop/native-pipe-原生桌面-v52';
import { planForkWorkspace, prepareForkWorkspace, type ForkWorkspace } from './thread-worktree-隔离工作区-v226';

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
type Receipt = { sourceId: string; status: 'preparing' | 'pending' | 'created' | 'done'; threadId?: string; name: string; mode?: string; workspace?: ForkWorkspace };

/** Native history fork. A persisted receipt prevents retries from creating another thread. */
export async function forkNativeThread(client: CodexAppClient, input: {
  threadId?: string; requestId?: string; forkMode?: string;
}, stateDir: string) {
  if (!uuid.test(input.threadId || '') || !uuid.test(input.requestId || '')) throw new Error('分支请求无效，请刷新页面后重试');
  const sourceId = input.threadId!;
  const mode = input.forkMode ?? 'conversation';
  if (!['conversation', 'worktree'].includes(mode)) throw new Error('请选择分出对话或分出工作区');
  const directory = path.join(stateDir, 'runtime', 'thread-forks-v224');
  fs.mkdirSync(directory, { recursive: true });
  const file = path.join(directory, `${input.requestId}.json`);
  const lock = `${file}.lock`;
  let handle: number;
  try { handle = fs.openSync(lock, 'wx'); }
  catch {
    // Recover only a dead worker's lock; the durable pending receipt still prevents replay.
    let dead = false;
    try {
      const owner = JSON.parse(fs.readFileSync(lock, 'utf8'));
      if (Number.isInteger(owner.pid) && owner.pid > 0) {
        try { process.kill(owner.pid, 0); }
        catch (e) { dead = (e as NodeJS.ErrnoException).code === 'ESRCH'; }
      }
    } catch { /* A live worker may still be writing the lock. */ }
    if (!dead) throw new Error('分支正在创建，请稍后刷新聊天列表查看');
    try { fs.unlinkSync(lock); handle = fs.openSync(lock, 'wx'); }
    catch { throw new Error('分支正在创建，请稍后刷新聊天列表查看'); }
  }
  fs.writeFileSync(handle, JSON.stringify({ pid: process.pid }));
  const write = (receipt: Receipt) => {
    const temp = `${file}.${randomUUID()}.tmp`;
    try { fs.writeFileSync(temp, JSON.stringify(receipt), 'utf8'); fs.renameSync(temp, file); }
    finally { if (fs.existsSync(temp)) fs.unlinkSync(temp); }
  };
  try {
    let receipt: Receipt | null = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
    if (receipt && receipt.sourceId !== sourceId) throw new Error('分支请求与原对话不匹配');
    if (receipt && (receipt.mode ?? 'conversation') !== mode) throw new Error('分支请求类型不匹配，请重新打开页面');
    if (receipt?.status === 'pending') throw new Error('上次分支结果尚未确认，请先刷新聊天列表查看，避免重复创建');
    if (!receipt) {
      const { thread: source } = await client.request('thread/read', { threadId: sourceId, includeTurns: false }, { timeoutMs: 10000 });
      if (source.status?.type === 'active' || readExecutionProgress(sourceId).running) throw new Error('当前对话仍在回复，请等待完成或停止后再创建分支');
      const workspace = mode === 'worktree' ? await planForkWorkspace(source.cwd, stateDir, input.requestId!) : undefined;
      receipt = { sourceId, mode, workspace, status: 'preparing', name: `${String(source.name || source.preview || '新聊天').slice(0, 85)} · ${workspace ? '工作区' : '分支'}` };
      write(receipt);
    }
    if (receipt.status === 'preparing') {
      if (receipt.workspace) await prepareForkWorkspace(receipt.workspace);
      receipt.status = 'pending'; write(receipt);
      // Never replay this mutation on timeout: a fork may already have been persisted.
      const result = await client.request('thread/fork', {
        threadId: sourceId, ephemeral: false, excludeTurns: true, deferGoalContinuation: true,
        ...(receipt.workspace ? { cwd: receipt.workspace.cwd, runtimeWorkspaceRoots: [receipt.workspace.directory] } : {}),
      }, { timeoutMs: 30000 });
      if (!uuid.test(result.thread?.id || '') || result.thread.id === sourceId) throw new Error('Codex 未返回有效的新分支，请刷新聊天列表确认');
      receipt.threadId = result.thread.id;
      receipt.status = 'created';
      write(receipt);
    }
    if (receipt.status === 'created') {
      await client.request('thread/name/set', { threadId: receipt.threadId, name: receipt.name }, { timeoutMs: 10000 });
    }
    const { thread } = await client.request('thread/read', { threadId: receipt.threadId, includeTurns: false }, { timeoutMs: 10000 });
    if (thread.id !== receipt.threadId || thread.forkedFromId !== sourceId) throw new Error('分支已创建，但来源关系尚未确认，请稍后重试');
    if (receipt.workspace && path.resolve(thread.cwd).toLowerCase() !== path.resolve(receipt.workspace.cwd).toLowerCase()) throw new Error('新对话工作目录尚未确认，请重试');
    receipt.status = 'done'; write(receipt);
    let desktopConfirmed = false;
    if (process.env.CODEX_THREAD_ID?.trim()) {
      const desktop = await callNativeDesktop('read_thread', { threadId: thread.id, turnLimit: 1 }).catch(() => null);
      desktopConfirmed = desktop?.thread?.id === thread.id || desktop?.thread?.threadId === thread.id;
    }
    return { ok: true, threadId: thread.id, sourceThreadId: sourceId, forkMode: mode,
      workspace: receipt.workspace ? { cwd: receipt.workspace.cwd, branch: receipt.workspace.branch } : null,
      desktopSync: { status: desktopConfirmed ? 'confirmed' : 'saved' },
      message: desktopConfirmed ? '分支已创建，原生桌面已确认' : '分支已保存到 Codex，桌面侧栏可能需要刷新' };
  } finally { fs.closeSync(handle); fs.unlinkSync(lock); }
}
