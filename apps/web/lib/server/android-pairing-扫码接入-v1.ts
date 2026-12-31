import QRCode from 'qrcode';
import { configuredSocks } from './socks-settings-代理配置-v93';

/** Call only behind owner authentication. The QR fragment contains private tunnel credentials. */
export async function androidPairingQr(pairUrl: string, token: string, transport: string) {
  const invitation = new URL(pairUrl);
  const fragment = new URLSearchParams({ token });
  let includesSocks = false;
  if (transport === 'socks5') {
    const settings = configuredSocks();
    if (!settings) throw new Error('请先在连接设置中添加自己的 SOCKS5。');
    if (invitation.hostname !== settings.allowedHost || Number(invitation.port || (invitation.protocol === 'https:' ? 443 : 80)) !== Number(settings.allowedPort)) {
      throw new Error('SOCKS5 目标与当前电脑入口不一致，请先检查连接配置。');
    }
    const host = settings.host.includes(':') ? `[${settings.host}]` : settings.host;
    const proxy = new URL(`socks5://${host}:${settings.port}`);
    if (proxy.hostname.replace(/^\[|\]$/gu, '') !== settings.host || proxy.pathname || proxy.search || proxy.hash) throw new Error('SOCKS5 主机格式无效。');
    proxy.username = encodeURIComponent(settings.username);
    proxy.password = encodeURIComponent(settings.password);
    fragment.set('socks5', proxy.href);
    includesSocks = true;
  }
  invitation.hash = fragment.toString();
  const qrDataUrl = await QRCode.toDataURL(invitation.href, { width: 560, margin: 4, errorCorrectionLevel: 'M' });
  return { qrDataUrl, includesSocks };
}
