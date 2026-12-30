import { journalScan } from '@/lib/server/knowledge-ratings-评级缓存-v266';
import { libraryScope } from '@/lib/server/knowledge-scope-目录标识-v266';
import { articleShortId } from '@/lib/server/knowledge-short-短链接-v199';
import { articlePapers, type ArticlePaper } from '@/lib/server/knowledge-papers-文章文献-v173';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import { NextResponse } from 'next/server';
import { getWebPaths } from '@/lib/server/runtime';
import { folders, libraryPath, searchFiles } from '@/lib/server/knowledge-library-检索分类-v165';
import { documentExtensions, documentPreview } from '@/lib/server/document-preview-文档预览-v149';

const configFile = () => path.join(getWebPaths().runtimeDir, 'user-knowledge-base.json');
function rootDirectory() {
  try { const value = JSON.parse(fs.readFileSync(configFile(), 'utf8')).path; if (typeof value === 'string' && fs.statSync(value).isDirectory()) return path.resolve(value); } catch {}
  return null;
}
function safeFile(root: string, relative: string) {
  try { libraryPath(root, relative); } catch { return null; }
  const resolved = path.resolve(root, relative);
  if (resolved !== root && !resolved.startsWith(root + path.sep)) return null;
  try { if (!fs.statSync(resolved).isFile()) return null; } catch { return null; }
  return resolved;
}
function relative(root: string, file: string) { return path.relative(root, file).replaceAll(path.sep, '/'); }
function metadata(file: string) { try { return JSON.parse(fs.readFileSync(`${file}.meta.json`, 'utf8').replace(/^\uFEFF/u, '')); } catch { return null; } }
const imageTypes: Record<string, string> = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
function rewriteLocalImages(source: string, requested: string, root: string) {
  const base = path.posix.dirname(requested);
  const rewrite = (value: string) => {
    if (!value || /^(?:https?:|data:|\/)/i.test(value)) return value;
    const relativePath = path.posix.normalize(path.posix.join(base, value));
    if (relativePath.startsWith('../') || relativePath === '..') return value;
    const local = path.resolve(root, relativePath); const ext = path.extname(local).toLowerCase();
    if (imageTypes[ext] && local.startsWith(root + path.sep) && fs.existsSync(local)) return `data:${imageTypes[ext]};base64,${fs.readFileSync(local).toString('base64')}`;
    return value;
  };
  return source.replace(/(!\[[^\]]*\]\()([^\s)]+)(\))/g, (_, before, value, after) => `${before}${rewrite(value)}${after}`).replace(/(\b(?:src|data-src|data-original)=["'])([^"']+)(["'])/gi, (_, before, value, after) => `${before.replace(/data-(?:src|original)/i, 'src')}${rewrite(value)}${after}`);
}

function collect(root: string, ratings: ReturnType<typeof journalScan>['ratings'], directory = root) {
  const output: Array<Record<string, unknown>> = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (entry.isSymbolicLink() || entry.name === 'knowledge-assets' || entry.name === '文献' || entry.name.startsWith('.') || entry.name.endsWith('.meta.json')) continue;
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) output.push(...collect(root, ratings, file));
    else if (documentExtensions.has(path.extname(entry.name).toLowerCase()) || path.extname(entry.name).toLowerCase() === '.pdf') {
      const stat = fs.statSync(file);
      const meta = metadata(file);
      const article = relative(root, file);
      output.push({
        journalRatings: ratings(file, stat.size, meta), path: article, shortId: articleShortId(article),
        name: entry.name, extension: path.extname(entry.name).toLowerCase(), size: stat.size,
        addedAt: stat.birthtime.toISOString(), updatedAt: stat.mtime.toISOString(), meta, papers: articlePapers(root, article),
      });
    }
  }
  if (directory === root) output.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  return output;
}

const indexMeta = new Set(['title', 'subtitle', 'tags', 'tagWeights', 'repeatCount']);
function indexEntry(row: Record<string, unknown>) {
  const { path, name, extension, size, addedAt, updatedAt, folder, snippet, journalRatings, meta, papers } = row;
  return {
    path, name, extension, size, addedAt, updatedAt, folder, snippet, journalRatings,
    meta: meta ? Object.fromEntries(Object.entries(meta).filter(([key]) => indexMeta.has(key))) : null,
    papers: Array.isArray(papers) ? papers.map(({ id, title, file, citation, missingFields, rating }: ArticlePaper) =>
      ({ id, title, file: Boolean(file), citation, missingFields, rating })) : [],
  };
}

