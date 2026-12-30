'use client';
import { useEffect, useRef, useState } from 'react';
import { PAPER_EXPLANATION_STYLE } from '@/lib/paper-eli5-通俗解读-v255';
import type { PaperInfo } from '@/lib/server/knowledge-paper-论文信息-v251';

export function PaperDetails({ article, id, initial, saved }: { article: string; id: string; initial: PaperInfo | null; saved: boolean }) {
  const [info, setInfo] = useState(initial); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const panel = useRef<HTMLElement>(null);
  async function load(force = false) {
    if (busy) return; setBusy(true); setError('');
    try {
      const response = await fetch('/api/knowledge-base/papers/info', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ article, id, force }) });
      const result = await response.json(); if (!response.ok) throw Error(result.error || '生成失败'); setInfo(result);
    } catch (e) { setError(e instanceof Error ? e.message : '加载失败'); } finally { setBusy(false); }
  }
  useEffect(() => {
    if (initial?.explanationStyle === PAPER_EXPLANATION_STYLE || (!initial && !saved) || !panel.current) return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { observer.disconnect(); void load(); }
    });
    observer.observe(panel.current); return () => observer.disconnect();
  }, [article, id, saved]);
  return <section ref={panel} className="knowledge-paper-info-v251" aria-label="论文摘要与书目">
    {info && <>
      <p className="knowledge-paper-summary-v251">{info.summary}</p>
      <div className="knowledge-paper-tags-v251" aria-label="七个关键词">{info.tags.map(tag => <span key={tag}>{tag}</span>)}</div>
    </>}
    {busy && <p role="status"><span className="knowledge-spinner" aria-hidden="true"/> 正在生成通俗解读…</p>}
    {error && <p role="alert">{error}</p>}
    {!busy && <button type="button" onClick={() => void load(!!info)}>{error ? '重试解读' : info ? '更新通俗解读' : '生成通俗解读'}</button>}
  </section>;
}
