import fs from 'node:fs';
import path from 'node:path';
import { artifactMime, rewriteArtifactDocument, verifyArtifactTicket } from '@/lib/server/artifacts-本地附件-v1';

export const dynamic = 'force-dynamic';
export async function GET(_request: Request, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  const ticket = verifyArtifactTicket(token);
  if (!ticket) return new Response('文件链接无效或文件已不存在', { status: 404 });
  try {
    const ext = path.extname(ticket.file).toLowerCase();
    const html = ext === '.html' || ext === '.htm';
    const headers: Record<string, string> = {
      'Content-Type': artifactMime[ext] + (html || ext === '.css' ? '; charset=utf-8' : ''),
      'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store',
      'Referrer-Policy': 'no-referrer',
    };
    if (html || ext === '.svg') headers['Content-Security-Policy'] = "sandbox allow-scripts allow-popups; default-src 'none'; img-src 'self' data: https:; style-src 'self' data: 'unsafe-inline'; script-src 'self' data: 'unsafe-inline'; font-src 'self' data:; connect-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'";
    const bytes = fs.readFileSync(ticket.file);
    return new Response(html || ext === '.css' ? rewriteArtifactDocument(bytes.toString('utf8'), ticket, html) : new Uint8Array(bytes), { headers });
  } catch { return new Response('无法读取文件', { status: 404 }); }
}
