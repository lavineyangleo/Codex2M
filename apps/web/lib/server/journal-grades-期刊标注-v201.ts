import sanitizeHtml from 'sanitize-html';
import { articleFields, type ArticleContext } from './journal-field-文章学科-v202';
import { Parser } from 'htmlparser2';
import data from './journal-source-评级来源-v275';
const normalize = (s:string) => s.toLowerCase().replace(/\s+/g,' ').trim();
const grades = new Map(data.journals.map(j=>[normalize(j.name),j.ratings]));
const escapePattern=(s:string)=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const pattern=grades.size ? new RegExp('(?<![A-Za-z0-9])(?:'+data.journals.map(j=>j.name).sort((a,b)=>b.length-a.length).map(s=>escapePattern(s).replace(/\s+/g,'\\s+')).join('|')+')(?![A-Za-z0-9])','gi') : null;
export function annotateJournalGrades(html:string,context:ArticleContext={}) {
  if (!pattern) return html;
  const fields=articleFields(context,sanitizeHtml(html,{allowedTags:[],allowedAttributes:{}}));
  const edits:Array<{start:number;end:number;text:string}>=[];
  const stack:string[]=[];
  const parser=new Parser({
    onopentag(name,attrs){stack.push(['code','pre','script','style','textarea','svg','math'].includes(name)||attrs.class?.includes('journal-grade-v201')?'skip':name);},
    onclosetag(){stack.pop();},
    ontext(text){
      if(stack.includes('skip') || /^\s*https?:\/\//i.test(text))return;
      pattern.lastIndex=0;
      const marked=text.replace(pattern,name=>{
        const ratings=grades.get(normalize(name));
        if(!ratings)return name;
        const selected=fields.map(field=>({field,ratings:ratings.filter(r=>r.field===field)})).filter(x=>x.ratings.length);
        const label=!fields.length?'学科待确认':!selected.length?'对应学科未收录':selected.map(x=>x.field+' '+[...new Set(x.ratings.map(r=>r.grade))].join('/')).join(' · ');
        const detail=selected.map(x=>x.field+'：'+x.ratings.map(r=>r.subject+' '+r.grade).join('；')).join('；');
        const safe=(v:string)=>v.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
        return name+'<small class="journal-grade-v201" title="'+safe('期刊评级；根据文章主题规则匹配；'+detail)+'" aria-label="'+safe(label)+'">@'+safe(label)+'</small>';

      });
      if(marked!==text)edits.push({start:parser.startIndex,end:parser.endIndex+1,text:marked});
    }
  },{decodeEntities:false});
  parser.write(html);parser.end();
  for(const edit of edits.reverse())html=html.slice(0,edit.start)+edit.text+html.slice(edit.end);
  return html;
}

export function articleJournalRatings(html:string,context:ArticleContext={}) {
 if (!pattern) return [];
 const text=sanitizeHtml(html,{allowedTags:[],allowedAttributes:{}});
 const fields=articleFields(context,text);
 const results:Array<{journal:string;field:string;grade:string}>=[];
 const seen=new Set<string>();pattern.lastIndex=0;
 for(const match of text.matchAll(pattern)) {
  const name=match[0],key=normalize(name);if(seen.has(key))continue;seen.add(key);
  const ratings=grades.get(key)||[];
  for(const field of fields){
   const values=[...new Set(ratings.filter(r=>r.field===field).map(r=>r.grade))];
   if(values.length===1)results.push({journal:name,field,grade:values[0]});
   if(results.length===2)return results.sort((a,b)=>a.grade.localeCompare(b.grade));
  }
 }
 return results.sort((a,b)=>a.grade.localeCompare(b.grade));
}
