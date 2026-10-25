'use client';

import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { MessageArtifacts } from '@/components/message-artifacts-附件预览-v1';
import type { WebCodexThreadMessage } from '@/lib/server/queries';
import { mergeMessageWindow, type MessagePage } from '@/lib/message-sync-消息合并-v1';
import { useThreadSync, type ThreadSyncState } from '@/components/hooks/use-thread-sync-消息同步-v1';
import { ThreadActivityIndicator } from '@/components/thread-activity-处理动画-v1';

type CodexThreadMessagesProps = {
  initialItems: WebCodexThreadMessage[];
  initialHasMore: boolean;
  threadId: string;
  viewportVisible?: boolean;
  syncingPaused?: boolean;
  replyDisconnected?: boolean;
  onSyncStateChange?: (state: ThreadSyncState) => void;
  onHistorySnapshot?: (page: MessagePage) => void;
};

type MessageResponse = {
  items: WebCodexThreadMessage[];
  hasMore: boolean;
};

const HISTORY_PAGE_SIZE = 40;

const MarkdownMessage = memo(function MarkdownMessage({ text }: { text: string }) {
  return (
    <ReactMarkdown
      components={{
        a: ({ node: _node, ...props }) => (
          <a {...props} rel="noreferrer" target="_blank" />
        ),
        code: ({ className, children, ...props }) => {
          const isBlock = typeof className === 'string' && className.includes('language-');
          if (isBlock) {
            return (
              <code className={className} {...props}>
                {children}
              </code>
            );
          }
          return (
            <code {...props}>
              {children}
            </code>
          );
        },
      }}
      remarkPlugins={[remarkGfm]}
    >
      {text}
    </ReactMarkdown>
  );
});

function ProcessChevron({ open }: { open: boolean }) {
  return (
    <svg
      aria-hidden="true"
      className={`thread-message-process-chevron${open ? ' open' : ''}`}
      fill="none"
      height="12"
      viewBox="0 0 12 12"
      width="12"
    >
      <path d="M4 2.5L7.5 6L4 9.5" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7" />
    </svg>
  );
}

type MessageRowProps = {
  disconnected: boolean;
  message: WebCodexThreadMessage;
  onMeasure: (id: string, height: number) => void;
  onToggleProcess: (messageId: string) => void;
  processOpen: boolean;
};

