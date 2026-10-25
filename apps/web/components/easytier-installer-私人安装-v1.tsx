'use client';
import { useState } from 'react';

export function EasyTierInstaller() {
  const [qr, setQr] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function show() {
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/pairing/easytier/installer', { method: 'POST', cache: 'no-store' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || '安装二维码读取失败。');
      setQr(result.qrDataUrl);
    } catch (error) { setError((error as Error).message); }
    finally { setBusy(false); }
  }
  return <section className="mobile-connect-card easytier-onboarding">
    <div className="easytier-onboarding-copy">
      <div className="mobile-connect-card-title"><h2>首次使用：安装手机 App</h2><span className="mobile-connect-badge">安卓私人版</span></div>
      <p>安装 codex2m，网络配置已经填好。</p>
      <ol><li>用手机相机扫描安装码，安装或升级 App。</li><li>打开 codex2m，点击“连接 VPN”并允许系统 VPN 请求。</li><li>显示已连接即可。codex2m 仅负责 VPN；如需聊天，请自行打开浏览器。</li></ol>
      <p className="mobile-connect-note">此安装包包含你的私网配置，只供自己的手机使用。</p>
      <button className="mobile-button primary" disabled={busy} onClick={() => void show()}>{busy ? '正在读取…' : qr ? '重新显示安装二维码' : '手机扫码安装'}</button>
      {error ? <p className="mobile-connect-error" role="alert">{error}</p> : null}
    </div>
    {qr ? <div className="easytier-onboarding-qr"><img src={qr} width="560" height="560" alt="私人安卓客户端安装二维码" /><p>这是 codex2m 安装码，安装后点击“连接 VPN”。</p></div> : null}
  </section>;
}
