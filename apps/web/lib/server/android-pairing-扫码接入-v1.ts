import fs from 'node:fs';
import path from 'node:path';
import QRCode from 'qrcode';
import { getWebPaths } from './runtime';

/** Call only behind owner authentication. The QR fragment contains private tunnel credentials. */
export async function androidPairingQr(pairUrl: string, token: string, transport: string) {
  const invitation = new URL(pairUrl);
  const fragment = new URLSearchParams({ token });
  let includesSocks = false;
  if (transport === 'socks5') {
    const roots = [getWebPaths().repoRoot, process.cwd(), path.resolve(process.cwd(), '../..')];
    const file = [path.join(getWebPaths().stateDir, 'network/socks5/private-v1.json'), ...roots.map(root => path.join(root, '.codexbridge/network/socks5/private-v1.json'))].find(candidate => fs.existsSync(candidate));
    if (!file) throw new Error('找不到当前 SOCKS5 配置，暂时无法生成免配置二维码。');
    const settings = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/u, ''));
    if (invitation.hostname !== settings.allowedHost || Number(invitation.port || (invitation.protocol === 'https:' ? 443 : 80)) !== Number(settings.allowedPort)) {
      throw new Error('SOCKS5 目标与当前电脑入口不一致，请先检查连接配置。');
    }
    if (typeof settings.host !== 'string' || !Number.isInteger(settings.port) || settings.port < 1 || settings.port > 65535 ||
        typeof settings.username !== 'string' || typeof settings.password !== 'string' || !settings.username || !settings.password) {
      throw new Error('当前 SOCKS5 配置不完整。');
    }
    const host = settings.host.includes(':') ? `[${settings.host}]` : settings.host;
    const proxy = new URL(`socks5://${host}:${settings.port}`);
    if (proxy.hostname.replace(/^\[|\]$/gu, '') !== settings.host || proxy.pathname || proxy.search || proxy.hash) throw new Error('SOCKS5 主机格式无效。');
    proxy.username = settings.username;
    proxy.password = settings.password;
    fragment.set('socks5', proxy.href);
    includesSocks = true;
  }
  invitation.hash = fragment.toString();
  const qrDataUrl = await QRCode.toDataURL(invitation.href, { width: 560, margin: 4, errorCorrectionLevel: 'M' });
  return { qrDataUrl, includesSocks };
}
