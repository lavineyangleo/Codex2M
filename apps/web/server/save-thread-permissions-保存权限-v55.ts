import { persistInactivePermissions } from './desktop/permissions-store-未打开会话-v55';

async function main() {
  let input = '';
  process.stdin.setEncoding('utf8');
  for await (const chunk of process.stdin) {
    input += chunk;
    if (input.length > 16384) throw new Error('权限请求过大');
  }
  const data = JSON.parse(input);
  const permissions = await persistInactivePermissions(data);
  process.stdout.write(JSON.stringify({ ok: true, permissions }) + '\n');
}
main().catch(error => {
  process.stdout.write(JSON.stringify({ ok: false, error: error instanceof Error ? error.message : String(error) }) + '\n');
  process.exitCode = 1;
});
