import { paperRating } from './paper-rating-论文评级-v254';
﻿import fs from 'node:fs';
import path from 'node:path';
import { arxivReferences } from './arxiv-文献下载-v170';
import { libraryPath } from './knowledge-library-检索分类-v165';

export type ArticlePaper = { id: string; title: string; file: string | null; url?: string; citation?: string; missingFields?: string[]; metadataSource?: string; venue?: string; rating?: string };
export function articlePapers(root: string, article: string): ArticlePaper[] {
  const file = libraryPath(root, article);
  if (!/\.(md|markdown)$/i.test(file)) return [];
  const source = fs.readFileSync(file, 'utf8');
  const articleStem = path.basename(file, path.extname(file));
  const attachmentDirs = fs.existsSync(path.join(root, '文献')) ? fs.readdirSync(path.join(root, '文献'), { withFileTypes: true }).filter(e => e.isDirectory() && e.name === '批量更新-' + articleStem.slice(0,80)).map(e => path.join(root, '文献', e.name)) : [];
  if (fs.existsSync(path.join(path.dirname(file), '文献'))) attachmentDirs.push(path.join(path.dirname(file), '文献'));
  const papers = new Map<string, ArticlePaper>();
  for (const id of arxivReferences(source)) {
    const key = id.replace(/v\d+$/, '');
    papers.set(key, { id: key, title: `arXiv:${id}`, file: null, url: `https://arxiv.org/abs/${id}` });
  }
  const doiKey = (value: string) => value.replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '').toLowerCase();
  for (let doi of source.match(/10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+/g) || []) {
    doi = doi.replace(/[.,;]+$/, '');
    while (doi.endsWith(')') && doi.split(')').length > doi.split('(').length) doi = doi.slice(0,-1);
    if (/^10\.48550\/arxiv\./i.test(doi)) continue;
    const key = doiKey(doi); papers.set(key, { id:key, title:`DOI:${doi}`, file:null, url:`https://doi.org/${doi}` });
  }
  const links = [...source.matchAll(/(?<!!)\[([^\]]*)\]\(([^\n)]+)\)/g)].map(m => ({ title: m[1], href: m[2] }));
  for (const m of source.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) links.push({ href: m[1], title: m[2].replace(/<[^>]+>/g, '') });
  for (const link of links) {
    if (/^(?:[a-z]+:|\/|\\)/i.test(link.href)) continue;
    let href: string;
    try { href = decodeURIComponent(link.href.replace(/^<|>$/g, '').split(/[?#]/)[0]); } catch { continue; }
    if (!/\.pdf$/i.test(href)) continue;
    const relative = path.relative(root, path.resolve(path.dirname(file), href)).split(path.sep).join('/');
    let saved: string | null = null;
    try { if (fs.statSync(libraryPath(root, relative)).isFile()) saved = relative; } catch {}
    const id = link.title.match(/arXiv:\s*(\d{4}\.\d{4,5}(?:v\d+)?|[a-z-]+(?:\.[A-Z]{2})?\/\d{7}(?:v\d+)?)/i)?.[1]?.replace(/v\d+$/, '');
    const key = id || relative;
    papers.set(key, { ...papers.get(key), id: key, title: link.title.trim() || path.basename(href), file: saved });
  }
  const scan = (dir: string) => {
    libraryPath(root, path.relative(root, dir));
    for (const entry of fs.readdirSync(dir, {withFileTypes:true})) {
      if (entry.isSymbolicLink() || entry.name.startsWith('.')) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) { scan(full); continue; }
      if (!/\.pdf$/i.test(entry.name)) continue;
      const relative = path.relative(root,full).split(path.sep).join('/');
      let meta: any = {};
      try { libraryPath(root,path.relative(root,full+'.meta.json')); meta=JSON.parse(fs.readFileSync(full+'.meta.json','utf8').replace(/^\uFEFF/,'')); } catch {}
      const arxiv = entry.name.match(/^(\d{4}\.\d{4,5})(?:v\d+)?\.pdf$/i)?.[1];
      const linked = [...papers.values()].find(p=>p.file===relative);
      const key = typeof meta.doi==='string' ? doiKey(meta.doi) : (typeof meta.arxiv === 'string' ? meta.arxiv : arxiv) || linked?.id || relative;
      if (linked && linked.id!==key) papers.delete(linked.id);
      papers.set(key,{...papers.get(key),id:key,title:typeof meta.title==='string'?meta.title:path.basename(full,'.pdf'),file:relative,citation:meta.citationGB7714 || meta.bibliography?.citation,missingFields:meta.bibliography?.missingFields,metadataSource:meta.bibliography?.source,venue:meta.bibliography?.containerTitle});
    }
  };
  for (const dir of attachmentDirs) scan(dir);
  // Bibliography belongs to the article, including papers with no downloaded PDF.
  for (const dir of attachmentDirs) {
    try {
      const metadataFile = libraryPath(root, path.relative(root, path.join(dir, '.bibliography', 'metadata-v249.json')));
      const entries = JSON.parse(fs.readFileSync(metadataFile, 'utf8').replace(/^\uFEFF/, ''));
      if (!Array.isArray(entries)) continue;
      for (const item of entries) {
        if (typeof item.id !== 'string') continue;
        const key = doiKey(item.id).replace(/v\d+$/, '');
        const paper = papers.get(key);
        if (!paper) continue;
        papers.set(key, { ...paper,
          venue: typeof item.containerTitle === 'string' ? item.containerTitle : paper.venue,
          title: typeof item.title === 'string' && item.title.trim() ? item.title : paper.title,
          citation: typeof item.citation === 'string' && item.citation.trim() ? item.citation : paper.citation,
          missingFields: Array.isArray(item.missingFields) ? item.missingFields.filter((x: unknown) => typeof x === 'string') : paper.missingFields,
          metadataSource: typeof item.source === 'string' ? item.source : paper.metadataSource,
        });
      }
    } catch { /* Missing bibliography must not prevent browsing the article. */ }
  }
  return [...papers.values()].map(p => ({...p, rating: paperRating(p.venue || (/^\d{4}\./.test(p.id) ? 'arXiv' : ''))}));
}
