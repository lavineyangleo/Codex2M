import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import data from './journal-source-评级来源-v275';
import type { ArticleContext } from './journal-field-文章学科-v202';
import { articleJournalRatings } from './journal-grades-期刊标注-v201';
import { getWebPaths } from './runtime';

type Ratings = ReturnType<typeof articleJournalRatings>;
const cacheFile = path.join(getWebPaths().runtimeDir, 'knowledge-journal-ratings-v266.json');
const maxEntries = 8192;
const rules = createHash('sha256').update('grades-v201:fields-v202:').update(JSON.stringify(data)).digest();
let snapshot: Map<string, Ratings>;

function readSnapshot() {
  const entries = new Map<string, Ratings>();
  try {
    if (fs.statSync(cacheFile).size > 8 * 1024 * 1024) return entries;
    const saved = JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
    for (const [key, ratings] of Object.entries(saved)) {
      if (entries.size >= maxEntries) break;
      if (/^[\w-]{43}$/.test(key) && Array.isArray(ratings) && ratings.length <= 2 &&
        ratings.every(r => typeof r?.journal === 'string' && typeof r.field === 'string' &&
          typeof r.grade === 'string' && Object.keys(r).length === 3)) entries.set(key, ratings);
    }
  } catch { /* A missing or corrupt snapshot is a cold start. */ }
  return entries;
}

// Keep the previous scan intact until the new scan is complete, even at capacity.
export function journalScan() {
  const previous = snapshot ??= readSnapshot();
  const current = new Map<string, Ratings>();

  function ratings(file: string, size: number, meta: ArticleContext | null): Ratings {
    if (!data.journals.length || !/\.(md|markdown)$/i.test(file) || size > 20 * 1024 * 1024) return [];
    const source = fs.readFileSync(file);
    const context = { title: meta?.title, subtitle: meta?.subtitle, tags: meta?.tags };
    const key = createHash('sha256').update(rules).update(JSON.stringify(context)).update('\0').update(source).digest('base64url');
    const result = current.get(key) ?? previous.get(key) ?? articleJournalRatings(source.toString('utf8'), context);
    if (current.size < maxEntries && result.every(r => r.journal.length <= 1024)) current.set(key, result);
    return result;
  }

  function save() {
    if (current.size === previous.size && [...current.keys()].every(key => previous.has(key))) return;
    snapshot = current;
    const temp = cacheFile + '.' + randomUUID() + '.tmp';
    try {
      fs.writeFileSync(temp, JSON.stringify(Object.fromEntries(current)), { flag: 'wx', mode: 0o600 });
      fs.renameSync(temp, cacheFile);
    } catch {
      // The in-memory snapshot remains usable when runtime storage is read-only.
      try { fs.unlinkSync(temp); } catch {}
    }
  }

  return { ratings, save };
}
