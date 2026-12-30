import type { ReactNode } from 'react';
import { CodexWorkspaceProvider } from '@/components/codex-workspace-context';
import { getInitialCodexDirectory } from '@/lib/server/workspace-首屏目录-v265';
import { directoryVersion } from '@/lib/server/directory-目录版本-v265';

export const dynamic = 'force-dynamic';

export default async function SessionsLayout({
  children,
}: {
  children: ReactNode;
}) {
  const { threads, projects } = await getInitialCodexDirectory();

  return (
    <CodexWorkspaceProvider initialThreads={threads} initialProjects={projects}
      initialDirectoryVersion={directoryVersion(threads, projects)}>
      {children}
    </CodexWorkspaceProvider>
  );
}
