import { spawn } from 'node:child_process';
import path from 'node:path';
import { NextResponse } from 'next/server';
import { getWebPaths } from '@/lib/server/runtime';
import { clearWebQueryCaches } from '@/lib/server/queries';
import { validateThreadTitle } from '@/lib/thread-title-命名规则-v1';

export async function POST(request: Request, context: { params: Promise<{ threadId: string }> }) {
  const { threadId } = await context.params;
  const payload = await request.json().catch(() => null) as { mode?: unknown; title?: unknown } | null;
  if (!/^[a-f0-9-]{36}$/iu.test(threadId) || !['manual', 'auto', 'ensure'].includes(String(payload?.mode))) {
    return NextResponse.json({ ok: false, error: '命名请求无效。' }, { status: 400 });
  }
  let title: string | undefined;
  try { if (payload?.mode === 'manual') title = validateThreadTitle(payload.title); }
  catch (error) { return NextResponse.json({ ok: false, error: (error as Error).message }, { status: 400 }); }
  const { repoRoot, stateDir } = getWebPaths();
  try {
    const result = await new Promise<{ ok: boolean; title?: string; error?: string }>((resolve, reject) => {
      const child = spawn(process.execPath, ['--import', 'tsx', path.join(repoRoot, 'apps/web/server/rename-codex-thread-标题更新-v1.ts')], {
        cwd: path.join(repoRoot, 'apps/web'), env: process.env, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'],
      });
      let output = '', errors = '';
      const timeout = setTimeout(() => { child.kill(); reject(new Error('title_timeout')); }, 60000);
      child.stdout.setEncoding('utf8'); child.stderr.setEncoding('utf8');
      child.stdout.on('data', chunk => { output = (output + chunk).slice(-65536); });
      child.stderr.on('data', chunk => { errors = (errors + chunk).slice(-65536); });
      child.on('error', error => { clearTimeout(timeout); reject(error); });
      child.on('close', code => {
        clearTimeout(timeout);
        if (code !== 0 && errors) console.error('Codex title worker:', errors.trim());
        try { resolve(JSON.parse(output.trim())); } catch { reject(new Error('title_worker_failed')); }
      });
      child.stdin.on('error', () => { /* The exit handler reports worker startup failures. */ });
      child.stdin.end(JSON.stringify({ repoRoot, stateDir, threadId, mode: payload!.mode, title }));
    });
    clearWebQueryCaches();
    return NextResponse.json(result, { status: result.ok ? 200 : 502 });
  } catch (error) {
    console.error('Codex title update failed:', error);
    return NextResponse.json({ ok: false, error: '名称未能同步到本机 Codex，请稍后重试。' }, { status: 502 });
  }
}
