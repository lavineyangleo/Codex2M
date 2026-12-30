import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  distDir: process.env.CODEX2M_NEXT_DIST_DIR || '.next',
  ...(process.env.CODEX2M_DESKTOP_BUNDLE === '1' ? { output: 'standalone' } : {}),
  devIndicators: false,
  webpack(config) {
    config.module.rules.push({
      test: /[\\/]pdfjs-dist[\\/]legacy[\\/]build[\\/]pdf\.mjs$/,
      enforce: 'pre',
      loader: path.join(__dirname, 'build-tools/pdfjs-运行时路径-v275.cjs'),
    });
    return config;
  },
  experimental: {
    ...(process.env.CODEX2M_BUILD_CPUS ? { cpus: Math.max(1, Math.min(8, Number(process.env.CODEX2M_BUILD_CPUS) || 1)) } : {}),
    externalDir: true,
    proxyClientMaxBodySize: '102mb',
  },
  outputFileTracingRoot: path.join(__dirname, '..', '..'),
  outputFileTracingIncludes: {
    '/api/knowledge-base/**': ['../../scripts/papers/download-本机论文-v247.py'],
  },
};

export default nextConfig;
