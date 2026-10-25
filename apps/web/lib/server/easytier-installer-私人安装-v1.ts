import fs from 'node:fs';
import path from 'node:path';
import QRCode from 'qrcode';
import { getWebPaths } from './runtime';

export async function getEasyTierInstaller() {
  const file = path.join(getWebPaths().runtimeDir, 'easytier-android-v1.json');
  const saved = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/u, ''));
  const url = new URL(saved.url);
  if (url.protocol !== 'https:' || url.username || url.password || !url.hash || !url.pathname.startsWith('/codexbridge-install-v1/')) throw new Error('Invalid installer link');
  if (!/^[a-f0-9]{64}$/.test(saved.sha256)) throw new Error('Missing APK checksum');
  return { qrDataUrl: await QRCode.toDataURL(url.href, { width: 560, margin: 4, errorCorrectionLevel: 'M' }), version: /^\d+\.\d+\.\d+$/.test(saved.version || '') ? saved.version : '1.0.0', sha256: saved.sha256 };
}
