import { NextRequest, NextResponse } from 'next/server';

const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const REQUEST_ID_PATTERN = /^[a-zA-Z0-9._:-]{1,128}$/;

function resolveRequestId(request: NextRequest): string {
  const supplied = request.headers.get('x-request-id')?.trim();
  if (supplied && REQUEST_ID_PATTERN.test(supplied)) return supplied;
  return crypto.randomUUID();
}

export function proxy(request: NextRequest) {
  const requestId = resolveRequestId(request);
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-request-id', requestId);

  const withApiHeaders = (res: NextResponse) => {
    res.headers.set('x-request-id', requestId);
    if (
      request.nextUrl.pathname.startsWith('/api/') &&
      !request.nextUrl.pathname.startsWith('/api/media/') &&
      !res.headers.has('Cache-Control')
    ) {
      res.headers.set('Cache-Control', 'no-store');
    }
    return res;
  };

  const reject = (error: string, status: number) =>
    withApiHeaders(NextResponse.json({ error, requestId }, { status }));

  if (
    !request.nextUrl.pathname.startsWith('/api/') ||
    !WRITE_METHODS.has(request.method) ||
    request.nextUrl.pathname.startsWith('/api/webhooks/') ||
    request.nextUrl.pathname.startsWith('/api/cron/') ||
    request.nextUrl.pathname === '/api/notifications/dispatch'
  ) {
    return withApiHeaders(NextResponse.next({ request: { headers: requestHeaders } }));
  }

  const origin = request.headers.get('origin');
  const configuredOrigin = process.env.APP_ORIGIN;
  if (process.env.NODE_ENV === 'production' && !configuredOrigin) {
    return reject('Application origin is not configured.', 503);
  }

  let actualOrigin: string;
  try {
    actualOrigin = new URL(origin || '').origin;
  } catch {
    return reject('Invalid request origin.', 403);
  }

  const expectedOrigin = configuredOrigin
    ? new URL(configuredOrigin).origin
    : request.nextUrl.origin;
  if (actualOrigin !== expectedOrigin) {
    return reject('Cross-origin request rejected.', 403);
  }

  return withApiHeaders(NextResponse.next({ request: { headers: requestHeaders } }));
}

export const config = {
  matcher: ['/api/:path*'],
};
