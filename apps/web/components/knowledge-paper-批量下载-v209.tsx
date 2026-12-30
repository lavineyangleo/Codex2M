'use client';

import { useRef, useState } from 'react';
import { Download, RotateCcw } from 'lucide-react';

type Paper = { id: string; title: string };
type Failure = { paper: Paper; reason: string };
const arxivId = /^(?:\d{4}\.\d{4,5}|[a-z-]+(?:\.[A-Z]{2})?\/\d{7})(?:v\d+)?$/i;

export function ArticlePaperDownload({ article, papers, onComplete }: {
  article: string; papers: Paper[]; onComplete: () => Promise<void>;
}) {
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [message, setMessage] = useState('');
  const [failures, setFailures] = useState<Failure[]>([]);
  const eligible = Array.from(new Map(papers.filter(p => /^10\.\d{4,9}\//i.test(p.id) || arxivId.test(p.id.replace(/^arxiv:/i, '')))
    .map(p => [p.id.replace(/^arxiv:/i, '').toLowerCase(), p])).values());
  const percent = progress.total ? Math.round(progress.done / progress.total * 100) : 0;

  async function download() {
    if (lock.current) return;
    const queue = failures.length ? failures.map(f => f.paper) : eligible;
    if (!queue.length) { setMessage('尚未识别到 DOI 或 arXiv 编号，请进入文章文件夹核实论文信息。'); return; }
    lock.current = true; setBusy(true); setFailures([]);
    setProgress({ done: 0, total: queue.length });
    const failed: Failure[] = [];
    try {
      for (const [index, paper] of queue.entries()) {
        setMessage(`正在处理 ${index + 1}/${queue.length}：${paper.title || paper.id}${/^10\./.test(paper.id) ? '（全文下载技能；如需登录，请查看电脑下载窗口）' : ''}`);
        try {
          const response = await fetch('/api/knowledge-base/papers/download', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ article, id: paper.id }),
          });
          const value = await response.json().catch(() => null);
          if (!response.ok || !value?.ok) throw Error(value?.error || `下载失败（HTTP ${response.status}）`);
        } catch (error) {
          failed.push({ paper, reason: error instanceof Error ? error.message : '连接中断，请刷新确认本地文件' });
        }
        setProgress({ done: index + 1, total: queue.length });
      }
      setFailures(failed);
      setMessage(`处理完成：成功 ${queue.length - failed.length} 篇，失败 ${failed.length} 篇`);
      try { await onComplete(); } catch { setMessage(m => `${m}；列表刷新失败，请手动刷新`); }
    } finally { lock.current = false; setBusy(false); }
  }

  const label = busy ? `已处理 ${progress.done}/${progress.total} 篇（${percent}%）` : failures.length ? `重试 ${failures.length} 篇失败论文` : eligible.length ? `下载 ${eligible.length} 篇论文全文（DOI 优先使用 doi2full-text 技能）` : '下载论文：待核实 DOI 或 arXiv 编号';
  return <span className="knowledge-paper-download-v209">
    <button type="button" className="knowledge-paper-download-button-v209" disabled={busy} onClick={() => void download()} title={label} aria-label={label}>
      {progress.total > 0 ? <span className="knowledge-paper-progress-v209" role="progressbar" aria-label="论文处理进度" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-valuetext={label}>
        <svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="17" className="track"/><circle cx="20" cy="20" r="17" pathLength="100" strokeDasharray={`${percent} 100`} className="value"/></svg>
        <small>{busy || !failures.length ? `${percent}%` : <RotateCcw size={15} strokeWidth={1.5}/>}</small>
      </span> : <Download size={18} strokeWidth={1.5} aria-hidden="true"/>}
    </button>
    {message && <span className="knowledge-paper-download-status-v209" role="status">{message}{busy && <small>按已处理篇数计算</small>}</span>}
    {failures.length > 0 && <details className="knowledge-paper-download-errors-v209"><summary>查看失败原因</summary>{failures.map(f => <div key={f.paper.id}>{f.paper.title || f.paper.id}：{f.reason}</div>)}</details>}
  </span>;
}
