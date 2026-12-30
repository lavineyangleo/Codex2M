type Entry = { path: string; state: 'pending' | 'running'; promise: Promise<Response> };
const shared = globalThis as typeof globalThis & { knowledgeTagQueueV190?: { tail: Promise<void>; entries: Map<string, Entry> } };
const queue = shared.knowledgeTagQueueV190 ??= { tail: Promise.resolve(), entries: new Map() };
export function taggingStates() { return Array.from(queue.entries.values(), ({ path, state }) => ({ path, state })); }
export function enqueueTagging(path: string, work: () => Promise<Response>): Promise<Response> {
  const existing = queue.entries.get(path);
  if (existing) return existing.promise.then(response => response.clone());
  const entry = { path, state: 'pending' as const } as Entry;
  const run = queue.tail.then(async () => {
    entry.state = 'running';
    try { return await work(); } finally { queue.entries.delete(path); }
  });
  entry.promise = run;
  queue.entries.set(path, entry);
  queue.tail = run.then(() => undefined, () => undefined);
  return run.then(response => response.clone());
}
