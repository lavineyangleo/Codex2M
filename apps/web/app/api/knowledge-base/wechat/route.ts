import { findDuplicate, duplicatePrompt, confirmDuplicate, articleFingerprint } from '@/lib/server/knowledge-duplicates-重复审核-v196';
import { POST as organizeArticle } from '../files/organize/route';
import { downloadDoiPapers } from '@/lib/server/doi-论文下载-v179';
import { downloadArxivPapers } from '@/lib/server/arxiv-文献下载-v170';
import fs from 'node:fs';
import path from 'node:path';
import { NextResponse } from 'next/server';
import { getWebPaths } from '@/lib/server/runtime';
import { libraryRoot } from '@/lib/server/knowledge-library-检索分类-v165';
import { readArticleMeta } from '@/lib/server/knowledge-duplicates-重复审核-v196';
import { fetchWechatArticleLocally, fetchWechatImage } from '@/lib/server/wechat-source-本机采集-v238';

export const dynamic = 'force-dynamic';
export async function GET(request: Request) {
  const url = new URL(request.url).searchParams.get('url') || '';
  if (!/^https:\/\/mp\.weixin\.qq\.com\/s(?:\/|\?)/.test(url)) return NextResponse.json({ error: '微信链接无效' }, { status: 400 });
  try {
    const root = libraryRoot();
    const match = findDuplicate(root, url);
    if (!match) return NextResponse.json({ saved: false });
    const meta = readArticleMeta(match.file);
    return NextResponse.json({ saved: true, ok: true, file: path.relative(root, match.file), addedAt: meta.addedAt, organized: Boolean(meta.updatedAt && meta.tags?.length), tagCount: meta.tags?.length || 0, imageCount: meta.imageCount }, { headers: { 'Cache-Control': 'no-store' } });
  } catch { return NextResponse.json({ error: '暂时无法核对保存结果' }, { status: 503 }); }
}
function imageExtension(contentType: string, source: string) {
  const byType: Record<string, string> = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/gif': '.gif', 'image/webp': '.webp', 'image/svg+xml': '.svg' };
  const type = contentType.split(';')[0].toLowerCase(); if (byType[type]) return byType[type];
  const suffix = path.extname(new URL(source).pathname).toLowerCase(); return ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.svg'].includes(suffix) ? (suffix === '.jpeg' ? '.jpg' : suffix) : '.bin';
}
async function saveArticleImages(html: string, root: string, batch: string) {
  const sources: Array<{ original: string; decoded: string }> = [];
  for (const tag of html.match(/<img\b[^>]*>/gi) || []) {
    const source = tag.match(/\b(?:data-src|data-original|src)=["']([^"']+)["']/i)?.[1]?.trim();
    if (source && /^https?:\/\//i.test(source) && !sources.some(item => item.original === source)) sources.push({ original: source, decoded: source.replace(/&amp;/g, '&') });
  }
  if (!sources.length) return { html, count: 0 };
  const folder = path.join(root, 'knowledge-assets', batch); fs.mkdirSync(folder, { recursive: true }); const saved: Array<{ source: { original: string; decoded: string }; relative: string }> = [];
  try {
    for (let index = 0; index < sources.length; index += 1) {
      const source = sources[index].decoded;
      const response = await fetchWechatImage(source);
      if (!response.ok) throw new Error(`图片下载失败（HTTP ${response.status}）：${source}`);
      const bytes = Buffer.from(await response.arrayBuffer()); if (bytes.length > 12 * 1024 * 1024) throw new Error(`图片超过 12 MB：${source}`);
      const file = `image-${String(index + 1).padStart(3, '0')}${imageExtension(response.headers.get('content-type') || '', source)}`; fs.writeFileSync(path.join(folder, file), bytes); saved.push({ source: sources[index], relative: `knowledge-assets/${batch}/${file}` });
    }
  } catch (error) { fs.rmSync(folder, { recursive: true, force: true }); throw error; }
  return { html: saved.reduce((value, item) => value.split(item.source.original).join(item.relative).split(item.source.decoded).join(item.relative), html), count: saved.length };
}
async function organizeSavedArticle(file: string) {
  if (!['.md', '.markdown'].includes(path.extname(file).toLowerCase())) return { file };
  try {
    const response = await organizeArticle(new Request('http://knowledge-base.local/api/knowledge-base/files/organize', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: file }),
    }));
    const result = await response.json();
    if (!response.ok) return { file, organizationError: result.error || '自动整理失败' };
    return { file: result.path || file, organized: true, tagCount: result.tags?.length || 0 };
  } catch { return { file, organizationError: '自动整理失败，可点击重新整理重试' }; }
}
async function saveArticle(request: Request) {
  const body = await request.json().catch(() => null);
  const url = typeof body?.url === 'string' ? body.url.trim() : '';
  const format = body?.format === 'pdf' ? 'pdf' : 'article';
  if (!/^https:\/\/mp\.weixin\.qq\.com\/s(?:\/|\?)/.test(url)) return NextResponse.json({ error: '请输入微信公众号文章链接。' }, { status: 400 });
  const configured = path.join(getWebPaths().runtimeDir, 'user-knowledge-base.json');
  let target = '';
  try { target = JSON.parse(fs.readFileSync(configured, 'utf8')).path; } catch {}
  if (!target || !fs.existsSync(target)) return NextResponse.json({ error: '请先配置 Codex2M 知识库目录。' }, { status: 409 });
  target = fs.realpathSync(target);
  if (typeof body?.duplicateToken === 'string') return NextResponse.json({ok:true,markedDuplicate:true,...confirmDuplicate(target,body.duplicateToken)});
  const existing = findDuplicate(target,url);
  if (existing) return NextResponse.json(duplicatePrompt(target,existing),{status:409});
  const endpoint = format === 'pdf' ? process.env.CODEX2M_WECHAT_PDF_URL : process.env.CODEX2M_WECHAT_ARTICLE_URL;
  let response: Response;
  if (!endpoint) {
    if (format === 'pdf') return NextResponse.json({ error: '未配置 PDF 转换服务，请使用“保存文章”。' }, { status: 503 });
    response = Response.json(await fetchWechatArticleLocally(url));
  } else {
    try {
      response = await fetch(endpoint, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15000),
        headers: { 'Content-Type': 'application/json', 'x-api-key': process.env.CODEX2M_WECHAT_API_KEY || '' },
        body: JSON.stringify({ url }),
      });
    } catch {
      if (format === 'pdf') throw new Error('PDF 转换服务暂时无法连接，请先使用“保存文章”归档原文和图片。');
      response = Response.json(await fetchWechatArticleLocally(url));
    }
  }
  if (!response.ok && format === 'article' && (response.status === 400 || response.status === 429 || response.status >= 500)) {
    response = Response.json(await fetchWechatArticleLocally(url));
  }
  if (!response.ok) {
    const raw = await response.text();
    let detail = '';
    try { const parsed = JSON.parse(raw) as { error?: unknown; message?: unknown }; detail = typeof parsed.error === 'string' ? parsed.error : typeof parsed.message === 'string' ? parsed.message : ''; } catch { detail = raw.replace(/\s+/g, ' ').trim().slice(0, 240); }
    const readable = response.status === 404 && format === 'pdf'
      ? '当前转换服务尚未部署 PDF 接口，请先使用“保存文章”。'
      : detail === '未找到公众号正文'
      ? '转换服务找不到文章正文。请确认链接仍可公开访问，或先在微信中打开后重新复制链接。'
      : !detail || /^[?？\s\ufffd]+$/.test(detail)
      ? '微信转换服务未能解析此链接，且返回的错误信息不可读。若为图片消息，请使用“保存文章”；否则请确认原文可访问后重试。'
      : detail;
    return NextResponse.json({ error: `${readable}（HTTP ${response.status}）` }, { status: 502 });
  }
  const contentType = response.headers.get('content-type') || '';
  if (format === 'article' && contentType.includes('application/json')) {
    const article = await response.json() as { title?: string; url?: string; author?: string; publishedAt?: string; contentHtml?: string; contentText?: string; extractionMethod?: string };
    const body = article.contentHtml?.trim() || article.contentText?.trim();
    if (!body) return NextResponse.json({ error: '转换服务没有返回文章正文。' }, { status: 502 });
    const duplicate = findDuplicate(target,article.url || url,body);
    if (duplicate) return NextResponse.json(duplicatePrompt(target,duplicate),{status:409});
    const name = `wechat-${new Date().toISOString().replace(/[:.]/g, '-')}`;
    const stem = (article.title || name).replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ').trim().slice(0, 100) || name;
    let articleDir = path.join(target, stem); let suffix = 2;
    while (fs.existsSync(articleDir)) articleDir = path.join(target, `${stem} (${suffix++})`);
    fs.mkdirSync(articleDir);
    const images = await saveArticleImages(body, articleDir, name);
    const papers = await downloadArxivPapers(body, articleDir, name);
    const doiPapers = await downloadDoiPapers(body, articleDir);
    papers.saved.push(...doiPapers.saved); papers.failed.push(...doiPapers.failed);
    const markdown = [`# ${article.title?.trim() || '微信文章'}`, '', `来源：${article.url || url}`, article.author ? `作者：${article.author}` : '', article.publishedAt ? `发布时间：${article.publishedAt}` : '', '', '---', '', images.html, papers.saved.length ? '\n## 引用文献（本地 PDF）\n' + papers.saved.map(p => `[${p.id.startsWith('10.') ? 'DOI' : 'arXiv'}:${p.id}](${p.file})`).join('\n\n') : '', papers.failed.length ? '\n文献下载失败：' + papers.failed.join('；') : ''].filter(Boolean).join('\n');
    fs.writeFileSync(path.join(articleDir, `${stem}.md`), Buffer.from(markdown, 'utf8'));
    fs.writeFileSync(path.join(articleDir, `${stem}.md.meta.json`), JSON.stringify({sourceUrl:article.url || url, extractionMethod:article.extractionMethod || 'remote-wechat-api', imageCount:images.count, contentFingerprint:articleFingerprint(body), repeatCount:0, importanceWeight:1, addedAt:new Date().toISOString()},null,2),'utf8');
    return NextResponse.json({ ok: true, ...await organizeSavedArticle(path.relative(target, path.join(articleDir, `${stem}.md`))), format, imageCount: images.count, paperCount: papers.saved.length, paperFailures: papers.failed });
  }
  const data = Buffer.from(await response.arrayBuffer());
  const ext = format === 'pdf' || contentType.includes('pdf') ? '.pdf' : '.md';
  const name = `wechat-${new Date().toISOString().replace(/[:.]/g, '-')}${ext}`;
  const articleDir = path.join(target, path.parse(name).name); fs.mkdirSync(articleDir);
  fs.writeFileSync(path.join(articleDir, name), Buffer.from(data));
  fs.writeFileSync(path.join(articleDir, name+'.meta.json'), JSON.stringify({sourceUrl:url,repeatCount:0,importanceWeight:1,addedAt:new Date().toISOString()},null,2),'utf8');
  return NextResponse.json({ ok: true, ...await organizeSavedArticle(path.relative(target, path.join(articleDir, name))), format });
}

