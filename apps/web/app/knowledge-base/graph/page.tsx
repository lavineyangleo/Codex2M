import Link from 'next/link';
import '../../styles/knowledge-base-知识库玻璃-v157.css';
export default function KnowledgeGraph() {
  return (
    <main className="knowledge-page knowledge-graph-v184">
      <header>
        <Link className="knowledge-back" href="/knowledge-base">
          ← 返回个人知识库
        </Link>
        <h1>Wiki Graph 知识图谱</h1>
        <p>
          基于 WikiSpine + Wikidata QID 与语义三元组构建的知识图谱，支持实体/关系检索、时间与文章筛选、拖动缩放及原句级证据溯源。
        </p>
      </header>
      <iframe
        title="Wiki Graph 个人知识库知识图谱"
        src="/api/knowledge-base/graph"
        sandbox="allow-scripts allow-downloads allow-popups allow-popups-to-escape-sandbox"
      />
      <small>
        数据来源：Wiki Graph 增量编译快照（.wikg 归档）；点击实体或三元组连线可查看 Wikidata QID 及原文证据链接。
      </small>
    </main>
  );
}
