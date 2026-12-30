import type { WebCodexThreadMessage } from './server/queries';

export type MessagePage = { items: WebCodexThreadMessage[]; hasMore: boolean };

/** Replace the authoritative recent window, keeping only older, already loaded history. */
export function mergeMessageWindow(current: MessagePage, incoming: MessagePage): MessagePage {
  const ids = new Set(incoming.items.map(message => message.id));
  const overlap = current.items.findIndex(message => ids.has(message.id));
  const prefix = incoming.hasMore && overlap > 0
    ? current.items.slice(0, overlap).filter(message => message.source === 'history'
      && !message.pending && !ids.has(message.id))
    : [];
  const items = [...prefix, ...incoming.items];
  // A missed window is replaced by the latest page; older messages remain reachable by cursor.
  const hasMore = prefix.length ? current.hasMore : incoming.hasMore;
  if (hasMore === current.hasMore && JSON.stringify(items) === JSON.stringify(current.items)) return current;
  return { items, hasMore };
}

export type LocalReply = {
  user: WebCodexThreadMessage;
  assistant: WebCodexThreadMessage;
  turnId: string | null;
};

// History is the only persisted list. Keep the unsaved draft and streamed fragment
// separate until they can be reconciled against the exact desktop turn.
export function withLocalReply(history: WebCodexThreadMessage[], reply: LocalReply | null) {
  if (!reply) return history;
  const { user, assistant, turnId } = reply;
  const same = turnId ? history.filter(m => m.turnId === turnId) : [];
  const savedUser = same.some(m => m.role === 'user');
  const savedAnswer = same.slice().reverse().find(m => m.role === 'assistant' && !m.pending && m.text);
  const progress = same.find(m => m.pending);
  if (savedAnswer && !assistant.pending && !assistant.failed) return history;
  // While the run is queued it has no turn id. Do not confuse it with an
  // earlier, identical question or conclude that it has already completed.
  const result = history.filter(m => m !== progress);
  if (!savedUser) result.push(user);
  const replaceFragment = savedAnswer && assistant.text.startsWith(savedAnswer.text);
  if (replaceFragment) result.splice(result.indexOf(savedAnswer), 1);
  const process = progress?.processText || savedAnswer?.processText || '';
  result.push({
    ...assistant,
    turnId: turnId ?? undefined,
    artifacts: replaceFragment ? savedAnswer.artifacts : assistant.artifacts,
    text: savedAnswer && !replaceFragment && savedAnswer.text.startsWith(assistant.text) ? '' : assistant.text,
    processText: process.length > (assistant.processText?.length ?? 0) ? process : assistant.processText,
    processPending: Boolean(assistant.pending && (process || assistant.processText)),
    activity: assistant.pending ? progress?.activity ?? assistant.activity : null,
  });
  return result;
}
