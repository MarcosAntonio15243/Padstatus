import type { NextConfig } from 'next';

// Static export served under /padstatus (the portfolio proxies that path to this deploy).
const nextConfig: NextConfig = {
  output: 'export',
  basePath: '/padstatus',
  trailingSlash: true,
  images: { unoptimized: true },
};

export default nextConfig;
