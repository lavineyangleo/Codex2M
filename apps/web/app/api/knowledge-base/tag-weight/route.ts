import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { libraryPath, libraryRoot } from '@/lib/server/knowledge-library-检索分类-v165';
import { tagWeight } from '@/lib/knowledge-weight-关键词权重-v214';
export async function POST(request:Request) {
  try {
    const b=await request.json();
    if(typeof b.path!=='string'||typeof b.tag!=='string'||!['increment','set'].includes(b.action))throw Error('无效请求');
    if(b.action==='set'&&(!Number.isInteger(b.weight)||b.weight<1||b.weight>5))throw Error('权重范围为1–5');
    const root=libraryRoot();const file=libraryPath(root,b.path);
    if(!/\.(md|markdown)$/i.test(file))throw Error('请选择微信文章');
    const target=libraryPath(root,path.relative(root,file+'.meta.json'));
    const meta=JSON.parse(fs.readFileSync(target,'utf8').replace(/^\uFEFF/,''));
    if(!Array.isArray(meta.tags)||!meta.tags.includes(b.tag))throw Error('文章中不存在这个关键词，请刷新');
    const weight=b.action==='increment'?Math.min(5,tagWeight(meta.tagWeights,b.tag)+1):b.weight;
    meta.tagWeights={...meta.tagWeights,[b.tag]:weight};
    meta.tagWeightUpdatedAt={...meta.tagWeightUpdatedAt,[b.tag]:new Date().toISOString()};
    const temporary=target+'.'+randomUUID()+'.tmp';
    try {fs.writeFileSync(temporary,JSON.stringify(meta,null,2),{flag:'wx'});fs.renameSync(temporary,target);}
    finally {if(fs.existsSync(temporary))fs.unlinkSync(temporary);}
    return NextResponse.json({weight});
  }catch(e){return NextResponse.json({error:e instanceof Error?e.message:'权重保存失败'},{status:400});}
}
