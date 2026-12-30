import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

type WebPaths = {
  repoRoot: string;
  stateDir: string;
  runtimeDir: string;
};

type CacheEntry = {
  expiresAt: number;
  value: unknown;
};

const currentDir = process.cwd();
const repoRoot = process.env.CODEX2M_PROJECT_ROOT
  ? path.resolve(process.env.CODEX2M_PROJECT_ROOT)
  : currentDir.endsWith(path.join('apps', 'web')) ? path.resolve(currentDir, '../..') : currentDir;
// Resolve the running user's state here, without tracing the builder's home directory.
const userHome = process.platform === 'win32' ? process.env.USERPROFILE : process.env.HOME;
const stateDir = path.resolve(
  process.env.CODEXBRIDGE_WEB_STATE_DIR ?? process.env.CODEXBRIDGE_STATE_DIR ?? path.join(userHome || os.userInfo().homedir, '.codexbridge'),
);
const runtimeDir = path.join(stateDir, 'runtime');
const CACHE_TTL_MS = 3_000;
const runtimeJsonCache = new Map<string, CacheEntry>();

export function getWebPaths(): WebPaths {
  return {
    repoRoot,
    stateDir,
    runtimeDir,
  };
}

export function readRuntimeJson<T>(filename: string, fallback: T): T {
  const now = Date.now();
  const cached = runtimeJsonCache.get(filename);
  if (cached && cached.expiresAt > now) {
    return cached.value as T;
  }

  const filePath = path.join(runtimeDir, filename);
  if (!fs.existsSync(filePath)) {
    runtimeJsonCache.set(filename, {
      expiresAt: now + CACHE_TTL_MS,
      value: fallback,
    });
    return fallback;
  }
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw) as T;
    runtimeJsonCache.set(filename, {
      expiresAt: now + CACHE_TTL_MS,
      value: parsed,
    });
    return parsed;
  } catch {
    runtimeJsonCache.set(filename, {
      expiresAt: now + CACHE_TTL_MS,
      value: fallback,
    });
    return fallback;
  }
}

export function clearRuntimeJsonCache(filename?: string) {
  if (filename) {
    runtimeJsonCache.delete(filename);
    return;
  }
  runtimeJsonCache.clear();
}
