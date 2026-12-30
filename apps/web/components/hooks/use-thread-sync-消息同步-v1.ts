'use client';

import { useEffect, useRef, useState, type RefObject } from 'react';
import { turnLabels, type ThreadSnapshot, type ThreadProgress } from '@/lib/thread-progress-轮次快照-v264';

export type ThreadSyncStatus = 'connecting' | 'synced' | 'sending' | 'paused' | 'offline' | 'reconnecting' | 'unknown';
export type ThreadSyncState = { status: ThreadSyncStatus; lastSyncedAt: number | null };
export type ManualThreadRefresh = RefObject<(() => Promise<ThreadProgress>) | null>;

export function useThreadSync({ threadId, sending, onSnapshot, manualRefreshRef }: {
  threadId: string;
  sending: boolean;
  onSnapshot: (page: ThreadSnapshot) => void;
  manualRefreshRef: ManualThreadRefresh;
}) {
  const callbacks = useRef({ onSnapshot, sending });
  const [state, setState] = useState<ThreadSyncState>({ status: 'connecting', lastSyncedAt: null });
  const [progress, setProgress] = useState<ThreadProgress | null>(null);
  useEffect(() => { callbacks.current = { onSnapshot, sending }; }, [onSnapshot, sending]);
  useEffect(() => {
    let disposed = false;
    let etag: string | null = null;
    let previous: ThreadProgress | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let active: { controller: AbortController; manual: boolean; task: Promise<ThreadProgress> } | null = null;
    let failures = 0;
    setProgress(null);
    setState({ status: 'connecting', lastSyncedAt: null });
    function status(value: ThreadSyncStatus) {
      if (!disposed) setState(current => current.status === value ? current : { ...current, status: value });
    }
    function cancel() {
      clearTimeout(timer);
      active?.controller.abort();
      active = null;
    }
    function refresh(manual = false): Promise<ThreadProgress> {
      if (disposed || document.hidden) return Promise.reject(new Error('请返回当前对话后重试'));
      if (!navigator.onLine) {
        status('offline');
        return Promise.reject(new Error('网络已断开，恢复后自动同步'));
      }
      if (active && (!manual || active.manual)) return active.task;
      // A tap cancels the older poll, including its timer and any slow JSON body.
      cancel();
      const controller = new AbortController();
      const task = Promise.resolve().then(() => perform(controller, manual));
      active = { controller, manual, task };
      return task;
    }
    async function perform(controller: AbortController, manual: boolean): Promise<ThreadProgress> {
      const timeout = setTimeout(() => controller.abort(), 15000);
      function checkRequest() {
        if (disposed || controller.signal.aborted || active?.controller !== controller) throw new Error('本次同步已取消');
      }
      try {
        checkRequest();
        const response = await fetch(`/api/codex-threads/${encodeURIComponent(threadId)}/messages?limit=40&progress=1${manual ? '&refresh=1' : ''}`, {
          cache: 'no-store', signal: controller.signal,
          headers: !manual && etag ? { 'If-None-Match': etag } : {},
        });
        checkRequest();
        if (response.status !== 304 || manual || !previous) {
          if (!response.ok) throw new Error(response.status === 401 ? '登录已失效，请重新连接电脑' : '暂时无法读取电脑端记录');
          const page = await response.json() as ThreadSnapshot;
          checkRequest();
          const p = page.progress;
          if (!Array.isArray(page.items) || typeof page.hasMore !== 'boolean' || !p || !Array.isArray(p.items)
            || !Object.hasOwn(turnLabels, p.status) || p.running !== (p.status === 'inProgress') || (p.running && !p.turnId)) {
            throw new Error('电脑端未返回完整的轮次状态');
          }
          callbacks.current.onSnapshot(page);
          previous = p;
          setProgress(p);
          etag = response.headers.get('etag');
        }
        failures = 0;
        setState({ status: previous.status === 'unknown' ? 'unknown' : 'synced', lastSyncedAt: Date.now() });
        return previous;
      } catch (error) {
        if (!disposed && active?.controller === controller) {
          failures++;
          status(navigator.onLine ? 'reconnecting' : 'offline');
        }
        throw controller.signal.aborted ? new Error('同步超时或已取消，请重试') : error;
      } finally {
        clearTimeout(timeout);
        if (active?.controller === controller) {
          active = null;
          if (!disposed && navigator.onLine && !document.hidden) {
            const busy = callbacks.current.sending || previous?.running || previous?.status === 'unknown';
            timer = setTimeout(wake, failures ? Math.min(15000, 2500 * 2 ** failures) : busy ? 2500 : 5000);
          }
        }
      }
    }
    const manualRefresh = () => refresh(true);
    manualRefreshRef.current = manualRefresh;
    function wake() { void refresh().catch(() => { /* state and retry are handled by perform */ }); }
    function visibility() {
      if (!document.hidden) wake();
      else { cancel(); status('paused'); }
    }
    function offline() { cancel(); status('offline'); }
    visibility();
    window.addEventListener('focus', wake);
    window.addEventListener('online', wake);
    window.addEventListener('offline', offline);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      disposed = true;
      cancel();
      if (manualRefreshRef.current === manualRefresh) manualRefreshRef.current = null;
      window.removeEventListener('focus', wake);
      window.removeEventListener('online', wake);
      window.removeEventListener('offline', offline);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, [threadId, manualRefreshRef]);
  return { sync: state, progress };
}
