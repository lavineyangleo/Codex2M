import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { resolveCodexHome } from '../../../../src/providers/codex/auth_state';
import { readRuntimeJson } from './runtime';

function normalizedPath(value: string) {
  const absolute = path.resolve(value.replace(/^\\\\\?\\/, '')).replace(/[\\/]+$/, '');
  return process.platform === 'win32' ? absolute.toLowerCase() : absolute;
}

/** Match the app-server project identity without modifying desktop-owned databases. */
export function findDesktopProjectId(cwd: string): string | null {
  const home = resolveCodexHome();
  let db: DatabaseSync | undefined;
  try {
    const file = fs.readdirSync(home).filter(name => /^state_\d+\.sqlite$/.test(name))
      .sort((a, b) => Number(b.match(/\d+/)?.[0]) - Number(a.match(/\d+/)?.[0]))[0];
    if (!file) return null;
    db = new DatabaseSync(path.join(home, file), { readOnly: true });
    const target = normalizedPath(cwd);
    const matches = (db.prepare('SELECT project_id, path FROM project_roots').all() as Array<{ project_id: string; path: string }>)
      .map(row => ({ ...row, root: normalizedPath(row.path) }))
      .filter(row => target === row.root || target.startsWith(row.root + path.sep))
      .sort((a, b) => b.root.length - a.root.length);
    const nearest = matches.filter(row => row.root.length === matches[0]?.root.length);
    return new Set(nearest.map(row => row.project_id)).size === 1 ? nearest[0].project_id : null;
  } catch { return null; }
  finally { db?.close(); }
}

/** Only explicit repair mappings are followed; never silently replace a conversation. */
export function resolveWebThreadId(threadId: string) {
  const redirects = readRuntimeJson<Record<string, string>>('web-thread-redirects-v1.json', {});
  return redirects[threadId] || threadId;
}
