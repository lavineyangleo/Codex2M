import './globals.css';
import './styles/workbench-工作台-v1.css';
import './styles/model-picker-模型选择-v1.css';
import './styles/mobile-connect-手机配对-v1.css';
import './styles/mobile-workspace-手机工作台-v1.css';
import './styles/thread-clean-简洁对话-v1.css';
import './styles/thread-activity-处理动画-v1.css';
import './styles/app-install-安装应用-v1.css';
import './styles/brand-品牌标识-v2.css';
import './styles/glass-workbench-玻璃工作台-v49.css';
import './styles/execution-progress-执行进展-v50.css';
import './styles/sidebar-manage-手机管理-v51.css';
import './styles/thread-fork-分支选择-v226.css';
import './styles/project-activity-项目运行-v56.css';
import './styles/workbench-settings-设置入口-v59.css';
import type { ReactNode } from 'react';
import type { Viewport } from 'next';
import { cookies } from 'next/headers';
import { PrimaryNav } from '@/components/primary-nav';
import { LogoutForm } from '@/components/logout-form';
import { getWebAuthConfig, isAuthenticatedCookie } from '@/lib/server/auth';
import { AppInstallProvider } from '@/components/app-install-安装应用-v1';
import { BrandLogo } from '@/components/brand-品牌标识-v2';

export const metadata = {
  title: 'Codex2M',
  description: '在手机上继续电脑中的 Codex 对话。',
  applicationName: 'Codex2M',
  appleWebApp: { capable: true, title: 'Codex2M', statusBarStyle: 'default' as const },
  icons: { icon: [{ url: '/pwa/favicon-v2.ico', sizes: 'any' }, { url: '/pwa/icon-192-v2.png', type: 'image/png' }], apple: '/pwa/apple-touch-icon-v2.png' },
};

export const viewport: Viewport = {
  themeColor: '#fafbf9',
  width: 'device-width', initialScale: 1, viewportFit: 'cover', interactiveWidget: 'resizes-content',
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const authConfig = getWebAuthConfig();
  const cookieStore = await cookies();
  const sessionCookie = cookieStore.get(authConfig.cookieName)?.value;
  const authenticated = await isAuthenticatedCookie(sessionCookie);

  return (
    <html lang="zh-CN">
      <body>
        <AppInstallProvider>
        <div className="shell">
          <header className="header">
            <div className="title-block">
              <h1><BrandLogo size={32} />Codex2M</h1>
            </div>
            <div className="header-actions">
              {authenticated ? <PrimaryNav /> : null}
              {authenticated ? <LogoutForm /> : null}
            </div>
          </header>
          {children}
        </div>
        </AppInstallProvider>
      </body>
    </html>
  );
}
