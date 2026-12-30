import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import sanitizeHtml from 'sanitize-html';
import { libraryPath } from './knowledge-library-检索分类-v165';
export function canonicalArticleUrl(value: string) {
  try {
    const u = new URL(value.replace(/&amp;/g, '&'));
    if (u.hostname !== 'mp.weixin.qq.com') return '';
    if (u.pathname.startsWith('/s/')) return 'wechat:' + u.pathname.replace(/\/$/, '');
    const biz = u.searchParams.get('__biz'), mid = u.searchParams.get('mid'), idx = u.searchParams.get('idx');
    if (biz && mid && idx) return `wechat:${biz}:${mid}:${idx}`;
    u.hash=''; u.searchParams.sort(); return u.toString();
  } catch { return ''; }
}
export function articleFingerprint(value: string) {
  const text = sanitizeHtml(value, {allowedTags:[],allowedAttributes:{},nonTextTags:['script','style']}).normalize('NFKC').replace(/\s+/g,'').trim();
  return text.length >= 80 ? createHash('sha256').update(text).digest('hex') : '';
}
export function articles(root: string, dir=root): string[] {
  return fs.readdirSync(dir,{withFileTypes:true}).flatMap(e => {
    if (e.isSymbolicLink() || e.name.startsWith('.') || ['文献','knowledge-assets','node_modules'].includes(e.name)) return [];
    const file=path.join(dir,e.name);
    return e.isDirectory() ? articles(root,file) : /\.(md|markdown|pdf|docx)$/i.test(e.name) ? [file] : [];
  });
}
export function readArticleMeta(file: string): Record<string, any> {
  try { return JSON.parse(fs.readFileSync(file+'.meta.json','utf8').replace(/^\uFEFF/,'')); } catch { return {}; }
}
export function findDuplicate(root: string, url: string, content='') {
  const canonical=canonicalArticleUrl(url), fingerprint=articleFingerprint(content);
  for(const file of articles(root)) {
    const meta=readArticleMeta(file);
    const source=/\.(md|markdown)$/i.test(file) ? fs.readFileSync(file,'utf8') : '';
    const sourceUrl=source.match(/^来源：[ \t]*(https?:\/\/\S+)/m)?.[1] || '';
    const sameUrl=canonical && [meta.sourceUrl,sourceUrl].some(v=>typeof v==='string' && canonicalArticleUrl(v)===canonical);
    const body=source.includes('---') ? source.slice(source.indexOf('---')+3).split(/\n## 引用文献|\n文献下载失败：/)[0] : '';
    const sameBody=fingerprint && (meta.contentFingerprint===fingerprint || (body && articleFingerprint(body)===fingerprint));
    if(sameUrl || sameBody) return {file,title:meta.title || path.basename(file,path.extname(file)),reason:sameUrl?'同一微信文章链接':'正文内容相同'};
  }
  return null;
}
type Ticket={root:string;file:string;expires:number;result?:{file:string;repeatCount:number;weight:number}};
const shared=globalThis as typeof globalThis & { duplicateTicketsV196?:Map<string,Ticket> };
const tickets=shared.duplicateTicketsV196 ??= new Map<string,Ticket>();
export function duplicatePrompt(root:string, match:NonNullable<ReturnType<typeof findDuplicate>>) {
  for(const [key,t] of tickets) if(t.expires<Date.now()) tickets.delete(key);
  const token=randomUUID(); tickets.set(token,{root,file:match.file,expires:Date.now()+10*60*1000});
  return {duplicate:true,token,title:match.title,reason:match.reason,message:'发现重复文章，是否重复标记'};
}
export function confirmDuplicate(root:string,token:string) {
  const ticket=tickets.get(token);
  if(!ticket || ticket.root!==root || ticket.expires<Date.now()) throw Error('确认已过期，请重新提交文章链接');
  if(ticket.result) return ticket.result;
  const file=libraryPath(root,path.relative(root,ticket.file));
  const meta=readArticleMeta(file);
  const count=Number.isSafeInteger(meta.repeatCount) && meta.repeatCount>=0 ? meta.repeatCount+1 : 1;
  const updated={...meta,repeatCount:count,importanceWeight:1+count,lastRepeatedAt:new Date().toISOString()};
  const temp=file+'.meta.json.'+randomUUID()+'.tmp';
  try { fs.writeFileSync(temp,JSON.stringify(updated,null,2),'utf8');fs.renameSync(temp,file+'.meta.json'); }
  finally { if(fs.existsSync(temp)) fs.unlinkSync(temp); }
  ticket.result={file:path.relative(root,file).replaceAll(path.sep,'/'),repeatCount:count,weight:1+count};
  return ticket.result;
}
