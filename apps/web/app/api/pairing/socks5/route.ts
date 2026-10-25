import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { getWebAuthConfig, isAdminAuthenticatedCookie } from '@/lib/server/auth';
import { isPairingOriginAllowed } from '@/lib/server/mobile-access-外网入口-v1';
import { saveSocksLink, socksStatus } from '@/lib/server/socks-settings-代理配置-v93';

const headers = { 'Cache-Control': 'private, no-store' };
async function authorized(request: Request) {
  const jar = await cookies();
  return isPairingOriginAllowed(request) && await isAdminAuthenticatedCookie(jar.get(getWebAuthConfig().cookieName)?.value);
}
export async function GET(request: Request) {
  if (!await authorized(request)) return NextResponse.json({ error: '请使用电脑端账号登录后管理连接。' }, { status: 403, headers });
  try { return NextResponse.json(socksStatus(), { headers }); }
  catch { return NextResponse.json({ error: '连接配置读取失败，请检查本机配置文件。' }, { status: 500, headers }); }
}
export async function PUT(request: Request) {
  if (!await authorized(request)) return NextResponse.json({ error: '请使用电脑端账号登录后管理连接。' }, { status: 403, headers });
  const body = await request.json().catch(() => null);
  try { return NextResponse.json(saveSocksLink(body?.link), { headers }); }
  catch (error) {
    const message = error instanceof Error && !('code' in error) && !(error instanceof SyntaxError) ? error.message : '保存失败，请检查本机配置文件权限。';
    return NextResponse.json({ error: message }, { status: 400, headers });
  }
}
