import { decodeText } from './text-文档解码-v274';

const readingCss = `
  * { box-sizing: border-box }
  body { margin: auto; padding: 18px; max-width: 960px; color: #202a35; background: white;
         font: 16px/1.75 system-ui, "Microsoft YaHei", sans-serif; overflow-wrap:anywhere }
  img { max-width: 100%; height: auto }
  table { display: block; overflow-x: auto; border-collapse: collapse }
  th, td { min-width: 85px; padding: 6px; border: 1px solid #d8dee6 }
  pre { white-space: pre-wrap }
`;

function template(body: string) {
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'; form-action 'none'">
    <style>${readingCss}</style></head><body>${body}</body></html>`;
}

export async function previewMarkup(name: string, bytes: ArrayBuffer) {
  const { default: purify } = await import('dompurify');
  let content: string;
  if (/\.docx?$/i.test(name)) {
    const signature = new Uint8Array(bytes, 0, Math.min(4, bytes.byteLength));
    if (signature[0] === 0x50 && signature[1] === 0x4b) {
      const mammoth = (await import('mammoth/mammoth.browser.min.js')).default;
      const result = await mammoth.convertToHtml({ arrayBuffer: bytes }, { externalFileAccess: false });
      content = result.value;
    } else if (signature[0] === 0xd0 && signature[1] === 0xcf) {
      const { parseMsDocToHtml } = await import('@file-viewer/doc');
      content = (await parseMsDocToHtml(bytes)).html;
    } else {
      content = decodeText(bytes);
      if (!/^\s*<(?:!doctype|\?xml|html|head|body|meta|div|p\b)/i.test(content)) {
        throw Error('无法识别 Word 格式，请检查文件是否加密或损坏。');
      }
    }
  } else if (/\.md$|\.markdown$/i.test(name)) {
    const { marked } = await import('marked');
    content = await marked.parse(decodeText(bytes));
  } else {
    const el = document.createElement('pre');
    el.textContent = decodeText(bytes);
    return template(el.outerHTML);
  }
  const safe = purify.sanitize(content, { USE_PROFILES: { html: true }, FORBID_TAGS: ['style', 'form'], FORBID_ATTR: ['href', 'srcset'] });
  if (!safe.trim()) throw Error('文档没有可预览的正文。');
  return template(safe);
}

// For local HTML, keep embedded styles and scripts in a sandbox with no origin.
export function localHtml(bytes: ArrayBuffer) {
  return '<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; img-src data:; font-src data:; connect-src \'none\'; base-uri \'none\'; form-action \'none\'">' + decodeText(bytes);
}
