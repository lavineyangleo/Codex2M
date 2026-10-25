import fs from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import QRCode from 'qrcode';
import { getWebPaths } from './runtime';
import { mobileAccess } from './mobile-access-外网入口-v1';
import { createMobilePairing } from './mobile-pairing-设备配对-v1';

export async function createEasyTierOnboarding() {
  const access = mobileAccess();
  if (access.transport !== 'easytier' || !access.origin) throw new Error('EasyTier 通道尚未运行。');
  const runtime = getWebPaths().runtimeDir;
  const saved = JSON.parse(fs.readFileSync(path.join(runtime, 'easytier-onboarding-v1.json'), 'utf8').replace(/^\uFEFF/u, ''));
  const landing = new URL(saved.landingUrl);
  if (landing.protocol !== 'https:' || landing.username || landing.password || landing.search || landing.hash) throw new Error('扫码入口配置无效。');
  const config = fs.readFileSync(path.join(runtime, 'easytier-phone-v1.toml'), 'utf8').replace(/^\uFEFF/u, '');
  if (!config.includes('[network_identity]') || config.length > 10000) throw new Error('手机配置尚未准备好。');
  const pairing = createMobilePairing();
  const payload = { version: 1, config, pairUrl: `${access.origin}/pair#token=${pairing.token}`, expiresAt: pairing.expiresAt };
  landing.hash = 'v1.' + gzipSync(Buffer.from(JSON.stringify(payload), 'utf8')).toString('base64url');
  // The fragment is not sent to the HTTPS server; the static page downloads locally.
  const qrDataUrl = await QRCode.toDataURL(landing.href, { width: 560, margin: 4, errorCorrectionLevel: 'M' });
  return { qrDataUrl, expiresAt: pairing.expiresAt, fileName: 'codexbridge-phone.toml' };
}
