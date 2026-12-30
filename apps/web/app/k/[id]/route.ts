import path from 'node:path';
import { libraryRoot } from '@/lib/server/knowledge-library-检索分类-v165';
import { articles } from '@/lib/server/knowledge-duplicates-重复审核-v196';
import { articleShortId } from '@/lib/server/knowledge-short-短链接-v199';
import { GET as readFile } from '../../api/knowledge-base/files/route';
export const dynamic='force-dynamic';
export async function GET(request:Request, context:{params:Promise<{id:string}>}) {
 const {id}=await context.params;
 if(!/^[a-f0-9]{20}$/.test(id))return new Response('无效文章编号',{status:404});
 try {
  const root=libraryRoot();
  const matches=articles(root).map(file=>path.relative(root,file).replaceAll(path.sep,'/')).filter(file=>articleShortId(file)===id);
  if(matches.length!==1)return new Response('文章不存在或路径已更改',{status:404});
  const url=new URL('/api/knowledge-base/files',request.url);url.searchParams.set('path',matches[0]);
  return readFile(new Request(url));
 }catch{return new Response('文章暂不可访问',{status:503});}
}
