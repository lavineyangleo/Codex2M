import fs from 'node:fs';
import path from 'node:path';
import { createWebRuntime, resolveWebNativeProfileId } from './runtime-运行初始化-v1';
import type { CodexAppClient } from '../../../src/providers/codex/app_client';
import { readDesktopState } from '../lib/server/desktop-桌面状态-v1';
import { updateNativeThreadTitle } from './thread-title-原生命名-v1';
import { DEFAULT_WEB_MODEL } from '../lib/model-preferences-模型偏好-v1';
import { readExecutionProgress } from '../lib/server/execution-progress-执行明细-v50';
import { forkNativeThread } from './thread-fork-对话分支-v224';

export type SidebarAction = { action: string; threadId?: string; projectId?: string; name?: string; cwd?: string; createDirectory?: boolean; confirmed?: boolean; requestId?: string; forkMode?: string };
const required = (value: unknown, label: string, max = 240) => {
  if (typeof value !== 'string' || !value.trim() || value.length > max || /[\x00-\x1f]/.test(value)) throw new Error(`${label}无效`);
  return value.trim();
};

export async function applySidebarAction(input: SidebarAction, options: { repoRoot: string; stateDir: string }) {
  if (input.action === 'thread-move') throw new Error('移动功能已取消，会话归属未更改');
  const runtime = createWebRuntime(options);
  try {
    const profile = runtime.repositories.providerProfiles.getById(resolveWebNativeProfileId(runtime, input.threadId))!;
    const plugin = runtime.registry.getProvider(profile.providerKind) as unknown as { ensureClient: (providerProfile: typeof profile) => Promise<CodexAppClient> };
    const client = await plugin.ensureClient(profile);
    const request = (method: string, params: object) => client.request(method, params, { timeoutMs: 20000 });
    async function project(id: unknown) {
      const value = required(id, '项目 ID');
      const desktop = readDesktopState()?.projects.find(p => p.id === value);
      const nativeId = desktop?.nativeId || value;
      return (await request('project/read', { projectId: nativeId })).project;
    }
    async function thread() {
      const id = required(input.threadId, '会话 ID', 64);
      if (!/^[a-f0-9-]{36}$/i.test(id)) throw new Error('会话 ID 无效');
      return (await request('thread/read', { threadId: id, includeTurns: false })).thread;
    }
    switch (input.action) {
      case 'thread-fork':
        return await forkNativeThread(client, input, options.stateDir);
      case 'project-create': {
        const name = required(input.name, '项目名称', 100);
        let cwd = required(input.cwd, '电脑目录', 2048).replace(/^\\\\\?\\/, '');
        if (!path.isAbsolute(cwd)) throw new Error('请输入电脑上的绝对目录');
        cwd = fs.realpathSync.native(cwd);
        if (!fs.statSync(cwd).isDirectory()) throw new Error('请选择电脑上的文件夹');
        let created: string | null = null;
        if (input.createDirectory) {
          if (/[<>:"/\\|?*]/.test(name) || /[. ]$/.test(name) || /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\.|$)/i.test(name) || name === '..') throw new Error('文件夹名称包含不支持的字符');
          const target = path.join(cwd, name);
          fs.mkdirSync(target); created = target; cwd = fs.realpathSync.native(target);
        }
        try {
          const result = await request('project/create', { idempotencyKey: required(input.requestId, '请求 ID', 80), name, roots: [{ path: cwd }] });
          const verified = await request('project/read', { projectId: result.project.id });
          return { ok: true, project: verified.project };
        } catch (error) {
          // Only remove our still-empty directory if project creation did not persist.
          if (created) {
            const list = await request('project/list', { limit: 1000 }).catch(() => null);
            if (list && !list.data.some((p: any) => p.roots.some((r: any) => r.path.toLowerCase() === cwd.toLowerCase()))) {
              try { fs.rmdirSync(created); } catch { /* Keep files written by another process. */ }
            }
          }
          throw error;
        }
      }
      case 'project-rename': {
        const p = await project(input.projectId);
        const name = required(input.name, '项目名称', 100);
        await request('project/update', { projectId: p.id, name });
        const updated = (await request('project/read', { projectId: p.id })).project;
        if (updated.name !== name) throw new Error('电脑未确认名称更新，请刷新后重试');
        return { ok: true, project: updated };
      }
      case 'project-delete': {
        if (input.confirmed !== true) throw new Error('请先确认移除项目');
        const p = await project(input.projectId);
        await request('project/delete', { projectId: p.id });
        return { ok: true, projectId: p.id };
      }
      case 'thread-create': {
        const p = await project(input.projectId);
        const cwd = p.roots?.[0]?.path;
        if (!cwd || !fs.statSync(cwd).isDirectory()) throw new Error('项目目录不可用');
        const name = required(input.name, '会话名称', 100);
        const result = await request('thread/start', { projectId: p.id, cwd, model: DEFAULT_WEB_MODEL, ephemeral: false });
        await request('thread/name/set', { threadId: result.thread.id, name });
        const verified = (await request('thread/read', { threadId: result.thread.id, includeTurns: false })).thread;
        return { ok: true, threadId: verified.id };
      }
      case 'thread-rename':
        await thread();
        return await updateNativeThreadTitle({ runtime, ...options, threadId: input.threadId!, mode: 'manual', title: required(input.name, '会话名称', 100) });
      case 'thread-delete': {
        if (input.confirmed !== true) throw new Error('请先确认删除会话');
        const t = await thread();
        if (t.status?.type === 'active' || readExecutionProgress(t.id).running) throw new Error('会话仍在执行，请停止任务后再删除');
        await request('thread/delete', { threadId: t.id });
        fs.rmSync(path.join(options.stateDir, 'runtime', 'desktop-project-moves-v51', `${t.id}.json`), { force: true });
        return { ok: true, threadId: t.id };
      }
      default: throw new Error('不支持的管理操作');
    }
  } finally { await Promise.allSettled(runtime.registry.listProviders<any>().map(p => p?.stop?.())); }
}

async function main() {
  let raw = ''; for await (const chunk of process.stdin) raw += chunk;
  try {
    const { repoRoot, stateDir, ...input } = JSON.parse(raw);
    process.stdout.write(JSON.stringify(await applySidebarAction(input, { repoRoot, stateDir })));
  } catch (error) {
    process.stdout.write(JSON.stringify({ ok: false, error: error instanceof Error ? error.message : '电脑同步失败' }));
    process.exitCode = 1;
  }
}
if (process.argv[1]?.includes('sidebar-actions-')) void main();
