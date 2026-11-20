import path from 'node:path';
import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

const nextConfig: NextConfig = {
  output: 'standalone',
  outputFileTracingRoot: path.join(import.meta.dirname, '../../'),
  poweredByHeader: false,
  reactStrictMode: true,
  images: { formats: ['image/avif', 'image/webp'] },
  // One domain, path based (same layout as infra/nginx): / landing · /app panel · /api API.
  // On Vercel the panel and the API are separate projects; PANEL_ORIGIN / API_ORIGIN are their URLs.
  async rewrites() {
    const panel = process.env.PANEL_ORIGIN?.replace(/\/$/, '');
    const api = process.env.API_ORIGIN?.replace(/\/$/, '');
    return {
      beforeFiles: [
        ...(panel
          ? [
              { source: '/app', destination: `${panel}/app` },
              { source: '/app/:path*', destination: `${panel}/app/:path*` },
            ]
          : []),
        ...(api ? [{ source: '/api/:path*', destination: `${api}/api/:path*` }] : []),
      ],
    };
  },
};

export default withNextIntl(nextConfig);
