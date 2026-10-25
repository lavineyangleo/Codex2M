'use client';

import type { ThreadArtifact } from '@/lib/server/artifacts-本地附件-v1';

export function MessageArtifacts({ artifacts }: { artifacts: ThreadArtifact[] }) {
  if (!artifacts.length) return null;
  return <div className="thread-artifacts">
    {artifacts.map(artifact => <figure className={`thread-artifact thread-artifact-${artifact.kind}`} key={artifact.url}>
      <figcaption><span title={artifact.name}>{artifact.name}</span><a href={artifact.url} target="_blank" rel="noreferrer">新窗口打开 ↗</a></figcaption>
      {artifact.kind === 'image' ? <a href={artifact.url} target="_blank" rel="noreferrer"><img src={artifact.url} alt={artifact.name} loading="lazy" /></a> : null}
      {artifact.kind === 'html' ? <details open className="thread-html-preview">
        <summary>图解页面预览</summary>
        <iframe src={artifact.url} title={artifact.name} sandbox="allow-scripts allow-popups" loading="lazy" referrerPolicy="no-referrer" />
      </details> : null}
    </figure>)}
  </div>;
}
