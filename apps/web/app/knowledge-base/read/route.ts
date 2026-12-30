export async function GET(request: Request) {
  const file=new URL(request.url).searchParams.get('path');
  if (!file) return new Response('缺少文章路径',{status:400});
  // Relative Location keeps the device-facing host, including the SOCKS5 entry.
  return new Response(null,{status:307,headers:{Location:'/api/knowledge-base/files?path='+encodeURIComponent(file),'Cache-Control':'no-store'}});
}
