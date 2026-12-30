import { cache } from 'react';
import { readDesktopState } from './desktop-桌面状态-v1';
import { listWebCodexThreads } from './queries';

export const getInitialCodexDirectory = cache(async () => {
  const desktop = readDesktopState();
  return {
    threads: await listWebCodexThreads(desktop),
    projects: desktop?.projects ?? [],
  };
});
