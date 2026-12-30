import net from 'node:net';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { resolveCodexHome } from '../../../../src/providers/codex/auth_state';
import { SharedDesktopClient, sharedDesktopConfiguration } from './shared-client-共享会话-v229';

// Versioned, local-only adapter for the installed desktop's owner/follower protocol.
// Never claims ownership, removes writer locks, or retries a dispatched mutation.
const versions = { initialize: 0, 'thread-owner-discovery': 1,
  'thread-follower-start-turn': 2, 'thread-follower-update-thread-settings': 2,
  'thread-follower-read-model-settings': 1, 'thread-follower-interrupt-turn': 4 };
type Method = keyof typeof versions;
export class DesktopFollower {
  private shared?: SharedDesktopClient;
  private socket!: net.Socket;
  private clientId = 'initializing-client';
  private buffer = Buffer.alloc(0);
  private pending = new Map<string, { resolve: (value: any) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> }>();
  private snapshots = new Map<string, any>();
  private owners = new Map<string, string>();
  private listeners = new Set<() => void>();
  private closed = false;
  private protocolError: Error | null = null;

  static async connect() {
    const client = new DesktopFollower();
    const shared = sharedDesktopConfiguration();
    if (shared) { client.shared = await SharedDesktopClient.connect(shared.url); return client; }
    try {
      await client.open();
      const response = await client.request('initialize', { clientType: 'codex2m' });
      if (!response.result?.clientId) throw new Error('desktop_protocol_mismatch');
      client.clientId = response.result.clientId;
      return client;
    } catch (error) { client.close(); throw error; }
  }
  private async open() {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => { this.close(); reject(new Error('desktop_unavailable')); }, 3000);
      this.socket = net.createConnection(process.platform === 'win32' ? '\\\\.\\pipe\\codex-ipc' : path.join(resolveCodexHome(), 'ipc', 'ipc.sock'));
      this.socket.once('connect', () => { clearTimeout(timer); resolve(); });
      this.socket.on('error', (error: NodeJS.ErrnoException) => {
        clearTimeout(timer);
        reject(new Error(error.code === 'EPERM' || error.code === 'EACCES'
          ? 'desktop_permission_denied' : 'desktop_unavailable'));
        this.close();
      });
      this.socket.on('close', () => this.close());
      this.socket.on('data', chunk => this.receive(Buffer.from(chunk)));
    });
  }
  private send(value: object) {
    if (this.closed || !this.socket?.writable) throw new Error('desktop_unavailable');
    const body = Buffer.from(JSON.stringify(value)), header = Buffer.alloc(4);
    header.writeUInt32LE(body.length); this.socket.write(Buffer.concat([header, body]));
  }
  private receive(chunk: Buffer) {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    while (this.buffer.length >= 4) {
      const length = this.buffer.readUInt32LE();
      if (!length || length > 64 * 1024 * 1024) { this.close(); return; }
      if (this.buffer.length < length + 4) return;
      const raw = this.buffer.subarray(4, length + 4); this.buffer = this.buffer.subarray(length + 4);
      try { this.handle(JSON.parse(raw.toString('utf8'))); } catch { this.close(); return; }
    }
  }
  private handle(message: any) {
    if (message.type === 'client-discovery-request') {
      this.send({ type: 'client-discovery-response', requestId: message.requestId, response: { canHandle: false } });
    } else if (message.type === 'response') {
      const pending = this.pending.get(message.requestId);
      if (pending) {
        this.pending.delete(message.requestId); clearTimeout(pending.timer);
        if (message.resultType === 'success') pending.resolve(message);
        else pending.reject(new Error(String(message.error || 'desktop_request_failed')));
      }
    } else if (message.type === 'broadcast' && message.method === 'thread-stream-state-changed') {
      const { conversationId, hostId, change } = message.params ?? {};
      if (hostId !== 'local' || this.owners.get(conversationId) !== message.sourceClientId) return;
      // v13 retains the owner/revision/snapshot envelope. Verify the installed
      // protocol explicitly instead of silently discarding new desktop events.
      if (![11, 13].includes(message.version)) {
        this.protocolError = new Error('desktop_protocol_mismatch');
        this.close(); return;
      }
      if (change?.type === 'snapshot') this.snapshots.set(conversationId, { revision: change.revision, state: change.conversationState });
      else if (change?.type === 'patches') {
        const snapshot = this.snapshots.get(conversationId);
        if (!snapshot || snapshot.revision !== change.baseRevision) { this.refresh(conversationId); return; }
        for (const patch of change.patches ?? []) {
          if (!Array.isArray(patch.path) || patch.path.some((key: unknown) => ['__proto__', 'prototype', 'constructor'].includes(String(key)))) { this.refresh(conversationId); return; }
          if (!patch.path.length) { snapshot.state = patch.value; continue; }
          let target = snapshot.state;
          for (const key of patch.path.slice(0, -1)) target = target?.[key];
          if (target == null) { this.refresh(conversationId); return; }
          const key = patch.path.at(-1);
          if (patch.op === 'remove') { if (Array.isArray(target)) target.splice(Number(key), 1); else delete target[key]; }
          else if (patch.op === 'add' && Array.isArray(target)) target.splice(Number(key), 0, patch.value);
          else target[key] = patch.value;
        }
        snapshot.revision = change.revision;
      }
      for (const listener of this.listeners) listener();
    }
  }
  private request(method: Method, params: object, targetClientId?: string, timeoutMs = 15000): Promise<any> {
    const requestId = randomUUID();
    return new Promise((resolve, reject) => {
      const mutation = method === 'thread-follower-start-turn' || method === 'thread-follower-update-thread-settings' || method === 'thread-follower-interrupt-turn';
      const timer = setTimeout(() => { this.pending.delete(requestId); reject(new Error(mutation ? 'desktop_outcome_unknown' : 'desktop_read_timeout')); }, timeoutMs);
      this.pending.set(requestId, { resolve, reject, timer });
      try { this.send({ type: 'request', requestId, sourceClientId: this.clientId, version: versions[method], method, params, targetClientId, timeoutMs }); }
      catch (error) { clearTimeout(timer); this.pending.delete(requestId); reject(error); }
    });
  }
  async follow(threadId: string) {
    if (this.shared) return this.shared.follow(threadId);
    if (!/^[a-f0-9-]{36}$/i.test(threadId)) throw new Error('invalid_thread_id');
    try {
      const response = await this.request('thread-owner-discovery', { hostId: 'local', conversationId: threadId }, undefined, 5000);
      this.owners.set(threadId, response.handledByClientId);
      this.refresh(threadId);
      await this.waitFor(() => this.snapshots.has(threadId), 8000);
      return true;
    } catch (error) { if (error instanceof Error && error.message === 'no-client-found') return false; throw error; }
  }
  refresh(threadId: string) {
    if (this.shared) return this.shared.refresh(threadId);
    this.send({ type: 'broadcast', method: 'thread-stream-following-changed', sourceClientId: this.clientId, version: 1,
      targetClientIds: [this.owners.get(threadId)], params: { hostId: 'local', conversationId: threadId, following: true } });
  }
  snapshot(threadId: string): any { return this.shared ? this.shared.snapshot(threadId) : this.snapshots.get(threadId)?.state ?? null; }
  async readSnapshot(threadId: string) {
    if (this.shared) return this.shared.readSnapshot(threadId);
    const previous = this.snapshots.get(threadId);
    this.refresh(threadId);
    await this.waitFor(() => this.snapshots.get(threadId) !== previous, 5000);
    return this.snapshot(threadId);
  }
  async updateSettings(threadId: string, threadSettings: object) {
    if (this.shared) return this.shared.updateSettings(threadId, threadSettings);
    const result = await this.request('thread-follower-update-thread-settings', { conversationId: threadId, threadSettings }, this.owners.get(threadId));
    if (!result.result?.applied) throw new Error('desktop_settings_not_applied');
    this.refresh(threadId);
    return result.result;
  }
  async interruptTurn(threadId: string, expectedTurnId: string) {
    if (this.shared) return this.shared.interruptTurn(threadId, expectedTurnId);
    return this.request('thread-follower-interrupt-turn', { conversationId: threadId, expectedTurnId }, this.owners.get(threadId), 15000);
  }
  async startTurn(threadId: string, text: string, model?: string | null, effort?: string | null) {
    if (this.shared) return this.shared.startTurn(threadId, text, model, effort);
    const clientUserMessageId = randomUUID();
    const response = await this.request('thread-follower-start-turn', { conversationId: threadId, turnStart: {
      request: { threadId, input: [{ type: 'text', text, text_elements: [] }], clientUserMessageId,
        ...(model ? { model } : {}), ...(effort ? { effort } : {}) }, context: { inheritThreadSettings: true },
    } }, this.owners.get(threadId), 30000);
    return { result: response.result?.result, clientUserMessageId };
  }
  async waitFor(predicate: () => boolean, timeoutMs: number) {
    if (this.shared) return this.shared.waitFor(predicate, timeoutMs);
    if (this.protocolError) throw this.protocolError;
    if (predicate()) return;
    return new Promise<void>((resolve, reject) => {
      const check = () => { if (this.protocolError) finish(this.protocolError); else if (this.closed) finish(new Error('desktop_connection_lost')); else if (predicate()) finish(); };
      const finish = (error?: Error) => { clearTimeout(timer); this.listeners.delete(check); error ? reject(error) : resolve(); };
      const timer = setTimeout(() => finish(new Error('desktop_read_timeout')), timeoutMs);
      this.listeners.add(check); check();
    });
  }
  close() {
    if (this.shared) { this.shared.close(); return; }
    if (this.closed) return;
    this.closed = true; this.socket?.destroy();
    for (const pending of this.pending.values()) { clearTimeout(pending.timer); pending.reject(new Error('desktop_connection_lost')); }
    this.pending.clear(); for (const listener of this.listeners) listener();
  }
}
