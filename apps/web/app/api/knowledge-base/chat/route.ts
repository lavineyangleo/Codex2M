import { NextResponse } from 'next/server';
import { askArticle, chatHistory } from '@/lib/server/knowledge-chat-文章解读-v211';
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export async function GET(request: Request) {
  try { return NextResponse.json(chatHistory(new URL(request.url).searchParams.get('article') || ''), {headers:{'Cache-Control':'no-store'}}); }
  catch(error) { return NextResponse.json({error:error instanceof Error ? error.message : '读取失败'}, {status:400}); }
}
export async function POST(request: Request) {
  try {
    const origin=request.headers.get('origin');
    const site=request.headers.get('sec-fetch-site');
    if(!origin || new URL(origin).host!==request.headers.get('host') || site==='cross-site' || site==='same-site')return NextResponse.json({error:'跨站请求已拒绝'},{status:403});
    const b = await request.json();
    if(b.mode!==undefined && b.mode!=='harness' && b.mode!=='direct')return NextResponse.json({error:'未知对话模式'},{status:400});
    if (typeof b.article !== 'string' || typeof b.question !== 'string' || !b.question.trim() || b.question.length>6000 || typeof b.requestId !== 'string' || !/^[a-zA-Z0-9-]{16,64}$/.test(b.requestId) || (b.session !== undefined && typeof b.session !== 'string')) return NextResponse.json({error:'请输入问题（最多 6000 字符）'}, {status:400});
    const input={article:b.article,session:b.session,question:b.question.trim(),requestId:b.requestId,linked:b.linked !== false,mode:b.mode};
    if(!request.headers.get('accept')?.includes('text/event-stream'))return NextResponse.json(await askArticle(input), {headers:{'Cache-Control':'no-store'}});
    const cancel=new AbortController();
    const abort=()=>cancel.abort();request.signal.addEventListener('abort',abort,{once:true});
    if(request.signal.aborted)abort();
    const encoder=new TextEncoder();let closed=false;
    const stream=new ReadableStream<Uint8Array>({
      start(controller){
        const emit=(event:unknown)=>{if(!closed)try{controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));}catch{closed=true;cancel.abort();}};
        const heartbeat=setInterval(()=>emit({type:'heartbeat'}),15000);
        emit({type:'status',text:'正在加载文章与对话历史'});
        void askArticle(input,{signal:cancel.signal,emit}).then(result=>emit({type:'done',...result})).catch(error=>emit({type:'error',text:error instanceof Error?error.message:'生成失败'})).finally(()=>{clearInterval(heartbeat);request.signal.removeEventListener('abort',abort);if(!closed){closed=true;controller.close();}});
      },
      cancel(){closed=true;cancel.abort();}
    });
    return new Response(stream,{headers:{'Content-Type':'text/event-stream; charset=utf-8','Cache-Control':'no-cache, no-transform','X-Accel-Buffering':'no'}});
  } catch(error) { return NextResponse.json({error:error instanceof Error ? error.message : '生成失败'}, {status:400}); }
}
