/** Public execution metadata only: no reasoning text, command arguments, or tool results. */
export type ThreadActivity = {
  kind: 'connecting' | 'working' | 'tool' | 'responding' | 'approval';
  label: string;
  detail?: string;
  startedAt: string | null;
};

export function toolActivityLabel(type: string): string | null {
  const labels: Record<string, string> = {
    commandExecution: '正在运行命令', fileChange: '正在修改文件',
    mcpToolCall: '正在调用工具', dynamicToolCall: '正在调用工具',
    webSearch: '正在搜索网页', imageGeneration: '正在生成图片',
    collabAgentToolCall: '正在协调任务',
  };
  return labels[type] ?? null;
}

export function safeToolName(value: unknown): string | undefined {
  // Names are identifiers; never forward arbitrary arguments or executable text.
  return typeof value === 'string' && /^[a-zA-Z0-9_.:/-]{1,80}$/.test(value) ? value : undefined;
}
