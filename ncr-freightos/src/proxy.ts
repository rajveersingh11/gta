import { NextRequest, NextResponse } from 'next/server';

const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function proxy(request: NextRequest) {
  if (
    !request.nextUrl.pathname.startsWith('/api/') ||
    !WRITE_METHODS.has(request.method) ||
    request.nextUrl.pathname.startsWith('/api/webhooks/') ||
    request.nextUrl.pathname === '/api/notifications/dispatch'
  ) {
    return NextResponse.next();
  }

  const origin = request.headers.get('origin');
  const configuredOrigin = process.env.APP_ORIGIN;
  if (process.env.NODE_ENV === 'production' && !configuredOrigin) {
    return NextResponse.json(
      { error: 'Application origin is not configured.' },
      { status: 503 }
    );
  }

  let actualOrigin: string;
  try {
    actualOrigin = new URL(origin || '').origin;
  } catch {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }

  const expectedOrigin = configuredOrigin
    ? new URL(configuredOrigin).origin
    : request.nextUrl.origin;
  if (actualOrigin !== expectedOrigin) {
    return NextResponse.json({ error: 'Cross-origin request rejected.' }, { status: 403 });
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/api/:path*'],
};
