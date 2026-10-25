import { MobilePair } from '@/components/mobile-connect-手机连接-v1';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getWebAuthConfig, isAuthenticatedCookie } from '@/lib/server/auth';
export const dynamic = 'force-dynamic';
export const metadata = { title: '连接你的电脑 · CodexBridge', robots: { index: false, follow: false }, referrer: 'no-referrer' };
export default async function PairPage() {
  const jar = await cookies();
  if (await isAuthenticatedCookie(jar.get(getWebAuthConfig().cookieName)?.value)) redirect('/sessions');
  return <MobilePair />;
}
