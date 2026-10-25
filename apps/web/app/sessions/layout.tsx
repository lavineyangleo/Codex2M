import type { ReactNode } from 'react';
import { CodexWorkspaceProvider } from '@/components/codex-workspace-context';
import { listWebCodexThreads } from '@/lib/server/queries';
import { readDesktopState } from '@/lib/server/desktop-桌面状态-v1';

export const dynamic = 'force-dynamic';

export default async function SessionsLayout({
  children,
}: {
  children: ReactNode;
}) {
  const initialThreads = await listWebCodexThreads();

  return (
    <CodexWorkspaceProvider initialThreads={initialThreads} initialProjects={readDesktopState()?.projects ?? []}>
      {children}
    </CodexWorkspaceProvider>
  );
}
