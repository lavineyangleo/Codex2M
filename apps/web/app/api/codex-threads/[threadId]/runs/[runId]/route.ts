import { NextResponse } from 'next/server';
import { getReplyRunManager } from '@/server/reply-run-manager';

export const dynamic = 'force-dynamic';
export async function GET(_request: Request, context: { params: Promise<{ threadId: string; runId: string }> }) {
  const { threadId, runId } = await context.params;
  const snapshot = getReplyRunManager().getSnapshot(runId);
  const headers = { 'Cache-Control': 'private, no-store' };
  if (!snapshot || snapshot.sourceThreadId !== threadId) return NextResponse.json({ error: '回复状态已过期，请重新打开会话查看记录。' }, { status: 404, headers });
  return NextResponse.json(snapshot, { headers });
}
