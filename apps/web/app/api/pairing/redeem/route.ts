import { NextResponse } from 'next/server';
import { getWebAuthConfig } from '@/lib/server/auth';
import { DEVICE_MAX_AGE, PairingError, redeemMobilePairing } from '@/lib/server/mobile-pairing-设备配对-v1';
import { isPairingOriginAllowed } from '@/lib/server/mobile-access-外网入口-v1';

const headers = { 'Cache-Control': 'no-store' };
export async function POST(request: Request) {
  if (!getWebAuthConfig().enabled) return NextResponse.json({ error: '电脑端尚未配置登录。' }, { status: 503, headers });
  if (!isPairingOriginAllowed(request) || !request.headers.get('content-type')?.includes('application/json')) {
    return NextResponse.json({ error: '请通过电脑提供的配对页面连接。' }, { status: 403, headers });
  }
  const payload = await request.json().catch(() => ({}));
  try {
    const result = redeemMobilePairing(payload ?? {}, request.headers.get('cf-connecting-ip') || request.headers.get('x-forwarded-for') || 'local');
    const response = NextResponse.json({ ok: true, deviceId: result.deviceId, expiresAt: result.expiresAt }, { headers });
    response.cookies.set(getWebAuthConfig().cookieName, result.deviceToken, {
      httpOnly: true, sameSite: 'lax', path: '/', maxAge: DEVICE_MAX_AGE,
      secure: request.headers.get('x-forwarded-proto') === 'https' || new URL(request.url).protocol === 'https:',
    });
    return response;
  } catch (error) {
    return NextResponse.json({ error: error instanceof PairingError ? error.message : '连接暂时失败，请稍后重试。' },
      { status: error instanceof PairingError ? error.status : 500, headers: { ...headers, ...(error instanceof PairingError && error.status === 429 ? { 'Retry-After': '60' } : {}) } });
  }
}
