import { NextResponse } from 'next/server';
import { createHash } from 'node:crypto';
import { listWebCodexThreadMessages } from '@/lib/server/queries';
import { resolveWebThreadId } from '@/lib/server/thread-lifecycle-会话生命周期-v1';

export async function GET(
  request: Request,
  context: { params: Promise<{ threadId: string }> },
) {
  const { threadId } = await context.params;
  const { searchParams } = new URL(request.url);
  const offset = Number.parseInt(searchParams.get('offset') ?? '0', 10);
  const limit = Number.parseInt(searchParams.get('limit') ?? '40', 10);

  const safeOffset = Number.isNaN(offset) ? 0 : Math.max(0, offset);
  const safeLimit = Number.isNaN(limit) ? 40 : Math.max(1, Math.min(limit, 80));

  try {
    const data = await listWebCodexThreadMessages(resolveWebThreadId(threadId), safeOffset, safeLimit, searchParams.get('before'), true);
    const etag = `"${createHash('sha256').update(JSON.stringify(data)).digest('hex')}"`;
    const headers = { 'Cache-Control': 'private, no-cache, no-store', ETag: etag };
    if (request.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers });
    return NextResponse.json(data, { headers });
  } catch (error) {
    const missingCursor = error instanceof Error && error.message === 'history_cursor_missing';
    return NextResponse.json({ error: missingCursor ? '历史位置已变化，请刷新后重试。' : '本机消息暂时无法读取，正在重连。' },
      { status: missingCursor ? 409 : 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
