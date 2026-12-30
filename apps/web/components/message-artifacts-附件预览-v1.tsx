'use client';

import type { ThreadArtifact } from '@/lib/server/artifacts-本地附件-v1';
import { supportsDocumentWindow } from '@/lib/artifact-download-附件文件名-v228';
import { ImagePreview } from './image-preview-图片详情-v112';
import { DocumentPreview } from './document-preview-全屏阅读-v208';

export function canPreviewInChat(artifact: ThreadArtifact) {
  return artifact.previewable !== false && supportsDocumentWindow(artifact.name);
}

export function MessageArtifacts({ artifacts }: { artifacts: ThreadArtifact[] }) {
  if (!artifacts.length) return null;
  return <div className="thread-artifacts">
    {artifacts.map(artifact => <figure className={`thread-artifact thread-artifact-${artifact.kind}`} key={artifact.url}>
      <figcaption>
        <span title={artifact.name}>{artifact.name}</span>
        {artifact.kind === 'image' ? (
          <ImagePreview src={artifact.url} alt={artifact.name} label="查看大图" />
        ) : canPreviewInChat(artifact) ? (
          <DocumentPreview src={artifact.url} name={artifact.name} />
        ) : artifact.previewable !== false ? (
          <a href={artifact.url}>打开预览</a>
        ) : null}
        <a href={`${artifact.url}?download=1`} download={artifact.name}>下载</a>
      </figcaption>
      {artifact.kind === 'image' ? <ImagePreview src={artifact.url} alt={artifact.name} /> : null}
    </figure>)}
  </div>;
}
