import { createWebRuntime, resolveWebNativeProfileId } from './runtime-运行初始化-v1';
import { stdin, stdout, stderr } from 'node:process';
import { DEFAULT_WEB_MODEL } from '../lib/model-preferences-模型偏好-v1';

type InputPayload = {
  model?: unknown;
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
  const model = normalizeText(payload.model) || DEFAULT_WEB_MODEL;
  const reasoningEffort = normalizeText(payload.reasoningEffort);
  const stateDir = normalizeText(payload.stateDir);
  const repoRoot = normalizeText(payload.repoRoot);

  if (!stateDir || !repoRoot) {
    throw new Error('invalid_request');
  }

  const runtime = createWebRuntime({ repoRoot, stateDir });
  try {
    const repositories = runtime.repositories;

    const providerProfileId = resolveWebNativeProfileId(runtime);
    const providerProfile = repositories.providerProfiles.getById(providerProfileId);
    if (!providerProfile) {
      throw new Error('provider_profile_not_found');
    }
    const providerPlugin = runtime.registry.getProvider(providerProfile.providerKind) as {
      listModels?: (args: { providerProfile: typeof providerProfile }) => Promise<any[]>;
    };
    if (typeof providerPlugin?.listModels !== 'function') {
      throw new Error('models_unsupported');
    }

    const listedModels = await providerPlugin.listModels({ providerProfile });
    const models = Array.isArray(listedModels) ? listedModels : [];
    const selectedModel = runtime.services.bridgeCoordinator.findModelByToken(models, model);
    if (!selectedModel) throw new Error('所选模型当前不可用，请选择其他模型。');
    if (reasoningEffort && !runtime.services.bridgeCoordinator.resolveEffortForModel(selectedModel, reasoningEffort)) {
      throw new Error('所选模型不支持这一思考强度，请重新选择。');
    }
    const effectiveModelState = await runtime.services.bridgeCoordinator.resolveEffectiveModelState(
      providerProfile,
      {
        model: model || null,
        reasoningEffort: reasoningEffort || null,
      },
      models,
    );

    stdout.write(`${JSON.stringify({
      ok: true,
      bridgeSessionId: null,
      model: model || null,
      reasoningEffort: reasoningEffort || null,
      serviceTier: null,
      effectiveModelId: effectiveModelState.modelId,
      effectiveModelLabel: effectiveModelState.modelValue,
      effectiveModelDescription: effectiveModelState.description,
      effectiveModelSource: effectiveModelState.modelSource,
      effectiveReasoningEffort: effectiveModelState.effortValue,
      effectiveReasoningEffortSource: effectiveModelState.effortSource,
      defaultReasoningEffort: effectiveModelState.defaultReasoningEffort,
      availableModels: effectiveModelState.models.map((entry) => ({
        id: entry.id,
        model: entry.model,
        displayName: entry.displayName,
        description: entry.description,
        isDefault: entry.isDefault,
        supportedReasoningEfforts: Array.isArray(entry.supportedReasoningEfforts)
          ? entry.supportedReasoningEfforts
          : [],
        defaultReasoningEffort: entry.defaultReasoningEffort ?? null,
      })),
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
