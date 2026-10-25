import { updateLivePermissions } from '@/server/desktop/permissions-原生权限-v54';
import { formatWebReplyError } from '@/lib/reply-errors-发送错误-v1';
export const dynamic = 'force-dynamic';
export async function POST(request: Request) {
  const input = await request.json().catch(() => null);
  if (!/^[a-f0-9-]{36}$/i.test(input?.threadId ?? '') || !['default-permissions', 'full-access'].includes(input?.mode)) {
    return Response.json({ error: '无效的会话或权限选项。' }, { status: 400 });
  }
  try {
    const permissions = await updateLivePermissions(input.threadId, input.mode);
    // Preserve the v54 receipt for already-open APK pages; source distinguishes
    // durable native storage from confirmation by a live desktop owner.
    return Response.json({ ok: true, permissions, desktopSync: 'confirmed', confirmation: permissions.source === 'saved' ? 'saved' : 'live' }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.warn('Native permission update:', input.threadId, error instanceof Error ? error.message : String(error));
    return Response.json({ error: formatWebReplyError(error instanceof Error ? error.message : String(error)) }, { status: 409 });
  }
}
