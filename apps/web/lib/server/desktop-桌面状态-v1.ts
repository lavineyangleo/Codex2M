import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { resolveCodexHome } from '../../../../src/providers/codex/auth_state';
import { getWebPaths } from './runtime';

export type DesktopProject = { id: string; nativeId?: string; name: string; cwd: string | null; order: number; pinned: boolean };
type DesktopThread = {
  id: string; title: string; name: string | null; cwd: string; updated_at: number;
  updated_at_ms: number | null; archived: number; is_pinned: number;
  project_id: string | null; source: string; rollout_path: string;
};

// Desktop files are read-only. Never persist bridge metadata into these stores.
export function readDesktopState() {
  const home = resolveCodexHome();
  let state;
  try {
    state = JSON.parse(fs.readFileSync(path.join(home, '.codex-global-state.json'), 'utf8'));
  } catch { return null; }
  if (!state['local-projects']) return null;
  const atoms = state['electron-persisted-atom-state'] ?? {};
  const order: string[] = (atoms['unified-sidebar-project-order-v1'] ?? [])
    .filter((id: string) => id.startsWith('codex:project:')).map((id: string) => id.slice(14));
  if (!order.length) order.push(...(state['project-order'] ?? []));
  const pins: string[] = state['pinned-project-ids'] ?? [];
  let projects: DesktopProject[] = Object.values(state['local-projects']).map((p: any) => ({
    id: p.id, name: p.name, cwd: p.rootPaths?.[0] ?? null,
    order: pins.includes(p.id) ? pins.indexOf(p.id) : pins.length + (order.includes(p.id) ? order.indexOf(p.id) : order.length),
    pinned: pins.includes(p.id),
  })).sort((a, b) => a.order - b.order);
  const migration: Record<string, string> = state['app-server-project-id-by-legacy-project-id-by-host']?.[`local:${home}`] ?? {};
  const legacyIds = new Map(Object.entries(migration).map(([legacy, current]) => [current, legacy]));
  const assignments = state['thread-project-assignments'] ?? {};
  const managedMoves: Record<string, { previousAssignment: string; previousProjectless: boolean }> = {};
  const movesDirectory = path.join(getWebPaths().runtimeDir, 'desktop-project-moves-v51');
  if (fs.existsSync(movesDirectory)) for (const name of fs.readdirSync(movesDirectory).filter(n => /^[a-f0-9-]{36}\.json$/i.test(n))) {
    try { managedMoves[name.slice(0, -5)] = JSON.parse(fs.readFileSync(path.join(movesDirectory, name), 'utf8')); } catch { /* Interrupted metadata writes do not override desktop state. */ }
  }
  const projectless = new Set<string>(state['projectless-thread-ids'] ?? []);
  const threadPins: string[] = atoms['app-server-pinned-thread-order-v1'] ?? state['pinned-thread-ids'] ?? [];
  const threadOrders = state['sidebar-project-thread-orders'] ?? {};
  const manualThreads = atoms['flat-project-sidebar-preferences-v1']?.chatSortMode === 'manual';
  let db: DatabaseSync | undefined;
  try {
    const databases = fs.readdirSync(home).filter((name) => /^state_\d+\.sqlite$/.test(name))
      .sort((a, b) => Number(b.match(/\d+/)?.[0]) - Number(a.match(/\d+/)?.[0]));
    if (!databases.length) return null;
    db = new DatabaseSync(path.join(home, databases[0]), { readOnly: true });
    // Native app-server projects are authoritative after desktop migration. Legacy
    // JSON retains only sidebar preferences; it must not resurrect deleted projects.
    const nativeProjects = db.prepare('SELECT id, name, position FROM projects ORDER BY position').all() as Array<{ id: string; name: string; position: number }>;
    const roots = db.prepare('SELECT project_id, path FROM project_roots ORDER BY position').all() as Array<{ project_id: string; path: string }>;
    projects = nativeProjects.map(p => {
      const legacyId = legacyIds.get(p.id) ?? p.id;
      return { id: legacyId, nativeId: p.id, name: p.name, cwd: roots.find(r => r.project_id === p.id)?.path ?? null,
        pinned: pins.includes(legacyId) || pins.includes(p.id),
        order: pins.includes(legacyId) ? pins.indexOf(legacyId) : pins.length + (order.includes(legacyId) ? order.indexOf(legacyId) : p.position) };
    }).sort((a, b) => a.order - b.order);
    const threads = db.prepare(`SELECT id, title, name, cwd, updated_at, updated_at_ms,
      archived, is_pinned, project_id, source, rollout_path FROM threads`).all() as DesktopThread[];
    return {
      projects, threadPins, threads: threads.filter((t) => !t.source.includes('subagent')),
      projectIdFor(t: DesktopThread): string | null {
        const move = managedMoves[t.id];
        if (move && move.previousAssignment === JSON.stringify(assignments[t.id] ?? null) && move.previousProjectless === projectless.has(t.id)) {
          return t.project_id ? legacyIds.get(t.project_id) ?? t.project_id : null;
        }
        if (projectless.has(t.id)) return null;
        const explicit = assignments[t.id];
        if (explicit) return explicit.projectKind === 'local' ? explicit.projectId : null;
        return t.project_id ? legacyIds.get(t.project_id) ?? t.project_id : null;
      },
      threadOrder(id: string, projectId: string | null) {
        const ids: string[] = projectId ? threadOrders[projectId] ?? threadOrders[`codex:${projectId}`] ?? [] : [];
        return manualThreads && ids.includes(id) ? ids.indexOf(id) : undefined;
      },
    };
  } catch (error) {
    console.warn('Desktop sidebar state unavailable:', error instanceof Error ? error.message : String(error));
    return null;
  } finally { db?.close(); }
}
