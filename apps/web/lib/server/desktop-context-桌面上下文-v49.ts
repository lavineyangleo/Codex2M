import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { resolveCodexHome } from '../../../../src/providers/codex/auth_state';
import { readDesktopState } from './desktop-桌面状态-v1';
import { getWebPaths } from './runtime';
import { savedSandboxName } from '../permission-policy-权限规则-v55';

export function readNativeThreadContext(threadId: string) {
  if (!/^[\w-]{1,100}$/.test(threadId)) return null;
  const home = resolveCodexHome();
  let db: DatabaseSync | undefined;
  try {
    const name = fs.readdirSync(home).filter(n => /^state_\d+\.sqlite$/.test(n))
      .sort((a, b) => Number(b.match(/\d+/)?.[0]) - Number(a.match(/\d+/)?.[0]))[0];
    if (!name) return null;
    db = new DatabaseSync(path.join(home, name), { readOnly: true });
    const row = db.prepare('SELECT cwd, approval_mode, sandbox_policy FROM threads WHERE id = ?').get(threadId) as
      { cwd: string; approval_mode: string; sandbox_policy: string } | undefined;
    if (!row) return null;
    const policy = JSON.parse(row.sandbox_policy);
    const sandbox = savedSandboxName(policy, row.cwd);
    const mode = row.approval_mode === 'never' && sandbox === 'danger-full-access' ? 'full-access'
      : ['on-request', 'untrusted'].includes(row.approval_mode) && ['workspace-write', 'read-only'].includes(sandbox) ? 'default-permissions' : 'custom';
    const cwd = row.cwd.startsWith('\\\\?\\') && row.cwd[5] === ':' ? row.cwd.slice(4) : row.cwd;
    return { cwd, mode, approval: row.approval_mode, sandbox,
      label: mode === 'full-access' ? '完全访问' : mode === 'default-permissions' ? '请求批准' : '自定义权限' };
  } catch { return null; } finally { db?.close(); }
}

export function resolveUploadWorkspace(threadId: string | null, cwd: string | null) {
  if (threadId) {
    const context = readNativeThreadContext(threadId);
    if (!context?.cwd) throw new Error('当前会话工作区不可用');
    return fs.realpathSync.native(context.cwd);
  }
  if (!cwd) return fs.realpathSync.native(getWebPaths().repoRoot);
  const allowed = readDesktopState()?.projects.some(p => p.cwd && path.resolve(p.cwd).toLowerCase() === path.resolve(cwd).toLowerCase());
  if (!allowed) throw new Error('请先选择电脑上的项目');
  return fs.realpathSync.native(cwd);
}
