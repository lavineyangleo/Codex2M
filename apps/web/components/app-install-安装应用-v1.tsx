'use client';

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { UiIcon } from '@/components/ui-界面图标-v1';

type InstallEvent = Event & { prompt(): Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> };
type InstallState = { installed: boolean; busy: boolean; open: () => void };
const InstallContext = createContext<InstallState>({ installed: false, busy: false, open: () => {} });

export function AppInstallProvider({ children }: { children: ReactNode }) {
  const promptRef = useRef<InstallEvent | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [installed, setInstalled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ios, setIos] = useState(false);
  const [secure, setSecure] = useState(true);
  const [message, setMessage] = useState('');
  useEffect(() => {
    const display = window.matchMedia('(display-mode: standalone)');
    const standalone = () => setInstalled(display.matches || Boolean((navigator as Navigator & { standalone?: boolean }).standalone));
    const capture = (event: Event) => { event.preventDefault(); promptRef.current = event as InstallEvent; };
    const finish = () => { promptRef.current = null; setInstalled(true); dialog.current?.close(); };
    standalone(); setIos(/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
    setSecure(window.isSecureContext);
    window.addEventListener('beforeinstallprompt', capture); window.addEventListener('appinstalled', finish);
    display.addEventListener('change', standalone);
    if ('serviceWorker' in navigator && window.isSecureContext) {
      void navigator.serviceWorker.register('/sw', { scope: '/', updateViaCache: 'none' })
        .catch(() => setMessage('应用组件暂未加载完成，可刷新后重试，或使用浏览器菜单安装。'));
    }
    return () => {
      window.removeEventListener('beforeinstallprompt', capture); window.removeEventListener('appinstalled', finish);
      display.removeEventListener('change', standalone);
    };
  }, []);
  async function install() {
    if (busy || installed) return;
    const event = promptRef.current;
    if (!event) { dialog.current?.showModal(); return; }
    promptRef.current = null; setBusy(true);
    try {
      await event.prompt();
      const choice = await event.userChoice;
      // 'accepted' is not proof of installation; appinstalled supplies confirmation.
      if (choice.outcome === 'dismissed') setMessage('已取消安装，随时可以再试。');
    } catch { setMessage('请使用浏览器菜单中的“安装应用”或“添加到主屏幕”。'); dialog.current?.showModal(); }
    finally { setBusy(false); }
  }
  return <InstallContext.Provider value={{ installed, busy, open: () => void install() }}>
    {children}
    <dialog className="app-install-dialog" ref={dialog} aria-labelledby="app-install-title" onClick={event => {
      if (event.target === event.currentTarget) {
        const box = event.currentTarget.getBoundingClientRect();
        if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dialog.current?.close();
      }
    }}>
      <div className="app-install-heading"><img src="/pwa/icon-192-v2.png" width="48" height="48" alt="" /><div><h2 id="app-install-title">安装 Codex2M</h2><p>从桌面打开，继续你的对话</p></div><button type="button" aria-label="关闭安装说明" onClick={() => dialog.current?.close()}><UiIcon name="close" /></button></div>
      {!secure ? <p>当前是私网 HTTP 地址，完整应用安装需要 HTTPS。可以使用浏览器菜单保存书签或“添加到主屏幕”创建快捷方式。</p> : ios
        ? <ol><li>在 Safari 中打开当前页面。</li><li>点“分享”，选择“添加到主屏幕”。</li><li>点“添加”，即可从桌面打开。</li></ol>
        : <ol><li>在手机的 Chrome 或 Edge 浏览器中打开当前页面。</li><li>点浏览器菜单，选择“安装应用”或“添加到主屏幕”。</li><li>确认安装后，从桌面打开 Codex2M。</li></ol>}
      {message ? <p role="status">{message}</p> : null}
      <p className="app-install-note">使用时保持手机组网应用已连接，电脑与 CodexBridge 正在运行。更换网络入口后请重新添加快捷方式；首次打开如需配对，输入原来的连接码即可。</p>
      <button className="mobile-button primary" type="button" onClick={() => dialog.current?.close()}>知道了</button>
    </dialog>
  </InstallContext.Provider>;
}

export function AppInstallButton({ card = false }: { card?: boolean }) {
  const { installed, busy, open } = useContext(InstallContext);
  if (card) return <section className="mobile-connect-card app-install-card">
    <img src="/pwa/icon-192-v2.png" width="48" height="48" alt="" />
    <div><h2>{installed ? '已在应用中打开' : '安装到手机桌面'}</h2><p>独立窗口打开，继续使用相同的项目和对话。</p></div>
    {!installed ? <button className="mobile-button secondary" type="button" disabled={busy} onClick={open}>{busy ? '正在打开安装…' : '安装应用'}</button> : null}
  </section>;
  if (installed) return null;
  return <button className="workspace-settings-link app-install-button" type="button" disabled={busy} onClick={open}>
    <UiIcon name="phone" /><span>{busy ? '正在打开安装…' : '安装应用'}</span>
  </button>;
}
