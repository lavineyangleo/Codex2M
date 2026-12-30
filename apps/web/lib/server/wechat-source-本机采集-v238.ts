import { Parser } from 'htmlparser2';
import sanitizeHtml from 'sanitize-html';
import { parseWechatGallery } from './wechat-gallery-图片消息-v221';

const headers = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Accept-Language': 'zh-CN,zh;q=0.9',
};

// Parser indices retain the complete nested body; page scripts are never executed.
export function parseWechatArticle(source: string, url: string) {
  let depth = 0, bodyDepth = -1, start = -1, end = -1;
  let title = '', author = '';
  const parser = new Parser({
    onopentag(name, attrs) {
      depth++;
      if (name === 'meta') {
        if (attrs.property === 'og:title') title = attrs.content || '';
        if (attrs.name === 'author') author = attrs.content || '';
      }
      if (attrs.id === 'js_content' && start < 0) { start = parser.endIndex + 1; bodyDepth = depth; }
    },
    onclosetag() {
      if (depth === bodyDepth && end < 0) end = parser.startIndex;
      depth--;
    },
  }, { decodeEntities: true });
  parser.end(source);
  const contentHtml = start >= 0 && end >= start ? source.slice(start, end).trim() : '';
  const contentText = sanitizeHtml(contentHtml, { allowedTags: [], allowedAttributes: {} }).trim();
  const gallery = parseWechatGallery(source, url);
  // Ordinary article pages may also contain gallery data. Never replace their body.
  if (gallery && (!contentText || /var\s+item_show_type\s*=\s*["']8["']/.test(source))) return gallery;
  if (!title || (!contentText && !/<img\b/i.test(contentHtml))) {
    if (/环境异常|完成验证后|访问过于频繁/.test(source)) throw new Error('微信要求环境验证，暂时无法读取这篇文章。请在微信中确认原文可访问后重试。');
    throw new Error('微信页面没有可归档的正文，文章可能已删除或限制访问。');
  }
  return { title, author, url, contentHtml, contentText, extractionMethod: 'local-wechat-html' };
}

export async function fetchWechatArticleLocally(url: string) {
  let current = url;
  for (let hop = 0; hop < 4; hop++) {
    const parsed = new URL(current);
    if (parsed.protocol !== 'https:' || parsed.hostname !== 'mp.weixin.qq.com') throw new Error('微信页面跳转到了不支持的地址。');
    const response = await fetch(current, { headers, redirect: 'manual', signal: AbortSignal.timeout(30000) });
    if (response.status >= 300 && response.status < 400 && response.headers.get('location')) {
      current = new URL(response.headers.get('location')!, current).href;
      continue;
    }
    if (!response.ok) throw new Error(`微信原文请求失败（HTTP ${response.status}）`);
    return parseWechatArticle(await response.text(), url);
  }
  throw new Error('微信原文跳转次数过多。');
}

export async function fetchWechatImage(source: string) {
  const url = new URL(source);
  // Only public WeChat image CDN hosts are eligible for direct requests.
  if (['mmbiz.qpic.cn', 'mmbiz.qlogo.cn'].includes(url.hostname) && ['http:', 'https:'].includes(url.protocol)) {
    try {
      url.protocol = 'https:';
      const response = await fetch(url, { headers, redirect: 'error', signal: AbortSignal.timeout(20000) });
      if (response.ok && response.headers.get('content-type')?.startsWith('image/')) return response;
    } catch { /* Existing authorized image proxy remains the fallback. */ }
  }
  const endpoint = process.env.CODEX2M_WECHAT_IMAGE_URL;
  if (!endpoint) throw new Error('无法从微信图片服务器下载此图片。');
  const proxy = new URL(endpoint);
  proxy.searchParams.set('url', source);
  try {
    const response = await fetch(proxy, { redirect: 'error', headers: { 'x-api-key': process.env.CODEX2M_WECHAT_API_KEY || '' }, signal: AbortSignal.timeout(15000) });
    if (!response.ok || !response.headers.get('content-type')?.startsWith('image/')) throw new Error(`HTTP ${response.status}`);
    return response;
  } catch { throw new Error('图片下载失败：微信图片地址及转换服务暂时不可用，请稍后重试。'); }
}
