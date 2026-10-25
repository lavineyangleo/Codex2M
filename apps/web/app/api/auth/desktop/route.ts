import { NextResponse } from 'next/server';
import { equalSecret } from '@/lib/server/owner-account-首次账号-v94';
import { createAuthSessionToken, getWebAuthConfig } from '@/lib/server/auth';
import { isPairingOriginAllowed } from '@/lib/server/mobile-access-外网入口-v1';
import { limitAuthenticationAttempts } from '@/lib/server/mobile-pairing-设备配对-v1';

export async function POST(request: Request) {
  const headers = { 'Cache-Control': 'no-store' };
  if (!isPairingOriginAllowed(request)) return NextResponse.json({ error: '请求来源无效。' }, { status: 403, headers });
  try { limitAuthenticationAttempts('login', request.headers.get('x-forwarded-for') || 'local'); }
  catch { return NextResponse.json({ error: '请稍后重试。' }, { status: 429, headers }); }
  const body = await request.json().catch(() => null);
  if (!equalSecret(body?.secret, process.env.CODEXBRIDGE_WEB_SESSION_SECRET || '')) return NextResponse.json({ error: '电脑端验证失败。' }, { status: 403, headers });
  const config = getWebAuthConfig();
  if (!config.enabled || !config.username || !config.password) return NextResponse.json({ error: '请先在电脑端设置登录账号。' }, { status: 409, headers });
  const response = NextResponse.json({ ok: true }, { headers });
  response.cookies.set(config.cookieName, await createAuthSessionToken(config.username, config.password), { httpOnly: true, sameSite: 'lax', secure: config.secureCookie, maxAge: config.maxAgeSeconds, path: '/' });
  return response;
}
