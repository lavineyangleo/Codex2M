import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { getWebPaths } from './runtime';
import { mobileAccess } from './mobile-access-外网入口-v1';

function file() { return path.join(getWebPaths().stateDir, 'network/socks5/private-v1.json'); }
// Only the selected instance owns these secrets. Never probe the checkout or parent folders.
function readPrivateSocks(): Record<string, unknown> {
  const source = file();
  return fs.existsSync(source) ? JSON.parse(fs.readFileSync(source, 'utf8').replace(/^\uFEFF/u, '')) : {};
}
function rejectExample(host: string, username: string, password: string) {
  if (/\.invalid\.?$/iu.test(host) || username.toUpperCase() === 'YOUR_USER' || password.toUpperCase() === 'YOUR_PASSWORD') {
    throw new Error('这只是格式示例，请换成自己的 SOCKS5 服务器、端口、用户名和密码。');
  }
}
export function configuredSocks() {
  const settings = readPrivateSocks();
  const { host, port, username, password } = settings;
  if (typeof host !== 'string' || !host || typeof port !== 'number' || !Number.isInteger(port) || port < 1 || port > 65535 ||
      typeof username !== 'string' || !username || typeof password !== 'string' || !password) return null;
  rejectExample(host, username, password);
  return { host, port, username, password, allowedHost: settings.allowedHost, allowedPort: settings.allowedPort };
}
export function socksStatus() {
  return { configured: Boolean(configuredSocks()) };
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
  rejectExample(url.hostname, username, password);
  if (!username || !password || Buffer.byteLength(username) > 255 || Buffer.byteLength(password) > 255) throw new Error('当前扫码接入需要用户名和密码，长度不能超过 255 字节。');
  return { host: url.hostname.replace(/^\[|\]$/gu, ''), port, username, password };
}
export function saveSocksLink(link: unknown) {
  const proxy = parseSocksLink(link);
  const previous = readPrivateSocks();
  const access = mobileAccess();
  const target = access.transport === 'socks5' && access.origin ? new URL(access.origin) : null;
  const next = { ...previous, ...proxy, ...(target ? { allowedHost: target.hostname, allowedPort: Number(target.port || (target.protocol === 'https:' ? 443 : 80)) } : {}) };
  fs.mkdirSync(path.dirname(file()), { recursive: true });
  const temporary = `${file()}.${randomUUID()}.tmp`;
  try { fs.writeFileSync(temporary, JSON.stringify(next, null, 2), { mode: 0o600 }); fs.renameSync(temporary, file()); }
  finally { if (fs.existsSync(temporary)) fs.unlinkSync(temporary); }
  return socksStatus();
}
