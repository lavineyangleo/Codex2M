import type { MetadataRoute } from 'next';

export const appManifest: MetadataRoute.Manifest = {
  id: '/', name: 'Codex2M', short_name: 'Codex2M', lang: 'zh-CN',
  description: '在手机上继续电脑中的 Codex 对话。',
  start_url: '/app', scope: '/', display: 'standalone',
  background_color: '#fafbf9', theme_color: '#fafbf9',
  icons: [
    { src: '/pwa/icon-192-v2.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: '/pwa/icon-512-v2.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    { src: '/pwa/icon-maskable-v2.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
};
