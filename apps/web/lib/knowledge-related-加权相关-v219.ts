import { tagWeight } from './knowledge-weight-关键词权重-v214';
type Tagged = { tags:string[]; tagWeights?:Record<string,number> };
function normalizedTags(article:Tagged) {
  const result=new Map<string,{tag:string;weight:number}>();
  for(const tag of article.tags){
    const key=tag.normalize('NFKC').trim().toLocaleLowerCase();
    if(!key)continue;
    const weight=tagWeight(article.tagWeights,tag);
    if(weight>(result.get(key)?.weight??0))result.set(key,{tag,weight});
  }
  return result;
}
export function relatedTagScore(current:Tagged,candidate:Tagged){
  const a=normalizedTags(current),b=normalizedTags(candidate);
  const shared:string[]=[];let weightedScore=0,intersection=0,union=0;
  for(const key of new Set([...a.keys(),...b.keys()])){
    const x=a.get(key),y=b.get(key);
    union+=Math.max(x?.weight??0,y?.weight??0);
    if(x&&y){shared.push(x.tag);weightedScore+=x.weight*y.weight;intersection+=Math.min(x.weight,y.weight);}
  }
  return {shared,matchCount:shared.length,weightedScore,similarity:union?intersection/union:0};
}
