'use client';
import { useThreadStop } from './use-thread-stop-停止回复-v87';
import { ComposerLoading } from './composer-loading-输入框预加载-v86';
import { useChatAttachments } from './attachments-聊天附件-v49';
import { ChatSkills } from './skills-聊天检索-v49';
import { DesktopStatus } from './desktop-state-设备与权限-v49';
import { ExecutionProgress } from './execution-progress-执行进展-v50';
import { BrandLogo } from '@/components/brand-品牌标识-v2';

import type { FormEvent } from 'react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAnchoredPopover } from './hooks/use-anchored-popover-弹层定位-v1';
import { useRouter } from 'next/navigation';
import { ModelPicker } from '@/components/model-picker-模型选择-v1';
import { DEFAULT_WEB_MODEL } from '@/lib/model-preferences-模型偏好-v1';
import { formatWebReplyError } from '@/lib/reply-errors-发送错误-v1';
import { observeReplyRun } from '@/lib/reply-observer-回复观察-v1';
import { UiIcon } from '@/components/ui-界面图标-v1';
import { CodexThreadMessages } from '@/components/codex-thread-messages';
import { ThreadTitle } from '@/components/thread-title-会话标题-v1';
import { ThreadConnectionState, ThreadDetails } from '@/components/thread-details-会话详情-v1';
import type { ThreadActivity } from '@/lib/thread-activity-处理状态-v1';
import type { ThreadSyncState } from '@/components/hooks/use-thread-sync-消息同步-v1';
import { PENDING_CREATED_THREAD_STORAGE_KEY, useCodexWorkspace } from '@/components/codex-workspace-context';
import type {
  WebCodexThreadMessage,
  WebCodexThreadModelOptions,
  WebCodexThreadSettings,
  WebCodexThreadSummary,
} from '@/lib/server/queries';

type CodexThreadPaneProps = {
  initialThreadHasMore: boolean;
  initialThreadMessages: WebCodexThreadMessage[];
  initialThreadSettings: WebCodexThreadSettings | null;
  initialThreadSummary: WebCodexThreadSummary | null;
  threadId: string;
};

type ThreadReplyResponse = {
  ok?: boolean;
  runId?: string;
  threadId?: string;
  error?: string;
};

type ReplyRunSnapshot = {
  activity?: ThreadActivity | null;
  runId: string;
  sourceThreadId: string;
  finalThreadId: string | null;
  bridgeSessionId: string | null;
  status: 'queued' | 'running' | 'completed' | 'failed';
  assistantText: string;
  commentaryText: string;
  error: string | null;
  turnId: string | null;
  items: WebCodexThreadMessage[] | null;
  hasMore: boolean;
};

type PermissionsMode = NonNullable<WebCodexThreadSettings['permissionsMode']>;
type ThreadModelOptions = WebCodexThreadModelOptions;
const PENDING_THREAD_DRAFT_STORAGE_KEY = 'codexbridge-web-pending-thread-draft';

const PERMISSIONS_OPTIONS: Array<{
  mode: PermissionsMode;
  label: string;
  description: string;
}> = [
  {
    mode: 'default-permissions',
    label: '请求批准',
    description: '工作区可写，越界时请求批准',
  },
  {
    mode: 'auto-review',
    label: '替我审批',
    description: '工作区可写，由审查代理处理合格审批',
  },
  {
    mode: 'full-access',
    label: '完全访问',
    description: '不受沙箱限制',
  },
  {
    mode: 'custom',
    label: '自定义',
    description: '使用本地 config.toml 配置',
  },
];

function formatPermissionsModeLabel(mode: PermissionsMode) {
  return PERMISSIONS_OPTIONS.find((option) => option.mode === mode)?.label ?? '请求批准';
}

function describeConnectionError(value: string) {
  if (value.includes('provider_profile_not_found')) return '本机 Codex 配置尚未就绪，请重新加载。';
  if (/ENOENT|spawn.*failed/i.test(value)) return '无法启动本机 Codex，请检查安装路径。';
  if (/timeout|timed out/i.test(value)) return '连接本机 Codex 超时，请重试。';
  return /[\u4e00-\u9fff]/u.test(value) ? value : '暂时无法连接本机 Codex，请稍后重试。';
}

function createLocalMessageId(prefix: 'local-user' | 'local-assistant') {
  const uuid = globalThis.crypto?.randomUUID?.();
  if (uuid) {
    return `${prefix}:${uuid}`;
  }
  return `${prefix}:${Date.now().toString(36)}:${Math.random().toString(36).slice(2, 10)}`;
}

function rememberPendingThreadDraft(threadId: string, text: string) {
  if (!threadId || !text.trim()) {
    return;
  }
  window.sessionStorage.setItem(PENDING_THREAD_DRAFT_STORAGE_KEY, JSON.stringify({
    text,
    threadId,
  }));
}

function takePendingThreadDraft(threadId: string) {
  const raw = window.sessionStorage.getItem(PENDING_THREAD_DRAFT_STORAGE_KEY);
  if (!raw) {
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as { text?: string; threadId?: string };
    if (parsed.threadId !== threadId || typeof parsed.text !== 'string' || !parsed.text.trim()) {
      return null;
    }
    window.sessionStorage.removeItem(PENDING_THREAD_DRAFT_STORAGE_KEY);
    return parsed.text.trim();
  } catch {
    window.sessionStorage.removeItem(PENDING_THREAD_DRAFT_STORAGE_KEY);
    return null;
  }
}

