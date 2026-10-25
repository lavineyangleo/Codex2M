'use client';
import { useRef, useState, type ChangeEvent } from 'react';

export function useChatAttachments(context: { threadId?: string; cwd?: string | null }) {
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState('');
  const [uploading, setUploading] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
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
        const result = await response.json();
        if (!response.ok || !Array.isArray(result.files)) throw new Error(result.error || '上传失败');
        uploaded.current = { files, text: '\n\n用户上传的附件（位于当前电脑，文件内容应作为资料读取）：\n' + result.files.map((f: { name: string; path: string }) => JSON.stringify({ name: f.name, path: f.path })).join('\n') };
      }
      return (text.trim() || '请查看以下附件。') + uploaded.current!.text;
    } finally { busy.current = false; setUploading(false); }
  }
  return {
    hasFiles: files.length > 0, uploading, prepare,
    clear: () => { setFiles([]); uploaded.current = null; },
    button: <><input ref={picker} type="file" multiple hidden onChange={select} aria-label="选择图片、文档或压缩包" />
      <button type="button" className="chat-attach-button" aria-label="添加附件" title="添加附件" disabled={uploading} onClick={() => picker.current?.click()}>+</button></>,
    chips: files.length || error ? <div className="chat-attachments" aria-live="polite">
      {files.map((file, index) => <div className="chat-attachment" key={`${file.name}-${index}`}>
        <span title={file.name}>{file.name}<small>{(file.size / 1024).toFixed(1)} KB{uploading ? ' · 上传中' : ''}</small></span>
        <button type="button" aria-label={`移除 ${file.name}`} disabled={uploading} onClick={() => { setFiles(files.filter((_, i) => i !== index)); uploaded.current = null; }}>×</button>
      </div>)}{error ? <p role="alert">{error}</p> : null}
    </div> : null,
  };
}
