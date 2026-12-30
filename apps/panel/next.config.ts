import path from 'node:path';
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  env:{...(process.env.NEXT_PUBLIC_OROSI_LAB==="yes"?{NEXT_PUBLIC_API_URL:"/app/lab-service"}:{}),NEXT_PUBLIC_FINANCE_V2:process.env.NEXT_PUBLIC_FINANCE_V2 ?? (process.env.VERCEL_ENV==='preview'||process.env.CI==='true'?'true':'false')},
  basePath: '/app',
  output: 'standalone',
  outputFileTracingRoot: path.join(import.meta.dirname, '../../'),
  poweredByHeader: false,
  reactStrictMode: true,
  // On Vercel the panel is reached through the landing domain (/app → this project), where /api is
  // already routed. API_ORIGIN also makes /api work when the panel is opened on its own *.vercel.app URL.
  async rewrites() {
    if(process.env.NEXT_PUBLIC_OROSI_LAB==="yes" || process.env.VERCEL_GIT_COMMIT_REF==="preview/orosi-lab-31")return [];
    const api = process.env.API_ORIGIN?.replace(/\/$/, '');
    return api ? [{ source: '/api/:path*', destination: `${api}/api/:path*`, basePath: false }] : [];
  },
  async redirects(){
    return ['inbox','statements','requests','booking','home'].map((page,i)=>({source:'/s/'+i,destination:'/'+page,permanent:false}));
  },
  async headers() {
    return [
      { source: '/sw.js', headers: [{ key: 'Cache-Control', value: 'no-cache' }, { key: 'Service-Worker-Allowed', value: '/app/' }] },
    ];
  },
};

export default nextConfig;
