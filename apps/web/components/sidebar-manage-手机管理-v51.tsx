'use client';
import { useEffect, useRef, useState } from 'react';
import type { DesktopProject } from '@/lib/server/desktop-桌面状态-v1';
import type { WebCodexThreadSummary } from '@/lib/server/queries';
import { UiIcon } from './ui-界面图标-v1';
import { ThreadForkDialog } from './thread-fork-分支选择-v226';

type Target = { kind: 'thread'; thread: WebCodexThreadSummary } | { kind: 'project'; project: DesktopProject };
type Stage = 'menu' | 'rename' | 'delete' | 'create-project' | 'create-thread';
export function useSidebarManagement(projects: DesktopProject[], refresh: () => Promise<void>, navigate: (href: string) => void) {
  const [target, setTarget] = useState<Target | null>(null);
  const [stage, setStage] = useState<Stage | null>(null);
  const [name, setName] = useState('');
  const [cwd, setCwd] = useState('');
  const [newDirectory, setNewDirectory] = useState(true);
  const [busy, setBusy] = useState(false);
  const applying = useRef(false);
  const [forkThreadId, setForkThreadId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [copyValue, setCopyValue] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const title = target?.kind === 'thread' ? target.thread.title : target?.project.name || '';
  function close() { if (!busy) { setStage(null); setTarget(null); setError(''); setCopyValue(''); } }
  function open(item: Target) { setTarget(item); setStage('menu'); setError(''); setCopyValue(''); setName(item.kind === 'thread' ? item.thread.title : item.project.name); }
  async function apply(body: object) {
    if (applying.current) return;
    applying.current = true;
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/workbench/manage', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const result = await response.json();
      if (!response.ok || !result.ok) throw new Error(result.error || '电脑未确认操作');
      const action = (body as { action: string }).action;
      // A refresh failure must not turn a confirmed creation into a failed mutation.
      await refresh().catch(() => {}); setStage(null); setTarget(null);
      setNotice(result.message || (result.desktopSync?.status === 'confirmed' ? '已同步 Codex 原生桌面' : '网页已保存；此项尚未同步原生桌面'));
      if (result.threadId && ['thread-create', 'thread-fork'].includes(action)) navigate(`/sessions/codex/${result.threadId}`);
      if ((body as { action: string }).action === 'thread-delete' && location.pathname.endsWith('/' + result.threadId)) navigate('/sessions');
    } catch (e) { setError(e instanceof Error ? e.message : '同步失败，请重试'); await refresh().catch(() => {}); }
    finally { applying.current = false; setBusy(false); }
  }
  async function copy(value: string) {
    try {
      if (navigator.clipboard && window.isSecureContext) await navigator.clipboard.writeText(value);
      else {
        const field = document.createElement('textarea'); field.value = value; field.style.position = 'fixed'; field.style.opacity = '0';
        (dialog.current || document.body).appendChild(field); field.select();
        const done = document.execCommand('copy'); field.remove(); if (!done) throw new Error();
      }
      setNotice('已复制'); close();
    } catch { setCopyValue(value); setError('请长按下方内容复制'); }
  }
  function createProject() { setTarget(null); setName(''); setCwd(projects.find(p => p.cwd)?.cwd || ''); setNewDirectory(true); setError(''); setStage('create-project'); }
  function createThread(project: DesktopProject) { setTarget({ kind: 'project', project }); setName(''); setError(''); setStage('create-thread'); }
  useEffect(() => { if (stage && !dialog.current?.open) dialog.current?.showModal(); if (!stage && dialog.current?.open) dialog.current.close(); }, [stage]);
  useEffect(() => { if (!notice) return; const t = setTimeout(() => setNotice(''), 3500); return () => clearTimeout(t); }, [notice]);
  function submit() {
    if (stage === 'create-project') return void apply({ action: 'project-create', name, cwd, createDirectory: newDirectory, requestId: globalThis.crypto?.randomUUID?.() || `web-${Date.now()}-${Math.random().toString(36).slice(2)}` });
    if (!target) return;
    const identity = target.kind === 'thread' ? { threadId: target.thread.threadId } : { projectId: target.project.id };
    if (stage === 'rename') void apply({ action: target.kind + '-rename', ...identity, name });
    if (stage === 'delete') void apply({ action: target.kind + '-delete', ...identity, confirmed: true });
    if (stage === 'create-thread' && target.kind === 'project') void apply({ action: 'thread-create', projectId: target.project.id, name });
  }
  const panel = <>
    {forkThreadId && <ThreadForkDialog open threadId={forkThreadId} onClose={() => setForkThreadId(null)}
      onCreated={async id => { await refresh().catch(() => {}); navigate(`/sessions/codex/${id}`); }} />}
    {notice && <div className="sidebar-sync-toast" role="status">{notice}</div>}
    <dialog className="sidebar-manage-dialog" ref={dialog} aria-labelledby="manage-title" onCancel={e => { if (busy) e.preventDefault(); else close(); }} onClick={e => { if (e.target === dialog.current) close(); }}>
      <form onSubmit={e => { e.preventDefault(); submit(); }}>
        <header><h2 id="manage-title">{stage === 'menu' ? title : stage === 'rename' ? '重命名' : stage === 'delete' ? (target?.kind === 'thread' ? '删除会话？' : '移除项目文件夹？') : stage === 'create-project' ? '新建项目文件夹' : '新建项目 / 会话'}</h2><button type="button" aria-label="关闭操作菜单" onClick={close} disabled={busy}><UiIcon name="close" /></button></header>
        {stage === 'menu' && target && <fieldset className="sidebar-manage-menu" disabled={busy} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
          {target.kind === 'thread' ? <>
            <button type="button" onClick={() => { close(); navigate(target.thread.href); }}><UiIcon name="chevron" />打开聊天</button>
            <button type="button" onClick={() => { setForkThreadId(target.thread.threadId); close(); }}><UiIcon name="branch" />分支 / Fork</button>
          </> : <button type="button" onClick={() => createThread(target.project)}><UiIcon name="edit" />新建项目 / 会话</button>}
          <button type="button" onClick={() => setStage('rename')}><UiIcon name="edit" />重命名</button>
          <button type="button" onClick={() => void copy(target.kind === 'thread' ? target.thread.threadId : target.project.nativeId || target.project.id)}><UiIcon name="copy" />复制 Codex ID</button>
          {target.kind === 'thread' && <>
            <button type="button" onClick={() => void copy(`codex://threads/${target.thread.threadId}`)}><UiIcon name="link" />复制深度链接</button>
            <button type="button" onClick={() => void copy(`[${target.thread.title.replace(/[\[\]]/g, '')}](codex://threads/${target.thread.threadId})`)}><UiIcon name="copy" />复制为 Markdown</button>
          </>}
          <button type="button" disabled={!(target.kind === 'thread' ? target.thread.cwd : target.project.cwd)} onClick={() => void copy((target.kind === 'thread' ? target.thread.cwd : target.project.cwd) || '')}><UiIcon name="folder" />复制工作目录</button>
          <button className="danger" type="button" onClick={() => setStage('delete')}><UiIcon name="trash" />{target.kind === 'thread' ? '删除会话' : '移除项目文件夹'}</button>
        </fieldset>}
        {busy && stage === 'menu' && <p role="status" aria-live="polite">正在创建分支，请稍候…</p>}
        {(stage === 'rename' || stage === 'create-project' || stage === 'create-thread') && <label>名称<input autoFocus value={name} maxLength={100} required onChange={e => setName(e.target.value)} placeholder={stage === 'create-thread' ? '输入会话名称' : '输入项目名称'} /></label>}
        {stage === 'create-project' && <>
          <label>电脑目录<input value={cwd} onChange={e => setCwd(e.target.value)} required list="desktop-project-roots" placeholder="电脑上的绝对路径" /><datalist id="desktop-project-roots">{projects.filter(p => p.cwd).map(p => <option key={p.id} value={p.cwd!}>{p.name}</option>)}</datalist></label>
          <label className="sidebar-manage-check"><input type="checkbox" checked={newDirectory} onChange={e => setNewDirectory(e.target.checked)} />在此目录下创建同名文件夹</label>
          <p>{newDirectory ? '将在电脑创建文件夹并加入 Codex 项目。' : '使用电脑上的已有目录作为项目。'}</p>
        </>}
        {stage === 'delete' && <p>{target?.kind === 'thread' ? `将从电脑 Codex 删除「${title}」及其会话记录，此操作无法撤销。工作区文件保留。` : `从电脑 Codex 移除「${title}」，其会话回到最近聊天；磁盘文件保留。`}</p>}
        {stage !== 'menu' && <p>{target?.kind === 'thread' && stage === 'rename'
          ? '由电脑 Codex 执行并确认；桌面拒绝或离线时会显示原因。'
          : '此操作同步到电脑网页端，原生桌面侧栏尚未同步。'}</p>}
        {error && <p className="sidebar-manage-error" role="alert">{error}</p>}
        {copyValue && <textarea readOnly aria-label="待复制内容" value={copyValue} onFocus={e => e.target.select()} />}
        {stage !== 'menu' && <footer><button type="button" disabled={busy} onClick={close}>取消</button><button type="submit" disabled={busy || ((stage === 'rename' || stage === 'create-project' || stage === 'create-thread') && !name.trim())} className={stage === 'delete' ? 'danger' : 'primary'}>{busy ? '正在同步…' : stage === 'delete' ? '确认删除' : '保存'}</button></footer>}
      </form>
    </dialog>
  </>;
  return { panel, busy, createProject, createThread, openProject: (project: DesktopProject) => open({ kind: 'project', project }),
    openThread: (thread: WebCodexThreadSummary) => open({ kind: 'thread', thread }) };
}
