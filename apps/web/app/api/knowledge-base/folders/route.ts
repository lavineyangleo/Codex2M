import fs from 'node:fs';
import path from 'node:path';
import { NextResponse } from 'next/server';
import { folders, libraryRoot, libraryPath, moveDocument } from '@/lib/server/knowledge-library-检索分类-v165';
export async function POST(request: Request) {
  try {
    const root = libraryRoot(); const body = await request.json();
    if (body.action === 'move' && typeof body.path === 'string' && typeof body.folder === 'string') return NextResponse.json({ path: moveDocument(root, body.path, body.folder) });
    if (body.action !== 'create' || typeof body.name !== 'string') throw Error('无效操作');
    const name = body.name.trim();
    if (!name || name.length > 60 || /[<>:"/\\|?*\x00-\x1f]/.test(name) || /^[.]|[. ]$/.test(name) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name) || ['knowledge-assets','文献'].includes(name)) throw Error('请输入有效分类名称');
    const parent = libraryPath(root, typeof body.parent === 'string' ? body.parent : '');
    if (path.relative(root, parent).split(path.sep).some(x => x.startsWith('.') || x === 'knowledge-assets')) throw Error('不能在资源目录内创建分类');
    fs.mkdirSync(path.join(parent, name));
    fs.writeFileSync(path.join(parent,name,'.knowledge-category.json'), JSON.stringify({kind:'category',createdAt:new Date().toISOString()}),'utf8'); return NextResponse.json({ folders: folders(root) });
  } catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : '操作失败' }, { status: 400 }); }
}
