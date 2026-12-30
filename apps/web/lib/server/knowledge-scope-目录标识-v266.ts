import { createHmac } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { hostname } from 'node:os';
import path from 'node:path';
import { cookies } from 'next/headers';
import { getWebAuthConfig } from './auth';
import { getWebPaths } from './runtime';

// Both the page and list API have passed proxy authentication. Only this opaque
// partition ID can reach the browser, never the HttpOnly cookie or root path.
export async function libraryScope(scannedRoot?: string): Promise<string> {
  const session = (await cookies()).get(getWebAuthConfig().cookieName)?.value;
  if (!session) return '';
  try {
    const file = path.join(getWebPaths().runtimeDir, 'user-knowledge-base.json');
    const config = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
    if (typeof config.path !== 'string' || !path.isAbsolute(config.path)) return '';
    const root = path.resolve(config.path);
    if ((scannedRoot && root !== scannedRoot) || !statSync(root).isDirectory()) return '';
    return createHmac('sha256', session)
      .update(JSON.stringify(['knowledge-index-v266', hostname(), root, config.updatedAt]))
      .digest('base64url');
  } catch {
    return '';
  }
}
