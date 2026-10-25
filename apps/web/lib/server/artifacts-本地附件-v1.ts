import fs from 'node:fs';
import path from 'node:path';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { fileURLToPath } from 'node:url';

export type ThreadArtifact = { kind: 'image' | 'html' | 'file'; name: string; url: string };
type Ticket = { file: string; root: string };
export const artifactMime: Record<string, string> = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.webp': 'image/webp', '.svg': 'image/svg+xml', '.html': 'text/html', '.htm': 'text/html',
  '.css': 'text/css', '.js': 'application/javascript', '.pdf': 'application/pdf',
  '.txt': 'text/plain', '.md': 'text/plain', '.csv': 'text/csv', '.json': 'application/json',
  '.woff': 'font/woff', '.woff2': 'font/woff2',
};
function secret() {
  const value = process.env.CODEXBRIDGE_WEB_SESSION_SECRET
    || `${process.env.CODEXBRIDGE_WEB_USERNAME ?? ''}:${process.env.CODEXBRIDGE_WEB_PASSWORD ?? ''}`;
  if (value === ':') throw new Error('Web authentication is required');
  return value;
}
function within(file: string, root: string) {
  const relative = path.relative(root, file);
  return !path.isAbsolute(relative) && relative !== '..' && !relative.startsWith(`..${path.sep}`);
}
export function localFile(value: string): string | null {
  try {
    const decoded = decodeURI(value);
    const file = decoded.startsWith('file:') ? fileURLToPath(decoded) : decoded;
    return path.isAbsolute(file) ? path.normalize(file.replace(/:\d+$/u, '')) : null;
  } catch { return null; }
}
export function artifactUrl(file: string, root: string): string | null {
  try {
    file = fs.realpathSync(file);
    root = fs.realpathSync(root);
    if (!within(file, root) || !artifactMime[path.extname(file).toLowerCase()] || !fs.statSync(file).isFile()) return null;
    const body = Buffer.from(JSON.stringify({ file, root })).toString('base64url');
    const signature = createHmac('sha256', secret()).update(body).digest('base64url');
    return `/api/local-artifacts/${body}.${signature}`;
  } catch { return null; }
}
export function verifyArtifactTicket(token: string): Ticket | null {
  try {
    const [body, signature, extra] = token.split('.');
    if (!body || !signature || extra) return null;
    const expected = createHmac('sha256', secret()).update(body).digest();
    const provided = Buffer.from(signature, 'base64url');
    if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) return null;
    const ticket = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Ticket;
    const file = fs.realpathSync(ticket.file), root = fs.realpathSync(ticket.root);
    if (!within(file, root) || !artifactMime[path.extname(file).toLowerCase()]) return null;
    return { file, root };
  } catch { return null; }
}
export function describeArtifact(value: string, cwd?: string | null): ThreadArtifact | null {
  const file = localFile(value);
  if (!file) return null;
  const root = cwd && within(file, path.resolve(cwd)) ? path.resolve(cwd) : path.dirname(file);
  const url = artifactUrl(file, root);
  if (!url) return null;
  const ext = path.extname(file).toLowerCase();
  return { kind: /\.(png|jpe?g|gif|webp|svg)$/.test(ext) ? 'image' : /\.html?$/.test(ext) ? 'html' : 'file', name: path.basename(file), url };
}
export function prepareMessageArtifacts(text: string, cwd?: string | null) {
  const artifacts: ThreadArtifact[] = [];
  const rewritten = text.replace(/(!?)\[([^\]]*)\]\((?:<([^>]+)>|([^\s)]+))\)/g, (all, image, label, angle, plain) => {
    const artifact = describeArtifact(angle || plain, cwd);
    if (!artifact) return all;
    if (!image && !artifacts.some(a => a.url === artifact.url)) artifacts.push(artifact);
    return `${image}[${label}](${artifact.url})`;
  });
  return { text: rewritten, artifacts };
}
export function rewriteArtifactDocument(text: string, ticket: Ticket, isHtml: boolean, depth = 0): string {
  function rewrite(value: string, embed = false): string {
    if (/^(#|data:|https?:|mailto:|\/api\/local-artifacts\/)/i.test(value)) return value;
    try {
      const [raw, hash] = value.split('#');
      const file = localFile(raw) ?? path.resolve(path.dirname(ticket.file), decodeURIComponent(raw.split('?')[0]));
      const url = artifactUrl(file, ticket.root);
      if (!url) return value;
      // Sandboxed documents have an opaque origin and cannot use the login cookie
      // for their subresources. Embed only verified local assets; navigation links
      // still use the authenticated, signed route.
      if (embed && depth < 8) {
        const ext = path.extname(file).toLowerCase();
        const bytes = fs.readFileSync(file);
        const payload = ext === '.css'
          ? Buffer.from(rewriteArtifactDocument(bytes.toString('utf8'), { file, root: ticket.root }, false, depth + 1))
          : bytes;
        return `data:${artifactMime[ext]};base64,${payload.toString('base64')}${hash ? `#${hash}` : ''}`;
      }
      return url + (hash ? `#${hash}` : '');
    } catch { return value; }
  }
  if (isHtml) {
    text = text.replace(/<base\b[^>]*>/gi, '');
    text = text.replace(/<[a-z][^>]*>/gi, tag => tag.replace(/\b(src|href|poster)\s*=\s*(["'])(.*?)\2/gi,
      (_all, attr, quote, value) => `${attr}=${quote}${rewrite(value, attr.toLowerCase() !== 'href' || /^<link\b/i.test(tag))}${quote}`));
  }
  return text.replace(/url\(\s*(["']?)([^)"']+)\1\s*\)/gi, (_all, _quote, value) => `url("${rewrite(value.trim(), true)}")`);
}
