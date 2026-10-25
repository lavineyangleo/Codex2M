'use client';
import { useEffect, useRef, useState } from 'react';
import product from '../../../config/product-release-产品发布信息-v1.json';
import { WorkbenchSettings } from './workbench-settings-设置入口-v59';
import { UiIcon } from './ui-界面图标-v1';

function GithubMark() { return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M12 .6a11.4 11.4 0 0 0-3.6 22.2c.6.1.8-.3.8-.6v-2.1c-3.3.7-4-1.4-4-1.4-.5-1.3-1.2-1.6-1.2-1.6-1.1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1 1.8 2.7 1.3 3.4 1 .1-.8.4-1.3.7-1.6-2.6-.3-5.4-1.3-5.4-5.8 0-1.3.5-2.3 1.2-3.2-.1-.3-.5-1.5.1-3.1 0 0 1-.3 3.2 1.2a11 11 0 0 1 5.9 0c2.2-1.5 3.2-1.2 3.2-1.2.6 1.6.2 2.8.1 3.1.8.9 1.2 1.9 1.2 3.2 0 4.5-2.8 5.5-5.4 5.8.4.4.8 1.1.8 2.2v3.2c0 .3.2.7.8.6A11.4 11.4 0 0 0 12 .6Z" /></svg>; }

function DirectoryDialog({ kind, onClose }: { kind: string | null; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [items, setItems] = useState<Array<{ name: string; description: string; status: string }>>([]);
  const [status, setStatus] = useState('');
  useEffect(() => {
    if (!kind) { ref.current?.close(); return; }
    ref.current?.showModal(); setItems([]); setStatus('正在读取电脑数据…');
    const controller = new AbortController();
    fetch('/api/workbench/capabilities?kind=' + kind, { signal: controller.signal }).then(async r => {
      const data = await r.json(); if (!r.ok) throw new Error(data.error); setItems(data.items); setStatus(data.partial ? '部分数据暂时未能读取' : data.items.length ? '' : kind === 'plugins' ? '电脑暂无已安装插件' : '电脑暂无定时任务');
    }).catch(e => { if (!controller.signal.aborted) setStatus(e.message || '暂时无法读取'); });
    return () => controller.abort();
  }, [kind]);
  return <dialog ref={ref} className="workbench-dialog glass-panel-v49" onClose={onClose} onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
    <header><h2>{kind === 'plugins' ? '插件' : '定时任务'}</h2><button type="button" autoFocus onClick={onClose} aria-label="关闭">×</button></header>
    {status ? <p role="status">{status}</p> : null}{items.map((item, i) => <article className="directory-item" key={i}><strong>{item.name}</strong><small>{item.status}</small><p>{item.description}</p></article>)}
    <p>在本地电脑管理</p>
  </dialog>;
}

export function WorkbenchNavigation() {
  const [kind, setKind] = useState<string | null>(null);
  return <><button type="button" className="workspace-sidebar-shortcut" onClick={() => setKind('scheduled')}><UiIcon name="clock" />定时任务</button>
    <button type="button" className="workspace-sidebar-shortcut" onClick={() => setKind('plugins')}><UiIcon name="plugin" />插件</button>
    <DirectoryDialog kind={kind} onClose={() => setKind(null)} /></>;
}

export function WorkbenchFooter() {
  const [settingsOpen, setSettingsOpen] = useState(false); const [dark, setDark] = useState(false);
  useEffect(() => { const saved = localStorage.getItem('codex2m-theme') === 'dark'; setDark(saved); document.documentElement.dataset.theme = saved ? 'dark' : 'light'; }, []);
  function theme() { const next = !dark; setDark(next); localStorage.setItem('codex2m-theme', next ? 'dark' : 'light'); document.documentElement.dataset.theme = next ? 'dark' : 'light'; }
  return <><div className="workbench-footer-row">
    <button type="button" onClick={() => setSettingsOpen(true)} className="workbench-settings-button"><UiIcon name="settings" /> <span>设置</span></button>
    <a href={product.authorGithubUrl} target="_blank" rel="noopener noreferrer" className="workbench-author" aria-label={`作者 ${product.authorDisplayName} 的 GitHub`}><GithubMark /><span>{product.authorDisplayName}</span></a>
    <small title="正式发布版本">v{product.releaseVersion}</small><button type="button" onClick={theme} aria-label={dark ? '切换浅色' : '切换深色'}><UiIcon name={dark ? 'sun' : 'moon'} /></button>
  </div><WorkbenchSettings open={settingsOpen} onClose={() => setSettingsOpen(false)} dark={dark} onToggleTheme={theme} /></>;
}
