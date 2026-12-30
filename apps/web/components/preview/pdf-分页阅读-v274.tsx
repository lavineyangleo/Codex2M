'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy, type RenderTask } from 'pdfjs-dist/legacy/build/pdf.mjs';

GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/legacy/build/pdf.worker.min.mjs', import.meta.url).toString();

export default function PdfReader({ bytes }: { bytes: ArrayBuffer }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const task = getDocument({ data: bytes.slice(0), useWasm: false, useSystemFonts: true });
    task.promise.then(doc => { if (active) setPdf(doc); }, problem => {
      if (active) setError(problem?.name === 'PasswordException' ? '此 PDF 需要密码，请用本地阅读器打开。'
        : '无法读取此 PDF，请重新加载或下载原文件。');
    });
    return () => { active = false; void task.destroy(); };
  }, [bytes]);

  useLayoutEffect(() => {
    const host = viewport.current;
    const surface = canvas.current;
    if (!pdf || !surface || !host) return;
    let active = true;
    let render: RenderTask | undefined;
    let generation = 0;
    let lastWidth = 0;
    async function paint() {
      const width = host.clientWidth;
      if (width <= 0 || width === lastWidth) return;
      lastWidth = width;
      const id = ++generation;
      render?.cancel();
      setBusy(true);
      try {
        const sheet = await pdf.getPage(page);
        if (!active || id !== generation) return;
        const natural = sheet.getViewport({ scale: 1 });
        const scale = Math.max(width - 16, 100) * zoom / natural.width;
        const density = Math.min(window.devicePixelRatio || 1, 2,
          Math.sqrt(6500000 / (natural.width * natural.height)) / scale);
        const view = sheet.getViewport({ scale: scale * density });
        surface.width = Math.ceil(view.width);
        surface.height = Math.ceil(view.height);
        surface.style.width = Math.round(natural.width * scale) + 'px';
        render = sheet.render({ canvas: surface, viewport: view });
        await render.promise;
        if (active && id === generation) {
          sheet.cleanup();
          setBusy(false);
        }
      } catch {
        if (active && id === generation) setError('此页无法绘制，请重新加载或下载原文件。');
      }
    }
    const observer = new ResizeObserver(paint);
    observer.observe(host);
    void paint();
    return () => { active = false; observer.disconnect(); render?.cancel(); };
  }, [pdf, page, zoom]);

  if (error) return <p role="alert">{error}</p>;
  function go(next: number) {
    viewport.current?.scrollTo(0, 0);
    setPage(next);
  }
  return <div className="file-reader-v274">
    <div className="reader-tools-v274">
      <button type="button" aria-label="上一页" disabled={page <= 1} onClick={() => go(page - 1)}>‹</button>
      <span aria-live="polite">{page} / {pdf?.numPages ?? '…'}</span>
      <button type="button" aria-label="下一页" disabled={!pdf || page >= pdf.numPages} onClick={() => go(page + 1)}>›</button>
      <button type="button" aria-label="缩小" disabled={zoom <= 1} onClick={() => setZoom(zoom - .5)}>−</button>
      <button type="button" aria-label="适应宽度" onClick={() => setZoom(1)}>{zoom * 100}%</button>
      <button type="button" aria-label="放大" disabled={zoom >= 3} onClick={() => setZoom(zoom + .5)}>+</button>
    </div>
    {busy && <p role="status">正在绘制第 {page} 页…</p>}
    <div className="pdf-scroll-v274" ref={viewport} tabIndex={0} aria-busy={busy}>
      <canvas ref={canvas} style={{ visibility: busy ? 'hidden' : 'visible' }} aria-label={`PDF 第 ${page} 页`} />
    </div>
  </div>;
}
