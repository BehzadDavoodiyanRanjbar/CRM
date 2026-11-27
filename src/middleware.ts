import { NextResponse, type NextRequest } from 'next/server';

// Cheap gate only: real verification happens server-side in getCtx() on every page/action.
export function middleware(req: NextRequest) {
  const has = req.cookies.get('crm_session')?.value;
  const p = req.nextUrl.pathname;
  const isPublic = p === '/' || p.startsWith('/login') || p.startsWith('/signup') || p.startsWith('/upload/') || p.startsWith('/sign/') || p.startsWith('/api/captcha') || p.startsWith('/guide/');
  if (!has && !isPublic) {
    // behind a reverse proxy (Caddy) req.url carries the internal host:port, so build the address from the forwarded headers
    const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host') ?? req.nextUrl.host;
    const proto = (req.headers.get('x-forwarded-proto') ?? req.nextUrl.protocol.replace(':', '')).split(',')[0].trim();
    return NextResponse.redirect(new URL('/login', `${proto === 'https' ? 'https' : 'http'}://${host}`));
  }
  return NextResponse.next();
}
export const config = { matcher: ['/((?!_next|fonts|favicon.ico|icon.png|logo-white.png).*)'] };
