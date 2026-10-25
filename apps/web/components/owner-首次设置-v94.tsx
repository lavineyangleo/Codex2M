'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';

export function OwnerSetup() {
  const router = useRouter();
  const [proof, setProof] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const value = new URLSearchParams(location.hash.slice(1)).get('setup') || '';
    setProof(value);
    if (value) history.replaceState(null, '', location.pathname);
  }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy) return;
    const form = new FormData(event.currentTarget);
    if (form.get('password') !== form.get('confirmation')) { setError('两次输入的密码不一致。'); return; }
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/auth/setup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: form.get('username'), password: form.get('password'), confirmation: form.get('confirmation'), proof }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || '设置失败，请重试。');
      router.replace('/connect'); router.refresh();
    } catch (error) { setError((error as Error).message); setBusy(false); }
  }
  return <form className="auth-form" onSubmit={submit}>
    <label className="auth-field"><span>用户名</span><input name="username" autoComplete="username" required minLength={2} maxLength={64} placeholder="设置你的登录用户名" disabled={busy} /></label>
    <label className="auth-field"><span>密码</span><input name="password" type="password" autoComplete="new-password" required minLength={8} maxLength={128} placeholder="至少 8 个字符" disabled={busy} /></label>
    <label className="auth-field"><span>确认密码</span><input name="confirmation" type="password" autoComplete="new-password" required minLength={8} maxLength={128} placeholder="再次输入密码" disabled={busy} /></label>
    {!proof ? <p className="auth-hint">请在电脑端点击“设置登录账号”，打开此页面后完成初始化。</p> : null}
    {error ? <div className="auth-alert auth-alert-danger" role="alert">{error}</div> : null}
    <button className="auth-button" disabled={busy || !proof}>{busy ? '正在设置…' : '设置账号并继续'}</button>
  </form>;
}
