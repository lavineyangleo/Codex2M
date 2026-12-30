import { createWebRuntime, resolveWebNativeProfileId } from './runtime-运行初始化-v1';
import { stdin, stdout, stderr } from 'node:process';
import { DEFAULT_WEB_MODEL } from '../lib/model-preferences-模型偏好-v1';
import { findDesktopProjectId } from '../lib/server/thread-lifecycle-会话生命周期-v1';
import { buildPermissionsSettingsUpdate, normalizePermissionsMode } from '../../../src/core/permissions_mode.ts';

type InputPayload = {
  cwd?: unknown;
  model?: unknown;
  permissionsMode?: unknown;
  reasoningEffort?: unknown;
  stateDir?: unknown;
  repoRoot?: unknown;
};

function normalizeText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function readStdin(): Promise<string> {
  return new Promise((resolve, reject) => {
    let data = '';
    stdin.setEncoding('utf8');
    stdin.on('data', (chunk) => {
      data += chunk;
    });
    stdin.on('end', () => resolve(data));
    stdin.on('error', reject);
  });
}


async function main() {
  const raw = await readStdin();
  const payload = JSON.parse(raw || '{}') as InputPayload;
  const cwd = normalizeText(payload.cwd);
  const model = normalizeText(payload.model) || DEFAULT_WEB_MODEL;
  const permissionsMode = normalizePermissionsMode(payload.permissionsMode) ?? 'full-access';
  const reasoningEffort = normalizeText(payload.reasoningEffort);
  const stateDir = normalizeText(payload.stateDir);
  const repoRoot = normalizeText(payload.repoRoot);

  if (!stateDir || !repoRoot) {
    throw new Error('invalid_request');
  }
  const targetCwd = cwd || repoRoot;

  const runtime = createWebRuntime({ repoRoot, stateDir });
  try {
    const providerProfileId = resolveWebNativeProfileId(runtime);
    const initialSettings = {
      ...(permissionsMode ? buildPermissionsSettingsUpdate(permissionsMode) : {}),
      ...(model ? { model } : {}),
      ...(reasoningEffort ? { reasoningEffort } : {}),
    };
    const session = await runtime.services.bridgeSessions.createDetachedSession({
      providerProfileId,
      cwd: targetCwd,
      initialSettings,
      title: '新聊天',
      providerStartOptions: { historyMode: 'paginated', projectId: findDesktopProjectId(targetCwd) },
    });

    stdout.write(`${JSON.stringify({
      ok: true,
      threadId: session.codexThreadId,
      bridgeSessionId: session.id,
      cwd: session.cwd ?? targetCwd,
      title: session.title,
    })}\n`);
  } finally {
    await Promise.allSettled(runtime.registry.listProviders<any>().map(plugin => plugin?.stop?.()));
  }
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  stderr.write(`${message}\n`);
  process.exitCode = 1;
});
