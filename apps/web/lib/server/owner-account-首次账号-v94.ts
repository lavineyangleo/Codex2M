import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { getWebPaths } from './runtime';

type Owner = { version: 1; username: string; salt: string; hash: string };
const ownerFile = () => path.join(getWebPaths().runtimeDir, 'web-owner-v94.json');
export function readOwner(): Owner | null {
  if (!fs.existsSync(ownerFile())) return null;
  const value = JSON.parse(fs.readFileSync(ownerFile(), 'utf8')) as Owner;
  if (value.version !== 1 || typeof value.username !== 'string' || !/^[a-f0-9]{32}$/u.test(value.salt) || !/^[a-f0-9]{64}$/u.test(value.hash)) throw new Error('账号配置损坏，请在电脑端检查。');
  return value;
}
export function needsOwnerSetup() {
  return !readOwner() && (process.env.CODEX2M_REQUIRE_SETUP === '1' || !process.env.CODEXBRIDGE_WEB_USERNAME || !process.env.CODEXBRIDGE_WEB_PASSWORD);
}
export function setupProof(secret: string) { return createHash('sha256').update(`${secret}:codex2m-owner-setup-v94`).digest('hex'); }
export function equalSecret(a: unknown, b: string) {
  if (typeof a !== 'string' || !b) return false;
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
export function createOwner(input: { username?: unknown; password?: unknown; confirmation?: unknown; proof?: unknown }) {
  if (!needsOwnerSetup()) throw new Error('账号已设置，请直接登录。');
  const secret = process.env.CODEXBRIDGE_WEB_SESSION_SECRET;
  if (!secret || !equalSecret(input.proof, setupProof(secret))) throw new Error('请从电脑端“设置登录账号”打开首次设置页面。');
  const username = typeof input.username === 'string' ? input.username.trim() : '';
  const password = typeof input.password === 'string' ? input.password : '';
  if (username.length < 2 || username.length > 64 || /[\u0000-\u001f\u007f]/u.test(username)) throw new Error('用户名需为 2–64 个字符。');
  if (password.length < 8 || password.length > 128) throw new Error('密码需为 8–128 个字符。');
  if (password !== input.confirmation) throw new Error('两次输入的密码不一致。');
  const salt = randomBytes(16).toString('hex');
  const owner: Owner = { version: 1, username, salt, hash: scryptSync(password, salt, 32).toString('hex') };
  fs.mkdirSync(path.dirname(ownerFile()), { recursive: true });
  // Exclusive creation makes initialization one-time, including concurrent requests.
  fs.writeFileSync(ownerFile(), JSON.stringify(owner), { flag: 'wx', mode: 0o600 });
  return owner;
}
export function verifyOwner(username: string, password: string, owner: Owner) {
  return password.length <= 128 && username === owner.username && timingSafeEqual(scryptSync(password, owner.salt, 32), Buffer.from(owner.hash, 'hex'));
}
