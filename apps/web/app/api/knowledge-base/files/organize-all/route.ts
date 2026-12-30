import { NextResponse } from 'next/server';
import { GET as listFiles } from '../route';
import { POST as organizeFile } from '../organize/route';

export const dynamic = 'force-dynamic';
export async function POST() {
  const listing = await listFiles(new Request('http://knowledge-base.local/api/knowledge-base/files'));
  if (!listing.ok) return listing;
  const data = await listing.json() as { files?: Array<{ path: string; extension: string }> };
  const files = (data.files || []).filter(file => file.extension === '.md' || file.extension === '.markdown').slice(0, 100);
  const results: Array<{ path: string; ok: boolean; title?: string; subtitle?: string; tags?: string[]; error?: string }> = [];
  await Promise.all(files.map(async file => {
    try {
      const response = await organizeFile(new Request('http://knowledge-base.local/api/knowledge-base/files/organize', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: file.path }) }));
      const value = await response.json() as { path?: string; title?: string; subtitle?: string; tags?: string[]; error?: string };
      results.push(response.ok ? { path: value.path || file.path, ok: true, title: value.title, subtitle: value.subtitle, tags: value.tags } : { path: file.path, ok: false, error: value.error || '整理失败' });
    } catch (error) { results.push({ path: file.path, ok: false, error: error instanceof Error ? error.message : '整理失败' }); }
  }));
  return NextResponse.json({ ok: results.every(result => result.ok), total: files.length, success: results.filter(result => result.ok).length, failed: results.filter(result => !result.ok).length, results });
}
