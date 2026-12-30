import path from 'node:path';
import { createCodexBridgeRuntime } from '../../../src/runtime/bootstrap.ts';
import { createFileJsonRepositories } from '../../../src/store/file_json/create_file_json_repositories.ts';
import { loadCodexProfilesFromEnv } from '../../../src/providers/codex/config.ts';
import { OpenAINativeProviderPlugin } from '../../../src/providers/openai_native/plugin.ts';
import { OpenAICompatibleProviderPlugin } from '../../../src/providers/openai_compatible/plugin.ts';
import { CodexAccountManager } from '../../../src/providers/codex/account_manager.ts';
import { CodexGoalManager } from '../../../src/providers/codex/goal_state.ts';
import { DEFAULT_WEB_MODEL } from '../lib/model-preferences-模型偏好-v1';

/** All web entrypoints can run without a prior WeChat/CLI bootstrap. */
export function createWebRuntime({ repoRoot, stateDir }: { repoRoot: string; stateDir: string }) {
  const repositories = createFileJsonRepositories(path.join(stateDir, 'runtime'));
  const configured = loadCodexProfilesFromEnv(process.env, { cwd: repoRoot });
  // Only seed missing profiles. Persisted provider choices/settings remain authoritative.
  for (const profile of configured.profiles) {
    if (!repositories.providerProfiles.getById(profile.id)) repositories.providerProfiles.save(profile);
  }
  // A missing native default must not silently select the provider's first model.
  // Explicit profile defaults and individual session selections remain authoritative.
  for (const profile of repositories.providerProfiles.list()) {
    if (profile.providerKind === 'openai-native' && !String(profile.config?.defaultModel ?? '').trim()) {
      repositories.providerProfiles.save({
        ...profile,
        config: { ...profile.config, defaultModel: DEFAULT_WEB_MODEL },
      });
    }
  }
  return createCodexBridgeRuntime({
    providerPlugins: [new OpenAINativeProviderPlugin(), new OpenAICompatibleProviderPlugin()],
    defaultProviderProfileId: configured.defaultProviderProfileId,
    defaultCwd: process.env.CODEXBRIDGE_DEFAULT_CWD ?? repoRoot,
    locale: 'zh-CN',
    repositories,
    assistantAttachmentRoot: path.join(stateDir, 'assistant', 'attachments'),
    codexAuthManager: new CodexAccountManager({ rootDir: path.join(stateDir, 'runtime', 'codex-login') }),
    codexGoalManager: new CodexGoalManager({ filePath: path.join(stateDir, 'runtime', 'codex-goal.txt') }),
  });
}

export function resolveWebNativeProfileId(runtime: ReturnType<typeof createWebRuntime>, threadId?: string) {
  const profiles = runtime.repositories.providerProfiles.list().filter(p => p.providerKind === 'openai-native');
  const linked = threadId ? profiles.find(p => runtime.services.bridgeSessions.findSessionByProviderThread(p.id, threadId)) : null;
  const profile = linked ?? profiles.find(p => p.id === 'openai-default') ?? profiles[0];
  if (!profile) throw new Error('provider_profile_not_found');
  return profile.id;
}
