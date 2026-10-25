'use client';

import { useState } from 'react';

export function EasyTierOnboarding() {
  const [qr, setQr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function generate() {
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/pairing/easytier', { method: 'POST', cache: 'no-store' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || '二维码生成失败。');
      setQr(result.qrDataUrl);
    } catch (error) { setError((error as Error).message); }
    finally { setBusy(false); }
  }
  return <section className="mobile-connect-card easytier-onboarding">
    <div className="easytier-onboarding-copy">
      <div className="mobile-connect-card-title"><h2>第一次连接？扫码配置 EasyTier</h2><span className="mobile-connect-badge">免填参数</span></div>
      <p>用手机相机扫码，下载已填好的配置，在 EasyTier 中点“导入配置”并运行网络。</p>
      <ol><li>扫码后点击“下载配置”。</li><li>在 EasyTier 导入下载的文件，运行网络并允许 VPN。</li><li>回到扫码页面，点击“已连接，进入聊天”。</li></ol>
      <p className="mobile-connect-note">此码包含你的组网凭证，只给自己的手机扫码。扫码登录凭证 5 分钟有效，过期后仍可导入配置，使用原连接码登录。</p>
      <button className="mobile-button primary" onClick={() => void generate()} disabled={busy}>{busy ? '正在生成…' : qr ? '重新生成配置二维码' : '生成 EasyTier 配置二维码'}</button>
      {error ? <p className="mobile-connect-error" role="alert">{error}</p> : null}
    </div>
    {qr ? <div className="easytier-onboarding-qr"><img src={qr} width="560" height="560" alt="EasyTier 手机配置二维码" /><p>用手机相机扫码，无需先连接 EasyTier</p></div> : null}
  </section>;
}
