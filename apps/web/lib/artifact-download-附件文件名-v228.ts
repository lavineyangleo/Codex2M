/** Shared download metadata; names come from the real file, never the link label. */
export const artifactMime: Record<string, string> = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.webp': 'image/webp', '.svg': 'image/svg+xml', '.avif': 'image/avif', '.bmp': 'image/bmp',
  '.heic': 'image/heic', '.heif': 'image/heif', '.tif': 'image/tiff', '.tiff': 'image/tiff',
  '.html': 'text/html', '.htm': 'text/html', '.css': 'text/css', '.js': 'application/javascript',
  '.pdf': 'application/pdf', '.txt': 'text/plain', '.md': 'text/plain', '.markdown': 'text/markdown',
  '.csv': 'text/csv', '.json': 'application/json',
  '.doc': 'application/msword', '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.ppt': 'application/vnd.ms-powerpoint', '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.pps': 'application/vnd.ms-powerpoint', '.ppsx': 'application/vnd.openxmlformats-officedocument.presentationml.slideshow',
  '.xls': 'application/vnd.ms-excel', '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.odt': 'application/vnd.oasis.opendocument.text', '.ods': 'application/vnd.oasis.opendocument.spreadsheet',
  '.odp': 'application/vnd.oasis.opendocument.presentation', '.rtf': 'application/rtf',
  '.zip': 'application/zip', '.7z': 'application/x-7z-compressed', '.rar': 'application/vnd.rar',
  '.tar': 'application/x-tar', '.gz': 'application/gzip',
  '.mp3': 'audio/mpeg', '.mp4': 'video/mp4', '.wav': 'audio/wav', '.webm': 'video/webm',
  '.woff': 'font/woff', '.woff2': 'font/woff2',
};

// All other signed files are downloadable, but never rendered as active content.
export const inlineArtifactExtensions = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.avif', '.bmp',
  '.html', '.htm', '.pdf', '.txt', '.md', '.markdown', '.csv', '.json', '.docx',
  '.css', '.js', '.woff', '.woff2',
]);

export function usesClientReader(name: string) {
  return /\.(?:pdf|csv|docx?)$/i.test(name);
}

export function supportsDocumentWindow(name: string) {
  return usesClientReader(name) || /\.(?:html?|md|markdown|txt|json)$/i.test(name);
}

export function artifactDisposition(name: string, attachment: boolean): string {
  const safe = name.replace(/[\x00-\x1f\x7f"\\/]/g, '_');
  const fallback = safe.replace(/[^\x20-\x7e]/g, '_').replace(/[%;]/g, '_') || 'download';
  const encoded = encodeURIComponent(safe || 'download').replace(/['()*]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `${attachment ? 'attachment' : 'inline'}; filename="${fallback}"; filename*=UTF-8''${encoded}`;
}
