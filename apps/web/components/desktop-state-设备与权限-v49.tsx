'use client';
import { useEffect, useRef, useState } from 'react';
import { UiIcon } from './ui-界面图标-v1';
type Permission = { mode: string; label: string; approval: string; sandbox: string; synced?: boolean; source?: 'live' | 'saved' | 'last-known' };
type DeviceInfo = { computerName: string; permissions: Permission | null };
const checks = new Map<string, { task: Promise<DeviceInfo>; controller: AbortController }>();

function checkDevice(threadId?: string) {
  const url = '/api/workbench/context' + (threadId ? '?threadId=' + encodeURIComponent(threadId) : '');
  const current = checks.get(url);
  if (current && !current.controller.signal.aborted) return current;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  const task = fetch(url, { signal: controller.signal, cache: 'no-store' })
    .then(async response => {
      if (!response.ok) throw new Error('unavailable');
      const body = await response.json() as DeviceInfo;
      if (!body.computerName) throw new Error('invalid_response');
      return body;
    }).finally(() => {
      clearTimeout(timeout);
      if (checks.get(url)?.controller === controller) checks.delete(url);
    });
  const request = { controller, task };
  checks.set(url, request);
  return request;
}

export function DesktopStatus({ threadId, permissionsOnly = false }: { threadId?: string; permissionsOnly?: boolean }) {
  const [data, setData] = useState<DeviceInfo | null>(null);
  const [state, setState] = useState<'pending' | 'green' | 'yellow' | 'red'>('pending');
  const [latency, setLatency] = useState<number | null>(null), [checked, setChecked] = useState<number | null>(null);
  const [origin, setOrigin] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const [saving, setSaving] = useState(false), [permissionError, setPermissionError] = useState(''), [notice, setNotice] = useState('');
  const savingRef = useRef(false);
  const generation = useRef(0);
  async function selectPermission(mode: string) {
    if (!threadId || savingRef.current) return;
    savingRef.current = true; generation.current++; setSaving(true); setPermissionError(''); setNotice('');
    try {
      const response = await fetch('/api/workbench/permissions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ threadId, mode }) });
      const body = await response.json();
      if (!response.ok || !['confirmed', 'saved'].includes(body.desktopSync)) throw new Error(body.error || '电脑尚未确认权限变更');
      setData(current => current ? { ...current, permissions: body.permissions } : current);
      setChecked(Date.now()); setNotice(body.permissions.source === 'saved' ? '已保存到电脑，下次发送生效' : '已同步电脑，下次发送生效');
    } catch (error) { setPermissionError(error instanceof Error ? error.message : '权限保存失败，请重试'); }
    finally { savingRef.current = false; generation.current++; setSaving(false); }
  }
  useEffect(() => {
    setOrigin(window.location.origin);
    let disposed = false, failures = 0, good = 1;
    let pending: AbortController | null = null;
    const check = async () => {
      if ((pending && !pending.signal.aborted) || document.hidden || savingRef.current) return;
      const requestGeneration = generation.current;
      if (!navigator.onLine) { setState('red'); return; }
      const start = performance.now();
      const request = checkDevice(threadId);
      pending = request.controller;
      try {
        const body = await request.task;
        if (disposed || requestGeneration !== generation.current) return;
        const ms = Math.round(performance.now() - start); failures = 0; good++;
        setData(body); setChecked(Date.now()); setLatency(ms); setState(ms >= 1500 || good < 2 ? 'yellow' : 'green');
        if (!permissionsOnly) window.dispatchEvent(new CustomEvent('codex2m-desktop-state-v242', { detail: { threadId, ...body } }));
      } catch { if (!disposed && generation.current === requestGeneration) { good = 0; failures++; setState(!navigator.onLine || failures >= 3 ? 'red' : 'yellow'); } }
      finally { if (pending === request.controller) pending = null; }
    };
    const onManual = (event: Event) => {
      const body = (event as CustomEvent).detail;
      if (!body?.manual || body.threadId !== threadId || savingRef.current || !body.computerName) return;
      generation.current++;
      failures = 0; good++;
      setData(body); setChecked(Date.now()); setLatency(body.latency); setState(body.latency >= 1500 ? 'yellow' : 'green');
    };
    const offline = () => { generation.current++; pending?.abort(); good = 0; setState('red'); };
    const visibility = () => { if (document.hidden) { generation.current++; pending?.abort(); setState('pending'); } else void check(); };
    void check(); const timer = setInterval(check, 5000);
    window.addEventListener('codex2m-desktop-state-v242', onManual); window.addEventListener('online', check); window.addEventListener('offline', offline); document.addEventListener('visibilitychange', visibility);
    return () => { disposed = true; clearInterval(timer); window.removeEventListener('codex2m-desktop-state-v242', onManual); window.removeEventListener('online', check); window.removeEventListener('offline', offline); document.removeEventListener('visibilitychange', visibility); };
  }, [threadId, permissionsOnly]);
  const label = { pending: '连接中', green: '网络正常', yellow: '网络不稳定', red: '已断线' }[state];
  const synced = (data?.permissions?.synced !== false || data?.permissions?.source === 'saved')
    && checked && Date.now() - checked < 45000 && (state === 'green' || state === 'yellow');
  const permission = data?.permissions;
  return <>
    <button type="button" className={permissionsOnly ? 'chat-permission-button' : 'chat-device-button'} data-state={state}
      data-full={permissionsOnly && permission?.mode === 'full-access'} onClick={() => dialog.current?.showModal()}
      aria-label={permissionsOnly ? '权限设置，跟随本地电脑' : `连接详情：${label}`}>
      {permissionsOnly ? <><UiIcon name="shield" width="15" height="15" /><span>{synced ? permission?.label || '跟随电脑' : '同步权限'}</span></> : <><i aria-hidden="true" /><span>{data?.computerName || '连接电脑'}{state !== 'green' && <small>{label}</small>}</span><span aria-hidden="true">›</span></>}
    </button>
    <dialog ref={dialog} className="workbench-dialog glass-panel-v49" onClick={e => { if (e.target === e.currentTarget) dialog.current?.close(); }}>
      <header><h2>{permissionsOnly ? '权限' : '连接详情'}</h2><button type="button" autoFocus aria-label="关闭" onClick={() => dialog.current?.close()}>×</button></header>
      {permissionsOnly ? <><p>{threadId ? '与电脑同步，修改后用于下一条消息' : '新聊天默认完全访问，保留你明确选择的权限'}</p>{['default-permissions', 'full-access'].map(mode => <button type="button" className="permission-row permission-choice-v54" key={mode}
        role="radio" aria-checked={Boolean(synced && permission?.mode === mode)} disabled={saving || !threadId} onClick={() => void selectPermission(mode)}>
        <div><strong>{mode === 'full-access' ? '完全访问' : '请求批准'}</strong><small>{mode === 'full-access' ? '允许访问网络和电脑上的文件' : '敏感操作由电脑端请求批准'}</small></div>
        <span>{synced && permission?.mode === mode ? '✓' : ''}</span></button>)}
        <p>{synced ? permission?.mode === 'custom' ? '当前使用电脑自定义权限' : permission?.mode === 'auto-review' ? '当前使用电脑自动审批' : '' : '正在同步，请以电脑端当前权限为准'}</p>
        <p role="status" aria-live="polite">{saving ? '正在保存到电脑…' : notice || (permission && permission.synced === false ? '电脑已保存的权限' : '')}</p>
        {permissionError && <p role="alert" className="permission-error-v54">{permissionError}</p>}</>
        : <dl><dt>电脑</dt><dd>{data?.computerName || '尚未连接'}</dd><dt>网络</dt><dd>{label}</dd><dt>最近请求耗时</dt><dd>{latency === null ? '尚未取得' : `${latency} ms`}</dd>
          <dt>最近成功连接</dt><dd>{checked ? new Date(checked).toLocaleTimeString() : '尚未连接'}</dd><dt>网页地址</dt><dd>{origin}</dd></dl>}
    </dialog>
  </>;
}
