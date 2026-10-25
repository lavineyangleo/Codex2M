import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { randomUUID } from 'node:crypto';
import { createWebRuntime, resolveWebNativeProfileId } from './runtime-运行初始化-v1';
import type { CodexAppClient } from '../../../src/providers/codex/app_client';
import { isUnnamedThread, titleFromUserMessages, validateThreadTitle } from '../lib/thread-title-命名规则-v1';
import { listWebCodexThreadMessages } from '../lib/server/queries';
import { resolveWebThreadId } from '../lib/server/thread-lifecycle-会话生命周期-v1';
import { callNativeDesktop } from './desktop/native-pipe-原生桌面-v52';

export type TitleMode = 'ensure' | 'auto' | 'manual';
type TitleState = { mode: 'auto' | 'manual'; title: string; updatedAt: number };

/** Serialize automatic and manual writes across web workers. Only bridge-owned files are written. */
async function withTitleLock<T>(directory: string, threadId: string, action: (stateFile: string) => Promise<T>): Promise<T> {
  fs.mkdirSync(directory, { recursive: true });
  const stateFile = path.join(directory, `${threadId}.json`);
  const lockFile = path.join(directory, `${threadId}.lock`);
  const deadline = Date.now() + 30000;
  let handle: number;
  for (;;) {
    try {
      handle = fs.openSync(lockFile, 'wx');
      fs.writeFileSync(handle, JSON.stringify({ pid: process.pid }));
      break;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      try {
        const owner = JSON.parse(fs.readFileSync(lockFile, 'utf8')) as { pid: number };
        if (Number.isInteger(owner.pid) && owner.pid > 0) {
          try { process.kill(owner.pid, 0); }
          catch (probe) { if ((probe as NodeJS.ErrnoException).code === 'ESRCH') fs.unlinkSync(lockFile); }
        }
      } catch { /* Another worker may still be writing or releasing its lock. */ }
      if (Date.now() >= deadline) throw new Error('名称正在更新，请稍后重试。');
      await delay(100);
    }
  }
  try { return await action(stateFile); }
  finally { fs.closeSync(handle); fs.unlinkSync(lockFile); }
}

export async function updateNativeThreadTitle({ runtime, stateDir, threadId: requestedId, mode, title }: {
  runtime: ReturnType<typeof createWebRuntime>;
  stateDir: string;
  threadId: string;
  mode: TitleMode;
  title?: unknown;
}) {
  const threadId = resolveWebThreadId(requestedId);
  if (!/^[a-f0-9-]{36}$/iu.test(threadId)) throw new Error('会话 ID 无效。');
  const manualTitle = mode === 'manual' ? validateThreadTitle(title) : null;
  const profileId = resolveWebNativeProfileId(runtime, threadId);
  const profile = runtime.repositories.providerProfiles.getById(profileId)!;
  const plugin = runtime.registry.getProvider(profile.providerKind) as unknown as {
    ensureClient: (providerProfile: typeof profile) => Promise<CodexAppClient>;
  };
  const client = await plugin.ensureClient(profile);
  return withTitleLock(path.join(stateDir, 'runtime', 'thread-titles-v1'), threadId, async stateFile => {
    let state: TitleState | null = null;
    if (fs.existsSync(stateFile)) state = JSON.parse(fs.readFileSync(stateFile, 'utf8')) as TitleState;
    const current = await client.request('thread/read', { threadId, includeTurns: false }, { timeoutMs: 10000 }) as {
      thread: { name?: string | null; title?: string | null; preview?: string | null };
    };
    const currentName = current.thread.name || current.thread.title || '';
    if (mode === 'ensure' && (state?.mode === 'manual' || !isUnnamedThread(currentName))) {
      return { ok: true, threadId, title: currentName || '新聊天', changed: false };
    }
    const history = manualTitle ? null : await listWebCodexThreadMessages(threadId, 0, Number.MAX_SAFE_INTEGER, null, true);
    const nextName = manualTitle ?? titleFromUserMessages(history?.items ?? []);
    if (!nextName) {
      if (mode === 'ensure') return { ok: true, threadId, title: currentName || '新聊天', changed: false };
      throw new Error('发送第一条消息后，才能按内容命名。');
    }
    let desktopConfirmed = false;
    if (process.env.CODEX_THREAD_ID?.trim()) {
      await callNativeDesktop('set_thread_title', { threadId, title: nextName });
      const desktop = await callNativeDesktop('read_thread', { threadId, turnLimit: 1 });
      if (desktop.thread?.title !== nextName) throw new Error('原生桌面未确认会话名称，请核对电脑后重试');
      desktopConfirmed = true;
    } else {
      // Standalone installs have no genuine app-tools caller context. Use the
      // native persisted title API instead of inventing a task identity.
      await client.request('thread/name/set', { threadId, name: nextName }, { timeoutMs: 10000 });
      const verified = await client.request('thread/read', { threadId, includeTurns: false }, { timeoutMs: 10000 }) as {
        thread: { name?: string | null; title?: string | null };
      };
      if ((verified.thread.name || verified.thread.title) !== nextName) throw new Error('本机 Codex 未确认保存名称，请重试。');
    }
    const nextState: TitleState = { mode: mode === 'manual' ? 'manual' : 'auto', title: nextName, updatedAt: Date.now() };
    const temporary = `${stateFile}.${randomUUID()}.tmp`;
    try { fs.writeFileSync(temporary, JSON.stringify(nextState, null, 2), 'utf8'); fs.renameSync(temporary, stateFile); }
    finally { if (fs.existsSync(temporary)) fs.unlinkSync(temporary); }
    return { ok: true, threadId, title: nextName, changed: nextName !== currentName,
      desktopSync: { status: desktopConfirmed ? 'confirmed' : 'saved', operation: 'thread-rename', message: desktopConfirmed ? '已同步桌面' : '名称已保存到 Codex；桌面侧栏可能需要重新打开聊天后刷新。' } };
  });
}
