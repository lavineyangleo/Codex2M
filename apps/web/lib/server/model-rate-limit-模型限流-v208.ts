const state=globalThis as typeof globalThis & { modelCooldownV208?:Map<string,{until:number;quota:boolean}> };
const cooldowns=state.modelCooldownV208 ??= new Map();
export class ModelRateLimitError extends Error { status=429; }
function message(quota:boolean,seconds:number){return quota?'模型服务提示额度或余额不足，自动重试已暂停。请检查当前模型账号额度后重试。':`模型服务限流，请等待约 ${seconds} 秒后重试；文章和已有标签已保留。`;}
export function retrySeconds(value:string|null,attempt:number,now=Date.now()) {
 if(value){const n=Number(value);if(Number.isFinite(n)&&n>=0)return Math.max(1,Math.ceil(n));const date=Date.parse(value);if(Number.isFinite(date))return Math.max(1,Math.ceil((date-now)/1000));}
 return 10*Math.pow(2,attempt);
}
export async function fetchModelWithBackoff(url:string,init:RequestInit) {
 const key=url; const current=cooldowns.get(key);
 if(current && current.until>Date.now())throw new ModelRateLimitError(message(current.quota,Math.ceil((current.until-Date.now())/1000)));
 for(let attempt=0;attempt<3;attempt++) {
  const response=await fetch(url,{...init,signal:AbortSignal.timeout(120000)});
  if(response.status!==429)return response;
  const body=await response.json().catch(()=>null);
  const code=String(body?.error?.code || body?.error?.type || body?.code || '');
  const quota=/insufficient_quota|quota_exceeded|billing|balance|credit/i.test(code);
  const seconds=quota?600:retrySeconds(response.headers.get('retry-after'),attempt);
  cooldowns.set(key,{until:Date.now()+seconds*1000,quota});
  if(quota || attempt===2 || seconds>30)throw new ModelRateLimitError(message(quota,seconds));
  await new Promise(resolve=>setTimeout(resolve,seconds*1000));
 }
 throw new ModelRateLimitError('模型暂时限流，请稍后重试');
}
