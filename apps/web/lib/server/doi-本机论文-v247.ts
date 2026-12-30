import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { citationDois } from './openalex-引用检索-v180';
import { getWebPaths } from './runtime';

type DownloadResult = { saved: Array<{ id: string; title: string; file: string }>; failed: string[] };

export async function downloadDoiPapers(source: string, root: string): Promise<DownloadResult> {
  const normalize = (value: string) => {
    let doi = value.replace(/[.;,]+$/, '');
    while (doi.endsWith(')') && doi.split(')').length > doi.split('(').length) doi = doi.slice(0, -1);
    return doi.toLowerCase();
  };
  const dois = [...new Set([
    ...(source.match(/10\.\d{4,9}\/[-._;()/:A-Z0-9]+/gi) || []),
    ...await citationDois(source, root),
  ].map(normalize).filter(value => !/^10\.48550\/arxiv/i.test(value)))];
  if (!dois.length) return { saved: [], failed: [] };
  const fail = (message: string): DownloadResult => ({ saved: [], failed: [message] });
  const script = path.join(getWebPaths().repoRoot, 'scripts', 'papers', 'download-本机论文-v247.py');
  const python = process.env.CODEX2M_PAPER_PYTHON || (process.env.LOCALAPPDATA
    ? path.join(process.env.LOCALAPPDATA, 'doi2full-text', 'venv-3.12', 'Scripts', 'python.exe')
    : '');
  if (!fs.existsSync(script)) return fail('论文下载适配器未安装，请更新电脑端程序');
  if (!fs.existsSync(python)) return fail('请在电脑初始化 doi2full-text 本机浏览器下载环境（-Init）');
  return new Promise(resolve => {
    const child = spawn(python, ['-X', 'utf8', script], { windowsHide: true });
    let output = '';
    child.stdout.on('data', value => {
      output += value.toString();
      if (output.length > 1024 * 1024) child.kill();
    });
    child.stderr.resume();
    child.stdin.on('error', () => {});
    child.on('error', () => resolve(fail('本机论文下载程序无法启动')));
    child.on('close', code => {
      try {
        const result = JSON.parse(output) as DownloadResult;
        if (code !== 0 || !Array.isArray(result.saved) || !Array.isArray(result.failed)) throw Error();
        resolve(result);
      } catch { resolve(fail('本机论文下载未完成，请检查电脑下载窗口和技能依赖')); }
    });
    child.stdin.end(JSON.stringify({ root, dois }));
  });
}
