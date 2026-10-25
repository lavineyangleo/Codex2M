import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { getWebAuthConfig, isAdminAuthenticatedCookie } from '@/lib/server/auth';
import { isPairingOriginAllowed } from '@/lib/server/mobile-access-外网入口-v1';
import { getEasyTierInstaller } from '@/lib/server/easytier-installer-私人安装-v1';

const headers = { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' };
export async function POST(request: Request) {
  const jar = await cookies();
  if (!isPairingOriginAllowed(request) || !await isAdminAuthenticatedCookie(jar.get(getWebAuthConfig().cookieName)?.value)) {
    return NextResponse.json({ error: '请在电脑端登录后查看私人安装包。' }, { status: 403, headers });
  }
  try { return NextResponse.json(await getEasyTierInstaller(), { headers }); }
  catch { return NextResponse.json({ error: '私人安装包尚未准备好，请稍后重试。' }, { status: 503, headers }); }
}
