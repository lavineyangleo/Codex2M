'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useImageGestures } from './hooks/use-image-gestures-图片手势-v114';
import { PreviewClose } from './preview-close-关闭预览-v273';

export function ImagePreview({ src, alt = '', label }: { src: string; alt?: string; label?: string }) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);
  const gestures = useImageGestures();
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (open) { setStatus('loading'); gestures.reset(); dialog.current?.showModal(); }
  }, [open, src]);
  function close() { dialog.current?.close(); setOpen(false); trigger.current?.focus({ preventScroll: true }); }
  return <>
    <button type="button" ref={trigger} className={label ? 'image-preview-link-v112' : 'image-preview-trigger-v112'} aria-label={`查看图片：${alt || '图片'}`} onClick={event => { event.preventDefault(); event.stopPropagation(); setOpen(true); }}>
      {label || <img src={src} alt={alt} loading="lazy" />}
    </button>
    {open && createPortal(<dialog className="image-preview-dialog-v112" ref={dialog} aria-label={`图片详情：${alt || '图片'}`} onCancel={event => { event.preventDefault(); close(); }} onClick={event => { if (event.target === dialog.current) close(); }}>
      <header><span>{alt || '图片详情'}</span><button type="button" disabled={status !== 'ready'} onClick={gestures.toggle}>{gestures.view.scale > 1 ? '适应屏幕' : '放大'}</button><PreviewClose label="关闭图片详情" onClose={close} /></header>
      <div className="image-preview-stage-v112">
        {status === 'loading' && <p role="status">正在加载图片…</p>}
        {status === 'error' && <div role="alert"><p>图片加载失败，请检查连接后重试。</p><button type="button" onClick={() => { setStatus('loading'); setAttempt(n => n + 1); }}>重新加载</button></div>}
        <div className="image-preview-gesture-v114" {...(status === 'ready' ? gestures.handlers : {})} style={{ visibility: status === 'ready' ? 'visible' : 'hidden' }}>
          <img key={`${src}:${attempt}`} src={src} alt={alt} draggable={false} style={{ transform: `translate(${gestures.view.x}px, ${gestures.view.y}px) scale(${gestures.view.scale})` }} onLoad={event => setStatus(event.currentTarget.naturalWidth > 0 ? 'ready' : 'error')} onError={() => setStatus('error')} />
        </div>
      </div>
    </dialog>, document.body)}
  </>;
}
