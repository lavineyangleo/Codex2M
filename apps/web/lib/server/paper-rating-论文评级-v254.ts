import data from './journal-source-评级来源-v275';
const normalize = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();
const journals = new Map(data.journals.map(j => [normalize(j.name), j.ratings]));
export function paperRating(venue = '') {
  if (/arxiv|biorxiv|medrxiv/i.test(venue)) return '预印本 · 无期刊评级';
  if (!journals.size) return '未配置期刊评级';
  const ratings = journals.get(normalize(venue));
  if (!ratings?.length) return venue ? '暂无期刊评级' : '期刊待核实';
  return '期刊评级 · ' + [...new Set(ratings.map(r => `${r.field} ${r.grade}`))].join(' / ');
}
