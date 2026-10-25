import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomBytes, randomInt, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { getWebPaths } from './runtime';
import { isCustomPairingCode, isPairingCodeInput } from '../pairing-code-连接码规则-v1';

const PAIR_TTL = 5 * 60 * 1000;
export const DEVICE_MAX_AGE = 7 * 24 * 60 * 60;
const digest = (value: string) => createHash('sha256').update(value).digest('hex');

function openStore() {
  const directory = getWebPaths().runtimeDir;
  fs.mkdirSync(directory, { recursive: true });
  const db = new DatabaseSync(path.join(directory, 'mobile-pairing-v1.sqlite'));
  db.exec(`PRAGMA busy_timeout = 3000;
    CREATE TABLE IF NOT EXISTS pairing_codes (
      id TEXT PRIMARY KEY, code_hash TEXT UNIQUE NOT NULL, token_hash TEXT UNIQUE NOT NULL,
      created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, consumed_at INTEGER, revoked_at INTEGER);
    CREATE TABLE IF NOT EXISTS paired_devices (
      id TEXT PRIMARY KEY, token_hash TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
      created_at INTEGER NOT NULL, last_seen_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, revoked_at INTEGER);
    CREATE TABLE IF NOT EXISTS pairing_attempts (bucket TEXT PRIMARY KEY, started_at INTEGER NOT NULL, attempts INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS custom_pairing_code (
      id INTEGER PRIMARY KEY CHECK (id = 1), salt TEXT NOT NULL, code_hash TEXT NOT NULL, updated_at INTEGER NOT NULL);`);
  return db;
}

export function createMobilePairing() {
  const db = openStore();
  try {
    const now = Date.now(), id = randomUUID();
    let code: string;
    do { code = randomInt(0, 1000000).toString().padStart(6, '0'); }
    while (db.prepare('SELECT 1 FROM pairing_codes WHERE code_hash = ?').get(digest(code)));
    const token = randomBytes(32).toString('base64url');
    db.exec('BEGIN IMMEDIATE');
    db.prepare('UPDATE pairing_codes SET revoked_at = ? WHERE consumed_at IS NULL AND revoked_at IS NULL').run(now);
    db.prepare('DELETE FROM pairing_codes WHERE expires_at < ?').run(now - 86400000);
    db.prepare('INSERT INTO pairing_codes (id,code_hash,token_hash,created_at,expires_at) VALUES (?,?,?,?,?)')
      .run(id, digest(code), digest(token), now, now + PAIR_TTL);
    db.exec('COMMIT');
    return { id, code, token, expiresAt: now + PAIR_TTL };
  } finally { db.close(); }
}

export class PairingError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

export function customPairingCodeStatus() {
  const db = openStore();
  try {
    const row = db.prepare('SELECT updated_at FROM custom_pairing_code WHERE id = 1').get() as { updated_at: number } | undefined;
    return { enabled: Boolean(row), updatedAt: row?.updated_at ?? null };
  } finally { db.close(); }
}

export function setCustomPairingCode(code: string | null) {
  if (code !== null && !isCustomPairingCode(code)) throw new PairingError('配对码必须是 6 位数字。');
  const db = openStore();
  try {
    if (code === null) {
      db.prepare('DELETE FROM custom_pairing_code WHERE id = 1').run();
      return { enabled: false, updatedAt: null };
    }
    const salt = randomBytes(16).toString('hex'), updatedAt = Date.now();
    const hash = scryptSync(code.trim(), salt, 32).toString('hex');
    db.prepare(`INSERT INTO custom_pairing_code (id,salt,code_hash,updated_at) VALUES (1,?,?,?)
      ON CONFLICT(id) DO UPDATE SET salt=excluded.salt, code_hash=excluded.code_hash, updated_at=excluded.updated_at`)
      .run(salt, hash, updatedAt);
    return { enabled: true, updatedAt };
  } finally { db.close(); }
}

function matchesCustomPairingCode(db: DatabaseSync, code: string) {
  if (!isPairingCodeInput(code)) return false;
  const row = db.prepare('SELECT salt,code_hash FROM custom_pairing_code WHERE id = 1').get() as { salt: string; code_hash: string } | undefined;
  return Boolean(row && timingSafeEqual(scryptSync(code, row.salt, 32), Buffer.from(row.code_hash, 'hex')));
}

