import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

// Read the desktop's current store. Once migrated, stale JSON is not a fallback
// for a locked or damaged database: report the failure instead of stale success.
export function readDesktopSettings(home: string): { state: Record<string, any>; sqlite: boolean } {
  const database = path.join(home, '.codex-global-state.sqlite');
  if (!fs.existsSync(database)) {
    return { state: JSON.parse(fs.readFileSync(path.join(home, '.codex-global-state.json'), 'utf8')), sqlite: false };
  }
  const db = new DatabaseSync(database, { readOnly: true });
  try {
    const rows = db.prepare('SELECT scope, key, value FROM settings').all() as Array<{ scope: string; key: string; value: string }>;
    const state: Record<string, any> = {};
    const atoms: Record<string, any> = {};
    for (const row of rows) {
      if (row.scope === 'global') state[row.key] = JSON.parse(row.value);
      if (row.scope === 'atom') atoms[row.key] = JSON.parse(row.value);
    }
    const owner = state['electron-renderer-content-owner'];
    if (typeof owner === 'string') {
      for (const row of rows) if (row.scope === `electron-owner-atoms:${owner}`) atoms[row.key] = JSON.parse(row.value);
    }
    state['electron-persisted-atom-state'] = { ...state['electron-persisted-atom-state'], ...atoms };
    return { state, sqlite: true };
  } finally { db.close(); }
}
