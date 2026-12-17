import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  distDir: process.env.NEXT_DIST_DIR || 'work/next-build',
  poweredByHeader: false,
  experimental: { optimizePackageImports: ['lucide-react'] },
};

export default nextConfig;
