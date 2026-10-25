import { NextResponse } from 'next/server';
import { listWebCodexThreads } from '@/lib/server/queries';
import { readDesktopState } from '@/lib/server/desktop-桌面状态-v1';
import { readProjectActivity } from '@/lib/server/project-activity-项目运行-v56';
import { getReplyRunManager } from '@/server/reply-run-manager';

export async function GET() {
  const data = await listWebCodexThreads();
  const projectActivity = await readProjectActivity(data, getReplyRunManager().getActiveThreadIds());
  return NextResponse.json({ data, projects: readDesktopState()?.projects ?? [], projectActivity },
    { headers: { 'Cache-Control': 'no-store' } });
}