function getCwdDisplayName(cwd: string | null) {
  if (!cwd) {
    return '默认位置';
  }
  const normalized = cwd.replace(/\\/g, '/').replace(/\/+$/u, '');
  const parts = normalized.split('/').filter(Boolean);
  return parts[parts.length - 1] || normalized;
}

function getPendingCreatedThread(threadId: string): WebCodexThreadSummary | null {
  const raw = window.sessionStorage.getItem(PENDING_CREATED_THREAD_STORAGE_KEY);
  if (!raw) {
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as {
      cwd?: string | null;
      threadId?: string;
      title?: string | null;
      updatedAtLabel?: string | null;
    };
    if (parsed.threadId !== threadId) {
      return null;
    }
    const cwd = typeof parsed.cwd === 'string' ? parsed.cwd.trim() : null;
    return {
      alias: null,
      cwd,
      folderKey: cwd,
      folderLabel: cwd ? getCwdDisplayName(cwd) : null,
      folderPinned: false,
      folderRemoved: false,
      href: `/sessions/codex/${threadId}`,
      isArchived: false,
      isPinned: false,
      linkedBridgeSessionCount: 1,
      linkedBridgeSessionId: null,
      threadId,
      title: typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title.trim() : '新聊天',
      updatedAt: Date.now(),
      updatedAtLabel: typeof parsed.updatedAtLabel === 'string' && parsed.updatedAtLabel.trim() ? parsed.updatedAtLabel.trim() : '刚刚',
    };
  } catch {
    return null;
  }
}

function buildStreamAssistantMessage(
  draftId: string,
  timestamp: string,
  assistantText: string,
  commentaryText: string,
  status: ReplyRunSnapshot['status'],
  activity?: ThreadActivity | null,
): WebCodexThreadMessage {
  const processText = commentaryText.trim() || null;
  return {
    id: draftId,
    role: 'assistant',
    activity: activity ?? (status === 'queued' ? { kind: 'connecting', label: '正在连接 Codex', startedAt: timestamp } : null),
    pending: status === 'queued' || status === 'running',
    processPending: (status === 'queued' || status === 'running') && Boolean(processText),
    processText,
    source: 'stream',
    text: assistantText,
    timestamp,
  };
}

function attachProcessToFinalAssistantMessages(
  items: WebCodexThreadMessage[],
  commentaryText: string,
): WebCodexThreadMessage[] {
  const processText = commentaryText.trim() || null;
  if (!processText) {
    return items;
  }
  const lastAssistantIndex = [...items]
    .map((message, index) => ({ message, index }))
    .filter(({ message }) => message.role === 'assistant')
    .map(({ index }) => index)
    .at(-1);
  if (typeof lastAssistantIndex !== 'number') {
    return items;
  }
  return items.map((message, index) => (
    index === lastAssistantIndex
      ? {
          ...message,
          processPending: false,
          processText,
        }
      : message
  ));
}

