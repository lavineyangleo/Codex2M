import fs from 'node:fs';
import path from 'node:path';

type Grade = { field: string; subject: string; grade: string };
type Journal = { name: string; ratings: Grade[] };
type Source = { journals: Journal[] };

function isRating(value: unknown): value is Grade {
  if (!value || typeof value !== 'object') return false;
  const r = value as Partial<Grade>;
  return [r.field, r.grade, r.subject].every(v => typeof v === 'string' && v.trim().length > 0);
}

// Optional, operator-owned data. Never import a machine-specific dataset into the client bundle.
function loadRatings(): Source {
  const file = process.env.CODEX2M_JOURNAL_FILE?.trim();
  if (!file) return { journals: [] };
  try {
    if (!path.isAbsolute(file) || fs.statSync(file).size > 16 * 1024 * 1024) throw Error();
    const data: Source = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
    if (!Array.isArray(data?.journals) || !data.journals.every(j =>
      typeof j?.name === 'string' && j.name.trim() && Array.isArray(j.ratings) && j.ratings.every(isRating)
    )) throw Error();
    return data;
  } catch {
    console.warn('CODEX2M_JOURNAL_FILE: 无法载入期刊评级文件，已停用评级。');
    return { journals: [] };
  }
}

export default loadRatings();
