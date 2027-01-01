import { NextResponse } from 'next/server';
import createMiddleware from 'next-intl/middleware';
import type { NextRequest } from 'next/server';
import { routing } from './i18n/routing';

const intl = createMiddleware(routing);

// Next.js 16: the request proxy (formerly middleware) negotiates the locale.
export default function proxy(req: NextRequest) {
  const url = req.nextUrl.clone();
  if (['/', '/en', '/en/'].includes(url.pathname) && !url.searchParams.has('classic')) {
    url.pathname = url.pathname === '/' ? '/night/index.html' : '/night-en.html';
    return NextResponse.rewrite(url);
  }
  const res = intl(req);
  return res;
}

export const config = {
  // /app (panel) and /api (API) are proxied to other projects, so the locale proxy must leave them alone.
  matcher: ['/((?!api(?:/|$)|app(?:/|$)|_next|_vercel|brand|.*\\..*).*)'],
};
