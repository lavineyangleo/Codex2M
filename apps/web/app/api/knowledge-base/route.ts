import { mobileAccess } from '@/lib/server/mobile-access-外网入口-v1';
import fs from 'node:fs';
import path from 'node:path';
import { NextResponse } from 'next/server';
import { getWebPaths } from '@/lib/server/runtime';

const file = () => path.join(getWebPaths().runtimeDir, 'user-knowledge-base.json');
export async function GET() {
  try { return NextResponse.json({...JSON.parse(fs.readFileSync(file(), 'utf8')), access:mobileAccess()}, {headers:{'Cache-Control':'no-store'}}); }
  catch { return NextResponse.json({ path: '', enabled: false }); }
}
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const value = typeof body?.path === 'string' ? body.path.trim() : '';
  if (!value || !path.isAbsolute(value)) return NextResponse.json({ error: '请输入绝对路径。' }, { status: 400 });
  if (!fs.existsSync(value) || !fs.statSync(value).isDirectory()) return NextResponse.json({ error: '目录不存在或不可访问。' }, { status: 400 });
  const data = { path: path.normalize(value), enabled: body.enabled !== false, updatedAt: new Date().toISOString() };
  fs.mkdirSync(path.dirname(file()), { recursive: true }); fs.writeFileSync(file(), JSON.stringify(data, null, 2));
  return NextResponse.json(data);
}