export function limitAuthenticationAttempts(scope: 'pair' | 'login', clientKey: string) {
  const db = openStore();
  const now = Date.now();
  try {
    // Both per-client and global limits apply, including valid-looking guesses.
    db.exec('BEGIN IMMEDIATE');
    db.prepare('DELETE FROM pairing_attempts WHERE started_at < ?').run(now - 60000);
    for (const [bucket, limit] of [[`${scope}:client:${digest(clientKey)}`, 10], [`${scope}:global`, 120]] as const) {
      db.prepare('INSERT INTO pairing_attempts (bucket,started_at,attempts) VALUES (?,?,1) ON CONFLICT(bucket) DO UPDATE SET attempts = attempts + 1')
        .run(bucket, now);
      const row = db.prepare('SELECT attempts FROM pairing_attempts WHERE bucket = ?').get(bucket) as { attempts: number };
      if (row.attempts > limit) { db.exec('COMMIT'); throw new PairingError('尝试次数较多，请 1 分钟后再试。', 429); }
    }
    db.exec('COMMIT');
  } finally { db.close(); }
}

export function redeemMobilePairing(input: { code?: unknown; token?: unknown; deviceName?: unknown }, clientKey: string) {
  limitAuthenticationAttempts('pair', clientKey);
  const db = openStore();
  const now = Date.now();
  try {
    const code = typeof input.code === 'string' ? input.code.trim() : '';
    const token = typeof input.token === 'string' ? input.token : '';
    if ((!token && !isPairingCodeInput(code)) || (token && !/^[\w-]{43}$/u.test(token))) {
      throw new PairingError('请输入电脑显示的 6 位数字配对码。');
    }
    db.exec('BEGIN IMMEDIATE');
    const compactCode = code.replace(/[\s-]/gu, '');
    const custom = !token && (matchesCustomPairingCode(db, code) || /^\d{6}$/u.test(compactCode) && matchesCustomPairingCode(db, compactCode));
    const pairing = custom ? undefined : db.prepare(`SELECT id FROM pairing_codes WHERE ${token ? 'token_hash' : 'code_hash'} = ?
      AND expires_at > ? AND consumed_at IS NULL AND revoked_at IS NULL`).get(digest(token || code.replace(/[\s-]/gu, '')), now) as { id: string } | undefined;
    if (!custom && !pairing) { db.exec('ROLLBACK'); throw new PairingError('配对码不正确或已失效，请检查电脑显示的配对码。'); }
    const deviceToken = `device.${randomBytes(32).toString('base64url')}`;
    const deviceId = randomUUID();
    const name = (typeof input.deviceName === 'string' ? input.deviceName : '手机浏览器')
      .replace(/[\u0000-\u001f\u007f]/gu, '').trim().slice(0, 40) || '手机浏览器';
    if (pairing) db.prepare('UPDATE pairing_codes SET consumed_at = ? WHERE id = ?').run(now, pairing.id);
    db.prepare('INSERT INTO paired_devices (id,token_hash,name,created_at,last_seen_at,expires_at) VALUES (?,?,?,?,?,?)')
      .run(deviceId, digest(deviceToken), name, now, now, now + DEVICE_MAX_AGE * 1000);
    db.exec('COMMIT');
    return { deviceToken, deviceId, expiresAt: now + DEVICE_MAX_AGE * 1000 };
  } finally { db.close(); }
}

export function isPairedDeviceSession(token: string): boolean {
  if (!/^device\.[\w-]{43}$/u.test(token)) return false;
  let db: DatabaseSync | undefined;
  try {
    db = openStore();
    const now = Date.now();
    const row = db.prepare('SELECT id,last_seen_at FROM paired_devices WHERE token_hash = ? AND expires_at > ? AND revoked_at IS NULL')
      .get(digest(token), now) as { id: string; last_seen_at: number } | undefined;
    if (!row) return false;
    if (now - row.last_seen_at > 60000) db.prepare('UPDATE paired_devices SET last_seen_at = ? WHERE id = ?').run(now, row.id);
    return true;
  } catch { return false; }
  finally { db?.close(); }
}

export function listPairedDevices() {
  const db = openStore();
  try { return db.prepare(`SELECT id,name,created_at AS createdAt,last_seen_at AS lastSeenAt,expires_at AS expiresAt
    FROM paired_devices WHERE revoked_at IS NULL AND expires_at > ? ORDER BY created_at DESC`).all(Date.now()); }
  finally { db.close(); }
}

export function revokePairedDevice(id: string) {
  const db = openStore();
  try { return db.prepare('UPDATE paired_devices SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL').run(Date.now(), id).changes > 0; }
  finally { db.close(); }
}

export function pairingStatus(id: string) {
  const db = openStore();
  try {
    const row = db.prepare('SELECT expires_at,consumed_at,revoked_at FROM pairing_codes WHERE id = ?').get(id) as
      { expires_at: number; consumed_at: number | null; revoked_at: number | null } | undefined;
    return !row ? 'expired' : row.consumed_at ? 'used' : row.revoked_at || row.expires_at <= Date.now() ? 'expired' : 'ready';
  } finally { db.close(); }
}
