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
