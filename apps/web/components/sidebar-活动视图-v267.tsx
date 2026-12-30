'use client';

import { useMemo, useState } from 'react';
import { ArrowDownWideNarrow, ArrowUpWideNarrow } from 'lucide-react';
import type { WebCodexThreadSummary } from '@/lib/server/queries';
import { ThreadActivityIndicator } from './thread-activity-子任务运行-v68';
import { SidebarGroup, type SidebarFolds } from './sidebar-分组折叠-v268';

const calendar = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' });
const clock = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

export function ActivityList({ sessions, running, activeId, open, folds, search }: {
  folds: SidebarFolds;
  search: string;
  sessions: WebCodexThreadSummary[];
  running: Set<string>;
  activeId: string | null;
  open: (session: WebCodexThreadSummary) => void;
}) {
  const [oldest, setOldest] = useState(false);
  const days = useMemo(() => {
    const groups = new Map<string, WebCodexThreadSummary[]>();
    for (const session of oldest ? [...sessions].reverse() : sessions) {
      const label = session.updatedAt > 0 ? calendar.format(session.updatedAt) : '时间未知';
      const group = groups.get(label);
      if (group) group.push(session);
      else groups.set(label, [session]);
    }
    return Array.from(groups);
  }, [sessions, oldest]);
  const Order = oldest ? ArrowUpWideNarrow : ArrowDownWideNarrow;
  return <section className="sidebar-activity-v267" aria-label="活动视图">
    <header>
      <h2>活动视图</h2>
      <button type="button" onClick={event => {
        event.currentTarget.closest('.workspace-sidebar-scroll')?.scrollTo(0, 0);
        setOldest(value => !value);
      }}><Order size={16} aria-hidden="true" />{oldest ? '最早在前' : '最新在前'}</button>
    </header>
    {!days.length && <p className="sidebar-section-title">没有匹配的对话</p>}
    {days.map(([day, items]) => <SidebarGroup key={day + ':' + search} date
      label={day} group={'date:' + day} folds={folds} transient={Boolean(search)}>
      {items.map(session => {
        const folder = session.folderLabel || session.cwd?.split(/[\\/]/).filter(Boolean).pop() || '未归类';
        return <button key={session.threadId} type="button" className="sidebar-activity-item-v267"
          aria-current={activeId === session.threadId ? 'page' : undefined}
          title={session.title + ' · ' + folder} onClick={() => open(session)}>
          <span className="sidebar-recent-copy-v240">
            <span>{session.title}</span>
            <small>{folder}</small>
          </span>
          <ThreadActivityIndicator name={session.title} running={running.has(session.threadId)} />
          {session.updatedAt > 0 && <time dateTime={new Date(session.updatedAt).toISOString()}>{clock.format(session.updatedAt)}</time>}
        </button>;
      })}
    </SidebarGroup>)}
  </section>;
}
