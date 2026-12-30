'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from 'react';
import { usePathname } from 'next/navigation';
import { SessionSidebar } from '@/components/session-sidebar';
import { WorkspaceShell } from '@/components/workspace-shell';
import type { WebCodexThreadSummary } from '@/lib/server/queries';
import type { DesktopProject } from '@/lib/server/desktop-桌面状态-v1';
import type { ProjectActivity } from '@/lib/project-activity-项目运行-v56';
import { DEFAULT_WEB_MODEL } from '@/lib/model-preferences-模型偏好-v1';

const SIDEBAR_OPEN_STORAGE_KEY = 'codexbridge-web-sidebar-open';
const SIDEBAR_WIDTH_STORAGE_KEY = 'codexbridge-web-sidebar-width';
const LAST_ACTIVE_THREAD_STORAGE_KEY = 'codexbridge-web-last-active-thread-id';
const LAST_ACTIVE_CWD_STORAGE_KEY = 'codexbridge-web-last-active-cwd';
const LAST_ACTIVE_PERMISSIONS_MODE_STORAGE_KEY = 'codexbridge-web-last-active-permissions-mode';
const LAST_ACTIVE_MODEL_STORAGE_KEY = 'codexbridge-web-launch-model-v2';
const LAST_ACTIVE_REASONING_EFFORT_STORAGE_KEY = 'codexbridge-web-launch-reasoning-effort-v2';
export const PENDING_CREATED_THREAD_STORAGE_KEY = 'codexbridge-web-pending-created-thread';
const DEFAULT_SIDEBAR_WIDTH = 284;
const MIN_SIDEBAR_WIDTH = 224;
const MAX_SIDEBAR_WIDTH = 420;

type PermissionsMode = 'default-permissions' | 'auto-review' | 'full-access' | 'custom';

type Directory = {
  version?: string;
  projects: DesktopProject[];
  data: WebCodexThreadSummary[];
};

type ThreadListResponse = (Directory | { unchanged: true; version: string }) & {
  projectActivity?: ProjectActivity | null;
};

type DraftThreadState = {
  cwd: string | null;
  id: string;
  model: string | null;
  permissionsMode: PermissionsMode;
  reasoningEffort: string | null;
  startedAt: number;
};

type CodexWorkspaceContextValue = {
  activeThreadId: string | null;
  closeSidebar: () => void;
  createThread: (options?: {
    cwd?: string | null;
    initialSettings?: {
      model?: string | null;
      permissionsMode?: PermissionsMode | null;
      reasoningEffort?: string | null;
    };
  }) => Promise<{
    cwd: string | null;
    threadId: string | null;
  }>;
  clearDraftThread: () => void;
  draftThread: DraftThreadState | null;
  isMobileViewport: boolean;
  preferredLaunchPermissionsMode: PermissionsMode;
  preferredLaunchCwd: string | null;
  preferredLaunchModel: string | null;
  preferredLaunchReasoningEffort: string | null;
  refreshThreads: () => Promise<void>;
  syncWorkspace: (force?: boolean) => Promise<void>;
  setPreferredLaunchModelSettings: (settings: {
    model?: string | null;
    reasoningEffort?: string | null;
  }) => void;
  setPreferredLaunchPermissionsMode: (mode: PermissionsMode) => void;
  setThreads: Dispatch<SetStateAction<WebCodexThreadSummary[]>>;
  sidebarOpen: boolean;
  sidebarWidth: number;
  startDraftThread: (options?: {
    cwd?: string | null;
    model?: string | null;
    reasoningEffort?: string | null;
  }) => DraftThreadState;
  threads: WebCodexThreadSummary[];
  toggleSidebar: () => void;
};

const CodexWorkspaceContext = createContext<CodexWorkspaceContextValue | null>(null);

function clampSidebarWidth(value: number) {
  return Math.min(MAX_SIDEBAR_WIDTH, Math.max(MIN_SIDEBAR_WIDTH, value));
}

function createDraftThreadId() {
  const uuid = globalThis.crypto?.randomUUID?.();
  if (uuid) {
    return `draft:${uuid}`;
  }
  return `draft:${Date.now().toString(36)}:${Math.random().toString(36).slice(2, 10)}`;
}

function parseActiveThreadId(pathname: string | null) {
  if (!pathname) {
    return null;
  }
  const match = pathname.match(/^\/sessions\/codex\/([^/]+)$/u);
  return match?.[1] ? decodeURIComponent(match[1]) : null;
}

