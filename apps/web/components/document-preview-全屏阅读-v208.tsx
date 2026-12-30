'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { PreviewClose } from './preview-close-关闭预览-v273';
import { usesClientReader } from '@/lib/artifact-download-附件文件名-v228';
import type { PreviewSource } from '@/lib/preview/file-读取附件-v274';
import { FileReaderView } from './preview/file-reader-附件阅读-v274';
import '../app/styles/document-preview-手机阅读-v208.css';
import '../app/styles/file-reader-附件阅读-v274.css';

type Props = PreviewSource & { children?: ReactNode; title?: string; standalone?: boolean };

export function DocumentPreview({ src, name, file, children, title, standalone }: Props) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const historyStart = useRef(1);
  const clientReader = file || usesClientReader(name);

  useEffect(() => {
    if (standalone) {
      historyStart.current = window.history.length;
      setOpen(true);
    }
  }, [standalone]);

  useEffect(() => {
    if (open) dialog.current?.showModal();
  }, [open]);

  function show(element: HTMLElement) {
    trigger.current = element;
    setLoading(true);
    setOpen(true);
  }

  function close() {
    if (standalone) {
      if (historyStart.current > 1 && !window.opener) window.history.back();
      else {
        window.close();
        window.setTimeout(() => window.location.replace('/sessions'), 180);
      }
      return;
    }
    dialog.current?.close();
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }

  return <>
    {standalone ? null : file ? (
      <button type="button" className="draft-reader-v274" title={name} aria-label={`预览 ${name}`} aria-haspopup="dialog"
        onClick={event => show(event.currentTarget)}>{children}</button>
    ) : children != null ? (
      <a href={src} title={title} aria-haspopup="dialog" onClick={event => {
        if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        show(event.currentTarget);
      }}>{children}</a>
    ) : (
      <button type="button" className="image-preview-link-v112" aria-haspopup="dialog"
        onClick={event => show(event.currentTarget)}>打开预览</button>
    )}
    {open && createPortal(
      <dialog ref={dialog} className="document-preview-v208" aria-label={`预览：${name}`}
        onCancel={event => { event.preventDefault(); close(); }}>
        <header>
          <strong title={name}>{name}</strong>
          {src && <a href={`${src}?download=1`} download={name}>下载</a>}
          <button type="button" onClick={() => { setLoading(true); setAttempt(n => n + 1); }}>重新加载</button>
          <PreviewClose onClose={close} />
        </header>
        {clientReader ? <FileReaderView key={`${src || name}:${attempt}`} src={src} file={file} name={name} /> : <>
          {loading && <p role="status">正在加载文档…</p>}
          <iframe key={`${src}:${attempt}`} src={`${src}?embed=1`} title={name} sandbox="allow-scripts allow-popups"
            referrerPolicy="no-referrer" onLoad={() => setLoading(false)} />
        </>}
      </dialog>, document.body
    )}
  </>;
}
