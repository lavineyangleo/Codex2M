import { getWebAuthConfig, isAuthenticatedCookie } from './auth';

/** Native preview transport. The original URL remains in WebView; no HTML/JS rewriting. */
export function localWebTarget(raw: string, servicePort: string): URL {
  const url = new URL(raw);
  const host = url.hostname.toLowerCase();
  if (url.protocol !== 'http:' || url.username || url.password ||
      !(host === 'localhost' || host === '[::1]' || /^127\.\d+\.\d+\.\d+$/.test(host))) {
    throw new Error('仅支持电脑上的 HTTP 回环网页');
  }
  const port = url.port || '80';
  if (['3000', '5659', servicePort].includes(port)) throw new Error('工作台地址请在聊天主页打开');
  // Do not resolve localhost through the machine's custom DNS/proxy configuration.
  if (host === 'localhost') url.hostname = '127.0.0.1';
  url.hash = '';
  return url;
}

export async function forwardLocalWeb(request: Request): Promise<Response> {
  const session = request.headers.get('x-codex-local-session');
  if (!await isAuthenticatedCookie(session)) return Response.json({error:'连接已过期，请返回聊天后重新打开预览'}, {status:401});
  let target: URL;
  try { target = localWebTarget(request.headers.get('x-codex-local-url') || '', new URL(request.url).port); }
  catch (error) { return Response.json({error:error instanceof Error ? error.message : '本地地址无效'}, {status:400}); }
  if (request.headers.get('upgrade')) return Response.json({error:'此预览暂不支持 WebSocket 服务'}, {status:501});
  const headers = new Headers();
  for (const name of ['accept','accept-language','content-type','range','if-range','if-none-match','if-modified-since','authorization','origin','user-agent']) {
    const value = request.headers.get(name);
    if (value) headers.set(name,value);
  }
  const cookieName = getWebAuthConfig().cookieName;
  const siteCookies = request.headers.get('cookie')?.split(';').filter(part => part.trim().split('=')[0] !== cookieName).join(';');
  if (siteCookies) headers.set('cookie',siteCookies);
  // Cookie here belongs to the local site's origin, never the workspace session.
  headers.set('accept-encoding','identity');
  try {
    const response = await fetch(target, {
      method:request.method, headers, redirect:'manual', cache:'no-store',
      body:['GET','HEAD'].includes(request.method) ? undefined : request.body,
      duplex:'half', signal:AbortSignal.any([request.signal,AbortSignal.timeout(120_000)]),
    } as RequestInit & {duplex:'half'});
    const output = new Headers(response.headers);
    output.delete('set-cookie');
    for (const cookie of response.headers.getSetCookie()) {
      if (cookie.split('=')[0].trim() !== cookieName) output.append('set-cookie',cookie);
    }
    for (const name of ['content-length','content-encoding','transfer-encoding','connection','keep-alive']) output.delete(name);
    output.set('cache-control','no-store');
    output.set('x-codex-local-preview','v262');
    return new Response(response.body, {status:response.status,headers:output});
  } catch {
    return Response.json({error:'电脑上的网页暂时无法访问，请确认该服务正在运行后刷新'}, {status:502});
  }
}
