import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { cookies } from 'next/headers';
import { getWebAuthConfig, isAuthenticatedCookie } from './auth';
import { getWebPaths } from './runtime';

const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };

/** Uses existing owner/device sessions; no shared update credentials are embedded in the APK. */
export async function webApkUpdateResponse(request: Request, kind: 'manifest' | 'apk'): Promise<Response> {
  const jar = await cookies();
  if (!await isAuthenticatedCookie(jar.get(getWebAuthConfig().cookieName)?.value)) {
    return Response.json({ error: 'Unauthorized' }, { status: 401, headers });
  }
  const root = path.join(getWebPaths().runtimeDir, 'web-apk-updates-v1');
  try {
    if (kind === 'manifest') {
      const raw = fs.readFileSync(path.join(root, 'latest.json'), 'utf8');
      if (Buffer.byteLength(raw) > 32768) throw new Error('Manifest too large');
      const release = JSON.parse(raw);
      if (release.schemaVersion !== 1 || release.packageName !== 'com.codexbridge.websocks'
        || !Number.isSafeInteger(release.versionCode) || release.versionCode < 1 || release.versionCode > 2147483647
        || typeof release.version !== 'string' || !/^\d+\.\d+\.\d+$/u.test(release.version)
        || typeof release.sha256 !== 'string' || !/^[a-f0-9]{64}$/u.test(release.sha256)
        || !Number.isSafeInteger(release.size) || release.size < 1 || release.size > 150 * 1024 * 1024
        || typeof release.notes !== 'string' || release.notes.length > 2000) throw new Error('Invalid release');
      return Response.json({ schemaVersion: 1, packageName: release.packageName, versionCode: release.versionCode,
        version: release.version, sha256: release.sha256, size: release.size, notes: release.notes }, { headers });
    }
    // Digest-addressed files remain available if the manifest changes during a download.
    const digest = new URL(request.url).searchParams.get('sha256');
    if (!digest || !/^[a-f0-9]{64}$/u.test(digest)) return new Response(null, { status: 400, headers });
    const file = path.join(root, `${digest}.apk`);
    if (!fs.existsSync(file)) return new Response(null, { status: 404, headers });
    const stat = fs.statSync(file);
    if (!stat.isFile() || stat.size < 1 || stat.size > 150 * 1024 * 1024) throw new Error('Invalid APK');
    return new Response(Readable.toWeb(fs.createReadStream(file)) as ReadableStream<Uint8Array>, {
      headers: { ...headers, 'Content-Type': 'application/vnd.android.package-archive', 'Content-Length': String(stat.size),
        'Content-Disposition': 'attachment; filename="codex2m-web-update.apk"' },
    });
  } catch {
    return Response.json({ error: 'Update unavailable' }, { status: 503, headers });
  }
}
