import fs from 'node:fs';
import path from 'node:path';

/** Recover a removed Windows executable; preserve available custom commands. */
export function recoverCodexExecutable(command: string, platform = process.platform): string {
  if (platform !== 'win32' || !path.win32.isAbsolute(command) || fs.existsSync(command)) return command;
  const local = process.env.LOCALAPPDATA;
  if (!local) return command;
  const root = path.join(local, 'OpenAI', 'Codex', 'bin');
  try {
    const candidates = fs.readdirSync(root, { withFileTypes: true })
      .filter(entry => entry.isDirectory())
      .map(entry => path.join(root, entry.name, 'codex.exe'))
      .filter(file => fs.existsSync(file))
      .map(file => ({ file, time: fs.statSync(file).mtimeMs }))
      .sort((a, b) => b.time - a.time);
    return candidates[0]?.file ?? command;
  } catch { return command; }
}
