'use client';
import { useState } from 'react';
import { Copy, Check } from 'lucide-react';

export function ArticleReferenceCopy({ id, title }: { id: string; title: string }) {
  const [status, setStatus] = useState('');
  async function copy() {
    const text = `${title}\n文章 ID：${id}\n${window.location.origin}/k/${id}`;
    let copied = false;
    try { if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); copied = true; } } catch {}
    if (!copied) {
      const previous = document.activeElement as HTMLElement | null;
      const input = document.createElement('textarea');
      input.value = text; input.style.cssText = 'position:fixed;left:-9999px;top:0';
      document.body.appendChild(input); input.select();
      try { copied = document.execCommand('copy'); } catch {} finally { input.remove(); previous?.focus(); }
    }
    setStatus(copied ? '已复制标题、文章 ID 和链接' : '复制失败，请重试');
  }
  return <span className="knowledge-reference-copy-v222"><button type="button" onClick={() => void copy()} title="复制文章 ID 与引用链接" aria-label="复制文章 ID 与引用链接">{status.startsWith('已复制') ? <Check size={18}/> : <Copy size={18}/>}</button><small role="status">{status}</small></span>;
}
