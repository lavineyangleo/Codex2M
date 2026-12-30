import fs from 'node:fs';
import { annotateJournalGrades } from './journal-grades-期刊标注-v201';
import path from 'node:path';
import { marked } from 'marked';
import mammoth from 'mammoth';
import sanitizeHtml from 'sanitize-html';
import { rewriteArtifactDocument } from './artifacts-本地附件-v1';

export const documentExtensions = new Set(['.md', '.markdown', '.docx']);
const escape = (value: string) => value.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

export async function documentPreview(bytes: Buffer, ticket: { file: string; root: string }, url: string, journalGrades = false, embedded = false) {
  const name = path.basename(ticket.file);
  let content: string;
  let notice = '';
  try {
    if (bytes.length > 20 * 1024 * 1024) throw new Error('preview size limit');
    if (path.extname(ticket.file).toLowerCase() === '.docx') {
      const result = await mammoth.convertToHtml({ buffer: bytes }, { externalFileAccess: false });
      content = result.value;
      notice = '阅读预览保留标题、正文、表格和图片；精确分页与复杂排版请下载原文件查看。';
    } else content = await marked.parse(bytes.toString('utf8'), { gfm: true });
    // Never execute document scripts or permit embedded frames/forms. Only verified
    // local images are embedded by the existing signed-artifact resolver.
    content = sanitizeHtml(content, {
      allowedTags: [...sanitizeHtml.defaults.allowedTags, 'img', 'del'],
      allowedAttributes: { a: ['href', 'title', 'id'], img: ['src', 'alt', 'title'], '*': ['id'], th: ['align'], td: ['align'] },
      allowedSchemes: ['http', 'https', 'mailto'], allowedSchemesByTag: { img: ['http', 'https', 'data'] },
    });
    content = rewriteArtifactDocument(content, ticket, true);
    if(journalGrades) {
      let meta: {title?:string;subtitle?:string;tags?:string[]}={};
      try {meta=JSON.parse(fs.readFileSync(ticket.file+'.meta.json','utf8').replace(/^\uFEFF/,''));} catch {}
      content=annotateJournalGrades(content,{...meta,title:meta.title || name});
    }
  } catch {
    notice = '暂时无法预览此文档（文件过大、损坏或格式不受支持），仍可下载原文件。';
    content = '';
  }
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(name)}</title><style>
  *{box-sizing:border-box}body{margin:0;background:#f4f6f8;color:#202a35;font:16px/1.75 system-ui,"Microsoft YaHei",sans-serif;overflow-wrap:anywhere}header{position:sticky;top:0;display:flex;align-items:center;gap:16px;padding:12px 18px;background:#ffffffed;border-bottom:1px solid #dce1e7;backdrop-filter:blur(16px)}header strong{flex:1;min-width:0;font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}header a{flex-shrink:0;padding:6px 12px;border:1px solid #cbd3dd;border-radius:12px;text-decoration:none}a{color:#245eaa}main{max-width:900px;margin:24px auto;padding:32px;background:white;border-radius:16px}aside{font-size:13px;color:#637083;padding:12px;background:#f4f6f8;border-radius:8px;margin-bottom:20px}h1,h2,h3{line-height:1.4}h1{font-size:1.7em}h2{font-size:1.4em}img{max-width:100%;height:auto}table{display:block;max-width:100%;overflow-x:auto;border-collapse:collapse;font-size:14px}th,td{border:1px solid #dce1e7;padding:8px 12px;min-width:80px}th{background:#f4f6f8}pre{overflow:auto;padding:16px;background:#f4f6f8;border-radius:8px}code{font-family:monospace}blockquote{margin-left:0;padding-left:16px;border-left:3px solid #ccd5e0;color:#566274}@media(max-width:600px){main{margin:0;padding:20px 16px;border-radius:0}body{font-size:16px}header{padding:10px 12px}}
  .journal-grade-v201{font-size:10px;font-weight:500;line-height:1;vertical-align:super;margin-left:3px;color:#687c96;white-space:nowrap;cursor:help}
  </style></head><body>${embedded ? '' : `<header><strong>${escape(name)}</strong><a href="${escape(url)}${url.includes('?') ? '&amp;' : '?'}download=1" download="${escape(name)}">下载原文件</a></header>`}<main>${notice ? `<aside>${escape(notice)}</aside>` : ''}${content}</main></body></html>`;
}
