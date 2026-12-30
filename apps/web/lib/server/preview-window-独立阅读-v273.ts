import { randomBytes } from 'node:crypto';

// A browser can open a signed link outside the conversation (e.g. a new tab).
// Only the toolbar runs here. The file is a separate sandboxed HTTP response.
export function previewWindow(token: string, name: string) {
  const nonce = randomBytes(18).toString('base64');
  const src = '/api/local-artifacts/' + encodeURIComponent(token);
  const title = name.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
    <title>${title}</title>
    <style nonce="${nonce}">
      body{display:flex;flex-direction:column;height:100vh;height:100dvh;margin:0;background:#f6f8fa;color:#202a35;font:14px system-ui,sans-serif}
      header{display:flex;align-items:center;gap:12px;padding:max(10px,env(safe-area-inset-top)) max(12px,env(safe-area-inset-right)) 10px max(14px,env(safe-area-inset-left));border-bottom:1px solid #dce1e7}
      strong{flex:1;min-width:0;white-space:nowrap;text-overflow:ellipsis;overflow:hidden}
      a{display:grid;place-items:center;flex:none;min-height:44px;color:#245eaa;text-decoration:none}
      #close{width:44px;border-radius:50%;background:#e7ecf1;color:inherit;font:26px/1 system-ui}
      #close:hover{background:#dce3ea}iframe{flex:1;min-height:0;width:100%;border:0;margin-bottom:env(safe-area-inset-bottom)}
    </style></head>
    <body><header><strong title="${title}">${title}</strong>
      <a href="${src}?download=1" download="${title}">下载原文件</a>
      <a id="close" href="/sessions" aria-label="关闭预览" title="关闭预览">×</a>
    </header>
    <script nonce="${nonce}">
      const start = history.length;
      document.getElementById('close').addEventListener('click', e => {
        e.preventDefault();
        if (start > 1 && !window.opener) {
          history.go(start - history.length - 1);
        } else {
          window.close();
          setTimeout(() => location.replace('/sessions'), 180);
        }
      });
      document.addEventListener('keydown', e => {
        if (e.key === 'Escape') document.getElementById('close').click();
      });
    </script>
    <iframe title="${title}" src="${src}?embed=1" sandbox="allow-scripts allow-popups" referrerpolicy="no-referrer"></iframe>
    </body></html>`;
  return new Response(html, { headers: {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'private, no-store',
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': `default-src 'none'; frame-src 'self'; frame-ancestors 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; base-uri 'none'; form-action 'none'`,
  } });
}
