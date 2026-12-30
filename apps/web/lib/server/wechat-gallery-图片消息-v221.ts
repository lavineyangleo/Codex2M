import sanitizeHtml from 'sanitize-html';

function decode(value: string): string {
  return value.replace(/\\x([0-9a-f]{2})/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/\\u([0-9a-f]{4})/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/\\\//g, '/').replace(/\\n/g, '\n')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}
const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function parseWechatGallery(source: string, url: string) {
  const start = /picture_page_info_list\s*:\s*\[/.exec(source);
  if (!start) return null;
  const tokens = source.slice(start.index + start[0].length).match(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|[A-Za-z_$][\w$]*|[\[\]{}:]/g) || [];
  let array = 1, object = 0, key = false, colon = false;
  const images: string[] = [];
  for (const token of tokens) {
    if (token === '[') array++;
    else if (token === ']') { if (!--array) break; }
    else if (token === '{') object++;
    else if (token === '}') object--;
    else if (array === 1 && object === 1) {
      if (token.replace(/^["']|["']$/g, '') === 'cdn_url') { key = true; colon = false; }
      else if (key && token === ':') colon = true;
      else if (key && colon) {
        key = colon = false;
        if (!/^["']/.test(token)) continue;
        try {
          const image = new URL(decode(token.slice(1, -1)));
          if (!['http:', 'https:'].includes(image.protocol) || image.hostname !== 'mmbiz.qpic.cn') continue;
          image.protocol = 'https:';
          if (!images.includes(image.href)) images.push(image.href);
        } catch {}
      }
    }
  }
  const meta = (name: string) => decode(new RegExp(`<meta\\s+property=["']${name}["']\\s+content=["']([^"']*)["']`, 'i').exec(source)?.[1] || '');
  const title = meta('og:title');
  if (!title || !images.length) return null;
  const description = sanitizeHtml(meta('og:description'), { allowedTags: [], allowedAttributes: {} });
  return { title, url, contentHtml: `<p>${description}</p>` + images.map(src => `<img src="${escape(src)}" alt="文章配图"/>`).join('\n'), extractionMethod: 'wechat-image-post', imageCount: images.length };
}

export async function fetchWechatGallery(url: string) {
  let current = url;
  for (let hop = 0; hop < 4; hop++) {
    const parsed = new URL(current);
    if (parsed.protocol !== 'https:' || parsed.hostname !== 'mp.weixin.qq.com') return null;
    const response = await fetch(current, { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36' }, redirect: 'manual', signal: AbortSignal.timeout(30000) });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) return null;
      current = new URL(location, current).href;
      continue;
    }
    if (!response.ok) return null;
    return parseWechatGallery(await response.text(), url);
  }
  return null;
}
