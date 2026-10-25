import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { getWebPaths } from './runtime';

export function mobileAccess() {
  let origin = process.env.CODEXBRIDGE_WEB_PUBLIC_URL?.trim() || '';
  let transport: 'tailscale' | 'easytier' | 'socks5' | 'https' = 'https';
  let virtualIp = '';
  if (!origin) {
    try {
      const saved = JSON.parse(fs.readFileSync(path.join(getWebPaths().runtimeDir, 'mobile-access-v1.json'), 'utf8').replace(/^\uFEFF/u, ''));
      if (saved.pid) process.kill(Number(saved.pid), 0);
      origin = saved.origin || '';
      if (saved.transport === 'tailscale') transport = 'tailscale';
      if (saved.transport === 'easytier') { transport = 'easytier'; virtualIp = saved.virtualIp || ''; }
      if (saved.transport === 'socks5') { transport = 'socks5'; virtualIp = saved.virtualIp || ''; }
    } catch { origin = ''; }
  }
  try {
    const url = new URL(origin);
    const privateEasyTier = (transport === 'easytier' || transport === 'socks5') && url.protocol === 'http:'
      && url.hostname === virtualIp && /^10\.(\d{1,3}\.){2}\d{1,3}$/u.test(virtualIp);
    if ((url.protocol !== 'https:' && !privateEasyTier) || url.username || url.password) throw new Error('invalid_origin');
    return { origin: url.origin, computerName: os.hostname(), transport, temporary: url.hostname.endsWith('.trycloudflare.com') };
  } catch { return { origin: null, computerName: os.hostname(), transport: 'https' as const, temporary: true }; }
}

export function isPairingOriginAllowed(request: Request) {
  const origin = request.headers.get('origin');
  if (!origin) return true;
  const requestUrl = new URL(request.url);
  if (origin === requestUrl.origin || origin === mobileAccess().origin) return true;
  // Next may build request.url with its internal localhost address even when the
  // browser used 127.0.0.1. The browser-controlled Host preserves that origin.
  const host = request.headers.get('host');
  if (!host) return false;
  try {
    const browserUrl = new URL(`${requestUrl.protocol}//${host}`);
    return browserUrl.host === host && origin === browserUrl.origin;
  } catch { return false; }
}
