import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { resolveUploadWorkspace } from './desktop-context-桌面上下文-v49';

export const MAX_UPLOAD_BODY = 101 * 1024 * 1024;
export async function saveWorkspaceAttachments(data: FormData) {
  const thread = data.get('threadId'); const cwd = data.get('cwd');
  const files = data.getAll('files').filter((f): f is File => f instanceof File);
  if (!files.length || files.length > 10 || files.some(f => f.size > 50 * 1024 * 1024) || files.reduce((n, f) => n + f.size, 0) > 100 * 1024 * 1024) {
    throw new Error('最多 10 个附件，单个 50 MB，总计 100 MB');
  }
  const root = resolveUploadWorkspace(typeof thread === 'string' ? thread : null, typeof cwd === 'string' ? cwd : null);
  const base = path.join(root, '.codex2m-attachments');
  await fs.mkdir(base, { recursive: true });
  const realBase = await fs.realpath(base);
  const relative = path.relative(root, realBase);
  if (relative.startsWith('..') || path.isAbsolute(relative)) throw new Error('附件目录不能指向工作区外');
  const folder = path.join(realBase, randomUUID());
  await fs.mkdir(folder);
  const saved: Array<{ name: string; size: number; path: string }> = [];
  try {
    for (const [index, file] of files.entries()) {
      const basename = path.win32.basename(file.name).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/[. ]+$/g, '').slice(-120) || 'attachment';
      const target = path.join(folder, `${index + 1}-${basename}`);
      await fs.writeFile(target, Buffer.from(await file.arrayBuffer()), { flag: 'wx' });
      saved.push({ name: file.name, size: file.size, path: target });
    }
    return saved;
  } catch (error) {
    // Only delete files created by this request, never recursively touch the workspace.
    await Promise.allSettled(saved.map(f => fs.unlink(f.path))); await fs.rmdir(folder).catch(() => {}); throw error;
  }
}
