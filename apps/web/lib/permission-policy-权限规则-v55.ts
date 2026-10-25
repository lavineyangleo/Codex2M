export type PermissionSource = 'live' | 'saved' | 'last-known';

/** Read the installed native server's persisted managed policy without changing it. */
export function savedSandboxName(policy: any, cwd: string) {
  const legacy = ({ disabled: 'danger-full-access', dangerFullAccess: 'danger-full-access', workspaceWrite: 'workspace-write', readOnly: 'read-only' } as Record<string, string>)[policy.type];
  if (legacy) return legacy;
  if (policy.type !== 'managed' || policy.file_system?.type !== 'restricted' || policy.network !== 'restricted') return policy.type;
  const entries: any[] = Array.isArray(policy.file_system.entries) ? policy.file_system.entries : [];
  const rootRead = entries.some(entry => entry.access === 'read' && entry.path?.type === 'special' && entry.path.value?.kind === 'root');
  if (!rootRead || entries.some(entry => !['read', 'write', 'none'].includes(entry.access))) return policy.type;
  const writes = entries.filter(entry => entry.access === 'write');
  if (!writes.length) return 'read-only';
  const normalize = (value: string) => value.replace(/^\\\\\?\\/, '').replace(/\\/g, '/').replace(/\/{2,}/g, '/').replace(/\/$/, '').toLowerCase();
  const workspaceWrite = (entry: any) => entry.path?.type === 'path' && typeof entry.path.path === 'string' && normalize(entry.path.path) === normalize(cwd);
  if (writes.some(workspaceWrite) && writes.every(entry => workspaceWrite(entry) || entry.path?.type === 'special' && ['slash_tmp', 'tmpdir'].includes(entry.path.value?.kind))) return 'workspace-write';
  return policy.type;
}
export function describeNativePermissions(settings: any, source: PermissionSource = 'live') {
  const sandbox = (settings?.sandboxPolicy ?? settings?.sandbox)?.type;
  if (!sandbox) return null;
  const approval = settings.approvalPolicy;
  const mode = sandbox === 'dangerFullAccess' && approval === 'never' ? 'full-access'
    : sandbox === 'workspaceWrite' && approval === 'on-request' && settings.approvalsReviewer !== 'auto_review' ? 'default-permissions'
    : settings.approvalsReviewer === 'auto_review' ? 'auto-review' : 'custom';
  return { mode, label: ({ 'full-access': '完全访问', 'default-permissions': '请求批准', 'auto-review': '自动审批', custom: '自定义权限' })[mode],
    approval: typeof approval === 'string' ? approval : 'granular', sandbox, synced: source === 'live', source };
}

export function nativePermissionUpdate(mode: string, cwd: string) {
  if (!['default-permissions', 'full-access'].includes(mode)) throw new Error('请选择请求批准或完全访问。');
  if (!cwd) throw new Error('电脑未返回此会话的工作目录，权限未更改。');
  return { approvalPolicy: mode === 'full-access' ? 'never' : 'on-request', approvalsReviewer: 'user',
    sandboxPolicy: mode === 'full-access' ? { type: 'dangerFullAccess' } : {
      type: 'workspaceWrite', writableRoots: [cwd], networkAccess: false, excludeTmpdirEnvVar: false, excludeSlashTmp: false,
    } };
}