async function handleSave(request: Request) {
  try { return await saveArticle(request); }
  catch (error) {
    const timeout = error instanceof Error && ['TimeoutError', 'AbortError'].includes(error.name);
    const cause = error instanceof Error ? (error.cause as { code?: string } | undefined)?.code : undefined;
    console.error('[knowledge-save] failed', { name: error instanceof Error ? error.name : 'UnknownError', code: cause });
    const detail = error instanceof Error && /^(微信|图片下载失败：|PDF 转换服务)/.test(error.message) ? error.message : '';
    return NextResponse.json({ error: timeout
      ? '文章转换或附件下载超时。请先刷新知识库确认是否已有文章，再决定重试。'
      : detail || '保存流程未完成：转换服务、附件下载或本地写入发生异常。请先检查知识库中是否已有该文章。' }, { status: timeout ? 504 : 502 });
  }
}

// Serial admission prevents simultaneous submissions from creating two copies.
const admission = globalThis as typeof globalThis & { knowledgeSaveTailV196?: Promise<void> };
export async function POST(request: Request) {
  const body = await request.clone().json().catch(() => null);
  if (typeof body?.duplicateToken === 'string') return handleSave(request);
  const result = (admission.knowledgeSaveTailV196 || Promise.resolve()).then(() => handleSave(request));
  admission.knowledgeSaveTailV196 = result.then(() => undefined, () => undefined);
  return result;
}
