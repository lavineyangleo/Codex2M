export const DEFAULT_WEB_MODEL = 'gpt-6-astra';

export function modelDisplayName(model: string) {
  if (!/^gpt-\d/i.test(model)) return model;
  return model.replace(/^gpt-/i, '').split('-').map(part => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase()).join(' ');
}

export function effortDisplayName(effort: string | null | undefined) {
  const labels: Record<string, string> = { none: '关闭', minimal: '极低', low: '低', medium: '中', high: '高', xhigh: '超高', max: '最高', ultra: '极致' };
  return effort ? labels[effort] ?? effort : '默认';
}
