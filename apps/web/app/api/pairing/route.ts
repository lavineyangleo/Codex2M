import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import QRCode from 'qrcode';
import { getWebAuthConfig, isAdminAuthenticatedCookie, isOwnerAuthenticatedCookie } from '@/lib/server/auth';
import { createMobilePairing, customPairingCodeStatus, listPairedDevices, PairingError, pairingStatus, revokePairedDevice, setCustomPairingCode } from '@/lib/server/mobile-pairing-设备配对-v1';
import { isPairingOriginAllowed, mobileAccess } from '@/lib/server/mobile-access-外网入口-v1';
import { androidPairingQr } from '@/lib/server/android-pairing-扫码接入-v1';

const headers = { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' };
async function authorized(request: Request) {
  if (!isPairingOriginAllowed(request)) return null;
  const session = (await cookies()).get(getWebAuthConfig().cookieName)?.value;
  const canManageSocks = await isOwnerAuthenticatedCookie(session);
  if (!canManageSocks && !await isAdminAuthenticatedCookie(session)) return null;
  return { canManageSocks };
}
const denied = () => NextResponse.json({ error: '请先登录或扫码配对，再管理手机连接。' }, { status: 403, headers });

export async function GET(request: Request) {
  const permissions = await authorized(request);
  if (!permissions) return denied();
  const id = new URL(request.url).searchParams.get('id');
  return NextResponse.json({ ...mobileAccess(), ...permissions, devices: listPairedDevices(), customCode: customPairingCodeStatus(), status: id ? pairingStatus(id) : null }, { headers });
}
export async function POST(request: Request) {
  const permissions = await authorized(request);
  if (!permissions) return denied();
  const includeSocks = (await request.json().catch(() => null))?.includeSocks === true;
  if (includeSocks && !permissions.canManageSocks) {
    return NextResponse.json({ error: '仅电脑所有者可生成含代理信息的二维码。' }, { status: 403, headers });
  }
  const access = mobileAccess();
  if (!access.origin) return NextResponse.json({ error: '电脑正在建立手机连接，请稍候；如果长时间未就绪，请在电脑端重试。' }, { status: 503, headers });
  const pairing = createMobilePairing();
  const pairUrl = `${access.origin}/pair`;
  const qrUrl = `${pairUrl}#token=${pairing.token}`;
  const qrDataUrl = await QRCode.toDataURL(qrUrl, { width: 320, margin: 4, errorCorrectionLevel: 'M' });
  // The browser QR never includes a proxy. Export to the APK only on explicit owner request.
  let apk: Awaited<ReturnType<typeof androidPairingQr>> | null = null;
  let apkError: string | null = null;
  if (access.transport !== 'socks5' || includeSocks) {
    try { apk = await androidPairingQr(pairUrl, pairing.token, access.transport); }
    catch { apkError = '无法导入代理。请检查本机的 SOCKS5 设置，或在手机上配置代理后输入配对码。'; }
  }
  return NextResponse.json({ id: pairing.id, code: pairing.code, expiresAt: pairing.expiresAt, pairUrl, qrDataUrl,
    apkQrDataUrl: apk?.qrDataUrl ?? null, apkIncludesSocks: apk?.includesSocks ?? false, apkError, ...access }, { headers });
}
export async function DELETE(request: Request) {
  if (!await authorized(request)) return denied();
  const payload = await request.json().catch(() => null) as { deviceId?: string } | null;
  if (!payload?.deviceId) return NextResponse.json({ error: '请选择需要断开的设备。' }, { status: 400, headers });
  return NextResponse.json({ ok: revokePairedDevice(payload.deviceId) }, { headers });
}

export async function PATCH(request: Request) {
  if (!await authorized(request)) return denied();
  const payload = await request.json().catch(() => null) as { code?: unknown } | null;
  if (!payload || payload.code !== null && typeof payload.code !== 'string') {
    return NextResponse.json({ error: '请输入自定义连接码。' }, { status: 400, headers });
  }
  try {
    return NextResponse.json({ customCode: setCustomPairingCode(payload.code as string | null) }, { headers });
  } catch (error) {
    return NextResponse.json({ error: error instanceof PairingError ? error.message : '连接码保存失败，请重试。' },
      { status: error instanceof PairingError ? error.status : 500, headers });
  }
}
