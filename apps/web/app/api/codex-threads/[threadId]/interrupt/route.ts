import { DesktopFollower } from '@/server/desktop/native-follower-桌面会话-v54';
import { desktopTurns } from '@/server/desktop/reply-owner-桌面续聊-v54';
import { formatWebReplyError } from '@/lib/reply-errors-发送错误-v1';
export const dynamic = 'force-dynamic';
type Context = { params: Promise<{ threadId: string }> };
async function handle(request: Request, context: Context, interrupt: boolean) {
  const { threadId } = await context.params;
  if (!/^[a-f0-9-]{36}$/i.test(threadId)) return Response.json({ error: '无效聊天' }, { status: 400 });
  let client: DesktopFollower | undefined;
  try {
    client = await DesktopFollower.connect();
    if (!await client.follow(threadId)) return Response.json({ available: false, turnId: null });
    const active = desktopTurns(client.snapshot(threadId)).find(t => t.status === 'inProgress');
    const turnId = active?.turnId ?? active?.id ?? null;
    if (!interrupt) return Response.json({ available: true, turnId }, { headers: { 'Cache-Control': 'no-store' } });
    const body = await request.json();
    if (!turnId || body.turnId !== turnId) return Response.json({ error: '当前回复已结束或已切换，请刷新状态。' }, { status: 409 });
    await client.interruptTurn(threadId, turnId);
    await client.waitFor(() => !desktopTurns(client!.snapshot(threadId)).some(t => (t.turnId ?? t.id) === turnId && t.status === 'inProgress'), 8000);
    return Response.json({ stopped: true });
  } catch (error) {
    return Response.json({ error: formatWebReplyError(error instanceof Error ? error.message : '停止失败') }, { status: 503 });
  } finally { client?.close(); }
}
export const GET = (request: Request, context: Context) => handle(request, context, false);
export const POST = (request: Request, context: Context) => handle(request, context, true);
