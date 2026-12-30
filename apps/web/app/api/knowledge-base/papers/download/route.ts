import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { NextResponse } from 'next/server';
import { libraryRoot, libraryPath } from '@/lib/server/knowledge-library-检索分类-v165';
import { articlePapers } from '@/lib/server/knowledge-papers-文章文献-v173';
import { downloadDoiPapers } from '@/lib/server/doi-论文下载-v179';
const run = promisify(execFile);
export async function POST(request: Request) {
  let temporary = '';
  try {
    const body = await request.json();
    if (typeof body.article !== 'string' || typeof body.id !== 'string') return NextResponse.json({error:'无效请求'}, {status:400});
    const root = libraryRoot(); const article = libraryPath(root, body.article);
    const paper = articlePapers(root, body.article).find(p => p.id === body.id);
    if (!paper) return NextResponse.json({error:'文章中没有这篇关联论文'}, {status:404});
    const id = paper.id.replace(/^arxiv:/i, '');
    if (/^10\.\d{4,9}\//i.test(id)) {
      const result = await downloadDoiPapers(`https://doi.org/${id}`, path.dirname(article));
      if (!result.saved.length) throw Error(result.failed.join('；') || '没有找到可下载的 PDF');
      return NextResponse.json({ok:true});
    }
    if (!/^(?:\d{4}\.\d{4,5}|[a-z-]+(?:\.[A-Z]{2})?\/\d{7})(?:v\d+)?$/i.test(id)) throw Error('此文献没有可用的 arXiv 或 DOI 编号');
    const response = await fetch(`https://arxiv.org/pdf/${id}`, {signal:AbortSignal.timeout(120000)});
    if (!response.ok) throw Error(`论文下载服务返回 HTTP ${response.status}`);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.subarray(0,5).toString() !== '%PDF-') throw Error('返回内容不是 PDF，未修改原文件');
    const folder = path.join(path.dirname(article), '文献');
    fs.mkdirSync(folder,{recursive:true}); libraryPath(root,path.relative(root,folder));
    temporary = path.join(folder,`.download-${randomUUID()}.pdf`); fs.writeFileSync(temporary,bytes);
    const {stdout} = await run('py',['-3.12','-X','utf8','-c',"import fitz,sys,json; d=fitz.open(sys.argv[1]); print(json.dumps({'title':(d.metadata.get('title') or '').strip(),'pages':len(d)}))",temporary],{timeout:15000,windowsHide:true});
    const meta = JSON.parse(stdout); if (!meta.pages) throw Error('PDF 内容无效');
    const title = meta.title || paper.title || `arXiv:${id}`;
    const stem = title.replace(/[<>:"/\\|?*\x00-\x1f]/g,' ').replace(/[. ]+$/g,'').trim().slice(0,120) || id.replaceAll('/','_');
    let target = paper.file ? libraryPath(root,paper.file) : path.join(folder,stem+'.pdf');
    if (!paper.file && fs.existsSync(target)) target=path.join(folder,stem+'-'+id.replaceAll('/','_')+'.pdf');
    fs.renameSync(temporary,target); temporary='';
    fs.writeFileSync(target+'.meta.json',JSON.stringify({title,arxiv:id.replace(/v\d+$/,''),updatedAt:new Date().toISOString()},null,2),'utf8');
    return NextResponse.json({ok:true});
  } catch(error) { return NextResponse.json({error:error instanceof Error ? error.message : '下载失败'}, {status:502}); }
  finally { if (temporary && fs.existsSync(temporary)) fs.unlinkSync(temporary); }
}