const MessageRow = memo(function MessageRow({
  message,
  onMeasure,
  onToggleProcess,
  processOpen,
  disconnected,
}: MessageRowProps) {
  const rowRef = useRef<HTMLElement | null>(null);

  useLayoutEffect(() => {
    const node = rowRef.current;
    if (!node) {
      return;
    }

    function measure() {
      if (!node) {
        return;
      }
      onMeasure(message.id, node.getBoundingClientRect().height);
    }

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [message.id, onMeasure]);

  return (
    <article
      className={`thread-message ${message.role}${message.pending ? ' pending' : ''}${message.failed ? ' failed' : ''}`}
      data-message-id={message.id}
      ref={rowRef}
    >
      <header className="thread-message-header">
        <strong>{message.role === 'user' ? '你' : 'Codex'}</strong>
        <span>{message.timestamp ? new Date(message.timestamp).toLocaleString('zh-CN') : '未记录'}</span>
      </header>
      <div className="thread-message-stack">
        {message.role === 'assistant' && message.processText ? (
          <div className="thread-message-process">
            <button
              aria-expanded={processOpen}
              className="thread-message-process-toggle"
              onClick={() => onToggleProcess(message.id)}
              type="button"
            >
              <ProcessChevron open={processOpen} />
              <span>{message.processPending ? '查看处理进展' : '查看过程'}</span>
            </button>
            {processOpen ? (
              <div className="thread-message-process-body">
                <MarkdownMessage text={message.processText} />
              </div>
            ) : null}
          </div>
        ) : null}
        <div className="thread-message-body">
          {message.text
            ? <MarkdownMessage text={message.text} />
            : !message.artifacts?.length && !message.pending ? (
                <p className="thread-message-placeholder">
                  {message.pending ? '正在思考…' : '\u00A0'}
                </p>
              ) : null}
          <MessageArtifacts artifacts={message.artifacts ?? []} />
        </div>
        {message.role === 'assistant' && message.pending && !message.failed ? <ThreadActivityIndicator
          activity={message.activity ?? { kind: 'working', label: '正在处理', startedAt: message.timestamp }}
          disconnected={disconnected} /> : null}
      </div>
    </article>
  );
});

export function CodexThreadMessages({
  initialItems, initialHasMore, threadId, viewportVisible = true, syncingPaused = false, replyDisconnected = false, onSyncStateChange, onHistorySnapshot,
}: CodexThreadMessagesProps) {
  const [page, setPage] = useState<MessagePage>({ items: initialItems, hasMore: initialHasMore });
  const { items, hasMore } = page;
  const [loading, setLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [openProcesses, setOpenProcesses] = useState<Record<string, boolean>>({});
  const [showJump, setShowJump] = useState(false);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const currentThread = useRef(threadId);
  const pinned = useRef(true);
  const scrollFrame = useRef<number | null>(null);
  const restore = useRef<{ height: number; top: number } | null>(null);
  const historyRequest = useRef<AbortController | null>(null);

  useEffect(() => {
    if (currentThread.current !== threadId) {
      currentThread.current = threadId;
      pinned.current = true;
      setPage({ items: initialItems, hasMore: initialHasMore });
      setOpenProcesses({});
      setHistoryError(null);
      return;
    }
    setPage(current => mergeMessageWindow(current, { items: initialItems, hasMore: initialHasMore }));
  }, [initialItems, initialHasMore, threadId]);

  const sync = useThreadSync({ threadId, paused: syncingPaused, onStateChange: onSyncStateChange,
    onSnapshot: snapshot => {
      setPage(current => mergeMessageWindow(current, snapshot));
      onHistorySnapshot?.(snapshot);
    } });

  useEffect(() => () => { historyRequest.current?.abort(); }, [threadId]);

  const scrollToLatest = useCallback(() => {
    if (scrollFrame.current !== null) cancelAnimationFrame(scrollFrame.current);
    scrollFrame.current = requestAnimationFrame(() => {
      scrollFrame.current = null;
      const viewport = viewportRef.current;
      if (viewport && pinned.current && !restore.current) viewport.scrollTop = viewport.scrollHeight;
    });
  }, []);

  useEffect(() => () => { if (scrollFrame.current !== null) cancelAnimationFrame(scrollFrame.current); }, []);
  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport || !viewportVisible) return;
    if (restore.current) {
      viewport.scrollTop = viewport.scrollHeight - restore.current.height + restore.current.top;
      restore.current = null;
    } else if (pinned.current) scrollToLatest();
  }, [items, viewportVisible, scrollToLatest]);

  const onMeasure = useCallback(() => { if (pinned.current) scrollToLatest(); }, [scrollToLatest]);
  const toggleProcess = useCallback((id: string) => setOpenProcesses(current => ({ ...current, [id]: !current[id] })), []);

  async function loadMore() {
    if (loading || !hasMore || historyRequest.current) return;
    const controller = new AbortController();
    historyRequest.current = controller;
    setLoading(true);
    setHistoryError(null);
    try {
      const firstId = items.find(m => m.source === 'history' && !m.id.startsWith('desktop-progress:'))?.id;
      if (!firstId) return;
      const response = await fetch(`/api/codex-threads/${encodeURIComponent(threadId)}/messages?before=${encodeURIComponent(firstId)}&limit=${HISTORY_PAGE_SIZE}`,
        { cache: 'no-store', signal: controller.signal });
      if (!response.ok) throw new Error('history_failed');
      const data = await response.json() as MessageResponse;
      if (controller.signal.aborted) return;
      const viewport = viewportRef.current;
      if (viewport) restore.current = { height: viewport.scrollHeight, top: viewport.scrollTop };
      pinned.current = false;
      setPage(current => {
        // A newer window can arrive while this request is pending; never splice across a gap.
        if (current.items.find(m => m.source === 'history' && !m.id.startsWith('desktop-progress:'))?.id !== firstId) return current;
        const ids = new Set(current.items.map(m => m.id));
        return { items: [...data.items.filter(m => !ids.has(m.id)), ...current.items], hasMore: data.hasMore };
      });
    } catch { if (!controller.signal.aborted) setHistoryError('更早消息加载失败，请重试。'); }
    finally { if (!controller.signal.aborted) setLoading(false); historyRequest.current = null; }
  }

  return <div className="thread-messages">
    <div className="thread-messages-viewport" ref={viewportRef}
      onWheel={e => { if (e.deltaY < 0) pinned.current = false; }}
      onTouchStart={() => { pinned.current = false; }}
      onKeyDown={e => { if (['ArrowUp', 'PageUp', 'Home'].includes(e.key)) pinned.current = false; }}
      onScroll={() => {
        const viewport = viewportRef.current;
        if (!viewport) return;
        const atBottom = viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight < 48;
        if (atBottom) pinned.current = true;
        setShowJump(!atBottom);
      }}>
      {hasMore ? <div className="thread-messages-load-more">
        <button type="button" disabled={loading} onClick={() => void loadMore()}>{loading ? '加载中…' : '加载更早消息'}</button>
      </div> : null}
      {historyError ? <p role="status">{historyError}</p> : null}
      <div className="thread-message-flow">
        {items.map(message => <MessageRow key={message.id} message={message} onMeasure={onMeasure} onToggleProcess={toggleProcess}
          disconnected={syncingPaused ? replyDisconnected : ['offline', 'reconnecting', 'connecting'].includes(sync.status)}
          processOpen={openProcesses[message.id] ?? false} />)}
      </div>
    </div>
    {showJump ? <div className="thread-messages-jump-wrap"><button className="thread-messages-jump" type="button" onClick={() => { pinned.current = true; scrollToLatest(); }}>回到最新消息 ↓</button></div> : null}
  </div>;
}
