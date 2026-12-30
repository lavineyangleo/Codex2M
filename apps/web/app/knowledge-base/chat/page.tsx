import fs from 'node:fs';
import path from 'node:path';
import Link from 'next/link';
import { ArticleChat } from '@/components/knowledge-chat-文章对话-v211';
import { libraryPath, libraryRoot } from '@/lib/server/knowledge-library-检索分类-v165';
import '../../styles/knowledge-base-知识库玻璃-v157.css';
import '../../styles/knowledge-chat-独立对话-v256.css';
export const dynamic = 'force-dynamic';
export default async function ArticleChatPage({searchParams}:{searchParams:Promise<{path?:string}>}) {
  const article=(await searchParams).path || '';
  let title='';
  try {
    const file=libraryPath(libraryRoot(),article);
    if(!/\.(md|markdown)$/i.test(file)||!fs.statSync(file).isFile())throw Error();
    title=path.basename(file,path.extname(file));
  }catch{return <main className="knowledge-page"><p role="alert">文章不存在或不可访问。</p><Link href="/knowledge-base">返回知识库</Link></main>;}
  return <main className="knowledge-chat-page-v256">
    <header className="knowledge-chat-page-title-v256"><Link href={`/knowledge-base/article?path=${encodeURIComponent(article)}`}>← 文章与论文</Link><h1 title={title}>{title}</h1></header>
    <ArticleChat article={article}/>
  </main>;
}
