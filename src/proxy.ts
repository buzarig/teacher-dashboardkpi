import { NextResponse, type NextRequest } from 'next/server';
import { SESSION_COOKIE_NAME, verifyCookieValue } from '@/lib/auth/cookie';

// Optimistic route protection: checks only the cookie signature and never touches the DB.
// The authoritative check is the data-access layer (src/lib/auth/dal.ts).

export const config = {
  matcher: ['/((?!login|api/sync|_next/static|_next/image|favicon.ico|robots.txt).*)'],
};

function hasValidCookieSignature(req: NextRequest): boolean {
  return verifyCookieValue(req.cookies.get(SESSION_COOKIE_NAME)?.value) !== null;
}

export function proxy(req: NextRequest) {
  if (hasValidCookieSignature(req)) return NextResponse.next();
  if (req.nextUrl.pathname.startsWith('/api/'))
    return Response.json({ error: 'unauthorized' }, { status: 401 });
  const url = new URL('/login', req.url);
  return NextResponse.redirect(url);
}
