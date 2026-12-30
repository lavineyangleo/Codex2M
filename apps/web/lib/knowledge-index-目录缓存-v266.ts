export type LibraryFile = {
  path: string;
  name: string;
  extension: string;
  size: number;
  addedAt?: string;
  updatedAt: string;
  folder?: string;
  snippet?: string;
  journalRatings?: Array<{ journal: string; field: string; grade: string }>;
  meta?: {
    title?: string;
    subtitle?: string;
    tags?: string[];
    tagWeights?: Record<string, number>;
    repeatCount?: number;
  } | null;
  papers?: Array<{
    id: string;
    title: string;
    file: boolean;
    citation?: string;
    missingFields?: string[];
    rating?: string;
  }>;
};

export type LibraryIndex = {
  scope: string;
  version: string;
  files: LibraryFile[];
  folders: string[];
};

const key = 'codex2m:library:v266';
const lifetime = 15 * 60_000;
const maxChars = 512 * 1024;
const opaque = /^[a-zA-Z0-9_-]{43}$/;

export function isLibraryIndex(data: any): data is LibraryIndex {
  return data && opaque.test(data.scope) && opaque.test(data.version)
    && Array.isArray(data.folders) && data.folders.every((f: unknown) => typeof f === 'string')
    && Array.isArray(data.files) && data.files.every((file: LibraryFile) =>
      typeof file?.path === 'string' && typeof file.name === 'string' && typeof file.extension === 'string'
      && typeof file.size === 'number' && (!file.meta?.tags || Array.isArray(file.meta.tags))
      && (!file.papers || Array.isArray(file.papers)) && (!file.journalRatings || Array.isArray(file.journalRatings)));
}

export function clearLibraryIndex() {
  try { localStorage.removeItem(key); } catch { /* Storage may be disabled in WebView. */ }
}

export function readLibraryIndex(scope: string): LibraryIndex | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const saved = raw.length <= maxChars && JSON.parse(raw);
    const age = Date.now() - saved.savedAt;
    if (age >= 0 && age < lifetime && saved.index?.scope === scope && isLibraryIndex(saved.index)) {
      return saved.index;
    }
  } catch { /* Ignore unreadable entries and get a fresh copy. */ }
  clearLibraryIndex();
  return null;
}

export function saveLibraryIndex(index: LibraryIndex) {
  try {
    const raw = JSON.stringify({ savedAt: Date.now(), index });
    if (raw.length <= maxChars) {
      localStorage.setItem(key, raw);
      return;
    }
  } catch { /* The in-memory result still works when over quota. */ }
  clearLibraryIndex();
}
