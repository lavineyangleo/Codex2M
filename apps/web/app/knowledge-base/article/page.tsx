import { ArticleLinkCopy } from '@/components/knowledge-link-复制链接-v276';
import { articleShortId } from '@/lib/server/knowledge-short-短链接-v199';
import path from 'node:path';
import fs from 'node:fs';
import Link from 'next/link';
import { libraryRoot, libraryPath } from '@/lib/server/knowledge-library-检索分类-v165';
import '../../styles/knowledge-base-知识库玻璃-v157.css';

export const dynamic = 'force-dynamic';
export default async function ArticleFolder({ searchParams }: { searchParams: Promise<{ path?: string }> }) {
  const requested = (await searchParams).path || '';
  let title = '';
  let error = '';
  try {
    const root = libraryRoot(); const file = libraryPath(root, requested);
    if (!fs.statSync(file).isFile() || !/\.(md|markdown|docx|pdf)$/i.test(file)) throw Error('无效文章');
    title = path.basename(file);
    try { title = JSON.parse(fs.readFileSync(file + '.meta.json', 'utf8')).title || title; } catch {}
  } catch { error = '文章不存在或不可访问，请返回知识库重新选择。'; }
  const fileUrl = (value: string) => `/api/knowledge-base/files?path=${encodeURIComponent(value)}`;
  return <main className="knowledge-page knowledge-article-folder-v173 article-view-v276">
    <Link className="knowledge-back" href="/knowledge-base">← 返回知识库</Link>
    <section className="knowledge-card">
      <header className="knowledge-article-title-v222"><h1>{error ? '文章' : title.replace(/\.(md|markdown)$/i, '')}</h1>{!error && <ArticleLinkCopy id={articleShortId(requested)} title={title}/>}</header>
      {error ? <p role="alert">{error}</p> : <>
        <div className="article-actions-v276">
          <a href={fileUrl(requested)} target="_blank" rel="noreferrer">阅读原文 ↗</a>
          <a href={fileUrl(requested) + '&download=1'}>下载原文</a>
        </div>
      </>}
    </section>
    {!error && /\.(md|markdown)$/i.test(requested) && <Link className="knowledge-ai-entry-v256" href={`/knowledge-base/chat?path=${encodeURIComponent(requested)}`}>与 AI 讨论这篇文章 →</Link>}
  </main>;
}
