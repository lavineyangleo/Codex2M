import { NextResponse } from 'next/server';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import { listWebCodexThreads } from '@/lib/server/queries';
import { readDesktopState } from '@/lib/server/desktop-桌面状态-v1';
import { readProjectActivity } from '@/lib/server/project-activity-项目运行-v56';
import { directoryVersion } from '@/lib/server/directory-目录版本-v265';
import { getReplyRunManager } from '@/server/reply-run-manager';

const compress = promisify(gzip);

export async function GET(request: Request) {
  const desktop = readDesktopState();
  if (!desktop) return NextResponse.json({ error: '电脑项目列表暂不可读，请重试。' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  const data = await listWebCodexThreads(desktop);
  const projectActivity = await readProjectActivity(data, getReplyRunManager().getActiveThreadIds(), new URL(request.url).searchParams.get('refresh') === '1');
  const version = directoryVersion(data, desktop.projects);
  const directory = request.headers.get('x-codex2m-directory') === version
    ? { unchanged: true }
    : { data, projects: desktop.projects };
  const json = JSON.stringify({ ...directory, version, pinnedItems: desktop.pinnedItems, projectActivity });
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Vary': 'Accept-Encoding, X-Codex2M-Directory',
  });
  const encodings = request.headers.get('accept-encoding') ?? '';
  if (json.length > 8192 && encodings.split(',').some(value => /^gzip(?:\s*;\s*q=1(?:\.0{0,3})?)?$/i.test(value.trim()))) {
    const bytes = await compress(json, { level: 1 });
    headers.set('Content-Encoding', 'gzip');
    headers.set('Content-Length', String(bytes.byteLength));
    return new Response(new Uint8Array(bytes), { headers });
  }
  return new Response(json, { headers });
}