export function CodexWorkspaceProvider({
  children,
  initialThreads,
  initialProjects,
  initialDirectoryVersion,
}: {
  children: ReactNode;
  initialThreads: WebCodexThreadSummary[];
  initialProjects: DesktopProject[];
  initialDirectoryVersion?: string;
}) {
  const pathname = usePathname();
  const activeThreadId = parseActiveThreadId(pathname);
  const [threads, setThreads] = useState<WebCodexThreadSummary[]>(initialThreads);
  const [projects, setProjects] = useState<DesktopProject[]>(initialProjects);
  const directory = useRef<Directory>({ data: initialThreads, projects: initialProjects, version: initialDirectoryVersion });
  const [projectActivity, setProjectActivity] = useState<ProjectActivity | null>(null);
  const refreshInFlight = useRef<Promise<void> | null>(null);
  const directoryRequest = useRef<AbortController | null>(null);
  const [syncError, setSyncError] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [sidebarWidth, setSidebarWidth] = useState(DEFAULT_SIDEBAR_WIDTH);
  const [lastActiveThreadId, setLastActiveThreadId] = useState<string | null>(null);
  const [lastActiveCwd, setLastActiveCwd] = useState<string | null>(null);
  const [preferredLaunchPermissionsMode, setPreferredLaunchPermissionsModeState] = useState<PermissionsMode>('full-access');
  const [preferredLaunchModel, setPreferredLaunchModelState] = useState<string | null>(DEFAULT_WEB_MODEL);
  const [preferredLaunchReasoningEffort, setPreferredLaunchReasoningEffortState] = useState<string | null>(null);
  const [draftThread, setDraftThread] = useState<DraftThreadState | null>(null);
  const [isMobileViewport, setIsMobileViewport] = useState(false);

  useEffect(() => {
    const savedOpen = window.localStorage.getItem(SIDEBAR_OPEN_STORAGE_KEY);
    if (savedOpen === '0') {
      setSidebarOpen(false);
    } else {
      setSidebarOpen(true);
    }

    const savedWidth = Number(window.localStorage.getItem(SIDEBAR_WIDTH_STORAGE_KEY));
    if (Number.isFinite(savedWidth) && savedWidth > 0) {
      setSidebarWidth(clampSidebarWidth(savedWidth));
    }

    const savedThreadId = window.localStorage.getItem(LAST_ACTIVE_THREAD_STORAGE_KEY)?.trim() || '';
    if (savedThreadId) {
      setLastActiveThreadId(savedThreadId);
    }

    const savedCwd = window.localStorage.getItem(LAST_ACTIVE_CWD_STORAGE_KEY)?.trim() || '';
    if (savedCwd) {
      setLastActiveCwd(savedCwd);
    }

    const savedPermissionsMode = window.localStorage.getItem(LAST_ACTIVE_PERMISSIONS_MODE_STORAGE_KEY)?.trim() || '';
    if (
      savedPermissionsMode === 'default-permissions'
      || savedPermissionsMode === 'auto-review'
      || savedPermissionsMode === 'full-access'
      || savedPermissionsMode === 'custom'
    ) {
      setPreferredLaunchPermissionsModeState(savedPermissionsMode);
    }

    const savedModel = window.localStorage.getItem(LAST_ACTIVE_MODEL_STORAGE_KEY);
    if (typeof savedModel === 'string') {
      const normalizedModel = savedModel.trim();
      setPreferredLaunchModelState(normalizedModel || DEFAULT_WEB_MODEL);
    }

    const savedReasoningEffort = window.localStorage.getItem(LAST_ACTIVE_REASONING_EFFORT_STORAGE_KEY);
    if (typeof savedReasoningEffort === 'string') {
      const normalizedEffort = savedReasoningEffort.trim();
      setPreferredLaunchReasoningEffortState(normalizedEffort || null);
    }

    const media = window.matchMedia('(max-width: 960px)');
    const syncViewport = () => setIsMobileViewport(media.matches);
    syncViewport();
    media.addEventListener('change', syncViewport);
    return () => media.removeEventListener('change', syncViewport);
  }, []);

  useEffect(() => {
    directory.current = { data: initialThreads, projects: initialProjects, version: initialDirectoryVersion };
    setProjects(initialProjects);
    setThreads(initialThreads);
  }, [initialThreads, initialProjects, initialDirectoryVersion]);

  useEffect(() => {
    if (!activeThreadId) {
      return;
    }
    const activeThread = threads.find((entry) => entry.threadId === activeThreadId);
    if (!activeThread) {
      return;
    }
    setLastActiveThreadId(activeThread.threadId);
    window.localStorage.setItem(LAST_ACTIVE_THREAD_STORAGE_KEY, activeThread.threadId);

    const nextCwd = activeThread.cwd?.trim() || '';
    if (nextCwd) {
      setLastActiveCwd(nextCwd);
      window.localStorage.setItem(LAST_ACTIVE_CWD_STORAGE_KEY, nextCwd);
    }
  }, [activeThreadId, threads]);

  useEffect(() => {
    if (pathname === '/sessions') {
      return;
    }
    setDraftThread(null);
  }, [pathname]);

  const syncWorkspace = useCallback((force = false): Promise<void> => {
    if (refreshInFlight.current && !force) return refreshInFlight.current;
    directoryRequest.current?.abort();
    const controller = new AbortController();
    directoryRequest.current = controller;
    const task = (async () => {
      const timeout = window.setTimeout(() => controller.abort(), 12000);
      try {
        const known = directory.current;
        const response = await fetch(force ? '/api/codex-threads?refresh=1' : '/api/codex-threads', {
          cache: 'no-store', signal: controller.signal,
          headers: known.version ? { 'X-Codex2M-Directory': known.version } : {},
        });
        if (!response.ok) {
          const failure = await response.json().catch(() => null) as { error?: unknown } | null;
          throw new Error(response.status === 401 ? '登录已失效，请重新连接电脑。'
            : `${typeof failure?.error === 'string' ? failure.error : '电脑聊天列表同步失败，请重试。'}（HTTP ${response.status}）`);
        }
        const payload = await response.json() as ThreadListResponse;
        if (directoryRequest.current !== controller || directory.current !== known) return;
        if ('unchanged' in payload && (payload.unchanged !== true || !known.version || known.version !== payload.version)) {
          throw new Error('电脑目录版本不一致，请重试。');
        }
        const next = 'unchanged' in payload ? known : payload;
        if (!Array.isArray(next.data) || !Array.isArray(next.projects)) throw new Error('电脑返回的项目列表不完整，请重试。');
        directory.current = next;
        setProjectActivity(payload.projectActivity ?? null);
        setProjects(next.projects);
        setThreads(next.data);
        setSyncError('');
      } catch (error) {
        if (directoryRequest.current !== controller) return;
        const message = error instanceof Error && error.name !== 'AbortError' ? error.message : '同步超时，请检查电脑连接后重试。';
        setSyncError(message);
        throw new Error(message);
      } finally {
        window.clearTimeout(timeout);
        if (directoryRequest.current === controller) {
          directoryRequest.current = null;
          refreshInFlight.current = null;
        }
      }
    })();
    refreshInFlight.current = task;
    return task;
  }, []);

  const refreshThreads = useCallback(async () => {
    try { await syncWorkspace(); } catch { return; }
  }, [syncWorkspace]);

  useEffect(() => {
    if (!projectActivity) return;
    // Measure freshness on this device; phone and computer clocks may differ.
    const timer = window.setTimeout(() => setProjectActivity(null), 15000);
    return () => window.clearTimeout(timer);
  }, [projectActivity]);

  const toggleSidebar = useCallback(() => {
    setSidebarOpen((current) => {
      const next = !current;
      window.localStorage.setItem(SIDEBAR_OPEN_STORAGE_KEY, next ? '1' : '0');
      return next;
    });
  }, []);

  useEffect(() => {
    const refresh = () => { if (document.visibilityState === 'visible') void refreshThreads(); };
    refresh();
    const timer = window.setInterval(refresh, 5000);
    window.addEventListener('focus', refresh);
    window.addEventListener('online', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('online', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [refreshThreads]);

  const closeSidebar = useCallback(() => {
    if (!window.matchMedia('(max-width: 960px)').matches) {
      return;
    }
    setSidebarOpen((current) => {
      if (!current) {
        return current;
      }
      window.localStorage.setItem(SIDEBAR_OPEN_STORAGE_KEY, '0');
      return false;
    });
  }, []);

  const handleSidebarWidthChange = useCallback((nextWidth: number) => {
    const clamped = clampSidebarWidth(nextWidth);
    setSidebarWidth(clamped);
    window.localStorage.setItem(SIDEBAR_WIDTH_STORAGE_KEY, String(clamped));
  }, []);

  const preferredLaunchCwd = useMemo(() => {
    const activeThread = activeThreadId
      ? threads.find((entry) => entry.threadId === activeThreadId)
      : null;
    const activeCwd = activeThread?.cwd?.trim() || '';
    if (activeCwd) {
      return activeCwd;
    }

    const recentThread = lastActiveThreadId
      ? threads.find((entry) => entry.threadId === lastActiveThreadId)
      : null;
    const recentCwd = recentThread?.cwd?.trim() || '';
    if (recentCwd) {
      return recentCwd;
    }

    if (lastActiveCwd?.trim()) {
      return lastActiveCwd.trim();
    }

    const firstLiveCwd = threads.find((entry) => !entry.isArchived && entry.cwd?.trim())?.cwd?.trim() || '';
    if (firstLiveCwd) {
      return firstLiveCwd;
    }

    const firstKnownCwd = threads.find((entry) => entry.cwd?.trim())?.cwd?.trim() || '';
    return firstKnownCwd;
  }, [activeThreadId, lastActiveCwd, lastActiveThreadId, threads]);

  const startDraftThread = useCallback((options?: {
    cwd?: string | null;
    model?: string | null;
    permissionsMode?: PermissionsMode | null;
    reasoningEffort?: string | null;
  }) => {
    const nextCwd = options?.cwd?.trim() || preferredLaunchCwd || null;
    const nextModel = typeof options?.model === 'string'
      ? (options.model.trim() || null)
      : preferredLaunchModel;
    const nextPermissionsMode = options?.permissionsMode ?? preferredLaunchPermissionsMode;
    const nextReasoningEffort = typeof options?.reasoningEffort === 'string'
      ? (options.reasoningEffort.trim() || null)
      : preferredLaunchReasoningEffort;
    if (nextCwd) {
      setLastActiveCwd(nextCwd);
      window.localStorage.setItem(LAST_ACTIVE_CWD_STORAGE_KEY, nextCwd);
    }
    const draft = {
      cwd: nextCwd,
      id: createDraftThreadId(),
      model: nextModel,
      permissionsMode: nextPermissionsMode,
      reasoningEffort: nextReasoningEffort,
      startedAt: Date.now(),
    } satisfies DraftThreadState;
    setDraftThread(draft);
    return draft;
  }, [
    preferredLaunchCwd,
    preferredLaunchModel,
    preferredLaunchPermissionsMode,
    preferredLaunchReasoningEffort,
  ]);

  const clearDraftThread = useCallback(() => {
    setDraftThread(null);
  }, []);

  const setPreferredLaunchPermissionsMode = useCallback((mode: PermissionsMode) => {
    setPreferredLaunchPermissionsModeState(mode);
    window.localStorage.setItem(LAST_ACTIVE_PERMISSIONS_MODE_STORAGE_KEY, mode);
    setDraftThread((current) => current ? { ...current, permissionsMode: mode } : current);
  }, []);

  const setPreferredLaunchModelSettings = useCallback((settings: {
    model?: string | null;
    reasoningEffort?: string | null;
  }) => {
    if (Object.prototype.hasOwnProperty.call(settings, 'model')) {
      const nextModel = typeof settings.model === 'string' ? (settings.model.trim() || DEFAULT_WEB_MODEL) : DEFAULT_WEB_MODEL;
      setPreferredLaunchModelState(nextModel);
      if (nextModel) {
        window.localStorage.setItem(LAST_ACTIVE_MODEL_STORAGE_KEY, nextModel);
      } else {
        window.localStorage.removeItem(LAST_ACTIVE_MODEL_STORAGE_KEY);
      }
      setDraftThread((current) => current ? { ...current, model: nextModel } : current);
    }

    if (Object.prototype.hasOwnProperty.call(settings, 'reasoningEffort')) {
      const nextReasoningEffort = typeof settings.reasoningEffort === 'string'
        ? (settings.reasoningEffort.trim() || null)
        : null;
      setPreferredLaunchReasoningEffortState(nextReasoningEffort);
      if (nextReasoningEffort) {
        window.localStorage.setItem(LAST_ACTIVE_REASONING_EFFORT_STORAGE_KEY, nextReasoningEffort);
      } else {
        window.localStorage.removeItem(LAST_ACTIVE_REASONING_EFFORT_STORAGE_KEY);
      }
      setDraftThread((current) => current ? { ...current, reasoningEffort: nextReasoningEffort } : current);
    }
  }, []);

  const createThread = useCallback(async (options?: {
    cwd?: string | null;
    initialSettings?: {
      model?: string | null;
      permissionsMode?: PermissionsMode | null;
      reasoningEffort?: string | null;
    };
  }) => {
    const cwd = options?.cwd?.trim() || preferredLaunchCwd || '';
    const model = typeof options?.initialSettings?.model === 'string'
      ? options.initialSettings.model.trim()
      : '';
    const reasoningEffort = typeof options?.initialSettings?.reasoningEffort === 'string'
      ? options.initialSettings.reasoningEffort.trim()
      : '';
    const response = await fetch('/api/codex-folders/new', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        cwd,
        model: model || null,
        permissionsMode: options?.initialSettings?.permissionsMode ?? null,
        reasoningEffort: reasoningEffort || null,
      }),
    });
    const payload = await response.json().catch(() => null) as {
      ok?: boolean;
      cwd?: string | null;
      error?: string;
      threadId?: string;
    } | null;
    if (!response.ok || !payload?.ok || !payload.threadId) {
      throw new Error((payload?.error && String(payload.error).trim()) || '创建会话失败');
    }

    const nextCwd = payload.cwd?.trim() || cwd || null;
    const optimisticThreadTitle = '新聊天';
    const optimisticFolderLabel = nextCwd
      ? nextCwd.replace(/\/+$/u, '').split('/').filter(Boolean).at(-1) || nextCwd
      : '未归类';
    if (nextCwd) {
      setLastActiveCwd(nextCwd);
      window.localStorage.setItem(LAST_ACTIVE_CWD_STORAGE_KEY, nextCwd);
    }
    setLastActiveThreadId(payload.threadId);
    window.localStorage.setItem(LAST_ACTIVE_THREAD_STORAGE_KEY, payload.threadId);
    window.sessionStorage.setItem(PENDING_CREATED_THREAD_STORAGE_KEY, JSON.stringify({
      cwd: nextCwd,
      threadId: payload.threadId,
      title: optimisticThreadTitle,
      updatedAtLabel: '刚刚',
    }));
    setThreads((current) => {
      if (current.some((entry) => entry.threadId === payload.threadId)) {
        return current;
      }
      return [
        {
          alias: null,
          cwd: nextCwd,
          folderKey: nextCwd,
          folderLabel: optimisticFolderLabel,
          folderPinned: false,
          folderRemoved: false,
          href: `/sessions/codex/${encodeURIComponent(payload.threadId)}`,
          isArchived: false,
          isPinned: false,
          linkedBridgeSessionCount: 1,
          linkedBridgeSessionId: null,
          threadId: payload.threadId,
          title: optimisticThreadTitle,
          updatedAt: Date.now(),
          updatedAtLabel: '刚刚',
        },
        ...current,
      ];
    });
    void refreshThreads();
    return {
      cwd: nextCwd,
      threadId: payload.threadId,
    };
  }, [preferredLaunchCwd, refreshThreads]);

  const value = useMemo<CodexWorkspaceContextValue>(() => ({
    activeThreadId,
    closeSidebar,
    createThread,
    clearDraftThread,
    draftThread,
    isMobileViewport,
    preferredLaunchPermissionsMode,
    preferredLaunchCwd,
    preferredLaunchModel,
    preferredLaunchReasoningEffort,
    refreshThreads,
    syncWorkspace,
    setPreferredLaunchModelSettings,
    setPreferredLaunchPermissionsMode,
    setThreads,
    sidebarOpen,
    sidebarWidth,
    startDraftThread,
    threads,
    toggleSidebar,
  }), [
    activeThreadId,
    closeSidebar,
    clearDraftThread,
    createThread,
    draftThread,
    isMobileViewport,
    preferredLaunchPermissionsMode,
    preferredLaunchCwd,
    preferredLaunchModel,
    preferredLaunchReasoningEffort,
    refreshThreads,
    syncWorkspace,
    setPreferredLaunchModelSettings,
    setPreferredLaunchPermissionsMode,
    sidebarOpen,
    sidebarWidth,
    startDraftThread,
    threads,
    toggleSidebar,
  ]);

  return (
    <CodexWorkspaceContext.Provider value={value}>
      <WorkspaceShell
        onCloseSidebar={closeSidebar}
        isMobileViewport={isMobileViewport}
        onSidebarWidthChange={handleSidebarWidthChange}
        sidebar={(
          <SessionSidebar
            syncError={syncError}
            projects={projects}
            projectActivity={projectActivity}
            activeThreadId={activeThreadId}
            onCloseSidebar={closeSidebar}
            onToggleSidebar={toggleSidebar}
            onThreadsChanged={refreshThreads}
            preferredLaunchCwd={preferredLaunchCwd}
            sessions={threads}
            onStartDraftThread={startDraftThread}
            setThreads={setThreads}
          />
        )}
        sidebarOpen={sidebarOpen}
        sidebarWidth={sidebarWidth}
      >
        {children}
      </WorkspaceShell>
    </CodexWorkspaceContext.Provider>
  );
}

export function useCodexWorkspace() {
  const context = useContext(CodexWorkspaceContext);
  if (!context) {
    throw new Error('useCodexWorkspace must be used within CodexWorkspaceProvider');
  }
  return context;
}
