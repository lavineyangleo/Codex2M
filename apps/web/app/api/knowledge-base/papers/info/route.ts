import { NextResponse } from 'next/server';
import { enrichPaper } from '@/lib/server/knowledge-paper-论文信息-v251';
export const maxDuration = 240;
export async function POST(request: Request) {
  try {
    const origin = request.headers.get('origin');
    // Next's internal URL can use the listening address rather than the browser's host.
    // Host is the actual HTTP destination; do not accept arbitrary forwarded host values.
    const destination = request.headers.get('host') || new URL(request.url).host;
    const site = request.headers.get('sec-fetch-site');
    let validOrigin = !origin;
    if (origin) {
      try {
        const parsed = new URL(origin);
        validOrigin = ['http:', 'https:'].includes(parsed.protocol) && parsed.origin === origin && parsed.host.toLowerCase() === destination.toLowerCase();
      } catch { validOrigin = false; }
    }
    if (!validOrigin || site === 'cross-site' || site === 'same-site') return NextResponse.json({ error: '跨站请求已拒绝' }, { status: 403 });
    const body = await request.json();
    if (typeof body.article !== 'string' || typeof body.id !== 'string' || body.article.length > 2000 || body.id.length > 500) return NextResponse.json({ error: '无效论文参数' }, { status: 400 });
    return NextResponse.json(await enrichPaper(body.article, body.id, body.force === true), { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : '论文信息生成失败' }, { status: 502 }); }
}
