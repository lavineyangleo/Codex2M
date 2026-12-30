import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execute = promisify(execFile);
async function git(cwd: string, args: string[]) {
  const result = await execute('git', ['-C', cwd, ...args], { windowsHide: true, timeout: 45000, maxBuffer: 1024 * 1024 });
  return result.stdout.trim();
}
export type ForkWorkspace = { root: string; directory: string; cwd: string; branch: string; commit: string };

export async function planForkWorkspace(cwd: string, stateDir: string, requestId: string): Promise<ForkWorkspace> {
  let root: string, commit: string;
  try {
    root = await git(cwd, ['rev-parse', '--show-toplevel']);
    commit = await git(cwd, ['rev-parse', '--verify', 'HEAD']);
  } catch { throw new Error('这个对话的目录不是已有提交的 Git 仓库，请选择“分出对话”'); }
  root = fs.realpathSync.native(root);
  const relative = path.relative(root, fs.realpathSync.native(cwd));
  if (relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) throw new Error('对话目录不在 Git 工作区内');
  const directory = path.resolve(stateDir, 'worktrees-v226', requestId);
  return { root, directory, cwd: path.join(directory, relative), branch: `codex2m/fork-${requestId}`, commit };
}

/** Reuse only our registered worktree on retry; never reset or delete user files. */
export async function prepareForkWorkspace(workspace: ForkWorkspace) {
  const list = await git(workspace.root, ['worktree', 'list', '--porcelain']);
  const normalize = (p: string) => path.resolve(p).toLowerCase();
  const registered = list.split(/\r?\n\r?\n/).some(block => {
    const directory = block.split(/\r?\n/).find(line => line.startsWith('worktree '))?.slice(9);
    return directory && normalize(directory) === normalize(workspace.directory);
  });
  if (!registered) {
    if (fs.existsSync(workspace.directory)) throw new Error('工作区目录已存在但未登记，请检查电脑后重试');
    fs.mkdirSync(path.dirname(workspace.directory), { recursive: true });
    try { await git(workspace.root, ['worktree', 'add', '-b', workspace.branch, workspace.directory, workspace.commit]); }
    catch { throw new Error('Git 工作区创建尚未完成，请稍后重试；已有文件已保留'); }
  }
  const branch = await git(workspace.directory, ['symbolic-ref', '--short', 'HEAD']);
  const originalCommon = await git(workspace.root, ['rev-parse', '--path-format=absolute', '--git-common-dir']);
  const forkCommon = await git(workspace.directory, ['rev-parse', '--path-format=absolute', '--git-common-dir']);
  if (branch !== workspace.branch || normalize(originalCommon) !== normalize(forkCommon)) throw new Error('工作区与源仓库关系不符，已停止分支');
  if (!fs.existsSync(workspace.cwd)) throw new Error('对话子目录未包含在已提交的版本中，请先提交该目录后重试');
}
