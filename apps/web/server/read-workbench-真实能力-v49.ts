import fs from 'node:fs';
import path from 'node:path';
import { createWebRuntime, resolveWebNativeProfileId } from './runtime-运行初始化-v1';
import { resolveCodexHome } from '../../../src/providers/codex/auth_state';
import type { ProviderPluginContract } from '../../../src/types/provider';

let input = '';
for await (const chunk of process.stdin) input += chunk;
const { repoRoot, stateDir, cwd, kind } = JSON.parse(input);
const runtime = createWebRuntime({ repoRoot, stateDir });
try {
  const profile = runtime.repositories.providerProfiles.getById(resolveWebNativeProfileId(runtime));
  if (!profile) throw new Error('provider_unavailable');
  const plugin = runtime.registry.getProvider(profile.providerKind) as ProviderPluginContract;
  let result: unknown;
  if (kind === 'skills') {
    if (!plugin?.listSkills) throw new Error('skills_unavailable');
    const response = await plugin.listSkills({ providerProfile: profile, cwd });
    const seen = new Set<string>();
    result = { skills: response.skills.filter(s => s.enabled && !seen.has(s.name) && seen.add(s.name))
      .map(s => ({ name: s.name, description: s.shortDescription || s.description || '' })), partial: response.errors.length > 0 };
  } else if (kind === 'plugins') {
    if (!plugin?.listPlugins) throw new Error('plugins_unavailable');
    const response = await plugin.listPlugins({ providerProfile: profile, cwd });
    result = { items: response.marketplaces.flatMap(m => m.plugins).filter(p => p.installed)
      .map(p => ({ name: p.displayName || p.name, description: p.shortDescription || '', status: p.enabled ? '已启用' : '已停用' })), partial: response.marketplaceLoadErrors.length > 0 };
  } else {
    const directory = path.join(resolveCodexHome(), 'automations');
    const field = (text: string, key: string) => { const value = text.match(new RegExp('^' + key + ' = (".*")$', 'm'))?.[1]; try { return value ? JSON.parse(value) : ''; } catch { return ''; } };
    result = { items: fs.existsSync(directory) ? fs.readdirSync(directory, { withFileTypes: true }).filter(e => e.isDirectory()).flatMap(e => {
      try { const text = fs.readFileSync(path.join(directory, e.name, 'automation.toml'), 'utf8');
        return [{ name: field(text, 'name') || e.name, description: field(text, 'prompt'), status: field(text, 'status') }];
      } catch { return []; }
    }) : [] };
  }
  process.stdout.write(JSON.stringify(result));
} catch { process.exitCode = 1; }
finally { await Promise.allSettled(runtime.registry.listProviders<any>().map(p => p?.stop?.())); }
