'use client';

import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { readPreviewBytes, type PreviewSource } from '@/lib/preview/file-读取附件-v274';

const PdfReader = lazy(() => import('./pdf-分页阅读-v274'));
const CsvReader = lazy(() => import('./csv-表格阅读-v274'));

class ReaderBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed ? <p role="alert">阅读组件加载失败，请检查连接并重新加载。</p> : this.props.children;
  }
}

export function FileReaderView({ name, file, src }: PreviewSource) {
  const [result, setResult] = useState<{ bytes?: ArrayBuffer; markup?: string; error?: string }>({});
  const pdf = /\.pdf$/i.test(name);
  const csv = /\.csv$/i.test(name);
  const html = /\.html?$/i.test(name);
  useEffect(() => {
    const abort = new AbortController();
    const { signal } = abort;
    async function read() {
      const bytes = await readPreviewBytes({ name, src, file }, signal);
      if (signal.aborted) return;
      if (!bytes.byteLength) throw Error('这是一个空文件。');
      if (pdf || csv) { setResult({ bytes }); return; }
      const { previewMarkup, localHtml } = await import('@/lib/preview/markup-本地文档-v274');
      if (signal.aborted) return;
      const markup = html ? localHtml(bytes) : await previewMarkup(name, bytes);
      if (!signal.aborted) setResult({ markup });
    }
    read().catch(err => {
      if (!signal.aborted) setResult({ error: /^[\u4e00-\u9fff]/.test(err?.message || '') ? err.message
        : '文件读取失败，请检查文件是否完整、未加密，再重新加载。' });
    });
    return () => abort.abort();
  }, [name, src, file, pdf, csv, html]);

  if (result.error) return <p role="alert">{result.error}</p>;
  const loading = <p role="status">正在加载文档…</p>;
  if (result.markup) return <iframe srcDoc={result.markup} title={name} sandbox={html ? 'allow-scripts' : ''} referrerPolicy="no-referrer" />;
  if (!result.bytes) return loading;
  return <ReaderBoundary>
    <Suspense fallback={loading}>
      {pdf ? <PdfReader bytes={result.bytes} /> : <CsvReader bytes={result.bytes} />}
    </Suspense>
  </ReaderBoundary>;
}
