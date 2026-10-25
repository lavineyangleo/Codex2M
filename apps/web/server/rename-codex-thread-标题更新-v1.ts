import { stdin, stdout, stderr } from 'node:process';
import { createWebRuntime } from './runtime-运行初始化-v1';
import { updateNativeThreadTitle, type TitleMode } from './thread-title-原生命名-v1';

async function main() {
  stdin.setEncoding('utf8');
  let raw = '';
  for await (const chunk of stdin) raw += chunk;
  const payload = JSON.parse(raw) as { repoRoot: string; stateDir: string; threadId: string; mode: TitleMode; title?: unknown };
  if (!payload.repoRoot || !payload.stateDir || !['ensure', 'auto', 'manual'].includes(payload.mode)) throw new Error('命名请求无效。');
  const runtime = createWebRuntime(payload);
  try {
    const result = await updateNativeThreadTitle({ runtime, ...payload });
    stdout.write(JSON.stringify(result) + '\n');
  } finally { await Promise.allSettled(runtime.registry.listProviders<any>().map(plugin => plugin?.stop?.())); }
}
main().catch(error => {
  const message = error instanceof Error ? error.message : String(error);
  stderr.write(message + '\n');
  const friendly = /^(请输入聊天名称|聊天名称不能超过|发送第一条消息后|名称正在更新|会话 ID 无效)/u.test(message)
    ? message : '名称未能同步到本机 Codex，请稍后重试。';
  stdout.write(JSON.stringify({ ok: false, error: friendly }) + '\n');
  process.exitCode = 1;
});
