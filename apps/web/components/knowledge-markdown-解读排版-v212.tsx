'use client';
import { memo } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

export const KnowledgeMarkdown = memo(function KnowledgeMarkdown({text}:{text:string}) {
  return <div className="knowledge-markdown-v212"><ReactMarkdown skipHtml remarkPlugins={[remarkGfm]} components={{
    a: ({href,children}) => <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>,
    table: ({children}) => <div className="knowledge-markdown-table-v212" role="region" aria-label="回答中的表格" tabIndex={0}><table>{children}</table></div>,
    img: ({alt}) => <span className="knowledge-markdown-image-v212">{alt ? `图片：${alt}` : '图片'}</span>,
  }}>{text}</ReactMarkdown></div>;
});
