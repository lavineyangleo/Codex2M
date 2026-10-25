import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  distDir: process.env.CODEX2M_NEXT_DIST_DIR || '.next',
  ...(process.env.CODEX2M_DESKTOP_BUNDLE === '1' ? { output: 'standalone' } : {}),
  devIndicators: false,
  experimental: {
    externalDir: true,
    proxyClientMaxBodySize: '102mb',
  },
  outputFileTracingRoot: path.join(__dirname, '..', '..'),
};

export default nextConfig;
