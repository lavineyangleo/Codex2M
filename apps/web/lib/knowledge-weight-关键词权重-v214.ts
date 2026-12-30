export function tagWeight(weights: Record<string,number> | undefined, tag:string) {
  const n=weights && Object.hasOwn(weights,tag) ? weights[tag] : 1;
  return Number.isInteger(n) && n>=1 && n<=5 ? n : 1;
}
export function keywordWeightScore(meta: {tags?:string[];tagWeights?:Record<string,number>} | null | undefined, terms:string[]) {
  return (meta?.tags || []).reduce((sum,tag)=>sum+(terms.some(t=>tag.toLocaleLowerCase().includes(t.toLocaleLowerCase())) ? tagWeight(meta?.tagWeights,tag)-1 : 0),0);
}
