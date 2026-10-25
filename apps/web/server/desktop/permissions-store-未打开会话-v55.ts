import { createWebRuntime, resolveWebNativeProfileId } from '../runtime-运行初始化-v1';
import { describeNativePermissions, nativePermissionUpdate } from '../../lib/permission-policy-权限规则-v55';
import { readDesktopActivity } from '../../lib/server/desktop-activity-桌面进度-v1';

// Persist through native APIs. Two separate app-server instances prove the choice
// survives closing the writer; the desktop will read the same settings on resume.
export async function persistInactivePermissions({ threadId, mode, repoRoot, stateDir }: {
  threadId: string; mode: string; repoRoot: string; stateDir: string;
}) {
  if (!/^[a-f0-9-]{36}$/i.test(threadId) || !['default-permissions', 'full-access'].includes(mode)) throw new Error('无效的权限请求。');
  if (readDesktopActivity(threadId)) throw new Error('会话正在处理，请在回复结束后修改权限。');
  let mutationAttempted = false;
  async function withNativeClient<T>(fn: (client: any) => Promise<T>) {
    const runtime = createWebRuntime({ repoRoot, stateDir });
    try {
      const profile = runtime.repositories.providerProfiles.getById(resolveWebNativeProfileId(runtime, threadId))!;
      const client = await (runtime.registry.getProvider(profile.providerKind) as any).ensureClient(profile);
      return await fn(client);
    } finally { await Promise.allSettled(runtime.registry.listProviders<any>().map(plugin => plugin?.stop?.())); }
  }
  try {
    await withNativeClient(async client => {
      const resumed = await client.resumeThread({ threadId });
      if (resumed.thread?.status?.type === 'active') throw new Error('会话正在处理，请在回复结束后修改权限。');
      const settings = nativePermissionUpdate(mode, resumed.cwd);
      mutationAttempted = true;
      await client.request('thread/settings/update', { threadId, ...settings });
    });
    const permissions = await withNativeClient(async client => {
      const resumed = await client.resumeThread({ threadId });
      const saved = describeNativePermissions(resumed, 'saved');
      if (saved?.mode !== mode) throw new Error('原生权限读回与所选模式不一致');
      return saved;
    });
    return permissions;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (!mutationAttempted && /active writer/i.test(message)) throw new Error('permission_writer_busy');
    if (mutationAttempted) throw new Error('permission_save_unconfirmed:电脑已接收权限请求，但尚未完成读回确认。请刷新查看当前权限。');
    throw error;
  }
}
