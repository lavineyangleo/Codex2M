import path from 'node:path';
import { notFound } from 'next/navigation';
import { DocumentPreview } from '@/components/document-preview-全屏阅读-v208';
import { usesClientReader } from '@/lib/artifact-download-附件文件名-v228';
import { verifyArtifactTicket } from '@/lib/server/artifacts-本地附件-v1';

export const dynamic = 'force-dynamic';
export const metadata = { referrer: 'no-referrer' };

export default async function FilePreviewPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const ticket = verifyArtifactTicket(token);
  if (!ticket || !usesClientReader(ticket.file)) notFound();
  return <DocumentPreview standalone name={path.basename(ticket.file)} src={`/api/local-artifacts/${encodeURIComponent(token)}`} />;
}