export function CodexSessionsEmptyState() {
  const router = useRouter();
  const {
    clearDraftThread,
    createThread,
    draftThread,
    isMobileViewport,
    preferredLaunchModel,
    preferredLaunchPermissionsMode,
    preferredLaunchCwd,
    preferredLaunchReasoningEffort,
    sidebarOpen,
    setPreferredLaunchModelSettings,
    setPreferredLaunchPermissionsMode,
    threads,
    toggleSidebar,
  } = useCodexWorkspace();
  const [composerText, setComposerText] = useState('');
  const [launchError, setLaunchError] = useState<string | null>(null);
  const [launching, setLaunching] = useState(false);
  const [permissionsMenuOpen, setPermissionsMenuOpen] = useState(false);
  const [launchModelOptions, setLaunchModelOptions] = useState<ThreadModelOptions | null>(null);
  const [loadingLaunchModelOptions, setLoadingLaunchModelOptions] = useState(false);
  const [updatingLaunchModelSettings, setUpdatingLaunchModelSettings] = useState(false);
  const launchRequest = useRef(0);
  const composerInputRef = useRef<HTMLTextAreaElement | null>(null);
  const permissionsMenuRef = useRef<HTMLDivElement | null>(null);
  const permissionsPopoverRef = useRef<HTMLDivElement | null>(null);
  const permissionsPosition = useAnchoredPopover(permissionsMenuOpen, permissionsMenuRef, permissionsPopoverRef);
  const launchCwd = draftThread?.cwd ?? preferredLaunchCwd;
  const launchModel = draftThread?.model ?? preferredLaunchModel;
  const launchPermissionsMode = draftThread?.permissionsMode ?? preferredLaunchPermissionsMode;
  const launchReasoningEffort = draftThread?.reasoningEffort ?? preferredLaunchReasoningEffort;
  const attachments = useChatAttachments({ cwd: launchCwd });

  useEffect(() => {
    if (launchModelOptions?.model === (launchModel || DEFAULT_WEB_MODEL) && launchModelOptions?.reasoningEffort === launchReasoningEffort) return;
    void loadLaunchModelOptions({ model: launchModel, reasoningEffort: launchReasoningEffort });
  }, [launchModel, launchReasoningEffort]);


  useLayoutEffect(() => {
    const input = composerInputRef.current;
    if (!input) {
      return;
    }
    input.style.height = '24px';
    const maxHeight = Math.max(96, Math.round(window.innerHeight * 0.25));
    const nextHeight = Math.max(24, Math.min(input.scrollHeight, maxHeight));
    input.style.height = `${nextHeight}px`;
    input.style.overflowY = input.scrollHeight > maxHeight ? 'auto' : 'hidden';
  }, [composerText]);

  useEffect(() => {
    function handlePointer(event: PointerEvent) {
      if (
        permissionsMenuRef.current
        && event.target instanceof Node
        && !permissionsMenuRef.current.contains(event.target)
        && !permissionsPopoverRef.current?.contains(event.target)
      ) {
        setPermissionsMenuOpen(false);
      }
    }
    if (!permissionsMenuOpen) {
      return;
    }
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape') { setPermissionsMenuOpen(false); permissionsMenuRef.current?.querySelector('button')?.focus(); }
    }
    window.addEventListener('pointerdown', handlePointer);
    window.addEventListener('keydown', escape);
    return () => { window.removeEventListener('pointerdown', handlePointer); window.removeEventListener('keydown', escape); };
  }, [permissionsMenuOpen]);

  async function loadLaunchModelOptions(nextSettings?: {
    model?: string | null;
    reasoningEffort?: string | null;
  }) {
    if (loadingLaunchModelOptions && !nextSettings) {
      return null;
    }
    const requestId = ++launchRequest.current;
    setLoadingLaunchModelOptions(true);
    try {
      const searchParams = new URLSearchParams();
      const nextModel = nextSettings && 'model' in nextSettings ? nextSettings.model : launchModel;
      const nextEffort = nextSettings && 'reasoningEffort' in nextSettings ? nextSettings.reasoningEffort : launchReasoningEffort;
      if (nextModel) {
        searchParams.set('model', nextModel);
      }
      if (nextEffort) {
        searchParams.set('reasoningEffort', nextEffort);
      }
      const query = searchParams.toString();
      const response = await fetch(`/api/codex-launch/model-options${query ? `?${query}` : ''}`, {
        cache: 'no-store',
      });
      const payload = await response.json().catch(() => null) as (ThreadModelOptions & { error?: string }) | null;
      if (!response.ok || payload?.error) {
        throw new Error((payload?.error && String(payload.error).trim()) || '模型列表加载失败');
      }
      if (requestId !== launchRequest.current) return null;
      setLaunchModelOptions(payload);
      setLaunchError(null);
      return payload;
    } catch (error) {
      if (requestId === launchRequest.current) setLaunchError(describeConnectionError(error instanceof Error ? error.message : '模型列表加载失败'));
      return null;
    } finally {
      if (requestId === launchRequest.current) setLoadingLaunchModelOptions(false);
    }
  }

  async function applyLaunchModelUpdate(nextSettings: {
    model?: string | null;
    reasoningEffort?: string | null;
  }) {
    setUpdatingLaunchModelSettings(true);
    setLaunchError(null);
    try {
      const normalizedSettings = { ...nextSettings };
      if (
        Object.prototype.hasOwnProperty.call(nextSettings, 'model')
        && !Object.prototype.hasOwnProperty.call(nextSettings, 'reasoningEffort')
      ) {
        const nextModel = typeof nextSettings.model === 'string' ? nextSettings.model.trim() : '';
        const nextModelOption = nextModel
          ? launchModelOptions?.availableModels.find((option) => option.model === nextModel || option.id === nextModel) ?? null
          : null;
        const currentEffort = launchReasoningEffort?.trim() || '';
        if (
          currentEffort
          && nextModelOption
          && !nextModelOption.supportedReasoningEfforts.some((effort) => effort === currentEffort)
        ) {
          normalizedSettings.reasoningEffort = null;
        }
      }

      const result = await loadLaunchModelOptions(normalizedSettings);
      if (!result) return false;
      setPreferredLaunchModelSettings(normalizedSettings);
      return true;
    } catch (error) {
      setLaunchError(error instanceof Error ? error.message : '模型设置更新失败');
      return false;
    } finally {
      setUpdatingLaunchModelSettings(false);
    }
  }

  async function handleStartConversation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (launching) {
      return;
    }
    const text = composerText.trim();
    if (!text && !attachments.hasFiles) {
      composerInputRef.current?.focus();
      return;
    }

    setLaunching(true);
    setLaunchError(null);
    try {
      const preparedText = await attachments.prepare(text);
      const result = await createThread({
        cwd: launchCwd,
        initialSettings: {
          model: launchModel,
          permissionsMode: 'custom',
          reasoningEffort: launchReasoningEffort,
        },
      });
      if (!result.threadId) {
        throw new Error('创建会话失败');
      }
      rememberPendingThreadDraft(result.threadId, preparedText);
      attachments.clear();
      setComposerText('');
      clearDraftThread();
      if (isMobileViewport && sidebarOpen) {
        toggleSidebar();
      }
      router.push(`/sessions/codex/${encodeURIComponent(result.threadId)}`, { scroll: false });
    } catch (error) {
      setLaunchError(error instanceof Error ? error.message : '创建会话失败');
      setLaunching(false);
    }
  }

  const composer = (
    <form
      className="workspace-composer-shell workspace-composer-shell-live workspace-composer-form workspace-home-composer"
      onSubmit={handleStartConversation}
    >
      {attachments.chips}
      <textarea
        aria-label="输入消息"
        className="workspace-composer-input"
        onChange={(event) => setComposerText(event.target.value)}
        onKeyDown={(keyEvent) => {
          if (keyEvent.key === 'Enter' && !keyEvent.shiftKey && !keyEvent.nativeEvent.isComposing) {
            keyEvent.preventDefault();
            keyEvent.currentTarget.form?.requestSubmit();
          }
        }}
        placeholder="描述你的想法，输入 @ 搜索 Skills…"
        ref={composerInputRef}
        rows={1}
        value={composerText}
      />
      <ChatSkills input={composerInputRef} value={composerText} onChange={setComposerText} cwd={launchCwd} />
      <div className="workspace-composer-controls">
        {attachments.button}
        <DesktopStatus permissionsOnly />
        <ModelPicker options={launchModelOptions} model={launchModel} reasoningEffort={launchReasoningEffort}
          loading={loadingLaunchModelOptions} disabled={launching || updatingLaunchModelSettings}
          onLoad={() => { setPermissionsMenuOpen(false); if (!launchModelOptions) void loadLaunchModelOptions(); }} onChange={applyLaunchModelUpdate} />
      </div>
      <button
        aria-label="发送"
        className="workspace-composer-send"
        disabled={launching || attachments.uploading || (!composerText.trim() && !attachments.hasFiles)}
        type="submit"
      >
        <img alt="" aria-hidden="true" className="workspace-composer-send-icon" src="/icons/send-arrow.svg" />
      </button>
    </form>
  );

  return (
    <main className="workspace-main workspace-main--empty">
      {!sidebarOpen ? (
        <div className="workspace-floating-bar">
          <button
            aria-expanded={sidebarOpen}
            aria-label="展开目录"
            className="workspace-shell-toggle"
            onClick={toggleSidebar}
            type="button"
          >
            ≡
          </button>
          <div className="workspace-shell-pill" title="Codex2M">
            Codex2M
          </div>
        </div>
      ) : null}

      <section className="workspace-empty-state">
          <div className="workspace-empty-state-inner">
            <div className="workspace-welcome-mark"><BrandLogo size={64} /></div>
            <h2>今天想完成什么？</h2>
            <p className="workspace-welcome-description">继续左侧的对话，或从一个新想法开始。</p>
            {composer}
            <div className="workspace-home-meta">
              <span className="workspace-home-location" title={launchCwd ?? undefined}><UiIcon name="folder" />{getCwdDisplayName(launchCwd)}</span>
              <span className="workspace-keyboard-hint">Enter 发送 · Shift + Enter 换行</span>
            </div>
            {launchError ? <p className="workspace-form-error">{launchError}</p> : null}
          </div>
      </section>
    </main>
  );
}

