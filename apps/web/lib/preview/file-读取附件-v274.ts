export type PreviewSource = { name: string; src?: string; file?: File };

// An unsent file never needs a server-side ticket.
export async function readPreviewBytes({ src, file }: PreviewSource, signal: AbortSignal) {
  const limit = 50 * 1024 * 1024;
  if (file) {
    if (file.size > limit) throw Error('文件超过 50 MB，请使用本地阅读器打开。');
    return file.arrayBuffer();
  }
  if (!src?.startsWith('/api/local-artifacts/')) throw Error('文件链接无效，请重新打开对话。');
  const res = await fetch(src + '?download=1', { signal, cache: 'no-store', credentials: 'same-origin' });
  if (res.status === 401) throw Error('登录已过期，请重新连接电脑。');
  if (res.status === 404) throw Error('找不到原文件，文件可能已移动或更名。');
  if (!res.ok || !res.headers.get('content-disposition')?.startsWith('attachment')) {
    throw Error('未能读取原文件，请检查连接并重新加载。');
  }
  if (Number(res.headers.get('content-length')) > limit) {
    await res.body?.cancel();
    throw Error('文件超过 50 MB，请下载原文件查看。');
  }
  return res.arrayBuffer();
}
