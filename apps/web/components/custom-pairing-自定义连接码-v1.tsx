'use client';

import { useState, type FormEvent } from 'react';
import { isCustomPairingCode } from '@/lib/pairing-code-连接码规则-v1';

export function CustomPairingCode({ enabled, loaded, onSaved }: { enabled: boolean; loaded: boolean; onSaved: () => Promise<void> }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  async function save(value: string | null) {
    if (busy) return;
    setBusy(true); setError(null); setMessage('');
    try {
      const response = await fetch('/api/pairing', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: value }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || '保存失败，请重试。');
      setCode('');
      await onSaved();
      setMessage(value === null ? '自定义连接码已关闭。' : '自定义连接码已保存，现在可以在手机上使用。');
    } catch (error) { setError((error as Error).message); }
    finally { setBusy(false); }
  }
  function submit(event: FormEvent) { event.preventDefault(); if (isCustomPairingCode(code)) void save(code.trim()); }
  return <section className="mobile-connect-card mobile-custom-card">
    <div><div className="mobile-connect-card-title"><h2>自定义连接码</h2><span className="mobile-connect-badge">{enabled ? '已启用' : '未设置'}</span></div>
      <p>使用自己记得住的连接码，可重复连接，直到你修改或关闭。</p>
      <p>修改连接码不会退出已配对设备，可在下方设备列表中断开。</p></div>
    <form onSubmit={submit}>
      <label className="mobile-pair-label">{enabled ? '修改连接码' : '设置连接码'}<input aria-describedby="custom-code-hint" autoComplete="off" autoCapitalize="none" spellCheck={false}
        value={code} onChange={event => setCode(event.target.value)} inputMode="numeric" pattern="[0-9]{6}" maxLength={6} disabled={busy || !loaded}
        placeholder={enabled ? '已设置，输入新码可替换' : '输入 6 位数字'} /></label>
      <p id="custom-code-hint">6 位数字，可重复使用；关闭后使用系统自动生成的配对码。</p>
      <div className="mobile-custom-actions"><button className="mobile-button primary" type="submit" disabled={busy || !loaded || !isCustomPairingCode(code)}>{busy ? '正在保存…' : '保存连接码'}</button>
        {enabled ? <button className="mobile-button secondary" type="button" disabled={busy} onClick={() => void save(null)}>关闭自定义码</button> : null}</div>
      {message ? <p role="status">{message}</p> : null}
      {error ? <p className="mobile-connect-error" role="alert">{error}</p> : null}
    </form>
  </section>;
}