export function CodexThreadPane({
  initialThreadHasMore,
  initialThreadMessages,
  initialThreadSettings,
  initialThreadSummary,
  threadId,
}: CodexThreadPaneProps) {
  const router = useRouter();
  const {
    isMobileViewport,
    refreshThreads,
    setPreferredLaunchPermissionsMode,
    sidebarOpen,
    threads,
    toggleSidebar,
  } = useCodexWorkspace();
  const [menuOpen, setMenuOpen] = useState(false);
  const [permissionsMenuOpen, setPermissionsMenuOpen] = useState(false);
  const [updatingMeta, setUpdatingMeta] = useState(false);
  const [deletingThread, setDeletingThread] = useState(false);
  const [updatingPermissions, setUpdatingPermissions] = useState(false);
  const [updatingModelSettings, setUpdatingModelSettings] = useState(false);
  const [loadingModelOptions, setLoadingModelOptions] = useState(false);
  const [permissionsMode, setPermissionsMode] = useState<PermissionsMode>(
    initialThreadSettings?.permissionsMode ?? 'default-permissions',
  );
  const [modelOptions, setModelOptions] = useState<ThreadModelOptions | null>(null);
  const [composerText, setComposerText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [replyDisconnected, setReplyDisconnected] = useState(false);
  const [replyError, setReplyError] = useState<string | null>(null);
  const [modelLoadError, setModelLoadError] = useState<string | null>(null);
  const [threadMessages, setThreadMessages] = useState<WebCodexThreadMessage[]>(initialThreadMessages);
  const [threadHasMore, setThreadHasMore] = useState(initialThreadHasMore);
  const [threadSync, setThreadSync] = useState<ThreadSyncState>({ status: 'connecting', lastSyncedAt: null });
  const [renamingThread, setRenamingThread] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const permissionsMenuRef = useRef<HTMLDivElement | null>(null);
  const permissionsPopoverRef = useRef<HTMLDivElement | null>(null);
  const permissionsPosition = useAnchoredPopover(permissionsMenuOpen, permissionsMenuRef, permissionsPopoverRef);
  const composerInputRef = useRef<HTMLTextAreaElement | null>(null);
  const attachments = useChatAttachments({ threadId });
  const threadStop = useThreadStop(threadId);
  const replyStreamRef = useRef<{ close: () => void } | null>(null);
  const pendingReplyText = useRef('');
  const autoStartedDraftThreadRef = useRef<string | null>(null);
  const [pendingThreadSummary, setPendingThreadSummary] = useState<WebCodexThreadSummary | null>(() => (
    typeof window === 'undefined' ? null : getPendingCreatedThread(threadId)
  ));
  const activeThread = threads.find((entry) => entry.threadId === threadId)
    ?? pendingThreadSummary
    ?? initialThreadSummary
    ?? null;
  const threadDisplayTitle = activeThread?.title ?? '新聊天';
  const threadViewportVisible = !isMobileViewport || !sidebarOpen;

  function openDetails() { setMenuOpen(false); setDetailsOpen(true); }
  function closeDetails() {
    setDetailsOpen(false);
    requestAnimationFrame(() => menuRef.current?.querySelector('button')?.focus({ preventScroll: true }));
  }

  function closeReplyStream() {
    replyStreamRef.current?.close();
    replyStreamRef.current = null;
  }

  function replaceStreamAssistantMessages(
    draftId: string,
    timestamp: string,
    assistantText: string,
    commentaryText: string,
    status: ReplyRunSnapshot['status'],
    activity?: ThreadActivity | null,
  ) {
    const nextAssistantMessage = buildStreamAssistantMessage(
      draftId,
      timestamp,
      assistantText,
      commentaryText,
      status,
      activity,
    );
    setThreadMessages((current) => [
      ...current.filter((message) => message.source !== 'stream'),
      nextAssistantMessage,
    ]);
  }

  function replaceStreamFailureMessage(draftId: string, timestamp: string, text: string) {
    setComposerText(current => current || pendingReplyText.current);
    setThreadMessages((current) => [
      ...current.filter((message) => message.source !== 'stream'),
      {
        id: `${draftId}:failed`,
        role: 'assistant',
        failed: true,
        pending: false,
        source: 'stream',
        text: formatWebReplyError(text),
        timestamp,
      },
    ]);
  }

  function applyModelOptionsSnapshot(snapshot: ThreadModelOptions | null) {
    if (!snapshot) {
      return;
    }
    setModelOptions(snapshot);
  }

  async function loadModelOptions(force = false) {
    if ((loadingModelOptions && !force) || updatingModelSettings) {
      return;
    }
    if (modelOptions && !force) {
      return;
    }
    setLoadingModelOptions(true);
    try {
      const response = await fetch(`/api/codex-threads/${encodeURIComponent(threadId)}/model-options`, {
        cache: 'no-store',
      });
      const payload = await response.json().catch(() => null) as ThreadModelOptions & { error?: string } | null;
      if (!response.ok || payload?.error) {
        throw new Error((payload?.error && String(payload.error).trim()) || '模型列表加载失败');
      }
      applyModelOptionsSnapshot(payload);
      setModelLoadError(null);
    } catch (error) {
      setModelLoadError(describeConnectionError(error instanceof Error ? error.message : '模型列表加载失败'));
    } finally {
      setLoadingModelOptions(false);
    }
  }

  function applyRunSnapshot(snapshot: ReplyRunSnapshot, draftId: string, draftTimestamp: string) {
    setReplyDisconnected(false);
    replaceStreamAssistantMessages(
      draftId,
      draftTimestamp,
      snapshot.assistantText,
      snapshot.commentaryText,
      snapshot.status,
      snapshot.activity,
    );

    if (snapshot.status === 'completed') {
      pendingReplyText.current = '';
      window.sessionStorage.removeItem(`codexbridge-web-retry:${threadId}`);
      if (Array.isArray(snapshot.items)) {
        setThreadMessages(attachProcessToFinalAssistantMessages(snapshot.items, snapshot.commentaryText));
        setThreadHasMore(Boolean(snapshot.hasMore));
      } else {
        replaceStreamAssistantMessages(
          draftId,
          draftTimestamp,
          snapshot.assistantText,
          snapshot.commentaryText,
          'completed',
        );
      }
      setReplyError(null);
      setSendingReply(false);
      closeReplyStream();
      void refreshThreads();
      const nextThreadId = typeof snapshot.finalThreadId === 'string' ? snapshot.finalThreadId.trim() : '';
      if (nextThreadId && nextThreadId !== threadId) {
        router.push(`/sessions/codex/${encodeURIComponent(nextThreadId)}`, { scroll: false });
      }
      return;
    }

    if (snapshot.status === 'failed') {
      replaceStreamFailureMessage(draftId, draftTimestamp, snapshot.error || snapshot.assistantText || '发送失败');
      setReplyError(snapshot.error || '发送失败');
      setSendingReply(false);
      closeReplyStream();
    }
  }

  function startReplyStream(runId: string, draftId: string, draftTimestamp: string) {
    closeReplyStream();
    const polling = () => {
      closeReplyStream();
      replyStreamRef.current = observeReplyRun(threadId, runId,
        snapshot => applyRunSnapshot(snapshot, draftId, draftTimestamp),
        message => {
          replaceStreamFailureMessage(draftId, draftTimestamp, message);
          setReplyError(message); setSendingReply(false); closeReplyStream();
        }, connected => setReplyDisconnected(!connected));
    };
    if (!['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname)) { polling(); return; }
    const stream = new EventSource(`/api/codex-threads/${encodeURIComponent(threadId)}/runs/${encodeURIComponent(runId)}/events`);
    replyStreamRef.current = stream;

    const handleSnapshot = (event: MessageEvent<string>) => {
      try {
        const snapshot = JSON.parse(event.data) as ReplyRunSnapshot;
        applyRunSnapshot(snapshot, draftId, draftTimestamp);
      } catch {
        // Ignore malformed SSE chunks.
      }
    };

    stream.addEventListener('snapshot', handleSnapshot);
    stream.addEventListener('started', handleSnapshot);
    stream.addEventListener('assistant', handleSnapshot);
    stream.addEventListener('commentary', handleSnapshot);
    stream.addEventListener('activity', handleSnapshot);
    stream.addEventListener('done', handleSnapshot);
    stream.addEventListener('failed', handleSnapshot);
    stream.onerror = () => {
      setReplyDisconnected(true);
      polling();
    };
  }

  useEffect(() => {
    setThreadMessages(initialThreadMessages);
    setRenamingThread(false);
    setDetailsOpen(false);
    pendingReplyText.current = window.sessionStorage.getItem(`codexbridge-web-retry:${threadId}`) || '';
    setComposerText(pendingReplyText.current);
    setThreadHasMore(initialThreadHasMore);
    setMenuOpen(false);
    setPermissionsMenuOpen(false);
    setReplyError(null);
    setSendingReply(false);
    setUpdatingPermissions(false);
    setUpdatingModelSettings(false);
    setPermissionsMode(initialThreadSettings?.permissionsMode ?? 'default-permissions');
    setModelOptions(null);
    setPendingThreadSummary(typeof window === 'undefined' ? null : getPendingCreatedThread(threadId));
    closeReplyStream();
  }, [initialThreadHasMore, initialThreadMessages, initialThreadSettings?.permissionsMode, threadId]);

  useEffect(() => {
    setPreferredLaunchPermissionsMode(permissionsMode);
  }, [permissionsMode, setPreferredLaunchPermissionsMode]);



  useEffect(() => {
    if (!threads.some((entry) => entry.threadId === threadId)) {
      return;
    }
    setPendingThreadSummary(null);
    const raw = window.sessionStorage.getItem(PENDING_CREATED_THREAD_STORAGE_KEY);
    if (!raw) {
      return;
    }
    try {
      const parsed = JSON.parse(raw) as { threadId?: string };
      if (parsed.threadId === threadId) {
        window.sessionStorage.removeItem(PENDING_CREATED_THREAD_STORAGE_KEY);
      }
    } catch {
      window.sessionStorage.removeItem(PENDING_CREATED_THREAD_STORAGE_KEY);
    }
  }, [threadId, threads]);

  useLayoutEffect(() => {
    const input = composerInputRef.current;
    if (!input) {
      return;
    }
    input.style.height = '24px';
    const maxHeight = Math.max(96, Math.round(window.innerHeight * 0.25));
    const nextHeight = Math.max(24, Math.min(input.scrollHeight, maxHeight));
    input.style.height = `${nextHeight}px`;
    input.style.overflowY = input.scrollHeight > maxHeight ? 'auto' : 'hidden';
  }, [composerText]);

  useEffect(() => () => {
    closeReplyStream();
  }, []);

  useEffect(() => {
    void loadModelOptions(true);
  }, [threadId]);

  useEffect(() => {
    if (autoStartedDraftThreadRef.current === threadId) {
      return;
    }
    const pendingDraft = takePendingThreadDraft(threadId);
    if (!pendingDraft) {
      return;
    }
    autoStartedDraftThreadRef.current = threadId;
    void submitReplyText(pendingDraft);
  }, [threadId]);

  useEffect(() => {
    function handlePointer(event: PointerEvent) {
      if (
        menuRef.current
        && event.target instanceof Node
        && !menuRef.current.contains(event.target)
      ) {
        setMenuOpen(false);
      }
      if (
        permissionsMenuRef.current
        && event.target instanceof Node
        && !permissionsMenuRef.current.contains(event.target)
        && !permissionsPopoverRef.current?.contains(event.target)
      ) {
        setPermissionsMenuOpen(false);
      }
    }
    if (!menuOpen && !permissionsMenuOpen) {
      return;
    }
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape') { setMenuOpen(false); setPermissionsMenuOpen(false); permissionsMenuRef.current?.querySelector('button')?.focus(); }
    }
    window.addEventListener('pointerdown', handlePointer);
    window.addEventListener('keydown', escape);
    return () => { window.removeEventListener('pointerdown', handlePointer); window.removeEventListener('keydown', escape); };
  }, [menuOpen, permissionsMenuOpen]);

  async function applyThreadAction(action: 'pin' | 'unpin' | 'archive' | 'unarchive' | 'delete') {
    if (updatingMeta) {
      return;
    }
    setUpdatingMeta(true);
    if (action === 'delete') {
      setDeletingThread(true);
    }
    setMenuOpen(false);
    try {
      const response = await fetch(`/api/codex-threads/${encodeURIComponent(threadId)}/meta`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      if (!response.ok) {
        return;
      }
      const payload = await response.json() as {
        metadata?: { isDeleted?: boolean };
      };
      await refreshThreads();
      if (payload.metadata?.isDeleted) {
        router.push('/sessions', { scroll: false });
      }
    } finally {
      setDeletingThread(false);
      setUpdatingMeta(false);
    }
  }

  async function submitReplyText(rawText: string) {
    if (sendingReply) {
      return;
    }
    let text = rawText.trim();
    if (!text && !attachments.hasFiles) return;
    setSendingReply(true);
    try { text = await attachments.prepare(text); }
    catch (error) { setReplyError(error instanceof Error ? error.message : '附件上传失败'); setSendingReply(false); return; }
    attachments.clear();

    const timestamp = new Date().toISOString();
    pendingReplyText.current = text;
    window.sessionStorage.setItem(`codexbridge-web-retry:${threadId}`, text);
    const userMessageId = createLocalMessageId('local-user');
    const assistantDraftId = createLocalMessageId('local-assistant');
    const optimisticUserMessage: WebCodexThreadMessage = {
      id: userMessageId,
      role: 'user',
      source: 'local',
      text,
      timestamp,
    };

    setThreadMessages((current) => [
      ...current.filter((message) => message.source !== 'stream'),
      optimisticUserMessage,
      buildStreamAssistantMessage(assistantDraftId, timestamp, '', '', 'queued'),
    ]);
    setComposerText('');
    setSendingReply(true);
    setReplyDisconnected(false);
    setReplyError(null);
    requestAnimationFrame(() => {
      composerInputRef.current?.focus();
    });

    try {
      const response = await fetch(`/api/codex-threads/${encodeURIComponent(threadId)}/reply`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
      });
      const payload = await response.json().catch(() => null) as ThreadReplyResponse | null;
      if (!response.ok || !payload?.ok) {
        const errorMessage = (payload?.error && String(payload.error).trim()) || '发送失败';
        replaceStreamFailureMessage(assistantDraftId, timestamp, errorMessage);
        setReplyError(errorMessage);
        setSendingReply(false);
        return;
      }
      const runId = typeof payload.runId === 'string' ? payload.runId.trim() : '';
      if (!runId) {
        replaceStreamFailureMessage(assistantDraftId, timestamp, '回复启动失败。');
        setReplyError('回复启动失败。');
        setSendingReply(false);
        return;
      }
      startReplyStream(runId, assistantDraftId, timestamp);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : '发送失败';
      replaceStreamFailureMessage(assistantDraftId, timestamp, errorMessage);
      setReplyError(errorMessage);
      setSendingReply(false);
    }
  }

  async function handleReplySubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await submitReplyText(composerText);
  }

  async function applyPermissionsMode(mode: PermissionsMode) {
    if (updatingPermissions || mode === permissionsMode) {
      setPermissionsMenuOpen(false);
      return;
    }
    setUpdatingPermissions(true);
    setReplyError(null);
    try {
      const response = await fetch(`/api/codex-threads/${encodeURIComponent(threadId)}/settings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ permissionsMode: mode }),
      });
      const payload = await response.json().catch(() => null) as {
        ok?: boolean;
        permissionsMode?: PermissionsMode;
        error?: string;
      } | null;
      if (!response.ok || !payload?.ok) {
        throw new Error((payload?.error && String(payload.error).trim()) || '权限模式更新失败');
      }
      setPermissionsMode(payload.permissionsMode ?? mode);
      setPermissionsMenuOpen(false);
    } catch (error) {
      setReplyError(error instanceof Error ? error.message : '权限模式更新失败');
    } finally {
      setUpdatingPermissions(false);
    }
  }

  async function applyModelUpdate(updates: {
    model?: string | null;
    reasoningEffort?: string | null;
  }) {
    if (updatingModelSettings) {
      return false;
    }
    setUpdatingModelSettings(true);
    setReplyError(null);
    try {
      const response = await fetch(`/api/codex-threads/${encodeURIComponent(threadId)}/settings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
      });
      const payload = await response.json().catch(() => null) as (ThreadModelOptions & {
        ok?: boolean;
        error?: string;
        permissionsMode?: PermissionsMode;
      }) | null;
      if (!response.ok || !payload?.ok) {
        throw new Error((payload?.error && String(payload.error).trim()) || '模型设置更新失败');
      }
      applyModelOptionsSnapshot(payload);
      if (payload.permissionsMode) {
        setPermissionsMode(payload.permissionsMode);
      }
      return true;
    } catch (error) {
      setReplyError(error instanceof Error ? error.message : '模型设置更新失败');
      return false;
    } finally {
      setUpdatingModelSettings(false);
    }
  }


  return (
    <main className="workspace-main workspace-main--thread">
      <section className="workspace-thread-page">
        <section className={`workspace-thread-topbar${renamingThread ? ' is-renaming' : ''}`}>
          <div className="workspace-thread-topbar-inner">
              {!sidebarOpen ? (
                <button
                  aria-expanded={sidebarOpen}
                  aria-label="展开目录"
                  className="workspace-shell-toggle workspace-thread-toggle"
                  onClick={toggleSidebar}
                  type="button"
                >
                  <UiIcon name="menu" width="20" height="20" />
                </button>
              ) : null}
            <div className="workspace-thread-topbar-main">
              <ThreadTitle key={threadId} threadId={threadId} title={threadDisplayTitle}
                editing={renamingThread} onEditingChange={setRenamingThread}
                hasMessages={threadMessages.some(message => message.role === 'user' && Boolean(message.text.trim()))}
                sendingReply={sendingReply} onRenamed={refreshThreads} />
            </div>
            <div className="workspace-thread-topbar-actions">
              <DesktopStatus threadId={threadId} />
            {activeThread ? (
              <div className="workspace-thread-menu" ref={menuRef}>
                <button
                  aria-expanded={menuOpen}
                  aria-label="更多操作"
                  className="workspace-thread-menu-trigger"
                  onClick={() => setMenuOpen((current) => !current)}
                  type="button"
                >
                  <UiIcon name="more" width="20" height="20" strokeWidth="3" />
                </button>
                {menuOpen ? (
                  <div className="workspace-thread-menu-popover">
                    <button className="workspace-thread-menu-item" type="button" onClick={openDetails}>会话详情</button>
                    <button className="workspace-thread-menu-item" type="button"
                      onClick={() => { setMenuOpen(false); setRenamingThread(true); }}>重命名</button>
                    <button
                      className="workspace-thread-menu-item"
                      disabled={updatingMeta}
                      onClick={() => void applyThreadAction(activeThread.isPinned ? 'unpin' : 'pin')}
                      type="button"
                    >
                      {activeThread.isPinned ? '取消置顶' : '置顶'}
                    </button>
                    <button
                      className="workspace-thread-menu-item"
                      disabled={updatingMeta}
                      onClick={() => void applyThreadAction(activeThread.isArchived ? 'unarchive' : 'archive')}
                      type="button"
                    >
                      {activeThread.isArchived ? '取消归档' : '归档'}
                    </button>
                    <button
                      className="workspace-thread-menu-item danger"
                      disabled={updatingMeta || deletingThread}
                      onClick={() => void applyThreadAction('delete')}
                      type="button"
                    >
                      {deletingThread ? '删除中…' : '删除'}
                    </button>
                  </div>
                ) : null}
              </div>
            ) : null}
            </div>
          </div>
        </section>

        <ThreadDetails open={detailsOpen} title={threadDisplayTitle} cwd={activeThread?.cwd}
          updatedAt={activeThread?.updatedAtLabel} sync={threadSync} onClose={closeDetails} />

        <section className="workspace-thread-stream">
          <CodexThreadMessages
            key={threadId}
            initialHasMore={threadHasMore}
            initialItems={threadMessages}
            threadId={threadId}
            viewportVisible={threadViewportVisible}
            syncingPaused={sendingReply}
            replyDisconnected={replyDisconnected}
            onSyncStateChange={setThreadSync}
            onHistorySnapshot={snapshot => {
              setThreadMessages(snapshot.items);
              setThreadHasMore(snapshot.hasMore);
            }}
          />
        </section>

        <section className="workspace-thread-composer">
          <ExecutionProgress key={threadId} threadId={threadId} />
          <form className="workspace-composer-shell workspace-composer-shell-live workspace-composer-form" onSubmit={handleReplySubmit}>
            <ComposerLoading active={loadingModelOptions || threadSync.status === 'connecting'} />
            {attachments.chips}
            <textarea
              aria-label="继续对话"
              className="workspace-composer-input"
              ref={composerInputRef}
              onClick={() => composerInputRef.current?.focus()}
              onChange={(replyEvent) => setComposerText(replyEvent.target.value)}
              onFocus={() => composerInputRef.current?.focus()}
              onKeyDown={(keyEvent) => {
                if (keyEvent.key === 'Enter' && !keyEvent.shiftKey && !keyEvent.nativeEvent.isComposing) {
                  keyEvent.preventDefault();
                  keyEvent.currentTarget.form?.requestSubmit();
                }
              }}
              placeholder="描述你的想法，输入 @ 搜索 Skills…"
              rows={1}
              value={composerText}
            />
            <ChatSkills input={composerInputRef} value={composerText} onChange={setComposerText} threadId={threadId} />
            <div className="workspace-composer-controls">
              {attachments.button}
              <DesktopStatus threadId={threadId} permissionsOnly />
              <ModelPicker key={threadId} options={modelOptions} model={initialThreadSettings?.model} reasoningEffort={initialThreadSettings?.reasoningEffort}
                loading={loadingModelOptions} disabled={sendingReply || updatingModelSettings}
                onLoad={() => { setPermissionsMenuOpen(false); void loadModelOptions(); }} onChange={applyModelUpdate} />
            </div>
            {threadStop.running ? <button type="button" className="workspace-composer-send" aria-label="停止当前回复" title="停止当前回复" disabled={threadStop.stopping} onClick={() => void threadStop.stop()}>
              <span aria-hidden="true" style={{ width: 14, height: 14, borderRadius: 3, background: 'currentColor' }} />
            </button> : <button
              aria-label="发送"
              className="workspace-composer-send"
              disabled={sendingReply || attachments.uploading || (!composerText.trim() && !attachments.hasFiles)}
              type="submit"
            >
              <img alt="" aria-hidden="true" className="workspace-composer-send-icon" src="/icons/send-arrow.svg" />
            </button>}
            {threadStop.error && <p role="alert" className="workspace-reply-error">{threadStop.error}</p>}
          </form>
          {modelLoadError ? <div className="workspace-reply-error workspace-connection-error" role="status">
            <span>模型列表加载失败：{modelLoadError}</span>
            <button type="button" disabled={loadingModelOptions} onClick={() => void loadModelOptions(true)}>{loadingModelOptions ? '连接中…' : '重新连接'}</button>
          </div> : null}
          {replyError ? <p className="workspace-reply-error" role="alert">{describeConnectionError(replyError)}</p> : null}
        </section>
      </section>
    </main>
  );
}
