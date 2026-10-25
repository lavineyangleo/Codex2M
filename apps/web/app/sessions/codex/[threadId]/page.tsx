import { CodexThreadPane } from '@/components/codex-sessions-shell';
import { redirect } from 'next/navigation';
import { resolveWebThreadId } from '@/lib/server/thread-lifecycle-会话生命周期-v1';
import { getWebCodexThreadDetail, getWebCodexThreadRecentMessages, getWebCodexThreadSettings } from '@/lib/server/queries';

export const dynamic = 'force-dynamic';

export default async function CodexThreadDetailPage({
  params,
}: {
  params: Promise<{ threadId: string }>;
}) {
  const { threadId } = await params;
  const resolvedId = resolveWebThreadId(threadId);
  if (resolvedId !== threadId) redirect(`/sessions/codex/${encodeURIComponent(resolvedId)}`);
  const initialThreadDetail = await getWebCodexThreadDetail(threadId);
  const initialMessages = await getWebCodexThreadRecentMessages(threadId, 8);
  const initialSettings = await getWebCodexThreadSettings(threadId);

  return (
    <CodexThreadPane
      initialThreadHasMore={initialMessages.hasMore}
      initialThreadMessages={initialMessages.items}
      initialThreadSettings={initialSettings}
      initialThreadSummary={initialThreadDetail?.thread ?? null}
      threadId={threadId}
    />
  );
}
