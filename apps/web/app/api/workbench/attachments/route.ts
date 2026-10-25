import { MAX_UPLOAD_BODY, saveWorkspaceAttachments } from '@/lib/server/uploads-真实附件-v49';
export const dynamic = 'force-dynamic';
export async function POST(request: Request) {
  const origin = request.headers.get('origin');
  if ((origin && new URL(origin).host !== request.headers.get('host')) || request.headers.get('sec-fetch-site') === 'cross-site') {
    return Response.json({ error: '禁止跨站上传' }, { status: 403 });
  }
  if (!request.body || Number(request.headers.get('content-length') || 0) > MAX_UPLOAD_BODY) return Response.json({ error: '附件过大' }, { status: 413 });
  const reader = request.body.getReader(); let size = 0; const chunks: Uint8Array[] = [];
  try {
    while (true) { const { value, done } = await reader.read(); if (done) break; size += value.length;
      if (size > MAX_UPLOAD_BODY) { await reader.cancel(); return Response.json({ error: '附件过大' }, { status: 413 }); } chunks.push(value); }
    const body = new Blob(chunks as BlobPart[]);
    const data = await new Response(body, { headers: { 'Content-Type': request.headers.get('content-type') || '' } }).formData();
    const files = await saveWorkspaceAttachments(data);
    return Response.json({ files }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return Response.json({ error: error instanceof Error ? error.message : '上传失败' }, { status: 400 }); }
  finally { reader.releaseLock(); }
}
