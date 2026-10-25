import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { getWebAuthConfig, isAdminAuthenticatedCookie } from '@/lib/server/auth';
import { isPairingOriginAllowed } from '@/lib/server/mobile-access-外网入口-v1';
import { createEasyTierOnboarding } from '@/lib/server/easytier-onboarding-扫码配置-v1';

const headers = { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' };
export async function POST(request: Request) {
  const jar = await cookies();
  if (!isPairingOriginAllowed(request) || !await isAdminAuthenticatedCookie(jar.get(getWebAuthConfig().cookieName)?.value)) {
    return NextResponse.json({ error: '请在电脑端登录后生成组网配置。' }, { status: 403, headers });
  }
  try { return NextResponse.json(await createEasyTierOnboarding(), { headers }); }
  catch { return NextResponse.json({ error: '扫码配置暂未就绪，请检查 EasyTier 服务和扫码入口。' }, { status: 503, headers }); }
}
