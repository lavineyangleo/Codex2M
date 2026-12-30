import { NextResponse } from 'next/server';
import { readTaskNotifications } from '@/lib/server/task-notifications-任务摘要-v246';

export const dynamic = 'force-dynamic';
export async function GET() {
  try { return NextResponse.json(await readTaskNotifications(), { headers: { 'Cache-Control': 'no-store' } }); }
  catch { return NextResponse.json({ error: '电脑任务状态暂不可读，请稍后重试。' }, { status: 503, headers: { 'Cache-Control': 'no-store' } }); }
}
