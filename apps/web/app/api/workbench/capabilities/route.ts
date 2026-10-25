import { spawn } from 'node:child_process';
import path from 'node:path';
import { getWebPaths } from '@/lib/server/runtime';
import { resolveUploadWorkspace } from '@/lib/server/desktop-context-桌面上下文-v49';
export const dynamic = 'force-dynamic';
const cache = new Map<string, { time: number; data: unknown }>();
export async function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  const kind = query.get('kind') || 'skills';
  if (!['skills', 'plugins', 'scheduled'].includes(kind)) return Response.json({ error: 'invalid_kind' }, { status: 400 });
  try {
    const cwd = resolveUploadWorkspace(query.get('threadId'), query.get('cwd'));
    const key = kind + ':' + cwd;
    const previous = cache.get(key);
    if (previous && Date.now() - previous.time < 30000) return Response.json(previous.data);
    const data = await new Promise<unknown>((resolve, reject) => {
      const child = spawn(process.execPath, ['--import', 'tsx', path.join(process.cwd(), 'server/read-workbench-真实能力-v49.ts')],
        { cwd: process.cwd(), env: process.env, windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
      let output = '';
      const timer = setTimeout(() => { child.kill(); reject(new Error('timeout')); }, 20000);
      child.stdout.setEncoding('utf8'); child.stdout.on('data', c => { output += c; if (output.length > 2_000_000) child.kill(); });
      child.on('error', e => { clearTimeout(timer); reject(e); });
      child.on('close', code => { clearTimeout(timer); try { if (code !== 0) throw new Error('unavailable'); resolve(JSON.parse(output)); } catch (e) { reject(e); } });
      child.stdin.end(JSON.stringify({ ...getWebPaths(), cwd, kind }));
    });
    if (cache.size > 100) cache.clear();
    cache.set(key, { time: Date.now(), data });
    return Response.json(data, { headers: { 'Cache-Control': 'no-store' } });
  } catch { return Response.json({ error: '暂时无法读取电脑端数据，请重试' }, { status: 503 }); }
}
