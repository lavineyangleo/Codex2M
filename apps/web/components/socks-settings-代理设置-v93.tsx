'use client';
import { useEffect, useState, type FormEvent } from 'react';

export function SocksSettings({ onSaved }: { onSaved: () => Promise<void> }) {
  const [link, setLink] = useState('');
  const [configured, setConfigured] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/pairing/socks5', { cache: 'no-store', signal: controller.signal }).then(async response => {
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setConfigured(data.configured === true);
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
      setConfigured(data.configured === true); setLink('');
      await onSaved();
      setMessage('已保存。使用 SOCKS5 通道时，请重新生成配对二维码。');
    } catch (error) { setError((error as Error).message); }
    finally { setBusy(false); }
  }
  return <details className="mobile-connect-card">
    <summary style={{ cursor: 'pointer', minHeight: 44 }}>SOCKS5 连接设置{configured ? ' · 已配置' : ' · 可选'}</summary>
    <form onSubmit={save}>
      <label className="mobile-pair-label">SOCKS5 链接<input type="password" autoComplete="off" spellCheck={false} value={link} onChange={event => setLink(event.target.value)} placeholder="socks5://用户名:密码@服务器:端口" disabled={busy} maxLength={4096} /></label>
      <p>格式示例：<code style={{ overflowWrap: 'anywhere' }}>socks5://YOUR_USER:YOUR_PASSWORD@proxy.invalid:1080</code></p>
      <p>请换成自己的用户名、密码、服务器和端口。可在末尾添加 #备注。</p>
      <button className="mobile-button primary" disabled={busy || !link.trim()}>{busy ? '正在保存…' : configured ? '保存 SOCKS5' : '添加 SOCKS5'}</button>
      <p className="mobile-connect-note">代理须能访问电脑入口。仅在使用 SOCKS5 通道时，专用二维码才会携带代理信息。</p>
      {message ? <p role="status">{message}</p> : null}
      {error ? <p className="mobile-connect-error" role="alert">{error}</p> : null}
    </form>
  </details>;
}
