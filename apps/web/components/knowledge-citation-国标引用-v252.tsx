export function KnowledgeCitation({ citation, missingFields = [], source }: { citation?: string; missingFields?: string[]; source?: string }) {
  const labels: Record<string,string> = { authors: '作者', title: '题名', year: '年份', volume: '卷号', pages: '页码', 'pages/articleNumber': '页码或文章编号', containerTitle: '期刊或来源' };
  return <div className="knowledge-citation-v252">
    <strong>GB/T 7714 引用</strong>
    <p>{citation || '书目信息尚未核实，暂无法显示完整引用。'}</p>
    {!!missingFields.length && <small>待补全：{missingFields.map(x => labels[x] || x).join('、')}。未补造缺失字段。</small>}
    {source && <small>元数据来源：{source.includes('dbdata.com') ? 'DBData' : source.includes('crossref.org') ? 'Crossref' : source.includes('arxiv.org') ? 'arXiv' : source}</small>}
  </div>;
}
