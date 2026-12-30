'use client';
import { Bell } from 'lucide-react';
import { ActivityList } from './sidebar-活动视图-v267';
import { SidebarGroup, useSidebarFolds } from './sidebar-分组折叠-v268';
import '../app/styles/sidebar-活动视图-v267.css';
import { useSidebarManagement } from './sidebar-manage-手机管理-v51';
import { WorkbenchNavigation, WorkbenchFooter } from './sidebar-extras-侧栏模块-v49';
import { BrandLogo } from '@/components/brand-品牌标识-v2';
import { ProjectActivityIndicator } from './project-activity-项目运行-v56';
import { ThreadActivityIndicator } from './thread-activity-子任务运行-v68';
import type { ProjectActivity } from '@/lib/project-activity-项目运行-v56';

import { useRouter } from 'next/navigation';
import { UiIcon } from '@/components/ui-界面图标-v1';
import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import type { WebCodexThreadSummary } from '@/lib/server/queries';
import type { DesktopProject } from '@/lib/server/desktop-桌面状态-v1';

type SessionSidebarProps = {
  syncError?: string;
  projects?: DesktopProject[];
  projectActivity?: ProjectActivity | null;
  sessions: WebCodexThreadSummary[];
  activeThreadId?: string | null;
  onCloseSidebar?: () => void;
  onStartDraftThread: (options?: {
    cwd?: string | null;
  }) => {
    cwd: string | null;
    id: string;
    startedAt: number;
  };
  onToggleSidebar?: () => void;
  onThreadsChanged?: () => Promise<void>;
  preferredLaunchCwd: string | null;
  setThreads: Dispatch<SetStateAction<WebCodexThreadSummary[]>>;
};

type SessionGroup = {
  order?: number;
  desktopManaged?: boolean;
  key: string;
  label: string;
  cwd: string | null;
  isPinned: boolean;
  sessions: WebCodexThreadSummary[];
};

const SIDEBAR_SCROLL_KEY = 'codexbridge-web-sidebar-scroll-top';

function getProjectLabel(cwd: string | null) {
  if (!cwd) {
    return '未归类';
  }
  const normalized = cwd.replace(/\\/g, '/').replace(/\/+$/u, '');
  const parts = normalized.split('/').filter(Boolean);
  const base = parts[parts.length - 1] ?? '';
  return base || normalized || '未归类';
}

function buildGroups(sessions: WebCodexThreadSummary[], projects: DesktopProject[]) {
  const pinned = sessions.filter((session) => session.isPinned && !session.isArchived);
  const normal = sessions.filter((session) => !session.isArchived);
  const archived = sessions.filter((session) => session.isArchived);

  const map = new Map<string, SessionGroup>();
  for (const project of projects) {
    map.set(project.id, { key: project.id, label: project.name, cwd: project.cwd,
      isPinned: project.pinned, order: project.order, desktopManaged: true, sessions: [] });
  }
  for (const session of normal) {
    const key = session.folderKey?.trim() || session.cwd?.trim() || '__ungrouped__';
    const current = map.get(key);
    if (current) {
      current.sessions.push(session);
      current.isPinned = current.isPinned || session.folderPinned;
      if (!current.cwd && session.cwd) {
        current.cwd = session.cwd;
      }
      if (!current.label && session.folderLabel?.trim()) {
        current.label = session.folderLabel.trim();
      }
      continue;
    }
    map.set(key, {
      key,
      order: session.folderOrder,
      desktopManaged: session.desktopManaged,
      label: session.folderLabel?.trim() || getProjectLabel(session.cwd),
      cwd: session.cwd,
      isPinned: session.folderPinned,
      sessions: [session],
    });
  }

  const groups: SessionGroup[] = Array.from(map.values())
    .map((group) => ({
      ...group,
      sessions: group.sessions.sort((left, right) => (left.threadOrder ?? Number.MAX_SAFE_INTEGER) - (right.threadOrder ?? Number.MAX_SAFE_INTEGER) || right.updatedAt - left.updatedAt),
    }))
    .sort((left, right) => {
      if (left.order !== undefined || right.order !== undefined) {
        return (left.order ?? Number.MAX_SAFE_INTEGER) - (right.order ?? Number.MAX_SAFE_INTEGER);
      }
      if (left.isPinned !== right.isPinned) {
        return left.isPinned ? -1 : 1;
      }
      return left.label.localeCompare(right.label, 'zh-CN');
    });

  return {
    pinned: pinned.sort((left, right) => (left.pinnedOrder ?? Number.MAX_SAFE_INTEGER) - (right.pinnedOrder ?? Number.MAX_SAFE_INTEGER) || right.updatedAt - left.updatedAt),
    groups,
    archived: archived.sort((left, right) => right.updatedAt - left.updatedAt),
  };
}

