import { serviceWorkerSource } from '@/lib/pwa/service-worker-离线缓存-v1';
export function GET() {
  return new Response(serviceWorkerSource, { headers: {
    'Content-Type': 'application/javascript; charset=utf-8',
    'Cache-Control': 'no-cache, no-store, must-revalidate',
    'Service-Worker-Allowed': '/',
    'Content-Security-Policy': "default-src 'self'; script-src 'self'",
  } });
}
