import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { getWebPaths } from './runtime';
import { mobileAccess } from './mobile-access-外网入口-v1';

function file() { return path.join(getWebPaths().stateDir, 'network/socks5/private-v1.json'); }
function read(): Record<string, unknown> {
  const candidates = [file(), path.join(getWebPaths().repoRoot, '.codexbridge/network/socks5/private-v1.json')];
  const source = candidates.find(candidate => fs.existsSync(candidate));
  return source ? JSON.parse(fs.readFileSync(source, 'utf8').replace(/^\uFEFF/u, '')) : {};
}
export function socksStatus() {
  const settings = read();
  return { configured: Boolean(settings.host), host: settings.host ?? '', port: settings.port ?? null };
}
export function parseSocksLink(value: unknown) {
  if (typeof value !== 'string' || value.length > 4096) throw new Error('请粘贴有效的 SOCKS5 链接。');
  let url: URL;
  try { url = new URL(value.trim()); } catch { throw new Error('链接格式不正确，请使用 socks5://用户名:密码@服务器:端口。'); }
  if (url.protocol !== 'socks5:' || !url.hostname || !url.port || (url.pathname && url.pathname !== '/') || url.search) throw new Error('请填写 SOCKS5 服务器和端口。');
  const port = Number(url.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('端口必须为 1–65535。');
  let username: string, password: string;
  try { username = decodeURIComponent(url.username); password = decodeURIComponent(url.password); } catch { throw new Error('用户名或密码编码不正确。'); }
  if (!username || !password || Buffer.byteLength(username) > 255 || Buffer.byteLength(password) > 255) throw new Error('当前扫码接入需要用户名和密码，长度不能超过 255 字节。');
  return { host: url.hostname.replace(/^\[|\]$/gu, ''), port, username, password };
}
export function saveSocksLink(link: unknown) {
  const proxy = parseSocksLink(link);
  const previous = read();
  const access = mobileAccess();
  const target = access.transport === 'socks5' && access.origin ? new URL(access.origin) : null;
  const next = { ...previous, ...proxy, ...(target ? { allowedHost: target.hostname, allowedPort: Number(target.port || 80) } : {}) };
  fs.mkdirSync(path.dirname(file()), { recursive: true });
  const temporary = `${file()}.${randomUUID()}.tmp`;
  try { fs.writeFileSync(temporary, JSON.stringify(next, null, 2), { mode: 0o600 }); fs.renameSync(temporary, file()); }
  finally { if (fs.existsSync(temporary)) fs.unlinkSync(temporary); }
  return socksStatus();
}
