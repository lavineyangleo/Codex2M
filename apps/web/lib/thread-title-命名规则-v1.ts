export const MAX_THREAD_TITLE_LENGTH = 80;
const AUTO_TITLE_LENGTH = 36;

export function isUnnamedThread(title: string | null | undefined): boolean {
  return !title?.trim() || /^(新聊天|新对话|未命名会话|未命名|new chat|new conversation|untitled|新线程\d+)$/iu.test(title.trim());
}

export function validateThreadTitle(value: unknown): string {
  const title = typeof value === 'string' ? value.replace(/[\s\u0000-\u001f\u007f]+/gu, ' ').trim() : '';
  if (!title) throw new Error('请输入聊天名称。');
  if (Array.from(title).length > MAX_THREAD_TITLE_LENGTH) throw new Error(`聊天名称不能超过 ${MAX_THREAD_TITLE_LENGTH} 个字符。`);
  return title;
}

/** A deterministic title extracted from real user content; no extra model turn is created. */
export function titleFromUserMessages(messages: ReadonlyArray<{ role: string; text: string }>): string | null {
  for (const message of messages) {
    if (message.role !== 'user') continue;
    let text = message.text;
    const marker = text.indexOf('## My request:');
    if (marker >= 0) text = text.slice(marker + '## My request:'.length);
    text = text.replace(/<in-app-browser-context[\s\S]*?<\/in-app-browser-context>/gu, '')
      .replace(/<send_user_message_question_reply>[\s\S]*?<\/send_user_message_question_reply>/gu, '')
      .replace(/```[\s\S]*?```/gu, '')
      .replace(/!\[[^\]]*\]\([^)]*\)/gu, '')
      .replace(/\[([^\]]+)\]\([^)]*\)/gu, '$1')
      .split(/\r?\n/u).map(line => line.replace(/^\s*(?:#{1,6}\s+|[-*>]\s+)/u, '').trim())
      .find(line => line && !/^<[^>]+>$/u.test(line)) ?? '';
    text = text.replace(/[`*_]/gu, '').replace(/\s+/gu, ' ').replace(/^(?:请帮我|请帮助我|帮我|麻烦你|请)(?=\S)/u, '').trim();
    if (!text) continue;
    const sentence = text.split(/[。！？\n]/u)[0]?.trim() || text;
    const characters = Array.from(sentence);
    return characters.length > AUTO_TITLE_LENGTH
      ? characters.slice(0, AUTO_TITLE_LENGTH - 1).join('').replace(/[，,、；;：:\s]+$/u, '') + '…'
      : sentence;
  }
  return null;
}
