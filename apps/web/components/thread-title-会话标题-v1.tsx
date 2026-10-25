'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { isUnnamedThread, MAX_THREAD_TITLE_LENGTH, validateThreadTitle } from '@/lib/thread-title-命名规则-v1';

export function ThreadTitle({ threadId, title, editing, hasMessages, sendingReply, onEditingChange, onRenamed }: {
  threadId: string;
  title: string;
  editing: boolean;
  hasMessages: boolean;
  sendingReply: boolean;
  onEditingChange: (editing: boolean) => void;
  onRenamed: () => Promise<void>;
}) {
  const [draft, setDraft] = useState(title);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ previous: string; title: string } | null>(null);
  const attemptedAuto = useRef(false);
  const inFlight = useRef<AbortController | null>(null);
  const input = useRef<HTMLInputElement | null>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const displayTitle = saved && saved.previous === title ? saved.title : title;

  useEffect(() => {
    if (editing) {
      setDraft(displayTitle); setError(null);
      input.current?.focus(); input.current?.select();
    }
  }, [editing]);
  useEffect(() => { setSaved(null); }, [title]);
  useEffect(() => () => { inFlight.current?.abort(); }, []);

  async function save(mode: 'manual' | 'auto' | 'ensure') {
    if (inFlight.current) return;
    let nextTitle: string | undefined;
    try { if (mode === 'manual') nextTitle = validateThreadTitle(draft); }
    catch (error) { setError((error as Error).message); return; }
    const controller = new AbortController();
    inFlight.current = controller;
    setBusy(true); setError(null);
    try {
      const response = await fetch(`/api/codex-threads/${encodeURIComponent(threadId)}/title`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: controller.signal,
        body: JSON.stringify({ mode, ...(nextTitle ? { title: nextTitle } : {}) }),
      });
      const result = await response.json() as { ok?: boolean; title?: string; error?: string };
      if (!response.ok || !result.ok || !result.title) throw new Error(result.error || '名称保存失败，请重试。');
      if (controller.signal.aborted) return;
      setSaved({ previous: title, title: result.title });
      if (mode !== 'ensure') onEditingChange(false);
      await onRenamed();
      if (mode !== 'ensure') trigger.current?.focus();
    } catch (error) {
      if (!controller.signal.aborted) setError(error instanceof Error ? error.message : '名称保存失败，请重试。');
    } finally {
      if (!controller.signal.aborted) setBusy(false);
      if (inFlight.current === controller) inFlight.current = null;
    }
  }

  useEffect(() => {
    if (attemptedAuto.current || editing || sendingReply || !hasMessages || !isUnnamedThread(title)) return;
    attemptedAuto.current = true;
    void save('ensure');
  }, [title, hasMessages, editing, sendingReply]);

  function cancel() {
    if (busy) return;
    setError(null); onEditingChange(false); trigger.current?.focus();
  }
  function submit(event: FormEvent<HTMLFormElement>) { event.preventDefault(); void save('manual'); }

  return <div className="workspace-thread-title">
    {editing ? <form className="workspace-title-editor" onSubmit={submit}
      onKeyDown={event => {
        if (event.key === 'Escape') { event.preventDefault(); cancel(); }
        if (event.key === 'Enter' && event.nativeEvent.isComposing) event.preventDefault();
      }}>
      <label className="workspace-title-label" htmlFor={`thread-title-${threadId}`}>聊天名称</label>
      <input id={`thread-title-${threadId}`} ref={input} value={draft} maxLength={MAX_THREAD_TITLE_LENGTH}
        disabled={busy} onChange={event => setDraft(event.target.value)} placeholder="输入聊天名称"
        aria-invalid={Boolean(error)} aria-describedby={error ? `thread-title-error-${threadId}` : undefined} />
      <div className="workspace-title-actions">
        <button type="button" disabled={busy || !hasMessages} onClick={() => void save('auto')}>按内容命名</button>
        <span />
        <button type="button" disabled={busy} onClick={cancel}>取消</button>
        <button className="workspace-title-save" type="submit" disabled={busy || !draft.trim()}>{busy ? '正在同步…' : '保存'}</button>
      </div>
      <p className="workspace-title-hint">名称与本机 Codex 同步，自定义后不会自动覆盖。</p>
    </form> : <h2>
      <button className="workspace-title-trigger" ref={trigger} type="button" disabled={busy}
        aria-label={`重命名聊天：${displayTitle}`} title="点击重命名聊天" onClick={() => onEditingChange(true)}>
        <span>{displayTitle}</span>
        <svg aria-hidden="true" width="13" height="13" viewBox="0 0 16 16" fill="none">
          <path d="m10.7 2.6 2.7 2.7M3 10.3l7.4-7.4a1.9 1.9 0 0 1 2.7 2.7L5.7 13H3v-2.7Z" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
    </h2>}
    {!editing && busy ? <span className="workspace-title-hint" role="status">正在命名…</span> : null}
    {error ? <p className="workspace-title-error" id={`thread-title-error-${threadId}`} role="alert">{error}</p> : null}
  </div>;
}
