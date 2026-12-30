import { createHash } from 'node:crypto';
import type { DesktopProject } from './desktop-桌面状态-v1';
import type { WebCodexThreadSummary } from './queries';

export function directoryVersion(threads: WebCodexThreadSummary[], projects: DesktopProject[]) {
  return createHash('sha256').update(JSON.stringify([threads, projects])).digest('base64url');
}
