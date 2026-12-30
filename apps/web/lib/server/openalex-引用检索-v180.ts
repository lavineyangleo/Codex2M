import fs from 'node:fs';
import path from 'node:path';
import sanitizeHtml from 'sanitize-html';
export async function citationDois(source: string, root: string) {
 const text = sanitizeHtml(source.replace(/<\/(?:p|div|section|li)>/gi, '\n'), {allowedTags:[],allowedAttributes:{}});
 const pattern = /([^\n]{3,300}?)[，,]\s*([A-Z][A-Za-z0-9 :–—?\-]{20,250})[，,]\s*([^\n，,]{2,90}?)\s*((?:19|20)\d{2})/g;
 const normalize=(v:string)=>v.toLowerCase().replace(/[^a-z0-9]/g,'');
 const dois:string[]=[];const evidence:unknown[]=[];const seen=new Set<string>();
 for(const match of text.matchAll(pattern)) {
  const [,authors,title,venue,year]=match;if(seen.has(title))continue;seen.add(title);
  try {
   const url='https://api.openalex.org/works?search='+encodeURIComponent(title)+'&per-page=5';
   const response=await fetch(url,{signal:AbortSignal.timeout(20000)});if(!response.ok)throw Error(`HTTP ${response.status}`);
   const data=await response.json();
   const hits=(data.results||[]).filter((w:any)=>normalize(w.title||'')===normalize(title)&&w.publication_year===Number(year)&&(w.authorships||[]).some((a:any)=>{const surname=(a.author?.display_name||'').trim().split(/\s+/).pop();return surname&&new RegExp('\\b'+surname.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\b','i').test(authors); }));
   const work=hits.length===1?hits[0]:null;
   const doi=work?.doi?.replace(/^https?:\/\/(?:dx\.)?doi\.org\//i,'');
   if(doi)dois.push(doi);
   evidence.push({authors,title,venue,year,query:url,workId:work?.id,doi,status:doi?'matched':'unconfirmed'});
  }catch(e){evidence.push({title,status:'error',reason:e instanceof Error?e.message:'检索失败'});}
 }
 if(evidence.length)fs.writeFileSync(path.join(root,'.openalex-references.json'),JSON.stringify(evidence,null,2));
 return dois;
}
