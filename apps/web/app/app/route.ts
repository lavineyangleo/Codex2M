import { cookies } from 'next/headers';
import { getWebAuthConfig, isAuthenticatedCookie } from '@/lib/server/auth';
export const dynamic = 'force-dynamic';
export async function GET() {
  const config = getWebAuthConfig();
  const authenticated = await isAuthenticatedCookie((await cookies()).get(config.cookieName)?.value);
  return new Response(null, { status: 307, headers: {
    Location: authenticated ? '/sessions' : '/pair', 'Cache-Control': 'private, no-store',
  } });
}
