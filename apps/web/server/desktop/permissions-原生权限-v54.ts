import { DesktopFollower } from './native-follower-桌面会话-v54';
import { SharedDesktopClient, sharedDesktopConfiguration } from './shared-client-共享会话-v229';
import { readNativeThreadContext } from '../../lib/server/desktop-context-桌面上下文-v49';
import { describeNativePermissions, nativePermissionUpdate } from '../../lib/permission-policy-权限规则-v55';
import { saveInactivePermissions } from './permissions-worker-权限进程-v55';

export function permissionFromSnapshot(snapshot: any) {
  return describeNativePermissions(snapshot?.latestThreadSettings ?? snapshot?.currentPermissions);
}

export async function readLivePermissions(threadId: string) {
  return (await readLiveDesktopState(threadId)).permissions;
}

export async function readLiveDesktopState(threadId: string) {
  let desktop: DesktopFollower | undefined;
  let reader: SharedDesktopClient | undefined;
  try {
    const shared = sharedDesktopConfiguration();
    if (shared) {
      // The device heartbeat must not call thread/resume or claim a dormant thread.
      reader = await SharedDesktopClient.connect(shared.url, 1800);
      const { thread } = await reader.rpc('thread/read', { threadId, includeTurns: false }, false, 2500);
      if (thread?.id !== threadId) throw new Error('thread_unavailable');
      const saved = readNativeThreadContext(threadId);
      return {
        permissions: saved ? { mode: saved.mode, label: saved.label, approval: saved.approval,
          sandbox: saved.sandbox, synced: false, source: 'saved' as const } : null,
        model: typeof thread.model === 'string' ? thread.model : null,
        reasoningEffort: typeof thread.reasoningEffort === 'string' ? thread.reasoningEffort : null,
        connected: true,
      };
    }
    desktop = await DesktopFollower.connect();
    if (await desktop.follow(threadId)) {
      const snapshot = await desktop.readSnapshot(threadId);
      const settings = snapshot?.latestThreadSettings ?? snapshot?.currentPermissions;
      return { permissions: permissionFromSnapshot(snapshot), model: typeof settings?.model === 'string' ? settings.model : null,
        reasoningEffort: settings?.reasoningEffort ?? settings?.effort ?? null, connected: true };
    }
  } catch { /* Disk state is displayed explicitly as last saved, never as live confirmation. */ }
  finally { reader?.close(); desktop?.close(); }
  const saved = readNativeThreadContext(threadId);
  return { permissions: saved ? { mode: saved.mode, label: saved.label, approval: saved.approval, sandbox: saved.sandbox, synced: false, source: 'last-known' as const } : null, model: null, reasoningEffort: null, connected: false };
}

async function updateOwnedPermissions(threadId: string, mode: string) {
  let desktop: DesktopFollower;
  try { desktop = await DesktopFollower.connect(); }
  catch (error) { if (error instanceof Error && error.message === 'desktop_unavailable') return null; throw error; }
  try {
    if (!await desktop.follow(threadId)) return null;
    const state = desktop.snapshot(threadId);
    if (state.threadRuntimeStatus?.type === 'active') throw new Error('电脑正在处理此聊天，请在回复结束后修改权限。');
    if (permissionFromSnapshot(state)?.mode === mode) return permissionFromSnapshot(state)!;
    await desktop.updateSettings(threadId, nativePermissionUpdate(mode, state.cwd));
    await desktop.waitFor(() => permissionFromSnapshot(desktop!.snapshot(threadId))?.mode === mode, 5000);
    return permissionFromSnapshot(desktop.snapshot(threadId))!;
  } finally { desktop.close(); }
}

const updating = new Set<string>();
export async function updateLivePermissions(threadId: string, mode: string) {
  if (!['default-permissions', 'full-access'].includes(mode)) throw new Error('请选择请求批准或完全访问。');
  if (updating.has(threadId)) throw new Error('此聊天的权限正在保存，请稍候。');
  updating.add(threadId);
  try {
    const live = await updateOwnedPermissions(threadId, mode);
    if (live) return live;
    try { return await saveInactivePermissions(threadId, mode); }
    catch (error) {
      if (error instanceof Error && error.message === 'permission_writer_busy') {
        // Ownership can change between discovery and resume. This retry is only
        // allowed when no settings mutation was attempted by the worker.
        const owned = await updateOwnedPermissions(threadId, mode);
        if (owned) return owned;
        throw new Error('会话正在由电脑处理，请稍后再修改权限。');
      }
      throw error;
    }
  } finally { updating.delete(threadId); }
}
