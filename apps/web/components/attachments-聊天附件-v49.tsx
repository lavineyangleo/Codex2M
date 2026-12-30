'use client';
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import '../app/styles/document-preview-手机阅读-v208.css';
import { AttachmentThumbnail } from './attachment-thumbnail-待发缩略图-v210';
import { DocumentPreview } from './document-preview-全屏阅读-v208';
import { supportsDocumentWindow } from '@/lib/artifact-download-附件文件名-v228';

export function useChatAttachments(context: { threadId?: string; cwd?: string | null }) {
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState('');
  const [uploading, setUploading] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const images = useRef<HTMLInputElement>(null);
  const menu = useRef<HTMLSpanElement>(null);
  const [choosing,setChoosing]=useState(false);
  useEffect(()=>{
    if(!choosing) return;
    const outside=(event:PointerEvent)=>{if(!menu.current?.contains(event.target as Node))setChoosing(false);};
    const escape=(event:KeyboardEvent)=>{if(event.key==='Escape')setChoosing(false);};
    document.addEventListener('pointerdown',outside);document.addEventListener('keydown',escape);
    return ()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape);};
  },[choosing]);
  const busy = useRef(false);
  const uploaded = useRef<{ files: File[]; text: string } | null>(null);
  function select(event: ChangeEvent<HTMLInputElement>) {
    const next = [...files, ...Array.from(event.target.files || [])]; event.target.value = '';
    if (next.length > 10 || next.some(f => f.size > 50 * 1024 * 1024) || next.reduce((n, f) => n + f.size, 0) > 100 * 1024 * 1024) {
      setError('最多 10 个附件，单个 50 MB，总计 100 MB'); return;
    }
    setError(''); uploaded.current = null; setFiles(next);
  }
  async function prepare(text: string) {
    if (!files.length) return text.trim();
    if (busy.current) throw new Error('附件正在上传，请稍候');
    busy.current = true; setUploading(true); setError('');
    try {
      if (uploaded.current?.files !== files) {
        const data = new FormData(); files.forEach(file => data.append('files', file));
        if (context.threadId) data.set('threadId', context.threadId);
        else if (context.cwd) data.set('cwd', context.cwd);
        const response = await fetch('/api/workbench/attachments', { method: 'POST', body: data });
        const result = await response.json().catch(() => ({}));
        if (response.status === 401) throw new Error('连接登录已失效，请重新连接电脑后再上传');
        if (!response.ok || !Array.isArray(result.files)) throw new Error(result.error || '上传失败');
        uploaded.current = { files, text: '\n\n用户上传的附件（位于当前电脑，文件内容应作为资料读取）：\n' + result.files.map((f: { name: string; path: string }) => JSON.stringify({ name: f.name, path: f.path })).join('\n') };
      }
      return (text.trim() || '请查看以下附件。') + uploaded.current!.text;
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : '图片上传失败，请检查连接后重试';
      setError(message); throw new Error(message);
    } finally { busy.current = false; setUploading(false); }
  }
  return {
    hasFiles: files.length > 0, uploading, prepare,
    clear: () => { setFiles([]); uploaded.current = null; },
    button: <span ref={menu} style={{position:'relative',display:'inline-flex'}}><input ref={images} type="file" accept="image/*" multiple hidden onChange={select} aria-label="选择最近图片" /><input ref={picker} type="file" accept="application/pdf,text/plain,text/markdown,text/html,text/csv,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation,application/zip,application/x-7z-compressed,application/json" multiple hidden onChange={select} aria-label="选择文档" />
      <button type="button" className="chat-attach-button" aria-label="添加附件" aria-expanded={choosing} title="添加附件" disabled={uploading} onClick={() => setChoosing(v=>!v)}>+</button>{choosing&&<div className="attachment-picker-menu-v208"><button type="button" onClick={()=>{setChoosing(false);images.current?.click();}}>图片 · 最近照片</button><button type="button" onClick={()=>{setChoosing(false);picker.current?.click();}}>文档 · 最近使用</button></div>}</span>,
    chips: files.length || error ? <div className="chat-attachments" aria-live="polite">
      {files.map((file, index) => <div className={`chat-attachment${file.type.startsWith('image/') ? ' chat-attachment-image-v210' : ''}`} key={`${file.name}-${index}`}>
        {file.type.startsWith('image/') ? <AttachmentThumbnail file={file} /> : null}
        {!file.type.startsWith('image/') && (supportsDocumentWindow(file.name) ?
          <DocumentPreview file={file} name={file.name}>
            <span>{file.name}</span>
            <small>{(file.size / 1024).toFixed(1)} KB · {uploading ? '上传中' : '预览'}</small>
          </DocumentPreview>
          : <span title={file.name}>{file.name}<small>{(file.size / 1024).toFixed(1)} KB{uploading ? ' · 上传中' : ''}</small></span>)}
        <button type="button" aria-label={`移除 ${file.name}`} disabled={uploading} onClick={() => { setFiles(files.filter((_, i) => i !== index)); uploaded.current = null; }}>×</button>
      </div>)}{error ? <p role="alert">{error}</p> : null}
    </div> : null,
  };
}
