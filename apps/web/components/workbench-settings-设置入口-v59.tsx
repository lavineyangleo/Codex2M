'use client';

import { useEffect, useRef, useState } from 'react';
import product from '../../../config/product-release-产品发布信息-v1.json';
import { AppInstallButton } from './app-install-安装应用-v1';
import { UiIcon } from './ui-界面图标-v1';

type Release = { version: string; versionCode: number; sha256: string };

export function WorkbenchSettings({ open, onClose, dark, onToggleTheme }: {
  open: boolean; onClose: () => void; dark: boolean; onToggleTheme: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [nativeBuild, setNativeBuild] = useState(0);
  const [androidApp, setAndroidApp] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [release, setRelease] = useState<Release | null>(null);
  const [knowledgePath, setKnowledgePath] = useState('');
  const [knowledgeStatus, setKnowledgeStatus] = useState('');
  const [wechatUrl, setWechatUrl] = useState('');
  const [wechatStatus, setWechatStatus] = useState('');
  useEffect(() => {
    const build = Number(navigator.userAgent.match(/Codex2M\/(\d+)/)?.[1] || 0);
    setNativeBuild(build);
    setAndroidApp(build > 0 || /Android.*; wv\)/.test(navigator.userAgent));
  }, []);
  useEffect(() => { if (open) dialog.current?.showModal(); else dialog.current?.close(); }, [open]);
  useEffect(() => { if (open) void fetch('/api/knowledge-base').then(r => r.json()).then(v => setKnowledgePath(v.path || '')).catch(() => {}); }, [open]);
  async function saveKnowledgeBase() {
    setKnowledgeStatus('正在保存…');
    const response = await fetch('/api/knowledge-base', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: knowledgePath }) });
    const body = await response.json(); setKnowledgeStatus(response.ok ? '已启用' : body.error || '保存失败');
  }
  async function archiveWechat(format: 'article' | 'pdf') {
    setWechatStatus('正在转换…');
    const r = await fetch('/api/knowledge-base/wechat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: wechatUrl, format }) });
    const v = await r.json(); setWechatStatus(r.ok ? `已保存：${v.file}` : v.error || '转换失败');
  }
  async function checkUpdates() {
    if (busy) return;
    setBusy(true); setRelease(null); setStatus('正在检查更新…');
    try {
      const response = await fetch('/api/web-apk-updates/manifest', { cache: 'no-store', signal: AbortSignal.timeout(12000) });
      if (!response.ok) throw new Error('暂时无法检查更新，请确认电脑连接后重试');
      const data = await response.json();
      if (!/^\d+\.\d+\.\d+$/.test(data.version) || !Number.isSafeInteger(data.versionCode)
        || !/^[a-f0-9]{64}$/.test(data.sha256)) throw new Error('更新信息不可用，请稍后重试');
      setRelease(data);
      setStatus(`可用 Android 安装包：v${data.version} · 构建 ${data.versionCode}`);
    } catch (error) { setStatus(error instanceof Error && error.name !== 'TimeoutError' ? error.message : '连接超时，请重试'); }
    finally { setBusy(false); }
  }
  const nativeSettings = nativeBuild >= 8;
  return <dialog ref={dialog} className="workbench-dialog glass-panel-v49 workbench-settings-v59"
    aria-labelledby="workbench-settings-title-v59" onClose={onClose}
    onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
    <header><h2 id="workbench-settings-title-v59">设置</h2><button type="button" autoFocus aria-label="关闭设置" onClick={onClose}>×</button></header>
    <div className="settings-options-v59">

      {nativeSettings ? <a className="workbench-setting-row" href="/_codex2m/native/check-update"><UiIcon name="clock" />检查更新<span>›</span></a>
        : <button className="workbench-setting-row" type="button" disabled={busy} onClick={() => void checkUpdates()}><UiIcon name="clock" />{busy ? '正在检查…' : '检查更新'}<span>›</span></button>}
      {status && <p role="status" className="settings-update-status-v59">{status}</p>}
      {release && <div className="settings-update-download-v59"><a className="workbench-setting-row" href={'/api/web-apk-updates/apk?sha256=' + release.sha256} download="Codex2M.apk"><UiIcon name="phone" />下载更新 APK<span>↓</span></a>
        <p>{androidApp ? '保存后打开 APK，覆盖安装即可。新版可直接从此处检查并安装更新。' : 'Android 手机可下载并安装；网页版随电脑服务更新。'}</p></div>}
      <a className="workbench-setting-row" href={nativeSettings ? '/_codex2m/native/connection-settings' : '/connect'}><UiIcon name="phone" />{nativeSettings ? '连接设置' : '连接与配对'}<span>›</span></a>
      <a className="workbench-setting-row" href="/knowledge-base"><UiIcon name="folder" />Codex2M 知识库<span>›</span></a>
      {nativeSettings && <a className="workbench-setting-row" href="/_codex2m/native/switch-computer"><UiIcon name="panel" />切换电脑<span>›</span></a>}
      <button className="workbench-setting-row" type="button" onClick={onToggleTheme}><UiIcon name={dark ? 'moon' : 'sun'} />外观<span>{dark ? '深色' : '浅色'} · 切换</span></button>
    </div>
    <details className="settings-more-v59"><summary className="workbench-setting-row"><UiIcon name="more" />更多选项<span>⌄</span></summary>
      <a className="workbench-setting-row" href={product.repositoryUrl} target="_blank" rel="noopener noreferrer"><UiIcon name="link" />GitHub 项目<span>{product.authorDisplayName}</span></a>
      {!androidApp && <AppInstallButton />}
    </details>
    <p className="settings-version-v59">Codex2M · v{product.releaseVersion}{nativeBuild ? ` · 构建 ${nativeBuild}` : ''}</p>
  </dialog>;
}
