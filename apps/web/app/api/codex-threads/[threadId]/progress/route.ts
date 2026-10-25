import { readExecutionProgress } from '@/lib/server/execution-progress-执行明细-v50';
import { readNativeThreadContext } from '@/lib/server/desktop-context-桌面上下文-v49';
export const dynamic = 'force-dynamic';
export async function GET(_request: Request, context: { params: Promise<{ threadId: string }> }) {
  const { threadId } = await context.params;
  if (!readNativeThreadContext(threadId)) return Response.json({ error: 'not_found' }, { status: 404 });
  try { return Response.json(readExecutionProgress(threadId), { headers: { 'Cache-Control': 'no-store' } }); }
  catch { return Response.json({ error: '进展暂时不可用' }, { status: 503 }); }
}
