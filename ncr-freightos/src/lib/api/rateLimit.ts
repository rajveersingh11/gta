import { NextResponse } from 'next/server';
import { consumeAuthRateLimit } from '@/lib/auth/security';

export async function enforceApiRateLimit(
  req: Request,
  scope: string,
  actorId: string,
  limit: number,
  windowSeconds: number
): Promise<NextResponse | null> {
  const allowed = await consumeAuthRateLimit(
    req,
    `api-${scope}`,
    actorId,
    limit,
    windowSeconds
  );
  if (allowed) return null;
  return NextResponse.json(
    { error: 'Too many requests. Please try again later.' },
    {
      status: 429,
      headers: {
        'Cache-Control': 'no-store',
        'Retry-After': String(windowSeconds),
      },
    }
  );
}
