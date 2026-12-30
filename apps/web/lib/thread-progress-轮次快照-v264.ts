import type { MessagePage } from './message-sync-消息合并-v1';

export const turnLabels = {
  idle: '暂无任务', inProgress: '进行中', completed: '已完成',
  interrupted: '已中断', failed: '失败', unknown: '状态待确认',
} as const;
export type TurnStatus = keyof typeof turnLabels;
export type ProgressItem = {
  id: string; type: string; title: string;
  status: 'running' | 'completed' | 'failed' | 'recorded';
  command: string; summary: string; tool: string;
  exitCode: number | null; durationMs: number | null;
  files: Array<{ name: string; counts: { added: number; removed: number } | null }>;
};
export type ThreadProgress = {
  available: boolean; running: boolean; turnId?: string; status: TurnStatus;
  items: ProgressItem[]; checkedAt: number; limit?: number;
};
export type ThreadSnapshot = MessagePage & { progress: ThreadProgress };

export function isTerminal(status: TurnStatus) {
  return status === 'completed' || status === 'interrupted' || status === 'failed';
}
