import path from 'node:path';
import fs from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { getWebPaths } from '@/lib/server/runtime';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const asset = new URL(request.url).searchParams.get('asset');
  if (asset && asset !== 'vis') {
    return new Response('Not found', { status: 404 });
  }
  try {
    const snapshotDir = path.join(getWebPaths().stateDir, 'wiki-graph');
    const [html, bytes] = await Promise.all([
      fs.readFile(path.join(snapshotDir, 'graph.html'), 'utf8'),
      fs.readFile(path.join(snapshotDir, 'assets', 'vis-network.min.js')),
    ]);
    const integrity = html.match(/integrity="sha384-([^"]+)"/)?.[1];
    if (
      !integrity ||
      createHash('sha384').update(bytes).digest('base64') !== integrity
    ) {
      throw Error('Script integrity mismatch');
    }
    let body = asset ? bytes.toString('utf8') : html;
    if (!asset) {
      body = body
        .replace(
          /<script src="assets\/vis-network\.min\.js"[\s\S]*?<\/script>/,
          () =>
            '<script>' +
            bytes.toString('utf8').replace(/<\/script/gi, '<\\/script') +
            '</script>',
        )
        .replaceAll('http://127.0.0.1:3000/knowledge-base', '/knowledge-base')
        .replace(
          '</head>',
          `<style>
            @media(max-width:800px),(max-height:500px) and (pointer:coarse){
              #sidebar button,#sidebar input{min-height:44px}
              #sidebar input{font-size:16px}
              #sidebar{max-height:calc(100dvh - 65px);padding-bottom:8px}
              #period-buttons{display:flex;flex-wrap:wrap;gap:6px}
              #library-banner{pointer-events:none}
              #mobile-panel-toggle{font-size:12px;padding-left:10px;padding-right:10px}
            }
            @media(max-height:420px){#library-banner{display:none}#sidebar{height:calc(100dvh - 60px)!important}}
          </style></head>`,
        );
    }
    return new Response(body, {
      headers: {
        'Content-Type': asset
          ? 'application/javascript; charset=utf-8'
          : 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  } catch {
    return new Response(
      '<!doctype html><meta charset="utf-8"><p style="font:16px sans-serif;padding:24px">Wiki Graph 知识图谱快照暂不可用，请运行 Wiki Graph 构建脚本生成快照后刷新页面。</p>',
      { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
    );
  }
}
