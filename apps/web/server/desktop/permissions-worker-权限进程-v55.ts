import { spawn } from 'node:child_process';
import path from 'node:path';
import { getWebPaths } from '../../lib/server/runtime';
import type { describeNativePermissions } from '../../lib/permission-policy-权限规则-v55';

export function saveInactivePermissions(threadId: string, mode: string): Promise<NonNullable<ReturnType<typeof describeNativePermissions>>> {
  return new Promise((resolve, reject) => {
    const { repoRoot, stateDir } = getWebPaths();
    const child = spawn(process.execPath, ['--import', 'tsx', path.join(process.cwd(), 'server/save-thread-permissions-保存权限-v55.ts')], {
      cwd: process.cwd(), env: process.env, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'],
    });
    let output = '', errorOutput = '', settled = false;
    const finish = (error?: Error, data?: any) => {
      if (settled) return;
      settled = true; clearTimeout(timer);
      error ? reject(error) : resolve(data);
    };
    const timer = setTimeout(() => {
      child.kill(); finish(new Error('权限保存确认超时，请刷新查看当前权限，不要连续点击。'));
    }, 90000);
    child.stdout.setEncoding('utf8'); child.stderr.setEncoding('utf8');
    child.stdout.on('data', data => { output += data; });
    child.stderr.on('data', data => { errorOutput = (errorOutput + data).slice(-4096); });
    child.on('error', error => finish(error));
    child.on('close', code => {
      try {
        const data = JSON.parse(output.trim());
        if (code !== 0 || !data.ok || !data.permissions) return finish(new Error(data.error || '原生权限保存未完成'));
        finish(undefined, data.permissions);
      } catch { console.warn('Permission worker exited:', code, errorOutput); finish(new Error('原生权限保存未返回可确认的结果')); }
    });
    child.stdin.on('error', error => finish(error));
    child.stdin.end(JSON.stringify({ threadId, mode, repoRoot, stateDir }));
  });
}
