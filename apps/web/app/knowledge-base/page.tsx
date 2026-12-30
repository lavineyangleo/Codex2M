import { libraryScope } from '@/lib/server/knowledge-scope-目录标识-v266';
import KnowledgeLibrary from './library-知识库列表-v266';

export const dynamic = 'force-dynamic';

export default async function KnowledgeBasePage() {
  const scope = await libraryScope();
  return <KnowledgeLibrary key={scope} initialScope={scope} />;
}
