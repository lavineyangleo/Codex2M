import { createHash } from 'node:crypto';
export function articleShortId(relative:string) { return createHash('sha256').update(relative.replaceAll('\\','/')).digest('hex').slice(0,20); }
