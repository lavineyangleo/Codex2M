import fs from 'node:fs';
import path from 'node:path';
import { documentExtensions, documentPreview } from '@/lib/server/document-preview-文档预览-v149';
import { artifactMime, rewriteArtifactDocument, verifyArtifactTicket } from '@/lib/server/artifacts-本地附件-v1';
import { artifactDisposition, inlineArtifactExtensions, supportsDocumentWindow, usesClientReader } from '@/lib/artifact-download-附件文件名-v228';
import { previewWindow } from '@/lib/server/preview-window-独立阅读-v273';
import { decodeText } from '@/lib/preview/text-文档解码-v274';

export const dynamic = 'force-dynamic';
export async function GET(_request: Request, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  const ticket = verifyArtifactTicket(token);
  if (!ticket) return new Response('文件链接无效或文件已不存在', { status: 404 });
  try {
    const ext = path.extname(ticket.file).toLowerCase();
    const url = new URL(_request.url);
    const explicitDownload = url.searchParams.get('download') === '1';
    const download = explicitDownload || !inlineArtifactExtensions.has(ext);
    const embedded = url.searchParams.get('embed') === '1';
    const dest = _request.headers.get('sec-fetch-dest');
    // The installed app's service worker forwards navigations as dest=empty.
    const navigation = dest === 'document'
      || (dest === 'empty' && _request.headers.get('sec-fetch-mode') === 'navigate')
      || (!dest && _request.headers.get('accept')?.includes('text/html'));
    if (!explicitDownload && !embedded && navigation && usesClientReader(ticket.file)) {
      return new Response(null, { status: 303, headers: {
        'Location': '/preview/' + encodeURIComponent(token), 'Cache-Control': 'private, no-store',
        'Referrer-Policy': 'no-referrer',
      } });
    }
    if (!download && !embedded && navigation && supportsDocumentWindow(ticket.file)) {
      return previewWindow(token, path.basename(ticket.file));
    }
    const html = ext === '.html' || ext === '.htm';
    const headers: Record<string, string> = {
      'Content-Type': (artifactMime[ext] || 'application/octet-stream') + (html || ext === '.css' ? '; charset=utf-8' : ''),
      'Content-Disposition': artifactDisposition(path.basename(ticket.file), download),
      'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store',
      'Referrer-Policy': 'no-referrer',
    };
    if (html || ext === '.svg') headers['Content-Security-Policy'] = "sandbox allow-scripts allow-popups; default-src 'none'; img-src 'self' data: https:; style-src 'self' data: 'unsafe-inline'; script-src 'self' data: 'unsafe-inline'; font-src 'self' data:; connect-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'";
    const bytes = fs.readFileSync(ticket.file);
    if (download) {
      headers['Content-Length'] = String(bytes.length);
      return new Response(new Uint8Array(bytes), { headers });
    }
    if (documentExtensions.has(ext)) {
      // This response is a generated reading page; only ?download=1 is the original file.
      delete headers['Content-Disposition'];
      headers['Content-Type'] = 'text/html; charset=utf-8';
      headers['Content-Security-Policy'] = "sandbox allow-same-origin allow-downloads; default-src 'none'; img-src 'self' data: https:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'";
      return new Response(await documentPreview(bytes, ticket, url.pathname, false, embedded), { headers });
    }
    return new Response(html || ext === '.css' ? rewriteArtifactDocument(decodeText(new Uint8Array(bytes).buffer), ticket, html) : new Uint8Array(bytes), { headers });
  } catch { return new Response('无法读取文件', { status: 404 }); }
}