const compress = promisify(gzip);
const indexHeaders = { 'Cache-Control': 'private, no-store', 'Vary': 'Accept-Encoding, X-Codex2M-Library, Cookie' };
async function indexResponse(request: Request, scope: string, folders: string[], files: ReturnType<typeof indexEntry>[]) {
  const version = createHash('sha256').update(JSON.stringify([scope, folders, files])).digest('base64url');
  if (request.headers.get('X-Codex2M-Library') === version) {
    return NextResponse.json({ unchanged: true, version, scope }, { headers: indexHeaders });
  }
  const json = JSON.stringify({ files, folders, version, scope });
  const headers = new Headers({ ...indexHeaders, 'Content-Type': 'application/json; charset=utf-8' });
  const encodings = request.headers.get('accept-encoding') ?? '';
  if (json.length > 8192 && encodings.split(',').some(value => /^gzip(?:\s*;\s*q=1(?:\.0{0,3})?)?$/i.test(value.trim()))) {
    const bytes = await compress(json, { level: 1 });
    headers.set('Content-Encoding', 'gzip');
    headers.set('Content-Length', String(bytes.byteLength));
    return new Response(new Uint8Array(bytes), { headers });
  }
  return new Response(json, { headers });
}

export async function GET(request: Request) {
  const root = rootDirectory();
  const url = new URL(request.url); const requested = url.searchParams.get('path');
  const index = !requested && url.searchParams.get('view') === 'index';
  if (!root) return NextResponse.json({ error: '请先配置 Codex2M 知识库目录。' }, { status: 409, headers: index ? indexHeaders : undefined });
  if (!requested) {
    const scan = journalScan();
    const categories = folders(root);
    const files = await searchFiles(root, collect(root, scan.ratings), url.searchParams.get('q') || '', url.searchParams.get('folder'));
    const scope = index ? await libraryScope(root) : '';
    if (index && !scope) return NextResponse.json({ error: '知识库目录或登录状态已变更，请刷新页面。' }, { status: 409, headers: indexHeaders });
    scan.save();
    if (index) return indexResponse(request, scope, categories, files.map(indexEntry));
    return NextResponse.json({ root, folders: categories, files }, { headers: { 'Cache-Control': 'no-store' } });
  }
  const file = safeFile(root, requested);
  if (!file) return NextResponse.json({ error: '文件不存在或路径无效。' }, { status: 404 });
  const bytes = fs.readFileSync(file); const ext = path.extname(file).toLowerCase();
  if (url.searchParams.get('download') === '1') return new Response(bytes, { headers: { 'Content-Type': imageTypes[ext] || (ext === '.pdf' ? 'application/pdf' : 'application/octet-stream'), 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(path.basename(file))}` } });
  if (imageTypes[ext]) return new Response(bytes, { headers: { 'Content-Type': imageTypes[ext], 'Cache-Control': 'public, max-age=3600' } });
  if (ext === '.pdf') return new Response(bytes, { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(path.basename(file))}` } });
  const source = ext === '.docx' ? bytes : Buffer.from(rewriteLocalImages(bytes.toString('utf8'), requested, root), 'utf8');
  const html = await documentPreview(source, { file, root }, `/api/knowledge-base/files?path=${encodeURIComponent(requested)}`, true);
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}

export async function DELETE(request: Request) {
  try {
    const root = rootDirectory(); if (!root) return NextResponse.json({ error: '知识库未配置' }, { status: 409 });
    const body = await request.json(); const requested = body?.path;
    if (typeof requested !== 'string' || requested.split(/[\\/]/).some(part => part.startsWith('.'))) return NextResponse.json({ error: '无效路径' }, { status: 400 });
    const file = safeFile(root, requested);
    if (!file || !/\.(md|markdown|pdf|docx)$/i.test(file)) return NextResponse.json({ error: '文件不存在' }, { status: 404 });
    const trash = path.join(root, '.trash'); fs.mkdirSync(trash, { recursive: true }); libraryPath(root, '.trash');
    const dir = fs.mkdtempSync(path.join(trash, 'article-'));
    const target = path.join(dir, path.basename(file));
    const meta = file + '.meta.json';
    if (fs.existsSync(meta)) libraryPath(root, relative(root, meta));
    fs.writeFileSync(path.join(dir, 'restore.json'), JSON.stringify({ originalPath: requested, deletedAt: new Date().toISOString() }));
    fs.renameSync(file, target);
    try { if (fs.existsSync(meta)) fs.renameSync(meta, target + '.meta.json'); }
    catch (error) { fs.renameSync(target, file); throw error; }
    return NextResponse.json({ ok: true });
  } catch { return NextResponse.json({ error: '删除失败，请重试' }, { status: 500 }); }
}
