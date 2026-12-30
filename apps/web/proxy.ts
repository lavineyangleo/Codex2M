import { NextRequest, NextResponse } from 'next/server';
import { getWebAuthConfig, isAuthenticatedCookie } from '@/lib/server/auth';

function redirectTo(request: NextRequest, pathname: string, status = 307, search = '') {
  const normalizedPath = pathname.startsWith('/') ? pathname : `/${pathname}`;
  const location = new URL(`${normalizedPath}${search}`, request.url);
  return NextResponse.redirect(location, status);
}

function isPublicPath(pathname: string) {
  return pathname === '/'
    || pathname.startsWith('/home-v65/')
    || pathname === '/login'
    || pathname === '/app'
    || pathname === '/sw'
    || pathname === '/manifest.webmanifest'
    || pathname.startsWith('/pwa/')
    || pathname === '/pair'
    || pathname === '/api/pairing/redeem'
    // These two endpoints enforce their own dedicated bearer credential.
    || pathname === '/api/mobile-updates/manifest'
    || pathname === '/api/mobile-updates/apk'
    // Native transport validates the already-paired session in its own header.
    || pathname === '/api/local-web'
    || pathname === '/api/auth/setup'
    || pathname === '/api/auth/desktop'
    || pathname.startsWith('/api/auth/login')
    || pathname.startsWith('/_next')
    || pathname.startsWith('/icons/')
    || pathname.startsWith('/generated/')
    || pathname === '/favicon.ico';
}

function isApiPath(pathname: string) {
  return pathname.startsWith('/api/');
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (isPublicPath(pathname)) {
    return NextResponse.next();
  }

  const config = getWebAuthConfig();
  const sessionCookie = request.cookies.get(config.cookieName)?.value;
  const authenticated = await isAuthenticatedCookie(sessionCookie);

  if (authenticated) {
    return NextResponse.next();
  }

  if (isApiPath(pathname)) {
    return NextResponse.json(
      {
        error: config.enabled ? 'Unauthorized' : 'Web auth is not configured',
      },
      { status: 401 },
    );
  }

  if (!config.enabled) {
    return redirectTo(request, '/login', 307, '?error=config');
  }
  if ((pathname === '/knowledge-base/read' || /^\/k\/[a-f0-9]{20}$/.test(pathname))) return redirectTo(request, '/login', 307, '?next='+encodeURIComponent(pathname+request.nextUrl.search));
  return redirectTo(request, '/login');
}

export const config = {
  matcher: ['/((?!_next/static|_next/image).*)'],
};
