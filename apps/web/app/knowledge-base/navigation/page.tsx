import Link from 'next/link';
import { KnowledgeIcon } from '@/components/knowledge-icon-导航图标-v206';
import '../../styles/knowledge-base-知识库玻璃-v157.css';
export default function KnowledgeNavigation() {
  return (
    <main className="knowledge-page knowledge-hub-v206">
      <header>
        <img src="/pwa/codex2m-logo-v2.png" width="32" height="32" alt="" />
        <h1>Codex2M 知识库</h1>
      </header>
      <h2>从这里开始</h2>
      <nav aria-label="知识库导航">
        <Link href="/knowledge-base">
          <KnowledgeIcon name="library" />
          <strong>文章收藏</strong>
          <span>搜索、收藏和阅读文章</span>
        </Link>
        <Link href="/sessions">
          <KnowledgeIcon name="chat" />
          <strong>返回聊天</strong>
          <span>继续你的 Codex 对话</span>
        </Link>
      </nav>
    </main>
  );
}
