import { NextResponse } from 'next/server';
import { createOwner } from '@/lib/server/owner-account-首次账号-v94';
import { createAuthSessionToken, getWebAuthConfig } from '@/lib/server/auth';
import { isPairingOriginAllowed } from '@/lib/server/mobile-access-外网入口-v1';
import { limitAuthenticationAttempts } from '@/lib/server/mobile-pairing-设备配对-v1';

export async function POST(request: Request) {
  const headers = { 'Cache-Control': 'no-store' };
  if (!isPairingOriginAllowed(request)) return NextResponse.json({ error: '请求来源无效。' }, { status: 403, headers });
  try {
    limitAuthenticationAttempts('login', request.headers.get('x-forwarded-for') || 'local');
    const body = await request.json();
    if (!body || typeof body !== 'object') throw new Error('请填写账号信息。');
    const owner = createOwner(body);
    const config = getWebAuthConfig();
    const response = NextResponse.json({ ok: true }, { headers });
    response.cookies.set(config.cookieName, await createAuthSessionToken(owner.username, owner.hash), {
      httpOnly: true, sameSite: 'lax', secure: config.secureCookie || request.headers.get('x-forwarded-proto') === 'https' || new URL(request.url).protocol === 'https:', maxAge: config.maxAgeSeconds, path: '/',
    });
    return response;
  } catch (error) {
    const message = error instanceof Error && !('code' in error) && !(error instanceof SyntaxError) ? error.message : '账号创建失败，请重试或直接登录。';
    return NextResponse.json({ error: message }, { status: 400, headers });
  }
}
