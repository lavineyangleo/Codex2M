'use client';

import { useEffect, useRef, useState } from 'react';
import type { MessagePage } from '@/lib/message-sync-消息合并-v1';

export type ThreadSyncStatus = 'connecting' | 'synced' | 'sending' | 'paused' | 'offline' | 'reconnecting';
export type ThreadSyncState = { status: ThreadSyncStatus; lastSyncedAt: number | null };

export function useThreadSync({ threadId, paused, onSnapshot, onStateChange }: {
  threadId: string;
  paused: boolean;
  onSnapshot: (page: MessagePage) => void;
  onStateChange?: (state: ThreadSyncState) => void;
}) {
  const callbacks = useRef({ onSnapshot, onStateChange });
  const [state, setState] = useState<ThreadSyncState>({ status: 'connecting', lastSyncedAt: null });
  useEffect(() => { callbacks.current = { onSnapshot, onStateChange }; }, [onSnapshot, onStateChange]);
  useEffect(() => { callbacks.current.onStateChange?.(state); }, [state]);

  useEffect(() => {
    let disposed = false;
    let etag: string | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let controller: AbortController | null = null;
    let failures = 0;
    setState({ status: paused ? 'sending' : 'connecting', lastSyncedAt: null });
    function status(value: ThreadSyncStatus) {
      if (!disposed) setState(current => current.status === value ? current : { ...current, status: value });
    }
    async function refresh() {
      clearTimeout(timer);
      if (disposed || paused || controller) return;
      if (!navigator.onLine) { status('offline'); return; }
      if (document.visibilityState !== 'visible') { status('paused'); return; }
      const requestController = new AbortController();
      controller = requestController;
      const timeout = setTimeout(() => requestController.abort(), 15000);
      try {
        const response = await fetch(`/api/codex-threads/${encodeURIComponent(threadId)}/messages?limit=40`, {
          cache: 'no-store', signal: requestController.signal,
          headers: etag ? { 'If-None-Match': etag } : {},
        });
        if (disposed || requestController.signal.aborted) return;
        if (response.status !== 304) {
          if (!response.ok) throw new Error('history_unavailable');
          const page = await response.json() as MessagePage;
          if (disposed || requestController.signal.aborted) return;
          if (!Array.isArray(page.items) || typeof page.hasMore !== 'boolean') throw new Error('invalid_history');
          callbacks.current.onSnapshot(page);
          etag = response.headers.get('etag');
        }
        failures = 0;
        setState({ status: 'synced', lastSyncedAt: Date.now() });
      } catch {
        if (!disposed && document.visibilityState === 'visible') {
          failures += 1;
          status(navigator.onLine ? 'reconnecting' : 'offline');
        }
      } finally {
        clearTimeout(timeout);
        controller = null;
        if (!disposed && !paused && navigator.onLine && document.visibilityState === 'visible') {
          timer = setTimeout(() => void refresh(), Math.min(15000, 2000 * 2 ** Math.min(failures, 3)));
        }
      }
    }
    const wake = () => { void refresh(); };
    const hideOrWake = () => {
      if (document.visibilityState === 'visible') wake();
      else { clearTimeout(timer); controller?.abort(); status('paused'); }
    };
    const offline = () => { clearTimeout(timer); controller?.abort(); status('offline'); };
    void refresh();
    window.addEventListener('focus', wake);
    window.addEventListener('online', wake);
    window.addEventListener('offline', offline);
    document.addEventListener('visibilitychange', hideOrWake);
    return () => {
      disposed = true; clearTimeout(timer); controller?.abort();
      window.removeEventListener('focus', wake);
      window.removeEventListener('online', wake);
      window.removeEventListener('offline', offline);
      document.removeEventListener('visibilitychange', hideOrWake);
    };
  }, [threadId, paused]);
  return state;
}
