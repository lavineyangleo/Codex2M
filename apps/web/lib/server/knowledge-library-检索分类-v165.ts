import { keywordWeightScore } from '../knowledge-weight-关键词权重-v214';
import fs from 'node:fs';
import path from 'node:path';
import mammoth from 'mammoth';
import sanitizeHtml from 'sanitize-html';
import { getWebPaths } from './runtime';

export const extensions = new Set(['.md', '.markdown', '.docx', '.pdf']);
export function libraryRoot() {
  const config = JSON.parse(fs.readFileSync(path.join(getWebPaths().runtimeDir, 'user-knowledge-base.json'), 'utf8').replace(/^\uFEFF/, ''));
  return fs.realpathSync(config.path);
}
export function contained(root: string, value: string) {
  const rel = path.relative(root, value);
  return !path.isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + path.sep);
}
export function libraryPath(root: string, value: string) {
  const candidate = path.resolve(root, value);
  if (!contained(root, candidate) || !contained(root, fs.realpathSync(candidate))) throw Error('路径超出知识库');
  return candidate;
}
const categoryMarker = '.knowledge-category.json';
export function isArticleFolder(dir: string) {
  if (fs.existsSync(path.join(dir,categoryMarker))) return false;
  const entries=fs.readdirSync(dir,{withFileTypes:true});
  if (entries.some(e=>e.isDirectory() && ['knowledge-assets','文献'].includes(e.name))) return true;
  return entries.some(e=>e.isFile() && extensions.has(path.extname(e.name).toLowerCase()) &&
    (fs.existsSync(path.join(dir,e.name+'.meta.json')) || path.parse(e.name).name === path.basename(dir) || /^wechat-/.test(e.name)));
}
function archiveResidue(dir:string) {
  if (fs.existsSync(path.join(dir,categoryMarker))) return false;
  const base=path.basename(dir).replace(/ \(\d+\)$/,'');
  return base!==path.basename(dir) && fs.existsSync(path.join(path.dirname(dir),base)) && fs.readdirSync(dir).length===0;
}
export function folders(root: string, dir = root): string[] {
  return [...new Set(fs.readdirSync(dir, { withFileTypes: true }).filter(e => e.isDirectory() && !e.isSymbolicLink() && !e.name.startsWith('.') && !['knowledge-assets','文献'].includes(e.name)).flatMap(e => {
    const full = libraryPath(root, path.relative(root, path.join(dir, e.name)));
    if (isArticleFolder(full) || archiveResidue(full)) return [];
    return [path.relative(root, full).split(path.sep).join('/'), ...folders(root, full)];
  }))];
}
export function articleCategory(root:string, relative:string) {
  let dir=path.dirname(libraryPath(root,relative));
  if(dir!==root && isArticleFolder(dir)) dir=path.dirname(dir);
  return path.relative(root,dir).split(path.sep).join('/');
}
export async function searchFiles(root: string, files: Array<Record<string, unknown>>, query: string, folder: string | null) {
  const terms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const result: Array<Record<string, unknown>> = [];
  for (const item of files) {
    const relative = String(item.path); const category = articleCategory(root,relative);
    if (folder !== null && category !== folder && !(folder && category.startsWith(folder + '/'))) continue;
    let text = ''; let warning = '';
    if (terms.length) {
      try {
        const file = libraryPath(root, relative); const stat = fs.statSync(file);
        if (stat.size > 20 * 1024 * 1024) warning = '文件超过20MB，仅检索标题和标签';
        else if (item.extension === '.docx') text = (await mammoth.extractRawText({ buffer: fs.readFileSync(file) })).value;
        else if (item.extension !== '.pdf') text = sanitizeHtml(fs.readFileSync(file, 'utf8'), { allowedTags: [], allowedAttributes: {} }).replace(/\s+/g, ' ');
      } catch { warning = '正文读取失败，仅检索标题和标签'; }
      const haystack = `${item.name} ${JSON.stringify(item.meta)} ${text}`.toLocaleLowerCase();
      if (!terms.every(t => haystack.includes(t))) continue;
    }
    const hit = terms.length ? Math.max(0, text.toLocaleLowerCase().indexOf(terms[0])) : 0;
    result.push({ ...item, keywordWeightScore:keywordWeightScore(item.meta as any,terms), folder: category, snippet: terms.length ? text.slice(Math.max(0, hit - 45), hit + 160) : '', warning });
  }
  return terms.length ? result.sort((a,b)=>Number(b.keywordWeightScore)-Number(a.keywordWeightScore)) : result;
}
export function moveDocument(root: string, source: string, destination: string) {
  const file = libraryPath(root, source); const dir = libraryPath(root, destination);
  if (!fs.statSync(dir).isDirectory() || !fs.statSync(file).isFile() || !extensions.has(path.extname(file).toLowerCase())) throw Error('请选择有效文档和分类');
  if (path.relative(root, dir).split(path.sep).some(x => x.startsWith('.') || x === 'knowledge-assets')) throw Error('不能移动到资源目录');
  const target = path.join(dir, path.basename(file));
  if (file === target) return source;
  if (fs.existsSync(target) || fs.existsSync(target + '.meta.json')) throw Error('目标分类已有同名文件，请选择其他分类');
  const original = fs.readFileSync(file);
  let bytes = original;
  if (/\.md$|\.markdown$/i.test(file)) {
    const rebase = (value: string) => {
      if (/^(?:[a-z][a-z\d+.-]*:|\/|#)/i.test(value)) return value;
      const old = path.resolve(path.dirname(file), value);
      if (!contained(root, old)) return value;
      return path.relative(dir, old).split(path.sep).join('/');
    };
    bytes = Buffer.from(original.toString('utf8').replace(/((?:src|data-src|data-original|href)=["'])([^"']+)(["'])/gi, (_, a, b, c) => a + rebase(b) + c).replace(/(!?\[[^\]]*\]\()([^\s)]+)(\))/g, (_, a, b, c) => a + rebase(b) + c));
  }
  const meta = file + '.meta.json'; if (fs.existsSync(meta)) libraryPath(root, path.relative(root, meta));
  fs.writeFileSync(target, bytes, { flag: 'wx' });
  try { if (fs.existsSync(meta)) fs.copyFileSync(meta, target + '.meta.json', fs.constants.COPYFILE_EXCL); }
  catch (e) { fs.unlinkSync(target); throw e; }
  fs.unlinkSync(file); if (fs.existsSync(meta)) fs.unlinkSync(meta);
  return path.relative(root, target).split(path.sep).join('/');
}
