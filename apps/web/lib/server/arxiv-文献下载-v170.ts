import fs from 'node:fs';
import path from 'node:path';

export function arxivReferences(source: string) {
  const ids = new Set<string>();
  const pattern = /https?:\/\/(?:www\.)?arxiv\.org\/(?:pdf|abs|html)\/(\d{4}\.\d{4,5}(?:v\d+)?|[a-z-]+(?:\.[A-Z]{2})?\/\d{7}(?:v\d+)?)(?=$|[\s"'<>&?#).，。；])/gi;
  for (const match of source.matchAll(pattern)) ids.add(match[1]);
  return [...ids];
}

export async function downloadArxivPapers(source: string, root: string, batch: string) {
  const ids = arxivReferences(source);
  const saved: Array<{ id: string; file: string }> = [];
  const failed: string[] = [];
  const folder = path.join(root, '文献', batch);
  for (const id of ids) {
    try {
      const response = await fetch(`https://arxiv.org/pdf/${id}`, { signal: AbortSignal.timeout(120000) });
      if (!response.ok) throw Error(`HTTP ${response.status}`);
      const bytes = Buffer.from(await response.arrayBuffer());
      if (bytes.subarray(0, 5).toString() !== '%PDF-') throw Error('返回内容不是 PDF');
      fs.mkdirSync(folder, { recursive: true });
      const filename = id.replaceAll('/', '_') + '.pdf';
      fs.writeFileSync(path.join(folder, filename), bytes);
      saved.push({ id, file: `文献/${batch}/${filename}` });
    } catch (error) { failed.push(`${id}：${error instanceof Error ? error.message : '下载失败'}`); }
  }
  return { saved, failed };
}
