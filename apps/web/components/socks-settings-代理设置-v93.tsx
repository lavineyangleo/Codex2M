'use client';
import { useEffect, useState, type FormEvent } from 'react';

export function SocksSettings({ onSaved }: { onSaved: () => Promise<void> }) {
  const [link, setLink] = useState('');
  const [configured, setConfigured] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/pairing/socks5', { cache: 'no-store', signal: controller.signal }).then(async response => {
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      if (data.configured) setConfigured(`${data.host}:${data.port}`);
    }).catch(error => { if (!controller.signal.aborted) setError(error.message || '配置读取失败'); });
    return () => controller.abort();
  }, []);
  async function save(event: FormEvent) {
    event.preventDefault(); if (busy) return;
    setBusy(true); setMessage(''); setError('');
    try {
      const response = await fetch('/api/pairing/socks5', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ link }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || '保存失败');
      setConfigured(`${data.host}:${data.port}`); setLink('');
      setMessage('SOCKS5 已保存，正在更新配对二维码。');
      await onSaved();
      setMessage('SOCKS5 已保存。请用手机扫描新的二维码；保存配置不代表转发连接已建立。');
    } catch (error) { setError((error as Error).message); }
    finally { setBusy(false); }
  }
  return <details className="mobile-connect-card" open={!configured}>
    <summary style={{ cursor: 'pointer', minHeight: 44 }}>SOCKS5 连接设置{configured ? ` · ${configured}` : ' · 添加代理'}</summary>
    <form onSubmit={save}>
      <label className="mobile-pair-label">SOCKS5 链接<input type="password" autoComplete="off" spellCheck={false} value={link} onChange={event => setLink(event.target.value)} placeholder="socks5://用户名:密码@服务器:端口" disabled={busy} maxLength={4096} /></label>
      <p>粘贴完整链接，可带 #备注。配置保存在这台电脑，扫码时导入手机。</p>
      <button className="mobile-button primary" disabled={busy || !link.trim()}>{busy ? '正在保存…' : configured ? '保存 SOCKS5' : '添加 SOCKS5'}</button>
      <p className="mobile-connect-note">代理还需能访问当前电脑的转发入口；此处不会自动创建 SSH 隧道。</p>
      {message ? <p role="status">{message}</p> : null}
      {error ? <p className="mobile-connect-error" role="alert">{error}</p> : null}
    </form>
  </details>;
}
