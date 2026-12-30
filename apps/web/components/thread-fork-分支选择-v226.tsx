'use client';
import { useEffect, useId, useRef, useState, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { UiIcon } from './ui-界面图标-v1';

type Mode = 'conversation' | 'worktree';
const labels = { conversation: '分出对话', worktree: '分出工作区' };
export function ThreadForkDialog({ open, onClose, threadId, onCreated }: {
  open: boolean; onClose: () => void; threadId: string;
  onCreated: (id: string) => void | Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [mounted, setMounted] = useState(false), [selected, setSelected] = useState<Mode | null>(null);
  const [help, setHelp] = useState<Mode | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const locked = useRef(false), suppressClick = useRef(false);
  const requests = useRef(new Map<string, string>());
  const press = useRef<{ timer: ReturnType<typeof setTimeout>; x: number; y: number } | null>(null);
  function clearPress() { if (press.current) clearTimeout(press.current.timer); press.current = null; }
  useEffect(() => { setMounted(true); return clearPress; }, []);
  useEffect(() => {
    if (open && mounted) { setSelected(null); setHelp(null); setError(''); dialog.current?.showModal(); }
    else dialog.current?.close();
    return clearPress;
  }, [open, mounted, threadId]);
  function startPress(e: PointerEvent<HTMLButtonElement>, mode: Mode) {
    if (e.button !== 0 || busy) return;
    clearPress(); suppressClick.current = false;
    press.current = { x: e.clientX, y: e.clientY, timer: setTimeout(() => {
      suppressClick.current = true; setHelp(mode); press.current = null;
    }, 550) };
  }
  function movePress(e: PointerEvent<HTMLButtonElement>) {
    if (press.current && Math.hypot(e.clientX - press.current.x, e.clientY - press.current.y) > 10) {
      suppressClick.current = true; clearPress();
    }
  }
  async function create() {
    if (!selected || locked.current) return;
    locked.current = true; setBusy(true); setError('');
    const key = `codex2m-fork-v226:${threadId}:${selected}`;
    let requestId = requests.current.get(key);
    try { requestId ||= sessionStorage.getItem(key) || undefined; } catch { /* Memory fallback. */ }
    requestId ||= globalThis.crypto?.randomUUID?.() || 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
      const value = Math.floor(Math.random() * 16); return (c === 'x' ? value : (value & 3) | 8).toString(16);
    });
    requests.current.set(key, requestId);
    try { sessionStorage.setItem(key, requestId); } catch { /* Memory fallback. */ }
    try {
      const response = await fetch('/api/workbench/manage', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'thread-fork', threadId, requestId, forkMode: selected }) });
      const result = await response.json();
      if (!response.ok || !result.ok || !result.threadId) throw new Error(result.error || '电脑尚未确认创建，请稍后查看聊天列表');
      requests.current.delete(key);
      try { sessionStorage.removeItem(key); } catch { /* Memory fallback. */ }
      onClose(); await onCreated(result.threadId);
    } catch (e) { setError(e instanceof Error ? e.message : '创建失败，请重试'); }
    finally { locked.current = false; setBusy(false); }
  }
  if (!mounted) return null;
  return createPortal(<dialog ref={dialog} className="thread-fork-v226" aria-labelledby={titleId}
    onCancel={e => { e.preventDefault(); if (!busy) onClose(); }}
    onClick={e => {
      if (e.target !== dialog.current || busy || suppressClick.current) return;
      const rect = e.currentTarget.getBoundingClientRect();
      if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) onClose();
    }}>
    <header><h2 id={titleId}>选择分支方式</h2><button type="button" aria-label="关闭分支选择" disabled={busy} onClick={onClose}><UiIcon name="close" /></button></header>
    <p className="fork-hint-v226">沿着当前对话，探索一条新路线。长按选项可查看解释。</p>
    <div className="fork-options-v226">
      {(['conversation', 'worktree'] as Mode[]).map(mode => <div className="fork-option-v226" key={mode} data-selected={selected === mode}>
        <button type="button" className="fork-choice-v226" disabled={busy} aria-pressed={selected === mode}
          onPointerDown={e => startPress(e, mode)} onPointerMove={movePress} onPointerUp={clearPress}
          onPointerCancel={() => { suppressClick.current = true; clearPress(); }} onPointerLeave={clearPress}
          onContextMenu={e => { e.preventDefault(); clearPress(); suppressClick.current = true; setHelp(mode); }}
          onClick={() => { if (suppressClick.current) { suppressClick.current = false; return; } setSelected(mode); }}>
          <UiIcon name={mode === 'worktree' ? 'folder' : 'branch'} />
          <span><strong>{labels[mode]}</strong><small>{mode === 'conversation' ? '独立对话 · 共用文件' : '独立工作目录 · Git worktree'}</small></span>
          <span aria-hidden="true">{selected === mode ? '✓' : ''}</span>
        </button>
        <button type="button" className="fork-info-v226" aria-label={`${labels[mode]}说明`} aria-expanded={help === mode}
          onClick={() => setHelp(help === mode ? null : mode)}>ⓘ</button>
      </div>)}
    </div>
    {help && <section className="fork-help-v226" aria-label={`${labels[help]}解释`}>
      <strong>{labels[help]}{help === 'worktree' ? '（Git worktree）' : '（Branch / Fork）'}</strong>
      <pre>{help === 'worktree' ? '项目（仓库）—— 同一个\n ├── 工作区 A ── 分支 main\n └── 工作区 B ── 分支 dev' : '对话上下文 —— 同源\n ├── 对话 A ── 原路线\n └── 对话 B ── 新路线'}</pre>
      <p>{help === 'worktree' ? '共享 Git 版本历史，文件目录独立。新对话保留上下文，在新工作区里继续；代码分支会自动命名，图中名称仅为示意。' : '保留已有对话历史，之后各聊各的。两条对话仍使用同一工作目录，修改的文件会相互可见。'}</p>
    </section>}
    {selected && <p className="fork-note-v226">{selected === 'worktree' ? '从当前已提交版本创建新工作区；未提交的修改不会自动复制。需要已有提交的 Git 仓库。' : '继承当前历史，创建独立对话。工作目录继续共用。'}</p>}
    {error && <p role="alert" className="fork-error-v226">{error}</p>}
    {busy && <p role="status" aria-live="polite" className="fork-progress-v226"><i />正在{selected === 'worktree' ? '准备工作区并创建对话' : '创建对话分支'}…</p>}
    <footer><button type="button" disabled={busy} onClick={onClose}>取消</button><button type="button" className="fork-confirm-v226" disabled={busy || !selected} onClick={() => void create()}>{busy ? '创建中…' : selected ? labels[selected] : '请选择一种方式'}</button></footer>
  </dialog>, document.body);
}
