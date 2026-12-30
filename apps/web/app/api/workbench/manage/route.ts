import { spawn } from 'node:child_process';
import path from 'node:path';
import { NextResponse } from 'next/server';
import { getWebPaths, clearRuntimeJsonCache } from '@/lib/server/runtime';
import { clearWebQueryCaches } from '@/lib/server/queries';

export const dynamic = 'force-dynamic';
export async function POST(request: Request) {
  const origin = request.headers.get('origin');
  if (request.headers.get('sec-fetch-site') === 'cross-site' || (origin && new URL(origin).host !== request.headers.get('host'))) return NextResponse.json({ error: '请求来源无效' }, { status: 403 });
  const raw = await request.text();
  if (raw.length > 8192) return NextResponse.json({ error: '请求过大' }, { status: 413 });
  let input: Record<string, unknown>;
  try { input = JSON.parse(raw); if (!input || Array.isArray(input)) throw new Error(); } catch { return NextResponse.json({ error: '请求无效' }, { status: 400 }); }
  if (input.action === 'thread-move') return NextResponse.json({ ok: false, error: '移动功能已取消，会话归属未更改' }, { status: 410 });
  try {
    const result = await new Promise<any>((resolve, reject) => {
      const child = spawn(process.execPath, ['--import', 'tsx', path.join(process.cwd(), 'server/sidebar-actions-电脑管理-v51.ts')], { cwd: process.cwd(), env: process.env, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
      let output = ''; let settled = false;
      const timer = setTimeout(() => { settled = true; child.kill(); reject(new Error('电脑响应超时，请刷新列表确认操作结果后再重试')); }, input.action === 'thread-fork' ? 180000 : 65000);
      child.stdout.setEncoding('utf8');
      child.stdout.on('data', chunk => { output += chunk; if (output.length > 1024 * 1024) child.kill(); });
      child.stderr.resume();
      child.on('error', error => { clearTimeout(timer); reject(error); });
      child.on('close', () => { clearTimeout(timer); if (settled) return; try { resolve(JSON.parse(output)); } catch { reject(new Error('电脑管理服务暂不可用')); } });
      child.stdin.end(JSON.stringify({ ...input, ...getWebPaths() }));
    });
    clearWebQueryCaches(); clearRuntimeJsonCache();
    return NextResponse.json(result, { status: result.ok ? 200 : 409 });
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : '电脑同步失败' }, { status: 503 }); }
}
