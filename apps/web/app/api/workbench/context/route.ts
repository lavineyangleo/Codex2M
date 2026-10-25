import os from 'node:os';
import { readLivePermissions } from '@/server/desktop/permissions-原生权限-v54';
export const dynamic = 'force-dynamic';
export async function GET(request: Request) {
  const threadId = new URL(request.url).searchParams.get('threadId');
  const permissions = threadId && /^[a-f0-9-]{36}$/i.test(threadId) ? await readLivePermissions(threadId) : null;
  return Response.json({ computerName: os.hostname(), checkedAt: Date.now(),
    permissions },
    { headers: { 'Cache-Control': 'no-store' } });
}
