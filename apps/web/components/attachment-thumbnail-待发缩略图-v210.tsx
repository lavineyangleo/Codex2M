'use client';
import { useEffect, useState } from 'react';
import '../app/styles/attachment-thumbnail-待发缩略图-v210.css';

export function AttachmentThumbnail({file}: {file: File}) {
  const [url,setUrl]=useState('');
  const [failed,setFailed]=useState(false);
  useEffect(()=>{
    const next=URL.createObjectURL(file);setUrl(next);setFailed(false);
    return ()=>URL.revokeObjectURL(next);
  },[file]);
  return url&&!failed ? <img className="attachment-thumbnail-v210" src={url} alt={`待发送图片：${file.name}`} onError={()=>setFailed(true)} /> : <span className="attachment-thumbnail-fallback-v210">{failed?'无法预览':'加载中'}</span>;
}