export function SessionSidebar({ syncError, projects = [], projectActivity = null, sessions, activeThreadId = null, onCloseSidebar, onStartDraftThread, onToggleSidebar, onThreadsChanged, preferredLaunchCwd }: SessionSidebarProps) {
  const router = useRouter();
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [showAllArchived, setShowAllArchived] = useState(false);
  const [showAllRecent, setShowAllRecent] = useState(false);
  const folds = useSidebarFolds();
  const [activity, setActivity] = useState(false);
  const projectNodes = useRef(new Map<string, HTMLDetailsElement>());
  const recent = useMemo(() => [...sessions].filter(s => !s.isArchived)
    .sort((a, b) => b.updatedAt - a.updatedAt || a.threadId.localeCompare(b.threadId)), [sessions]);
  function openRecent(session: WebCodexThreadSummary) {
    const key = session.folderKey?.trim() || session.cwd?.trim() || '__ungrouped__';
    const folder = projectNodes.current.get(key);
    if (folder) folder.open = true;
    navigate(`/sessions/codex/${encodeURIComponent(session.threadId)}`);
  }
  const runningThreads = useMemo(() => new Set(projectActivity?.runningThreadIds ?? []), [projectActivity]);
  const scroll = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const filtered = useMemo(() => sessions.filter(s => !query.trim() || [s.title, s.cwd, s.folderLabel].some(v => v?.toLowerCase().includes(query.trim().toLowerCase()))), [sessions, query]);
  const activityRows = useMemo(() => {
    if (!activity || !query.trim()) return recent;
    const matches = new Set(filtered);
    return recent.filter(session => matches.has(session));
  }, [activity, filtered, query, recent]);
  const { pinned, groups, archived } = useMemo(() => buildGroups(filtered, projects), [filtered, projects]);
  function navigate(href: string) { sessionStorage.setItem(SIDEBAR_SCROLL_KEY, String(scroll.current?.scrollTop || 0)); onCloseSidebar?.(); router.push(href, { scroll: false }); }
  const manage = useSidebarManagement(projects, async () => { await onThreadsChanged?.(); router.refresh(); }, navigate);
  useEffect(() => { if (scroll.current) scroll.current.scrollTop = Number(sessionStorage.getItem(SIDEBAR_SCROLL_KEY) || 0); }, []);
  useEffect(() => { if (searchOpen) search.current?.focus(); }, [searchOpen]);
  useEffect(() => {
    const session = sessions.find(s => s.threadId === activeThreadId);
    if (!session) return;
    const folder = projectNodes.current.get(session.folderKey?.trim() || session.cwd?.trim() || '__ungrouped__');
    if (folder) folder.open = true;
  }, [activeThreadId, sessions]);
  const entry = (session: WebCodexThreadSummary) => <div className={`sidebar-session-row${session.threadId === activeThreadId ? ' active' : ''}`} key={session.threadId}>
    <button className={`sidebar-session-entry${session.threadId === activeThreadId ? ' active' : ''}`} type="button" title={session.title} aria-haspopup="dialog" aria-label={`${session.title} 操作`} aria-current={session.threadId === activeThreadId ? 'page' : undefined}
      onContextMenu={e => { e.preventDefault(); manage.openThread(session); }} onClick={() => manage.openThread(session)}>
      <span className="sidebar-session-title">{session.title}</span>
      <ThreadActivityIndicator name={session.title} running={!session.isArchived && runningThreads.has(session.threadId)} />
      <UiIcon name="more" className="sidebar-entry-more" />
    </button>
  </div>;
  return <aside className="workspace-sidebar" aria-busy={!folds.ready}>
    <div className="workspace-sidebar-top">
      <div className="workspace-sidebar-brand-row"><h1 className="workspace-sidebar-brand"><BrandLogo size={36} />Codex2M</h1>
        <button className="workspace-sidebar-search-toggle activity-toggle-v267" type="button"
          aria-label="活动视图" disabled={!folds.ready} aria-pressed={activity} title={activity ? '返回项目视图' : '活动视图'}
          onClick={() => setActivity(value => !value)}>
          <Bell size={18} strokeWidth={1.7} aria-hidden="true" />
          {runningThreads.size > 0 && <span className="activity-dot-v267" aria-label="有正在运行的对话" />}
        </button>
        <button className="workspace-sidebar-search-toggle" aria-label="搜索聊天" aria-expanded={searchOpen} onClick={() => { setSearchOpen(!searchOpen); setQuery(''); }}><UiIcon name="search" /></button>
        <button className="workspace-sidebar-collapse" aria-label="收起目录" onClick={onToggleSidebar}><UiIcon name="panel" /></button>
      </div>
      <div className="workspace-sidebar-shortcuts" data-activity={activity}>
        <button className="workspace-sidebar-shortcut" onClick={() => { onStartDraftThread({ cwd: preferredLaunchCwd }); navigate('/sessions'); }}><UiIcon name="edit" /><span>新聊天</span></button>
        <WorkbenchNavigation />
        {syncError && <button type="button" className="workspace-sidebar-shortcut" onClick={() => void onThreadsChanged?.()} title={syncError}><span role="status">列表未同步，点击重试</span></button>}
        <button className="workspace-sidebar-shortcut" onClick={() => navigate('/knowledge-base')}><UiIcon name="folder" /><span>个人知识库</span></button>
        <button className="workspace-sidebar-shortcut" onClick={manage.createProject}><UiIcon name="folder" /><span>新建项目文件夹</span></button>
        {searchOpen && <label className="workspace-sidebar-search"><UiIcon name="search" /><input ref={search} aria-label="搜索会话" className="workspace-sidebar-search-input" placeholder="搜索标题或目录" type="search" value={query} onChange={e => setQuery(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') { setSearchOpen(false); setQuery(''); } }} /></label>}
      </div>
    </div>
    {activity && <div className="workspace-sidebar-scroll">
      <ActivityList sessions={activityRows} activeId={activeThreadId} running={runningThreads} open={openRecent}
        folds={folds} search={query.trim()} />
    </div>}
    <div className="workspace-sidebar-scroll" ref={scroll} style={activity ? { display: 'none' } : undefined}
      onScroll={() => { if (!activity) sessionStorage.setItem(SIDEBAR_SCROLL_KEY, String(scroll.current?.scrollTop || 0)); }}>
      {query.trim() ? <section className="sidebar-section"><h2 className="sidebar-section-title">搜索结果 · {filtered.length}</h2><div className="sidebar-session-list">{filtered.map(entry)}</div></section> : <>
        <SidebarGroup label="最近对话" group="recent" folds={folds}>
          <div className="sidebar-session-list">
            {(showAllRecent ? recent : recent.slice(0, 8)).map(session => <button
              key={session.threadId} type="button"
              className={`sidebar-session-entry sidebar-recent-entry-v240${session.threadId === activeThreadId ? ' active' : ''}`}
              aria-current={session.threadId === activeThreadId ? 'page' : undefined}
              title={`${session.title} · ${session.folderLabel || getProjectLabel(session.cwd)}`}
              onClick={() => openRecent(session)}>
              <span className="sidebar-recent-copy-v240"><span className="sidebar-session-title">{session.title}</span>
                <small>{session.folderLabel || getProjectLabel(session.cwd)}</small></span>
              <ThreadActivityIndicator name={session.title} running={runningThreads.has(session.threadId)} />
            </button>)}
            {!recent.length && <span className="sidebar-section-title">暂无最近对话</span>}
            {recent.length > 8 && <button type="button" className="sidebar-new-project-thread"
              aria-expanded={showAllRecent} onClick={() => setShowAllRecent(value => !value)}>
              {showAllRecent ? '收起' : '显示全部最近对话'}</button>}
          </div>
        </SidebarGroup>
        {pinned.length > 0 && <SidebarGroup label="置顶" group="pinned" folds={folds}>
          <div className="sidebar-session-list">{pinned.map(entry)}</div>
        </SidebarGroup>}
        {[{ title: '置顶项目', key: 'pinned-projects', items: groups.filter(g => g.isPinned) }, { title: '项目', key: 'projects', items: groups.filter(g => !g.isPinned && g.key !== '__ungrouped__') }].filter(s => s.items.length).map(section =>
        <SidebarGroup key={section.key} label={section.title} group={section.key} folds={folds} keepMounted>
          <div className="sidebar-project-groups">{section.items.map(group => {
            const project = projects.find(p => p.id === group.key);
            return <details className="sidebar-project-group" key={group.key} ref={node => { if (node) projectNodes.current.set(group.key, node); else projectNodes.current.delete(group.key); }}>
              <summary className="sidebar-project-header"><UiIcon name="chevron" className="sidebar-project-chevron" /><UiIcon name="folder" /><span className="sidebar-project-label" title={group.label}>{group.label}</span>
                <ProjectActivityIndicator name={group.label} count={projectActivity
                  ? (Object.hasOwn(projectActivity.counts, group.key) ? projectActivity.counts[group.key] : 0) : null} />
                {project && <button className="sidebar-manage-project" type="button" aria-label={`${group.label} 更多操作`} onClick={e => { e.preventDefault(); e.stopPropagation(); manage.openProject(project); }}><UiIcon name="more" /></button>}
              </summary>
              <div className="sidebar-session-list">{group.sessions.map(entry)}{project && <button className="sidebar-new-project-thread" onClick={() => manage.createThread(project)}><UiIcon name="edit" />新建项目 / 会话</button>}</div>
            </details>;
          })}</div>
        </SidebarGroup>)}
        <section className="sidebar-section"><h2 className="sidebar-section-title">未归类</h2><div className="sidebar-session-list">{groups.filter(g => g.key === '__ungrouped__').flatMap(g => g.sessions).map(entry)}</div></section>
        {archived.length > 0 && <section className="sidebar-section"><h2 className="sidebar-section-title">归档对话 · {archived.length}</h2><div className="sidebar-session-list">{(showAllArchived ? archived : archived.slice(0, 10)).map(entry)}
          {archived.length > 10 && <button type="button" className="sidebar-new-project-thread" aria-expanded={showAllArchived} onClick={() => setShowAllArchived(value => !value)}>{showAllArchived ? '收起归档对话' : `显示全部 ${archived.length} 条归档对话`}</button>}
        </div></section>}
      </>}
    </div>
    <div className="workspace-sidebar-footer"><WorkbenchFooter /></div>
    {manage.panel}
  </aside>;
}
