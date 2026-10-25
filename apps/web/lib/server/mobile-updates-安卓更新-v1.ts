import fs from 'node:fs';
import path from 'node:path';
import { createHash, timingSafeEqual } from 'node:crypto';
import { Readable } from 'node:stream';
import { getWebPaths } from './runtime';

const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
export function mobileUpdateResponse(request: Request, kind: 'manifest' | 'apk', runtimeDir = getWebPaths().runtimeDir): Response {
  try {
    const root = path.join(runtimeDir, 'mobile-updates-v1');
    const config = JSON.parse(fs.readFileSync(path.join(root, 'access.json'), 'utf8'));
    const supplied = request.headers.get('authorization') ?? '';
    if (typeof config.token !== 'string' || !/^[a-f0-9]{64}$/.test(config.token)
      || !timingSafeEqual(createHash('sha256').update(supplied).digest(), createHash('sha256').update(`Bearer ${config.token}`).digest())) {
      return Response.json({ error: 'Unauthorized' }, { status: 401, headers });
    }
    const manifest = JSON.parse(fs.readFileSync(path.join(root, 'latest.json'), 'utf8'));
    if (manifest.schemaVersion !== 1 || manifest.packageName !== 'com.codexbridge.mobile'
      || !Number.isSafeInteger(manifest.versionCode) || !/^[a-f0-9]{64}$/.test(manifest.sha256)
      || !Number.isSafeInteger(manifest.size) || manifest.size < 1 || manifest.size > 150 * 1024 * 1024) throw new Error('Invalid release');
    if (kind === 'manifest') return Response.json(manifest, { headers });
    // Immutable digest names prevent a release change between manifest and download.
    const digest = new URL(request.url).searchParams.get('sha256');
    if (!digest || !/^[a-f0-9]{64}$/.test(digest)) return new Response(null, { status: 400, headers });
    const file = path.join(root, `${digest}.apk`);
    if (!fs.existsSync(file)) return new Response(null, { status: 404, headers });
    const stat = fs.statSync(file);
    return new Response(Readable.toWeb(fs.createReadStream(file)) as ReadableStream<Uint8Array>, {
      headers: { ...headers, 'Content-Type': 'application/vnd.android.package-archive', 'Content-Length': String(stat.size), 'Content-Disposition': 'attachment; filename="codex2m-update.apk"' },
    });
  } catch {
    return Response.json({ error: 'Update unavailable' }, { status: 503, headers });
  }
}
