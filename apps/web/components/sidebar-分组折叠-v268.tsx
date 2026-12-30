'use client';

import { useEffect, useId, useState, type ReactNode } from 'react';
import { UiIcon } from './ui-界面图标-v1';

const STORAGE = 'codex2m:sidebar-folds';

export function useSidebarFolds() {
  // Server-rendered headings arrive before their handlers on a slow phone link.
  const [folded, setFolded] = useState<Set<string> | null>(null);
  useEffect(() => {
    let saved: string[] = [];
    try {
      const raw = localStorage.getItem(STORAGE);
      const ids: unknown = raw ? JSON.parse(raw) :
        localStorage.getItem('codex2m:recent-folded') === '1' ? ['recent'] : [];
      if (Array.isArray(ids)) saved = ids.filter(id => typeof id === 'string');
    } catch { /* Preferences are optional in restricted WebViews. */ }
    setFolded(new Set(saved));
  }, []);
  return {
    ready: folded !== null,
    folded,
    toggle(id: string) {
      const next = new Set(folded);
      if (!next.delete(id)) next.add(id);
      setFolded(next);
      try { localStorage.setItem(STORAGE, JSON.stringify([...next])); } catch {}
    },
  };
}

export type SidebarFolds = ReturnType<typeof useSidebarFolds>;

export function SidebarGroup({ label, group, folds, date, transient, keepMounted, children }: {
  label: string;
  group: string;
  folds: SidebarFolds;
  date?: boolean;
  transient?: boolean;
  keepMounted?: boolean;
  children: ReactNode;
}) {
  const id = useId();
  const Heading = date ? 'h3' : 'h2';
  const [searchFolded, setSearchFolded] = useState(false);
  const closed = transient ? searchFolded : Boolean(folds.folded?.has(group));
  return <section className={date ? 'sidebar-day-v268' : 'sidebar-section sidebar-group-v268'} aria-label={label}>
    <Heading className={'sidebar-section-title sidebar-fold-title-v268' + (group === 'recent' ? ' recent-title-v267' : '')}>
      <button type="button" disabled={!folds.ready} aria-expanded={!closed} aria-controls={id}
        onClick={() => transient ? setSearchFolded(!closed) : folds.toggle(group)}
        title={(closed ? '展开' : '折叠') + label}>
        {label}<UiIcon name="chevron" width={14} height={14} />
      </button>
    </Heading>
    <div id={id} hidden={closed}>{(!closed || keepMounted) && children}</div>
  </section>;
}
