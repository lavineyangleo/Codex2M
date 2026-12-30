import { CodexThreadPane } from '@/components/codex-sessions-shell';
import { redirect } from 'next/navigation';
import { resolveWebThreadId } from '@/lib/server/thread-lifecycle-会话生命周期-v1';
import { readWebCodexThreadSettings } from '@/lib/server/queries';
import { getInitialCodexDirectory } from '@/lib/server/workspace-首屏目录-v265';
import { readThreadSnapshot } from '@/lib/server/thread-snapshot-对话状态-v264';

export const dynamic = 'force-dynamic';

export default async function CodexThreadDetailPage({
  params,
}: {
  params: Promise<{ threadId: string }>;
}) {
  const { threadId } = await params;
  const resolvedId = resolveWebThreadId(threadId);
  if (resolvedId !== threadId) redirect(`/sessions/codex/${encodeURIComponent(resolvedId)}`);
  const [{ threads }, initialMessages] = await Promise.all([
    getInitialCodexDirectory(),
    readThreadSnapshot(threadId, 8, false, false),
  ]);
  const initialThread = threads.find((thread) => thread.threadId === threadId) ?? null;

  return (
    <CodexThreadPane
      key={threadId}
      initialThreadHasMore={initialMessages.hasMore}
      initialThreadMessages={initialMessages.items}
      initialThreadSettings={readWebCodexThreadSettings(initialThread)}
      initialThreadSummary={initialThread}
      threadId={threadId}
    />
  );
}
