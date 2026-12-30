import '../../styles/knowledge-article-精简论文-v254.css';
import { FileText, Download } from 'lucide-react';
import { KnowledgeCitation } from '@/components/knowledge-citation-国标引用-v252';
import '../../styles/knowledge-citation-国标引用-v252.css';
import { PaperDetails } from '@/components/knowledge-paper-论文卡片-v251';
import { readPaperInfo, type PaperInfo } from '@/lib/server/knowledge-paper-论文信息-v251';
import '../../styles/knowledge-paper-论文信息-v251.css';
import { ArticleReferenceCopy } from '@/components/knowledge-reference-复制引用-v222';
import { articleShortId } from '@/lib/server/knowledge-short-短链接-v199';
import { ArticleChat } from '@/components/knowledge-chat-文章对话-v211';
import { PaperDownload } from '@/components/knowledge-paper-下载按钮-v195';
import path from 'node:path';
import fs from 'node:fs';
import Link from 'next/link';
import { libraryRoot, libraryPath } from '@/lib/server/knowledge-library-检索分类-v165';
import { articlePapers } from '@/lib/server/knowledge-papers-文章文献-v173';
import '../../styles/knowledge-base-知识库玻璃-v157.css';

export const dynamic = 'force-dynamic';
export default async function ArticleFolder({ searchParams }: { searchParams: Promise<{ path?: string }> }) {
  const requested = (await searchParams).path || '';
  const infos: Record<string, PaperInfo | null> = {};
  let title = ''; let papers: ReturnType<typeof articlePapers> = []; let error = '';
  try {
    const root = libraryRoot(); const file = libraryPath(root, requested);
    if (!fs.statSync(file).isFile() || !/\.(md|markdown|docx|pdf)$/i.test(file)) throw Error('无效文章');
    title = path.basename(file);
    try { title = JSON.parse(fs.readFileSync(file + '.meta.json', 'utf8')).title || title; } catch {}
    papers = articlePapers(root, requested);
    for (const paper of papers) infos[paper.id] = readPaperInfo(root, requested, paper.id);
  } catch { error = '文章不存在或不可访问，请返回知识库重新选择。'; }
  const fileUrl = (value: string) => `/api/knowledge-base/files?path=${encodeURIComponent(value)}`;
  return <main className="knowledge-page knowledge-article-folder-v173 article-clean-v254">
    <Link className="knowledge-back" href="/knowledge-base">← 返回知识库</Link>
    <section className="knowledge-card">
      <header className="knowledge-article-title-v222"><h1>{error ? '文章文件夹' : title.replace(/\.(md|markdown)$/i, '')}</h1>{!error && <ArticleReferenceCopy id={articleShortId(requested)} title={title}/>}</header>
      {error ? <p role="alert">{error}</p> : <>
        <div className="article-toolbar-v254"><a href={fileUrl(requested)} target="_blank" rel="noreferrer">查看微信文章 ↗</a><span>关联论文 · {papers.length}</span></div>
        <ol className="knowledge-paper-files-v173 paper-list-v254">{papers.map((p,index) => <li key={p.id}>
          <div className="paper-heading-v254"><span className="paper-number-v254">{index+1}</span><div><h2>{p.title}</h2><p className="paper-rating-v254">{p.rating}</p></div></div>
          <div className="paper-actions-v254">{p.file ? <><a className="paper-icon-v257" href={fileUrl(p.file)} target="_blank" rel="noreferrer" title="打开 PDF" aria-label="打开 PDF"><FileText size={18} strokeWidth={1.6} aria-hidden="true"/></a><a className="paper-icon-v257" href={fileUrl(p.file)+'&download=1'} title="下载 PDF" aria-label="下载 PDF"><Download size={18} strokeWidth={1.6} aria-hidden="true"/></a></> : <><PaperDownload article={requested} id={p.id} saved={false}/>{p.url && <a href={p.url} target="_blank" rel="noreferrer">论文来源 ↗</a>}</>}</div>
          <PaperDetails article={requested} id={p.id} initial={infos[p.id] || null} saved={!!p.file}/>
          <details className="paper-disclosure-v254"><summary>GB/T 7714 引用</summary><KnowledgeCitation citation={p.citation || infos[p.id]?.citation} missingFields={p.missingFields} source={p.metadataSource || infos[p.id]?.metadataSource}/></details>
        </li>)}</ol>
        {!papers.length && <p className="knowledge-empty">暂未识别到关联论文。</p>}
      </>}
    </section>
    {!error && /\.(md|markdown)$/i.test(requested) && <Link className="knowledge-ai-entry-v256" href={`/knowledge-base/chat?path=${encodeURIComponent(requested)}`}>与 AI 讨论这篇文章 →</Link>}
  </main>;
}
